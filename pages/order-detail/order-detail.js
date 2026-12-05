// pages/order-detail/order-detail.js —— 订单成团详情
// 成团进度 / 分阶段信息解锁 / 行前话题卡 / 退改规则 / 取消订单 / 二次确认报名
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const app = getApp();

// 组队制活动订单视图标记：
// - classic（随遇盲盒局）/ theme（主题盲盒局）：小队匹配 UI
// 优先用后端 decorator 下发的 isTeamBasedActivity 字段，兜底再用 classic/theme 判断
function withTeamBased(order) {
  if (order) {
    if (typeof order.isTeamBasedActivity === 'boolean') {
      order.isTeamBased = order.isTeamBasedActivity;
    } else {
      const isClassic = !!order.isClassicBlind;
      const isTheme = !!order.isThemeBlind || order.activityType === 'theme';
      order.isTeamBased = isClassic || isTheme;
    }
  }
  return order;
}

Page({
  data: {
    id: '',
    order: null,
    loading: true,
    // 二次确认报名模式（随遇盲盒局）
    confirmMode: false,
    confirmKind: 'activity', // activity | blind
    confirmTip: '',
    activity: null,
    submitting: false
  },

  onLoad(options) {
    options = options || {};
    const id = options.id || '';
    const confirmMode = options.confirm === '1';
    const activityId = options.activityId || '';
    const kind = options.kind === 'blind' ? 'blind' : 'activity';

    if (!auth.isLoggedIn()) {
      const redirect = confirmMode
        ? ('/pages/order-detail/order-detail?confirm=1&kind=' + kind +
            (kind === 'activity' ? '&activityId=' + activityId : ''))
        : '/pages/order-detail/order-detail?id=' + id;
      auth.requireLogin(redirect);
      this.setData({ loading: false, confirmMode: confirmMode, id: id, confirmKind: kind });
      return;
    }

    if (confirmMode) {
      this.setData({ confirmMode: true, confirmKind: kind, id: '' });
      if (kind === 'blind') {
        this.loadBlindForConfirm();
      } else {
        this.loadActivityForConfirm(activityId);
      }
    } else {
      this.setData({ id: id, confirmMode: false });
      this.loadOrder();
    }
  },

  onShow() {
    if (this.data.id && auth.isLoggedIn() && !this.data.order) {
      this.loadOrder();
    }

    // 组局规则页同意返回后，校验本次确实同意，再执行报名请求
    if (this.pendingExecute) {
      const agreedAt = this.pendingExecuteAgreedAt || 0;
      this.pendingExecute = false;
      this.pendingExecuteAgreedAt = 0;
      const me = auth.getCurrentUser();
      if (me && (me.conventionAgreedAt || 0) > agreedAt) {
        this.executeSignupRequest();
      }
    }
  },

  loadOrder() {
    this.setData({ loading: true });
    request.get('/orders/' + this.data.id).then((order) => {
      // 整合：订单详情已并入活动详情页，跳转到对应活动详情
      const activityId = order && order.activityId;
      if (activityId) {
        wx.redirectTo({
          url: '/pages/activity-detail/activity-detail?id=' + activityId,
          fail: () => {
            // 跳转失败兜底：仍在本页展示
            this.setData({ order: withTeamBased(order), loading: false });
          }
        });
      } else {
        // 盲盒局等无 activityId 的订单，仍在本页展示
        this.setData({ order: order, loading: false });
      }
    }).catch((err) => {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败，请稍后重试', icon: 'none' });
    });
  },

  loadActivityForConfirm(activityId) {
    this.setData({ loading: true });
    request.get('/activities/' + activityId).then((activity) => {
      // 同频限定局与盲盒局同为组队制，确认提示统一
      const confirmTip = '报名后开始组队，组队成功后地点将在开场前 24 小时解锁。';
      this.setData({ activity: activity, confirmTip: confirmTip, loading: false });
    }).catch((err) => {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 600);
    });
  },

  loadBlindForConfirm() {
    this.setData({ loading: true });
    request.get('/blind/pool').then((pool) => {
      const activity = {
        cover: '🎁',
        title: '随遇盲盒局 · 惊喜用餐夜',
        startText: pool.timeText,
        minCount: pool.min,
        maxCount: pool.max,
        fee: { text: '首次免费 / 单次 ¥19 / 月卡免费' }
      };
      this.setData({
        activity: activity,
        confirmTip: '报名后将进入盲盒匹配池，组队成功后开场前 2 小时解锁具体地点。',
        loading: false
      });
    }).catch((err) => {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    });
  },

  /* ---------------- 二次确认报名 ---------------- */
  onConfirmSignup() {
    if (this.data.submitting) return;
    const title = this.data.activity ? this.data.activity.title : '经典盲盒局';
    const tip = this.data.confirmTip ||
      '报名后开始组队，组队成功后地点将在开场前 24 小时解锁。';
    wx.showModal({
      title: '确认报名',
      content: '确认报名「' + title + '」吗？\n' + tip,
      confirmText: '确认报名',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        this.doConfirmSignup();
      }
    });
  },

  doConfirmSignup() {
    // 自画像已改为自愿填写（仅同频限定局强制），盲盒局不再前置拦截
    const me = auth.getCurrentUser();
    // 组局规则强确认：每一次报名都必须进入规则页重新勾选同意；
    // 同意返回后由 onShow 校验并执行报名请求
    this.pendingExecute = true;
    this.pendingExecuteAgreedAt = me ? (me.conventionAgreedAt || 0) : 0;
    wx.navigateTo({ url: '/pages/convention/convention' });
  },

  // 真正执行报名请求（公约同意后由 onShow 调用）
  executeSignupRequest() {
    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中…', mask: true });
    const api = this.data.confirmKind === 'blind'
      ? request.post('/blind/signup', {})
      : request.post('/orders', { activityId: this.data.activity.id, answers: {} });

    api.then((order) => {
      wx.hideLoading();
      this.setData({ submitting: false, confirmMode: false, activity: null, id: order.id });
      app.refreshUser();
      wx.showToast({ title: '报名成功', icon: 'success' });
      this.loadOrder();
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ submitting: false });
      const code = err && err.code;
      if (code === 1607) {
        wx.navigateTo({ url: '/subportrait/pages/portrait/portrait' });
      } else if (code === 1608) {
        wx.showModal({
          title: '学生专属活动',
          content: '该活动为「学生专属」，请先在「我的 → 学生认证」上传学信网截图，提交后即可继续报名',
          confirmText: '去认证',
          cancelText: '我再看看',
          confirmColor: '#5B9BFF',
          success: (res) => {
            if (res.confirm) {
              wx.navigateTo({ url: '/pages/student-verify/student-verify' });
            }
          }
        });
      } else if (code === 1602) {
        // 已有进行中的盲盒局，跳转到该订单
        if (err.orderId) {
          this.setData({ confirmMode: false, activity: null, id: err.orderId });
          this.loadOrder();
        } else {
          wx.showToast({ title: err.message || '已有进行中的局', icon: 'none' });
          setTimeout(() => wx.navigateBack(), 800);
        }
      } else {
        wx.showToast({ title: err.message || '报名失败', icon: 'none' });
      }
    });
  },

  /* ---------------- 取消订单 ---------------- */
  onCancel() {
    // 组队制活动（盲盒局 / 同频限定局）取消规则文案统一
    const cancelContent = this.data.order && this.data.order.isTeamBased
      ? '取消规则：组队中/开场24小时前取消全额退款；开场前24~2小时取消退50%并扣信誉10分；开场前2小时内取消不退并扣信誉10分。确定取消吗？'
      : '取消规则：开场24小时前取消全额退款；开场前24~2小时取消退50%并扣信誉10分；开场前2小时内取消不退并扣信誉10分。确定取消吗？';
    wx.showModal({
      title: '确认取消报名',
      content: cancelContent,
      confirmText: '确认取消',
      confirmColor: '#E04A4A',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/orders/' + this.data.id + '/cancel').then((order) => {
          wx.hideLoading();
          this.setData({ order: withTeamBased(order) });
          app.refreshUser();
          wx.showToast({
            title: order.refundAmount > 0 ? ('已退 ¥' + order.refundAmount) : '订单已取消',
            icon: 'none'
          });
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '取消失败，请重试', icon: 'none' });
        });
      }
    });
  },

  onRetry() {
    this.loadOrder();
  }
});
