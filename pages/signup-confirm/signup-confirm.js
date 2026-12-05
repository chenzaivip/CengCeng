// pages/signup-confirm/signup-confirm.js —— 报名信息确认
const request = require('../../utils/request');
const pay = require('../../utils/pay');
const auth = require('../../utils/auth');
const app = getApp();

const pad = (n) => (n < 10 ? '0' + n : '' + n);

Page({
  data: {
    activityId: '',
    loading: true,
    loadError: false,
    timeText: '',
    locationText: '',
    priceText: '',
    dietText: '',
    remarkText: '',
    hasRemark: false,
    notices: [],
    submitting: false,
    activityStudentOnly: false
  },

  onLoad(options) {
    const activityId = (options && options.id) || '';
    const draft = app.signupDraft;
    if (!activityId || !draft || draft.activityId !== activityId) {
      wx.showToast({ title: '报名信息已失效，请重新填写', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 700);
      return;
    }

    const answers = draft.answers || {};
    const dietary = answers.dietary || {};
    let dietText = '无';
    if (dietary.enabled) {
      const parts = (dietary.items || []).slice();
      if (dietary.other) parts.push('其他：' + dietary.other);
      if (parts.length) dietText = parts.join('、');
    }
    const remarkText = String(answers.remark || '').trim();

    this.setData({
      activityId: activityId,
      locationText: (answers.locations || []).join('；') || '未选择',
      priceText: answers.price || '未选择',
      dietText: dietText,
      remarkText: remarkText,
      hasRemark: !!remarkText,
      notices: [
        {
          icon: '💰',
          title: '退款',
          desc: '开场 24 小时前取消全额退还；24~2 小时取消退还 20% 并扣信誉 10 分；2 小时内取消不予退款并扣信誉 10 分；组队失败费用原路退还；'
        },
        {
          icon: '🪪',
          title: '现场签到',
          desc: '报名成功后到场出示报名凭证即可签到，和同桌打个招呼'
        },
        {
          icon: '🎉',
          title: '到场准备',
          desc: '放轻松，准时到场就好～'
        }
      ]
    });
    this.loadActivityTime();
  },

  // 拉取活动以确认时间（同时缓存 studentOnly 标记）
  loadActivityTime() {
    this.setData({ loading: true });
    request.get('/activities/' + this.data.activityId).then((activity) => {
      const d = new Date(activity.startTime);
      const h = d.getHours();
      let prefix = '';
      if (h < 11) prefix = '早';
      else if (h < 13) prefix = '中午';
      else if (h < 17) prefix = '下午';
      else prefix = '晚';
      this.setData({
        loading: false,
        timeText: prefix + pad(h) + ':' + pad(d.getMinutes()),
        activityStudentOnly: !!activity.studentOnly
      });
    }).catch(() => {
      this.setData({ loading: false, loadError: true });
    });
  },

  // 统一的学生认证引导弹窗
  _showStudentVerifyGuide() {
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
  },

  /* ---------------- 确认订单 ---------------- */
  onConfirm() {
    if (this.data.submitting) return;
    const draft = app.signupDraft;
    if (!draft || draft.activityId !== this.data.activityId) {
      wx.showToast({ title: '报名信息已失效，请重新填写', icon: 'none' });
      return;
    }

    // 前置校验：活动为学生专属 + 用户未完成学生认证 → 直接弹引导弹窗，不再浪费一次请求
    if (this.data.activityStudentOnly) {
      const user = auth.getCurrentUser && auth.getCurrentUser();
      const status = (user && user.studentCertStatus) || '';
      if (status !== 'approved' && status !== 'pending') {
        this._showStudentVerifyGuide();
        return;
      }
    }

    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中…', mask: true });
    request.post('/orders', {
      activityId: this.data.activityId,
      signupAnswers: draft.answers
    }).then(async (order) => {
      // 🚨 诊断日志：打印后端完整返回结构，帮助定位 payment 是否返回
      console.log('[signup-confirm] POST /orders 返回:', JSON.stringify(order));

      // 判断是否需要走 19 元次卡支付分支：
      // - 后端已返回 payment 包（这是支付的必要条件）
      // - 或者 payStatus === 'unpaid' 或 priceType === 'single'（任一为真）
      const needPay = !!(order && order.payment)
        || (order && (order.payStatus === 'unpaid' || order.priceType === 'single'));
      console.log('[signup-confirm] needPay=', needPay, 'payStatus=', order && order.payStatus, 'priceType=', order && order.priceType);

      // 19 元次卡：先弹确认框 → 用户点确认 → 再调起微信支付
      if (needPay) {
        wx.hideLoading();
        const payment = order && order.payment;
        const orderId = order && (order.id || order.orderId);
        const amountText = (order && order.amount) ? ('¥' + order.amount + '/次') : '19元/次';
        if (!payment || !orderId) {
          wx.showToast({ title: '支付参数缺失，请稍后再试', icon: 'none' });
          this.setData({ submitting: false });
          return;
        }
        wx.showModal({
          title: '确认报名',
          content: '当前为非 VIP月卡用户，报名经典盲盒局 ' + amountText + '，是否确认报名？',
          confirmText: '确认支付',
          confirmColor: '#5B9BFF',
          success: async (res) => {
            if (!res.confirm) {
              this.setData({ submitting: false });
              wx.showToast({ title: '已取消报名，可在订单中删除', icon: 'none' });
              setTimeout(() => wx.navigateBack(), 800);
              return;
            }
            try {
              console.log('[signup-confirm] 调起微信支付，orderId=', orderId);
              await pay.payOrder(payment, orderId);
            } catch (payErr) {
              console.log('[signup-confirm] 支付失败/取消:', payErr && payErr.message);
              this.setData({ submitting: false });
              return;
            }
            this._finishSuccess();
          }
        });
        return;
      }

      // 免费（首次免费）/ 月卡用户：直接成功
      console.log('[signup-confirm] 直接成功分支 payStatus=', order && order.payStatus);
      this._finishSuccess();
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ submitting: false });
      if (err && err.code === 1607) {
        wx.navigateTo({ url: '/subportrait/pages/portrait/portrait' });
        return;
      }
      if (err && err.code === 1608) {
        this._showStudentVerifyGuide();
        return;
      }
      wx.showToast({ title: err.message || '提交失败，请稍后重试', icon: 'none' });
    });
  },

  /* ---------------- 成功后统一收尾 ---------------- */
  _finishSuccess() {
    app.signupDraft = null;
    app.refreshUser();
    this.setData({ submitting: false });
    wx.showToast({ title: '报名成功', icon: 'success' });
    setTimeout(() => {
      wx.redirectTo({
        url: '/pages/activity-detail/activity-detail?id=' + this.data.activityId
      });
    }, 600);
  },

  /* ---------------- 回到首页 ---------------- */
  onBackHome() {
    app.signupDraft = null;
    wx.switchTab({ url: '/pages/index/index' });
  }
});
