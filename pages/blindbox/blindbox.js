// pages/blindbox/blindbox.js —— 随遇盲盒局（管理员创建的 classic 活动列表）
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const format = require('../../utils/format');
const shareConfig = require('../../utils/share-config');

const pad = (n) => (n < 10 ? '0' + n : '' + n);

Page({
  data: {
    loading: true,
    activities: [],
    submitting: false,

    // 付费 Tip（payMode=off 时隐藏）
    showPayTip: true,
    payTipText: '首次参与免费 · 之后单次 ¥19 · 月卡 ¥29 不限次'
  },

  onLoad() {
    this.loadActivities();
  },

  onShow() {
    // 返回页面时刷新列表
    if (auth.isLoggedIn()) this.loadActivities();
    // 预加载分享卡片配置（onShareAppMessage/onShareTimeline 需同步返回）
    this.loadShareConfig();
    // 拉付费 Tip 文案（payMode=off 时隐藏）
    this.loadPayConfig();

    // 学生认证页上传返回后，自动续接报名：进入组局规则页继续原报名流程
    if (this.pendingCertSignupId) {
      const certActivityId = this.pendingCertSignupId;
      this.pendingCertSignupId = '';
      const certUser = auth.getCurrentUser();
      if (certUser && certUser.studentCertStatus) {
        setTimeout(() => {
          this.pendingSignupId = certActivityId;
          this.pendingSignupAgreedAt = certUser.conventionAgreedAt || 0;
          wx.navigateTo({ url: '/pages/convention/convention' });
        }, 400);
      }
    }

    // 公约同意 / 自画像完成返回后，自动续接报名流程
    if (this.pendingSignupId) {
      const id = this.pendingSignupId;
      this.pendingSignupId = '';
      const agreedAt = this.pendingSignupAgreedAt || 0;
      this.pendingSignupAgreedAt = 0;
      const user = auth.getCurrentUser();
      setTimeout(() => {
        // 未在本次公约页点击同意（直接返回）：终止报名，不续接
        if ((user.conventionAgreedAt || 0) <= agreedAt) return;
        // 自画像已改为自愿填写，公约同意后直接进入就餐偏好页
        wx.navigateTo({ url: '/pages/dining-pref/dining-pref?id=' + id });
      }, 350);
    }
  },

  loadActivities() {
    this.setData({ loading: true });
    // 不按 status 过滤：开场后 24h 内的活动 status 已为 closed，但本页仍需展示
    request.get('/activities', { type: 'classic', page: 1, size: 50 })
      .then((res) => {
        const now = Date.now();
        const DAY_MS = 24 * 3600 * 1000;
        const me = auth.getCurrentUser();
        const myId = me ? me.id : '';
        const activities = (res.list || [])
          // 展示范围：所有未开始的活动（无论距开场多久、是否满员、本人是否已报名）
          //          + 开场后 24h 内刚结束的活动；更早结束的不展示
          .filter((item) => item.startTime - now >= -DAY_MS)
          .map((item) => {
          const d = new Date(item.startTime);
          const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
          const expired = item.startTime <= now; // 已过开场时间：不可报名
          // 我在本活动中的报名记录与状态
          const myMember = myId
            ? (item.members || []).find((m) => m.id === myId)
            : null;
          const joinedState = myMember ? (myMember.status || 'pending') : '';
          // 按钮态：ok 已报名成功 / waiting 组队中 / full 满员（本人未报名）/ can 可报名
          let joinBtn = 'can';
          if (joinedState === 'matched' || joinedState === 'selected') {
            joinBtn = 'ok';
          } else if (joinedState === 'pending') {
            joinBtn = 'waiting';
          } else if (item.status === 'full') {
            joinBtn = 'full';
          }
          // 截止提示按"自然日"计算：明天下午开场、今天上午打开也显示"明天截止"
          const startDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
          const todayD = new Date();
          const todayDay = new Date(todayD.getFullYear(), todayD.getMonth(), todayD.getDate());
          const dayDiff = Math.round((startDay - todayDay) / DAY_MS);
          let deadlineText = '';
          if (expired) {
            deadlineText = '活动已截止';
          } else if (dayDiff <= 0) {
            deadlineText = '报名今天截止';
          } else if (dayDiff === 1) {
            deadlineText = '报名明天截止';
          } else {
            deadlineText = '报名' + dayDiff + '天后截止';
          }
          return Object.assign({}, item, {
            dateText: (d.getMonth() + 1) + '月' + d.getDate() + '日',
            weekday: weekdays[d.getDay()],
            timeText: pad(d.getHours()) + ':' + pad(d.getMinutes()),
            expired: expired,
            joinBtn: joinBtn,
            deadlineText: deadlineText,
            feeTextVal: item.fee && item.fee.text ? item.fee.text : format.feeText(item.fee),
            // 展示报名人数：管理员设置虚拟基数后随真实报名/取消同步增减
            displayCount: format.displayJoined(item)
          });
        });
        this.setData({ activities: activities, loading: false });
      })
      .catch(() => {
        this.setData({ loading: false });
        wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' });
      });
  },

  // 查看活动详情
  onViewDetail(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/activity-detail/activity-detail?id=' + id });
  },

  /* ---------------- 跳转活动详情 ---------------- */
  onSignup(e) {
    const activityId = e.currentTarget.dataset.id;
    if (!activityId) return;
    // 跳盲盒局详情页，详情页里有完整报名入口（登录→学生门禁→规则页→就餐偏好→确认→支付）
    wx.navigateTo({
      url: '/pages/activity-detail/activity-detail?id=' + activityId
    });
  },

  loadShareConfig() {
    shareConfig.get('blindbox').then((cfg) => {
      this.setData({
        shareTitle: cfg.title,
        shareImage: cfg.imageUrl
      });
    });
  },

  // 拉付费配置，只关心 blindboxTipText 和 payMode
  loadPayConfig() {
    request.get('/pay-config').then((cfg) => {
      if (!cfg) return;
      const mode = cfg.payMode || 'on';
      const raw = cfg.blindboxTipText;
      const price = cfg.blindPrice != null ? Number(cfg.blindPrice) : 19;
      const month = cfg.monthCardPrice != null ? Number(cfg.monthCardPrice) : 29;
      // 占位符替换（兼容旧文案里直接写死价格的情况，也不强制）
      const tpl = raw != null ? String(raw) : '';
      const tip = tpl
        .replace(/\{\{blindPrice\}\}/g, price)
        .replace(/\{\{monthCardPrice\}\}/g, month)
        || ('首次参与免费 · 之后单次 ¥' + price + ' · 月卡 ¥' + month + ' 不限次');
      this.setData({
        showPayTip: mode !== 'off',
        payTipText: tip
      });
    }).catch(() => { /* 忽略，用默认值 */ });
  },

  // 转发给朋友（随遇盲盒局列表）
  onShareAppMessage() {
    return {
      title: this.data.shareTitle || shareConfig.DEFAULT_TITLE,
      path: '/pages/blindbox/blindbox',
      imageUrl: this.data.shareImage || shareConfig.DEFAULT_IMAGE
    };
  },
  // 分享到朋友圈（随遇盲盒局列表）
  onShareTimeline() {
    return {
      title: this.data.shareTitle || shareConfig.DEFAULT_TITLE,
      imageUrl: this.data.shareImage || shareConfig.DEFAULT_IMAGE
    };
  }
});
