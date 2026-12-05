// pages/convention/convention.js —— 组局新手公约（每次报名强确认）
const request = require('../../utils/request');

Page({
  data: {
    agreed: false,    // 每次报名进入均需重新手动勾选（即使历史已同意过）
    submitting: false,
    redirect: ''
  },

  onLoad(options) {
    this.setData({ redirect: options.redirect || '' });
  },

  // 勾选 / 取消勾选
  onToggleCheck() {
    this.setData({ agreed: !this.data.agreed });
  },

  /* ---------------- 同意并继续 ---------------- */
  onConfirm() {
    if (this.data.submitting) return;

    // 异常边界：未勾选直接拦截（业务规则 2）
    if (!this.data.agreed) {
      wx.showToast({ title: '请先阅读并勾选同意公约规则', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中…', mask: true });
    request.post('/user/agree-convention').then(() => {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: '已同意公约', icon: 'success' });
      setTimeout(() => this.goNext(), 500);
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '提交失败，请重试', icon: 'none' });
    });
  },

  goNext() {
    // 优先返回上一页（用户从报名流程进入，上一页会在 onShow 续接报名动作）
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack({
        delta: 1,
        fail: () => this.fallbackRedirect()
      });
    } else {
      this.fallbackRedirect();
    }
  },

  // 无上一页（如被分享直达）时的兜底跳转
  fallbackRedirect() {
    const url = this.data.redirect;
    if (url) {
      wx.redirectTo({
        url: url,
        fail: () => {
          wx.reLaunch({ url: url });
        }
      });
    } else {
      wx.switchTab({
        url: '/pages/index/index',
        fail: () => {
          wx.reLaunch({ url: '/pages/index/index' });
        }
      });
    }
  }
});
