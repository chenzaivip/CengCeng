// pages/profile-complete/profile-complete.js —— 强制资料完善页
// 微信登录后（或资料缺失的账号登录后）必须补齐：手机号 + 性别，完成前不可跳过
// 手机号强制通过微信「手机号快速验证组件」获取（button open-type=getPhoneNumber），不支持手动输入
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const app = getApp();

// 合法手机号校验（与服务端保持一致）
const PHONE_RE = /^1[3-9]\d{9}$/;

// TabBar 页面集合（完善后回跳需使用 switchTab）
const TAB_PATHS = [
  '/pages/index/index',
  '/pages/message/message',
  '/pages/mine/mine'
];

Page({
  data: {
    phone: '',
    // 手机号是否已通过微信组件验证（历史已绑定的手机号视为已验证）
    phoneVerified: false,
    // 正在换取手机号（code → 服务端）
    phoneAcquiring: false,
    gender: '',
    // 性别选项（active 在 JS 中预算，WXML 不做函数/方法调用）
    genderOptions: [
      { value: 'male', label: '男生', icon: '👨', active: false },
      { value: 'female', label: '女生', icon: '👩', active: false }
    ],
    saving: false,
    redirect: ''
  },

  onLoad(options) {
    const user = auth.getCurrentUser();
    if (!user) {
      // 异常进入（未登录）：回到登录页
      wx.redirectTo({ url: '/pages/login/login' });
      return;
    }
    if (options && options.redirect) {
      this.setData({ redirect: decodeURIComponent(options.redirect) });
    }
    // 预填已有信息（通常微信登录用户两项均为空）
    const presetPhone = user.phone || '';
    this.setData({
      phone: presetPhone,
      // 账号已有合法手机号（历史账号）时视为已验证，无需再次授权
      phoneVerified: PHONE_RE.test(presetPhone),
      gender: user.gender || '',
      genderOptions: this.buildGenderOptions(user.gender || '')
    });
  },

  onShow() {
    // 资料已完善时（异常二次进入）直接离开本页
    const user = auth.getCurrentUser();
    if (user && auth.isProfileComplete()) {
      this.navigateAfterComplete();
    }
  },

  // 计算性别选项选中态
  buildGenderOptions(selected) {
    return this.data.genderOptions.map((item) => ({
      value: item.value,
      label: item.label,
      icon: item.icon,
      active: item.value === selected
    }));
  },

  // 手机号快速验证组件回调：拿到动态令牌 code 后由服务端换取平台验证过的手机号
  onGetPhoneNumber(e) {
    const detail = (e && e.detail) || {};
    const errMsg = String(detail.errMsg || '');
    // 成功回调 errMsg 为 "getPhoneNumber:ok"
    if (errMsg && errMsg.indexOf('ok') === -1) {
      if (detail.errno === 1400001) {
        wx.showToast({ title: '验证次数已达上限，请联系客服', icon: 'none' });
      } else if (/deny|cancel|拒绝|取消/i.test(errMsg)) {
        wx.showToast({ title: '需授权手机号才能完成注册', icon: 'none' });
      } else {
        wx.showToast({ title: '获取手机号失败，请确认小程序已开通该能力', icon: 'none' });
      }
      return;
    }
    const code = detail.code;
    if (!code) {
      // 旧版基础库返回加密包而非 code（2.21.2 之前），当前实现仅支持新方式
      wx.showToast({ title: '微信版本过低，请升级后重试', icon: 'none' });
      return;
    }
    if (this.data.phoneAcquiring) return;

    this.setData({ phoneAcquiring: true });
    wx.showLoading({ title: '验证手机号…', mask: true });

    request.post('/user/wx-phone', { code: code })
      .then((res) => {
        wx.hideLoading();
        const phone = (res && res.phone) || '';
        if (!PHONE_RE.test(phone)) {
          this.setData({ phoneAcquiring: false });
          wx.showToast({ title: '未获取到有效手机号，请重试', icon: 'none' });
          return;
        }
        this.setData({
          phone: phone,
          phoneVerified: true,
          phoneAcquiring: false
        });
        wx.showToast({ title: '手机号验证成功', icon: 'success', duration: 1000 });
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ phoneAcquiring: false });
        wx.showToast({ title: err.message || '手机号验证失败，请重试', icon: 'none' });
      });
  },

  onSelectGender(e) {
    const gender = e.currentTarget.dataset.value;
    this.setData({
      gender: gender,
      genderOptions: this.buildGenderOptions(gender)
    });
  },

  onSave() {
    if (this.data.saving) return;

    const phone = (this.data.phone || '').trim();
    const gender = this.data.gender;

    if (!this.data.phoneVerified || !PHONE_RE.test(phone)) {
      wx.showToast({ title: '请先通过微信验证获取手机号', icon: 'none' });
      return;
    }
    if (gender !== 'male' && gender !== 'female') {
      wx.showToast({ title: '请选择性别', icon: 'none' });
      return;
    }

    this.setData({ saving: true });
    wx.showLoading({ title: '提交中…', mask: true });

    request.put('/user', { phone: phone, gender: gender })
      .then((user) => {
        wx.hideLoading();
        this.setData({ saving: false });
        app.globalData.userInfo = user;
        wx.showToast({ title: '资料完善成功', icon: 'success', duration: 1000 });
        setTimeout(() => {
          this.navigateAfterComplete();
        }, 800);
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ saving: false });
        wx.showToast({ title: err.message || '提交失败，请重试', icon: 'none' });
      });
  },

  /**
   * 完善成功后的跳转：
   * 社交心愿未填写时先进入心愿页（强制）；否则页面栈下方有来源页 → 返回来源页；
   * 否则按 redirect 回跳，默认进首页
   */
  navigateAfterComplete() {
    // 社交心愿门禁：资料已完善但心愿未填写时，继续强制填写
    if (!auth.isSocialWishDone()) {
      wx.redirectTo({
        url: '/pages/wish/wish?redirect=' + encodeURIComponent(this.data.redirect || '')
      });
      return;
    }

    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack({ delta: 1 });
      return;
    }

    const redirect = this.data.redirect;
    if (redirect) {
      const path = redirect.split('?')[0];
      if (TAB_PATHS.indexOf(path) > -1) {
        wx.switchTab({ url: path });
      } else {
        wx.redirectTo({ url: redirect });
      }
    } else {
      wx.switchTab({ url: '/pages/index/index' });
    }
  }
});
