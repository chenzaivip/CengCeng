// pages/mine/mine.js —— 我的：个人信息、功能入口、我的活动记录、退出登录
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const format = require('../../utils/format');
const app = getApp();
const pay = require('../../utils/pay');

Page({
  data: {
    isLogin: false,
    isAdmin: false,
    user: null,
    recordTab: 'joined',
    joined: { list: [], loaded: false, loading: false },
    created: { list: [], loaded: false, loading: false },
    hasMonthCard: false,
    cardExpireText: '',
    statusBarHeight: 20,
    navBarHeight: 44,

    // 付费配置（从 /pay-config 拉）
    payMode: 'on',
    monthCardPrice: 29,
    showVipEntry: true   // payMode !== 'off' 时显示
  },

  onLoad() {
    // 计算自定义导航尺寸
    const sysInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const statusBarHeight = sysInfo.statusBarHeight || 20;
    let navBarHeight = 44;
    if (wx.getMenuButtonBoundingClientRect) {
      const rect = wx.getMenuButtonBoundingClientRect();
      if (rect && rect.top) {
        navBarHeight = (rect.top - statusBarHeight) * 2 + rect.height;
      }
    }
    this.setData({ statusBarHeight: statusBarHeight, navBarHeight: navBarHeight });
  },

  onShow() {
    if (!auth.requireCompleteProfile()) return;
    if (!auth.requireSocialWish()) return;
    this.applyUser(app.refreshUser());

    // 拉付费配置（轻量接口，失败不影响主流程）
    request.get('/pay-config').then((cfg) => {
      const price = cfg && cfg.monthCardPrice != null ? Number(cfg.monthCardPrice) : 29;
      const mode = (cfg && cfg.payMode) || 'on';
      this.setData({
        payMode: mode,
        monthCardPrice: price,
        showVipEntry: mode !== 'off'
      });
    }).catch(() => { /* 忽略，用默认值 */ });

    if (request.USE_CLOUD) {
      app.syncCloudSession().then((user) => {
        if (user) this.applyUser(user);
      });
    }
  },

  // 将用户数据应用到页面（会员状态、到期时间等）
  applyUser(user) {
    const isVip = !!user && (!!user.vipPermanent || (user.monthCardExpireAt || 0) > Date.now());
    let expireText = '';
    if (isVip) {
      expireText = user.vipPermanent ? '永久会员' : format.formatDateTime(user.monthCardExpireAt);
    }
    const isAdmin = !!user && (user.role === 'admin' || user.role === 'super');
    // 非管理员时活动记录页签固定为「我参与的」
    const recordTab = isAdmin ? this.data.recordTab : 'joined';
    this.setData({
      isLogin: !!user,
      isAdmin: isAdmin,
      user: user,
      recordTab: recordTab,
      hasMonthCard: isVip,
      cardExpireText: expireText
    });

    if (user) {
      this.loadRecords(true);
    }
  },

  onPullDownRefresh() {
    if (this.data.isLogin) {
      this.loadRecords(true, true);
    } else {
      wx.stopPullDownRefresh();
    }
  },

  /* ---------------- 登录引导 ---------------- */
  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' });
  },

  // 前往自画像问卷
  goPortrait() {
    if (!auth.requireLogin('/subportrait/pages/portrait/portrait')) return;
    wx.navigateTo({ url: '/subportrait/pages/portrait/portrait' });
  },

  // 前往学生认证（预留页）
  goStudentVerify() {
    if (!auth.requireLogin('/pages/student-verify/student-verify')) return;
    wx.navigateTo({ url: '/pages/student-verify/student-verify' });
  },

  /* ---------------- 功能入口 ---------------- */
  goEdit() {
    if (!auth.requireLogin('/pages/profile-edit/profile-edit')) return;
    wx.navigateTo({ url: '/pages/profile-edit/profile-edit' });
  },

  // VIP 按钮：非会员询问开通，会员显示有效期
  onTapVip() {
    if (!auth.requireLogin('/pages/mine/mine')) return;
    if (this.data.hasMonthCard) {
      const user = this.data.user || {};
      const expireText = user.vipPermanent ? '永久会员' : this.data.cardExpireText;
      wx.showModal({
        title: '会员状态',
        content: '月卡会员生效中\n有效期至：' + expireText,
        showCancel: false,
        confirmText: '知道了',
        confirmColor: '#5B9BFF'
      });
    } else {
      const price = this.data.monthCardPrice;
      wx.showModal({
        title: '开通 VIP月卡',
        content: '¥' + price + ' / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？',
        confirmText: '立即开通',
        confirmColor: '#5B9BFF',
        success: (res) => {
          if (!res.confirm) return;
          wx.showLoading({ title: '开通中…', mask: true });
          request.post('/month-card/buy').then(async (result) => {
            // 有 orderId 但没有 payment 包 → payMode !== 'on' 时 buy 已跳过支付准备，直接走 confirm 也能成功
            if (result && result.orderId) {
              wx.hideLoading();
              try {
                // payMode !== 'on' 时 pay.js 内部自动跳过 wx.requestPayment，直接 confirm
                await pay.payAndConfirm({
                  payment: result.payment,
                  orderId: result.orderId,
                  kind: 'monthcard',
                  payMode: this.data.payMode
                });
              } catch (payErr) {
                if (payErr && payErr.code === -2) {
                  wx.showToast({ title: '已取消支付', icon: 'none' });
                } else {
                  wx.showToast({ title: payErr.message || '支付失败，请重试', icon: 'none' });
                }
                return;
              }
            }
            wx.hideLoading();
            app.refreshUser();
            wx.showToast({ title: '开通成功', icon: 'success' });
            this.applyUser(app.refreshUser());
          }).catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '开通失败', icon: 'none' });
          });
        }
      });
    }
  },

  // 功能菜单：编辑资料 / 我参与的 / 我发起的 / 帮助与服务
  // 帮助与服务、关于我们等纯浏览页不拦截登录，仅操作类功能拦截
  onMenuTap(e) {
    const action = e.currentTarget.dataset.action;

    // 帮助与服务：未登录也可浏览（纯静态页面，无后端请求）
    if (action === 'help') {
      wx.navigateTo({ url: '/pages/help/help' });
      return;
    }

    if (!auth.requireLogin('/pages/mine/mine')) return;

    if (action === 'edit') {
      wx.navigateTo({ url: '/pages/profile-edit/profile-edit' });
    } else if (action === 'admin') {
      // 管理员后台（页面 onShow 内会做实时角色校验）
      wx.navigateTo({ url: '/pages/admin/admin' });
    } else if (action === 'joined') {
      // 饭局记录：跳转订单列表页查看全部报名记录
      wx.navigateTo({ url: '/pages/orders/orders' });
    } else if (action === 'created') {
      // 我发起的活动：仅管理员可查看，内联加载
      if (!this.data.isAdmin) return;
      this.setData({ recordTab: 'created' });
      if (!this.data.created.loaded) {
        this.loadRecords(false);
      }
    }
  },

  // 切换活动记录页签
  onSwitchRecord(e) {
    const tab = e.currentTarget.dataset.tab;
    if (tab === 'created' && !this.data.isAdmin) return;
    if (tab === this.data.recordTab) return;
    this.setData({ recordTab: tab });
    if (!this.data[tab].loaded) {
      this.loadRecords(false);
    }
  },

  /* ---------------- 活动记录 ---------------- */
  loadRecords(reloadAll, fromPull) {
    // reloadAll=true 时同时刷新两个页签（资料或报名状态可能变化）；
    // 「我发起的」仅管理员可见可加载
    const targets = reloadAll
      ? (this.data.isAdmin ? ['joined', 'created'] : ['joined'])
      : [this.data.recordTab];
    let finished = 0;

    targets.forEach((relation) => {
      const state = this.data[relation];
      if (state.loading) {
        finished += 1;
        return;
      }
      this.setData({ [`${relation}.loading`]: true });

      request.get('/my/activities', { relation: relation, page: 1, size: 20 })
        .then((res) => {
          // 当前饭局只展示有效状态：已结束（已截止）的饭局不再展示
          const list = relation === 'joined'
            ? (res.list || []).filter((item) => item.status !== 'closed')
            : (res.list || []);
          this.setData({
            [`${relation}.list`]: list,
            [`${relation}.loaded`]: true,
            [`${relation}.loading`]: false
          });
        })
        .catch(() => {
          this.setData({
            [`${relation}.loaded`]: true,
            [`${relation}.loading`]: false
          });
          wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' });
        })
        .then(() => {
          finished += 1;
          if (fromPull && finished === targets.length) {
            wx.stopPullDownRefresh();
          }
        });
    });
  },

  onCardTap(e) {
    // 安卓端偶发自定义事件 detail 丢失，优先取组件事件 id，兜底取节点 dataset
    const id = (e.detail && e.detail.id) ||
      (e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id) || '';
    if (!id) {
      wx.showToast({ title: '活动信息缺失，请下拉刷新后重试', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: '/pages/activity-detail/activity-detail?id=' + id
    });
  },

  onRecordRetry() {
    this.loadRecords(true);
  },

  /* ---------------- 退出登录（演示用） ---------------- */
  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '退出后可重新登录',
      confirmText: '退出',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        request.post('/user/logout').catch(() => {}).then(() => {
          auth.logout();
          app.refreshUser();
          this.setData({
            isLogin: false,
            user: null,
            joined: { list: [], loaded: false, loading: false },
            created: { list: [], loaded: false, loading: false }
          });
          wx.showToast({ title: '已退出登录', icon: 'success' });
        });
      }
    });
  }
});
