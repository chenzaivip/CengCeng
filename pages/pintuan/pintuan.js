// pages/pintuan/pintuan.js —— 拼团板块（管理员可开关；config 来自云函数 GET /pintuan）
const request = require('../../utils/request');
const cloudConfig = require('../../utils/cloud-config');
const USE_CLOUD = !!cloudConfig.USE_CLOUD;

// 跨 tabBar 页面共享的拼团开关缓存，避免每次切换都调云函数
let cachedConfig = null;
let lastFetchTime = 0;
const TTL = 30 * 1000; // 30 秒

function getCached() {
  const now = Date.now();
  if (cachedConfig && (now - lastFetchTime) < TTL) return cachedConfig;
  return null;
}
function setCached(cfg) {
  cachedConfig = cfg;
  lastFetchTime = Date.now();
}
function invalidateCached() {
  cachedConfig = null;
  lastFetchTime = 0;
}

Page({
  data: {
    loading: true,
    enabled: true,
    banners: [],           // [{ image, linkType, linkAppId, linkPath }]
    bannerCurrent: 0,
    icons: [],
    buttons: []
  },

  onLoad() {
    this.load();
  },

  onShow() {
    // 管理员关闭拼团板块时，拦截进入 → 弹提示 + 回首页
    this.checkEnabled();
  },

  checkEnabled() {
    request.get('/pintuan').then((cfg) => {
      if (cfg.enabled === false) {
        wx.showToast({ title: '拼团板块暂未开放', icon: 'none' });
        setTimeout(() => wx.switchTab({ url: '/pages/index/index' }), 600);
        return;
      }
      this.applyConfig(cfg);
    }).catch(() => {
      // 接口失败时 optimistic 视为开启
    });
  },

  onPullDownRefresh() {
    invalidateCached();
    this.load(true);
  },

  load(isPull) {
    const hit = getCached();
    if (hit) {
      this.applyConfig(hit);
      if (isPull) wx.stopPullDownRefresh();
      return;
    }
    this.setData({ loading: true });
    request.get('/pintuan').then((cfg) => {
      setCached(cfg);
      this.applyConfig(cfg);
    }).catch(() => {
      // 接口失败：仍按"启用但空配置"展示，保证入口不丢
      this.applyConfig({ enabled: true, icons: [], buttons: [] });
    }).then(() => {
      this.setData({ loading: false });
      if (isPull) wx.stopPullDownRefresh();
    });
  },

  applyConfig(cfg) {
    // 兼容旧字段 bannerImages / bannerImage → banners
    let banners = [];
    if (Array.isArray(cfg.banners)) banners = cfg.banners.filter(Boolean);
    else if (Array.isArray(cfg.bannerImages)) {
      const linkType = cfg.bannerLinkType || 'none';
      const linkAppId = cfg.bannerLinkAppId || '';
      const linkPath = cfg.bannerLinkPath || '';
      banners = cfg.bannerImages.filter(Boolean).map((img) => ({
        image: img, linkType, linkAppId, linkPath
      }));
    } else if (cfg.bannerImage && String(cfg.bannerImage).trim()) {
      const linkType = cfg.bannerLinkType || 'none';
      banners = [{
        image: String(cfg.bannerImage).trim(),
        linkType,
        linkAppId: linkType === 'miniProgram' ? (cfg.bannerLinkAppId || '') : '',
        linkPath: (linkType === 'miniProgram' || linkType === 'page') ? (cfg.bannerLinkPath || '') : ''
      }];
    }
    this.setData({
      enabled: cfg.enabled !== false,
      banners: banners,
      bannerCurrent: 0,
      icons: (cfg.icons || []).filter((i) => i && i.enabled !== false),
      buttons: (cfg.buttons || []).filter((i) => i && i.enabled !== false)
    });
  },

  onSwiperChange(e) {
    this.setData({ bannerCurrent: e.detail.current });
  },

  /* ---------- banner 点击：取当前 swiper 项独立跳转 ---------- */
  onBannerTap() {
    const cur = this.data.bannerCurrent;
    const item = this.data.banners && this.data.banners[cur];
    if (item) this.handleJump(item);
  },
  onIconTap(e) {
    const idx = e.currentTarget.dataset.index;
    const it = this.data.icons[idx];
    if (it) this.handleJump(it);
  },
  onButtonTap(e) {
    const idx = e.currentTarget.dataset.index;
    const it = this.data.buttons[idx];
    if (it) this.handleJump(it);
  },

  /**
   * 三种跳转方式：
   *  - page        → 站内 wx.navigateTo
   *  - miniProgram → 跨小程序 wx.navigateToMiniProgram（需 appId + path，微信后台要配白名单）
   *  - shortLink   → wx.openEmbeddedMiniProgram 直接打开短链（如 "#小程序://xxx/AbCd123"，不需 appId/path）
   */
  handleJump(item) {
    if (!item) return;
    const type = item.linkType;
    if (!type || type === 'none') return;

    if (type === 'page') {
      const path = item.linkPath;
      if (!path) return;
      wx.navigateTo({ url: path, fail: () => wx.switchTab({ url: path }) });
      return;
    }

    if (type === 'miniProgram') {
      const appId = item.linkAppId;
      const path = item.linkPath || '';
      if (!appId) {
        wx.showToast({ title: '未配置小程序 AppId', icon: 'none' });
        return;
      }
      wx.navigateToMiniProgram({
        appId: appId,
        path: path,
        fail: (err) => {
          const msg = (err && err.errMsg) || '';
          if (msg.indexOf('cancel') !== -1) return;
          if (msg.indexOf('no permission') !== -1) {
            wx.showToast({ title: '需在本小程序后台添加跳转白名单', icon: 'none', duration: 2500 });
          } else {
            wx.showToast({ title: '跳转失败', icon: 'none' });
          }
        }
      });
      return;
    }

    if (type === 'shortLink') {
      const shortLink = item.linkShortLink;
      if (!shortLink) {
        wx.showToast({ title: '未配置小程序链接', icon: 'none' });
        return;
      }
      wx.openEmbeddedMiniProgram({
        shortLink: shortLink,
        verify: 'binding',
        fail: (err) => {
          const msg = (err && err.errMsg) || '';
          if (msg.indexOf('cancel') !== -1) return;
          wx.showToast({ title: '短链打开失败', icon: 'none' });
        }
      });
      return;
    }
  }
});

module.exports = { invalidateCached };
