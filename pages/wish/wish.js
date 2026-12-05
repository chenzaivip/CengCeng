// pages/wish/wish.js —— 社交心愿页
// 首次登录后强制填写：未填写时退出再进入小程序仍会被门禁拦截，
// 填写完成后才能正常使用本小程序的服务。
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const app = getApp();

// TabBar 页面集合（完成后回跳需使用 switchTab）
const TAB_PATHS = [
  '/pages/index/index',
  '/pages/message/message',
  '/pages/mine/mine'
];

Page({
  data: {
    // Q1 社交能量倾向：E / I
    energy: '',
    energyOptions: [
      { value: 'E', label: 'E人', desc: '主动开启话题', icon: '⚡' },
      { value: 'I', label: 'I人', desc: '偏安静慢热', icon: '🌙' }
    ],
    // Q2 最核心目的（多选）
    purposes: [],
    // WXML 不支持函数调用，预计算为 { name, active } 结构
    purposeOptions: ['认识新朋友', '交换想法', '探店干饭', '打发时间', '拓展人脉']
      .map((name) => ({ name: name, active: false })),
    saving: false,
    redirect: ''
  },

  onLoad(options) {
    if (options && options.redirect) {
      this.setData({ redirect: decodeURIComponent(options.redirect) });
    }
  },

  onShow() {
    const user = auth.getCurrentUser();
    if (!user) {
      // 未登录：先去登录，登录成功后由登录流程再引导回本页
      wx.redirectTo({
        url: '/pages/login/login?redirect=' + encodeURIComponent('/pages/wish/wish')
      });
      return;
    }
    if (!auth.isProfileComplete()) {
      // 资料未完善：先完成资料完善（携带本页回跳，完成后自动回到心愿页）
      wx.redirectTo({
        url: '/pages/profile-complete/profile-complete?redirect=' +
          encodeURIComponent('/pages/wish/wish' + (this.data.redirect ? '?redirect=' + encodeURIComponent(this.data.redirect) : ''))
      });
      return;
    }
    if (user.wishDone) {
      // 已完成（异常二次进入）：直接离开本页
      this.leave();
    }
  },

  onSelectEnergy(e) {
    this.setData({ energy: e.currentTarget.dataset.value });
  },

  onSelectPurpose(e) {
    const name = e.currentTarget.dataset.value;
    const purposes = this.data.purposes.slice();
    const idx = purposes.indexOf(name);
    if (idx > -1) {
      purposes.splice(idx, 1);
    } else {
      purposes.push(name);
    }
    this.setData({
      purposes: purposes,
      purposeOptions: this.data.purposeOptions.map((item) =>
        Object.assign({}, item, { active: purposes.indexOf(item.name) > -1 }))
    });
  },

  onSubmit() {
    if (this.data.saving) return;
    if (!this.data.energy) {
      wx.showToast({ title: '请选择你的社交能量倾向', icon: 'none' });
      return;
    }
    if (!this.data.purposes.length) {
      wx.showToast({ title: '请选择至少一个目的', icon: 'none' });
      return;
    }

    this.setData({ saving: true });
    wx.showLoading({ title: '许下心愿中…', mask: true });

    request.post('/user/wish', {
      energy: this.data.energy,
      purposes: this.data.purposes
    }).then(() => {
      wx.hideLoading();
      this.setData({ saving: false });
      app.refreshUser();
      wx.showToast({ title: '心愿已收下', icon: 'success', duration: 1000 });
      setTimeout(() => {
        this.leave();
      }, 800);
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '提交失败，请重试', icon: 'none' });
    });
  },

  /**
   * 完成后的跳转：页面栈下方有来源页 → 返回来源页；否则按 redirect 回跳，默认进首页
   */
  leave() {
    const redirect = this.data.redirect;
    if (redirect) {
      const path = redirect.split('?')[0];
      if (TAB_PATHS.indexOf(path) > -1) {
        wx.switchTab({ url: path });
      } else {
        wx.redirectTo({ url: redirect });
      }
      return;
    }

    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack({ delta: 1 });
      return;
    }
    wx.switchTab({ url: '/pages/index/index' });
  }
});
