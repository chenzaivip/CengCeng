// pages/login/login.js —— 登录 / 注册页
// 支持：微信一键登录、手机号+密码登录/注册（注册需二次确认密码）
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const app = getApp();

// 合法手机号校验（与服务端保持一致）
const PHONE_RE = /^1[3-9]\d{9}$/;

Page({
  data: {
    // 登录方式：wx 微信一键登录 / account 手机号登录
    mode: 'wx',
    // 账号模式下的子状态：login 登录 / register 注册
    subMode: 'login',
    phone: '',
    // 注册态：手机号是否已通过微信快速验证组件获取
    phoneVerified: false,
    // 正在用动态令牌换取手机号
    phoneAcquiring: false,
    password: '',
    confirm: '',
    // 注册时必选的性别：male / female
    gender: '',
    genderOptions: [
      { value: 'male', label: '男生', icon: '👨', active: false },
      { value: 'female', label: '女生', icon: '👩', active: false }
    ],
    submitting: false,
    // 登录成功后的回跳路径
    redirect: '',
    // 用户协议 + 隐私保护指引勾选（默认不勾选，必须手动勾选）
    agree: false
  },

  onLoad(options) {
    if (options && options.redirect) {
      this.setData({ redirect: decodeURIComponent(options.redirect) });
    }
  },

  /* ---------------- 视图切换 ---------------- */
  switchMode(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ mode: mode });
  },

  switchSubMode() {
    this.setData({
      subMode: this.data.subMode === 'login' ? 'register' : 'login',
      phone: '',
      phoneVerified: false,
      password: '',
      confirm: '',
      gender: '',
      genderOptions: this.buildGenderOptions('')
    });
  },

  // 计算性别选项选中态（WXML 不做函数调用，选中态在 JS 预算）
  buildGenderOptions(selected) {
    return this.data.genderOptions.map((item) => ({
      value: item.value,
      label: item.label,
      icon: item.icon,
      active: item.value === selected
    }));
  },

  onSelectGender(e) {
    const gender = e.currentTarget.dataset.value;
    this.setData({
      gender: gender,
      genderOptions: this.buildGenderOptions(gender)
    });
  },

  /* ---------------- 协议勾选 & 阅读 ---------------- */
  toggleAgree() {
    this.setData({ agree: !this.data.agree });
  },

  openDoc(e) {
    const type = e.currentTarget.dataset.type;
    const routeMap = {
      agreement: '/pages/agreement/agreement',
      privacy: '/pages/privacy/privacy'
    };
    const target = routeMap[type];
    if (target) {
      wx.navigateTo({ url: target });
    }
  },

  /* ---------------- 表单输入 ---------------- */
  onPhoneInput(e) {
    this.setData({ phone: e.detail.value.trim() });
  },

  /* ---------------- 手机号快速验证组件（注册强制） ---------------- */
  // 用户点「微信一键获取手机号」并同意后，用回调动态令牌 code 到服务端换取手机号
  onGetPhoneNumber(e) {
    const detail = (e && e.detail) || {};
    const errMsg = String(detail.errMsg || '');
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

  onPasswordInput(e) {
    this.setData({ password: e.detail.value });
  },
  onConfirmInput(e) {
    this.setData({ confirm: e.detail.value });
  },

  /* ---------------- 微信一键登录 ---------------- */
  // 注：wx.getUserProfile 自 2022 年底起已被微信逐步废弃，新版基础库直接走 fail 回调
  // 不再阻塞登录流程。Mock 环境下头像昵称优先取本地可能残留的 getUserInfo 结果，
  // 若不可用则使用默认值，保证"一键登录"始终能走通。
  onWxLogin() {
    if (this.data.submitting) return;
    if (!this.data.agree) {
      wx.showToast({ title: '请先阅读并勾选用户协议和隐私指引', icon: 'none' });
      return;
    }

    // 1. 取头像昵称：先尝试 getUserInfo（老 API，用户授权过会返回），
    //    失败则使用默认值，不再请求用户授权弹窗
    let nickName = '蹭蹭用户';
    let avatarUrl = '/subportrait/assets/portrait/foodie.png';

    const finishLogin = () => {
      // 2. 获取登录 code（真实项目中 code 发送到服务端换取 openid/session）
      wx.login({
        success: (loginRes) => {
          this.doWxLogin(loginRes.code, nickName, avatarUrl);
        },
        fail: () => {
          // Mock 环境下允许 code 为空
          this.doWxLogin('', nickName, avatarUrl);
        }
      });
    };

    try {
      wx.getUserInfo({
        success: (infoRes) => {
          const u = infoRes.userInfo || {};
          if (u.nickName && u.nickName !== '微信用户') nickName = u.nickName;
          if (u.avatarUrl) avatarUrl = u.avatarUrl;
        },
        complete: finishLogin
      });
    } catch (e) {
      finishLogin();
    }
  },

  // 请求 Mock 服务端完成微信登录
  doWxLogin(code, nickName, avatarUrl) {
    this.setData({ submitting: true });
    wx.showLoading({ title: '登录中…', mask: true });
    // 只在新用户时读 pendingSource（后端 loginByWechat 会判断 isNewAccount）
    const pendingSource = wx.getStorageSync('fb_pending_source') || '';
    request.post('/user/login-wx', { code: code, nickName: nickName, avatarUrl: avatarUrl, sourceCode: pendingSource })
      .then(() => {
        wx.hideLoading();
        // 登录成功后清除 pendingSource，避免后续已存在账号被重复写入
        if (pendingSource) wx.removeStorageSync('fb_pending_source');
        this.afterLoginSuccess();
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ submitting: false });
        wx.showToast({ title: err.message || '登录失败', icon: 'none' });
      });
  },

  /* ---------------- 手机号登录 / 注册 ---------------- */
  onSubmitAccount() {
    if (this.data.submitting) return;
    if (!this.data.agree) {
      wx.showToast({ title: '请先阅读并勾选用户协议和隐私指引', icon: 'none' });
      return;
    }

    const phone = this.data.phone;
    const password = this.data.password;

    // 基础表单校验
    // 注册：手机号必须来自微信快速验证组件；登录：校验手动输入格式
    if (this.data.subMode === 'register') {
      if (!this.data.phoneVerified || !PHONE_RE.test(phone)) {
        wx.showToast({ title: '请先通过微信验证获取手机号', icon: 'none' });
        return;
      }
    } else if (!PHONE_RE.test(phone)) {
      wx.showToast({ title: '请输入正确的手机号', icon: 'none' });
      return;
    }
    if (!password || password.length < 6) {
      wx.showToast({ title: '密码至少 6 位', icon: 'none' });
      return;
    }

    if (this.data.subMode === 'register' && password !== this.data.confirm) {
      wx.showToast({ title: '两次输入的密码不一致', icon: 'none' });
      return;
    }
    // 注册时性别必选
    if (this.data.subMode === 'register' && this.data.gender !== 'male' && this.data.gender !== 'female') {
      wx.showToast({ title: '请选择性别', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    wx.showLoading({
      title: this.data.subMode === 'login' ? '登录中…' : '注册中…',
      mask: true
    });

    const req = this.data.subMode === 'login'
      ? request.post('/user/login', { phone: phone, password: password })
      : (() => {
        // 注册：带来源追踪 sourceCode
        const pendingSource = wx.getStorageSync('fb_pending_source') || '';
        // 闭包挂到外层 this 上，方便 .then 里清除
        this._pendingSourceOnRegister = pendingSource;
        return request.post('/user/register', {
          phone: phone,
          password: password,
          gender: this.data.gender,
          sourceCode: pendingSource
        });
      })();

    req
      .then(() => {
        wx.hideLoading();
        // 注册成功后清除 pendingSource，避免后续流程重复消费
        const ps = this._pendingSourceOnRegister;
        if (ps) wx.removeStorageSync('fb_pending_source');
        this._pendingSourceOnRegister = '';
        this.afterLoginSuccess();
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ submitting: false });
        wx.showToast({ title: err.message || '操作失败', icon: 'none' });
      });
  },

  /* ---------------- 登录成功后的统一处理 ---------------- */
  afterLoginSuccess() {
    // 刷新全局登录态
    app.refreshUser();
    this.setData({ submitting: false });

    // 资料完善门禁：微信登录用户缺手机号/性别、历史账号缺性别时，
    // 先进入强制完善页（携带原回跳路径），完成后再继续
    if (!auth.isProfileComplete()) {
      wx.showToast({ title: '请先完善资料', icon: 'none', duration: 1000 });
      setTimeout(() => {
        wx.redirectTo({
          url: '/pages/profile-complete/profile-complete?redirect=' +
            encodeURIComponent(this.data.redirect || '')
        });
      }, 600);
      return;
    }

    // 社交心愿门禁：首次登录强制填写，填写前不可正常使用本小程序的服务
    if (!auth.isSocialWishDone()) {
      wx.showToast({ title: '请填写社交心愿', icon: 'none', duration: 1000 });
      setTimeout(() => {
        wx.redirectTo({
          url: '/pages/wish/wish?redirect=' +
            encodeURIComponent(this.data.redirect || '')
        });
      }, 600);
      return;
    }

    wx.showToast({ title: '登录成功', icon: 'success', duration: 1200 });

    // 延迟跳转，让用户看到成功提示
    setTimeout(() => {
      this.navigateAfterLogin();
    }, 800);
  },

  /**
   * 返回来源页：
   * 正常从其他页面 navigateTo 进入时，页面栈中有来源页，直接 navigateBack；
   * 直接打开登录页时，按 redirect 决定，默认回首页。
   */
  navigateAfterLogin() {
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack({ delta: 1 });
      return;
    }

    const redirect = this.data.redirect;
    const tabPaths = [
      '/pages/index/index',
      '/pages/message/message',
      '/pages/mine/mine'
    ];

    if (redirect) {
      const path = redirect.split('?')[0];
      if (tabPaths.indexOf(path) > -1) {
        wx.switchTab({ url: path });
      } else {
        wx.redirectTo({ url: redirect });
      }
    } else {
      wx.switchTab({ url: '/pages/index/index' });
    }
  }
});
