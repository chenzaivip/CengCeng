// app.js —— 蹭蹭 全局逻辑
// 职责：云开发初始化、登录态管理、全局用户信息缓存、全局通用方法
const usersMock = require('./utils/mock/users');
const request = require('./utils/request');
const cloudConfig = require('./utils/cloud-config');
const imageCdn = require('./utils/image-cdn');
// 引入活动 Mock 模块，触发本地数据库初始化（云模式下不产生影响）
require('./utils/mock/activities');

App({
  // 全局共享数据
  globalData: {
    // 当前登录用户，未登录时为 null
    userInfo: null,
    // 统一图片资源入口（WXML 里用 {{imageCdn.xxx}} 直接取 URL）
    imageCdn: imageCdn
  },

  onLaunch() {
    // ===== 自动给所有页面注入 imageCdn（让 WXML 可以用 {{imageCdn.xxx}}）=====
    // 关键：WXML 初次 render 在 onShow 之后，所以必须在 Page 构造器里就把 imageCdn merge 进 data，
    // 这样编译期就能拿到，render 不会看到 undefined。
    const _Page = Page;
    const cdn = imageCdn;
    Page = function(options) {
      // 把 imageCdn merge 进初始 data（不覆盖用户在 data 里显式声明的同名字段）
      const origData = options.data || {};
      options.data = Object.assign({ imageCdn: cdn }, origData);

      // onShow 再补一次兜底（防止某些页面 setData 清空了 imageCdn）
      const origOnShow = options.onShow;
      options.onShow = function() {
        const injected = this.data && this.data.imageCdn;
        if (!injected) {
          try { this.setData({ imageCdn: cdn }); } catch (e) { /* 某些极早期时序可能还没 ready */ }
        }
        if (origOnShow) return origOnShow.apply(this, arguments);
      };
      return _Page(options);
    };

    // ===== 提取小程序入口参数（来源追踪） =====
    // 场景1：通过带 source=xxx 的小程序页面链接进入（如二维码、短信链接）
    // 场景2：通过带 scene=xxx 的小程序码进入（场景值）
    try {
      const launch = wx.getLaunchOptionsSync ? wx.getLaunchOptionsSync() : {};
      const query = (launch && launch.query) || {};
      let sourceCode = query.source || query.scene || '';
      // 兼容新版 getLaunchOptionsSync 里 scene 直接在顶层
      if (!sourceCode && launch && launch.scene && typeof launch.scene === 'string') {
        // launch.scene 是数字场景值（如 1011=二维码），真正的业务 scene 在 query.scene 里
        sourceCode = '';
      }
      if (sourceCode) {
        // 写入 storage，注册链路在用户登录/注册时读取
        wx.setStorageSync('fb_pending_source', String(sourceCode).trim());
      }
    } catch (e) {
      // 低版本基础库或极端情况，忽略
    }

    // 云开发模式：初始化云环境
    if (cloudConfig.USE_CLOUD && wx.cloud) {
      wx.cloud.init({
        env: cloudConfig.ENV_ID,
        traceUser: true
      });
    }

    // ===== 加载卡通品牌字体：站酷快乐体（ZCOOL KuaiLe） =====
    // 仅用于品牌名「蹭蹭」，全局注册 family 后在 wxss 用 font-family: 'ZCOOL KuaiLe' 即可。
    // 注：生产环境需在小程序后台「开发管理 → 开发设置 → 服务器域名」把
    // https://cdn.jsdelivr.net 加进 downloadFile 合法域名。
    try {
      wx.loadFontFace({
        family: 'ZCOOL KuaiLe',
        source: 'url("https://cdn.jsdelivr.net/npm/fontsource-zcool-kuaile@5.3.0/files/zcool-kuaile-chinese-simplified-400-normal.woff2")',
        global: true,
        success() {
          console.log('[font] ZCOOL KuaiLe loaded');
        },
        fail(err) {
          console.warn('[font] ZCOOL KuaiLe load failed, fallback to system font:', err);
        }
      });
    } catch (e) {
      // 低版本基础库没有 loadFontFace，忽略
    }

    // 启动时从本地缓存恢复登录态
    this.refreshUser();

    // 云模式下用云端会话校验登录态（本地缓存可能已在其他设备退出）
    if (request.USE_CLOUD) {
      this.syncCloudSession();
    }
  },

  /**
   * 云模式：拉取云端当前用户，校正本地登录态
   */
  syncCloudSession() {
    return request.get('/user')
      .then((user) => {
        usersMock.setLogin(user);
        this.globalData.userInfo = user;
        return user;
      })
      .catch((err) => {
        // 仅在会话明确失效（401）时清除本地缓存；
        // 网络错误、云函数暂不可用等情况保留缓存，避免误将已登录用户踢出
        if (err && err.code === 401) {
          this.globalData.userInfo = null;
          wx.removeStorageSync('fb_current_user_v1');
        }
        return null;
      });
  },

  /**
   * 同步最新用户信息到全局。
   * 云模式读取本地登录快照（登录时已写入，onLaunch 会再与云端校正）；
   * Mock 模式读取本地 Mock 账号体系。
   */
  refreshUser() {
    this.globalData.userInfo = usersMock.me();
    return this.globalData.userInfo;
  },

  /**
   * 判断当前是否已登录
   */
  isLoggedIn() {
    return !!this.globalData.userInfo;
  },

  /**
   * 全局轻提示，避免页面重复书写 wx.showToast
   */
  toast(title, icon) {
    wx.showToast({
      title: title || '',
      icon: icon || 'none',
      duration: 1800
    });
  }
});
