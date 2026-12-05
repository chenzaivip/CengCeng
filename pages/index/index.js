// pages/index/index.js —— 首页：标题插画 / Banner / 两大核心入口 / 价格权益横幅
const auth = require('../../utils/auth');
const request = require('../../utils/request');
const pay = require('../../utils/pay');
const app = getApp();
const shareConfig = require('../../utils/share-config');
const imageCdn = require('../../utils/image-cdn');

const PRIVACY_ACCEPTED_KEY = 'fb_privacy_accepted_v1';

Page({
  data: {
    banners: [],
    heroImgOk: true,   // 本地聚餐插画是否可用；加载失败自动回退到 CSS 场景
    isLogin: false,
    portrait: null,    // 用户自画像人设（有 banner 或无人设时为 null）
    showPrivacyModal: false,
    // 自定义导航：状态栏高度 + 标题栏高度（与右上角胶囊按钮对齐）
    statusBarHeight: 20,
    navBarHeight: 44,

    // 付费配置（从 /pay-config 拉）
    payMode: 'on',
    showPriceBar: true,      // payMode !== 'off' 时显示底部通栏
    priceBarTitle: '经典局/主题局，免费体验',
    priceBarSubtitle: '免费体验仅限一次，次卡19元，月卡29元不限次',
    priceBarCta: '立即开通',
    memberModalTitle: '开通 VIP月卡',
    memberModalContent: '¥29 / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？'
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

  // 本地插画加载失败（如未放入素材）时回退到 CSS 聚餐场景
  onHeroImgError() {
    if (this.data.heroImgOk) {
      this.setData({ heroImgOk: false });
    }
  },

  onShow() {
    // 资料完善门禁：已登录但手机号/性别不完整时，强制跳转完善页
    if (!auth.requireCompleteProfile()) return;
    // 社交心愿门禁：首次登录后强制填写，未填写退出再进入仍会拦截
    if (!auth.requireSocialWish()) return;
    this.setData({ isLogin: auth.isLoggedIn() });
    this.loadBanners();
    this.loadPortrait();
    this.loadShareConfig();
    this.loadPayConfig();

    // 首次进入小程序：弹出个人信息及隐私保护政策（只弹一次，用户未确认则每次进入首页都弹）
    this.checkPrivacyConsent();
  },

  // 拉付费配置（轻量接口，失败不影响主流程）
  loadPayConfig() {
    request.get('/pay-config').then((cfg) => {
      if (!cfg) return;
      const mode = cfg.payMode || 'on';
      this.setData({
        payMode: mode,
        showPriceBar: mode !== 'off',
        priceBarTitle: cfg.priceBarTitle != null ? cfg.priceBarTitle : this.data.priceBarTitle,
        priceBarSubtitle: this._tpl(cfg.priceBarSubtitle, cfg),
        priceBarCta: cfg.priceBarCta != null ? cfg.priceBarCta : this.data.priceBarCta,
        memberModalTitle: cfg.memberModalTitle != null ? cfg.memberModalTitle : this.data.memberModalTitle,
        memberModalContent: this._tpl(cfg.memberModalContent, cfg)
      });
    }).catch(() => { /* 忽略，用默认值 */ });
  },

  // 简单占位符替换：{{blindPrice}} {{monthCardPrice}}
  _tpl(str, cfg) {
    if (!str) return '';
    return String(str).replace(/\{\{blindPrice\}\}/g, cfg.blindPrice != null ? cfg.blindPrice : '')
                       .replace(/\{\{monthCardPrice\}\}/g, cfg.monthCardPrice != null ? cfg.monthCardPrice : '');
  },

  /* ---------------- 隐私政策弹窗 ---------------- */
  checkPrivacyConsent() {
    const accepted = wx.getStorageSync(PRIVACY_ACCEPTED_KEY);
    if (!accepted) {
      // 等首页渲染完再弹，避免白屏瞬间
      setTimeout(() => {
        this.setData({ showPrivacyModal: true });
      }, 200);
    }
  },

  openPrivacyDoc(e) {
    const url = e.currentTarget.dataset.url;
    if (this.data.showPrivacyModal) {
      this.setData({ showPrivacyModal: false });
    }
    wx.navigateTo({ url: url });
  },

  privacyDecline() {
    // 再看看：不写入 storage，下次进首页还会弹；先关掉让用户先看看
    this.setData({ showPrivacyModal: false });
    wx.showToast({ title: '可随时在我的页查看协议', icon: 'none', duration: 1500 });
  },

  privacyAccept() {
    const now = Date.now();
    wx.setStorageSync(PRIVACY_ACCEPTED_KEY, { acceptedAt: now });
    this.setData({ showPrivacyModal: false });
  },

  // 阻止弹窗期间背景滚动
  onMaskTouch() {},

  // 预加载分享卡片配置（onShareAppMessage/onShareTimeline 需同步返回）
  loadShareConfig() {
    shareConfig.get('index').then((cfg) => {
      this.setData({
        shareTitle: cfg.title,
        shareImage: cfg.imageUrl
      });
    });
  },

  // 转发给朋友（首页）
  onShareAppMessage() {
    return {
      title: this.data.shareTitle || shareConfig.DEFAULT_TITLE,
      path: '/pages/index/index',
      imageUrl: this.data.shareImage || shareConfig.DEFAULT_IMAGE
    };
  },
  // 分享到朋友圈（首页）
  onShareTimeline() {
    return {
      title: this.data.shareTitle || shareConfig.DEFAULT_TITLE,
      imageUrl: this.data.shareImage || shareConfig.DEFAULT_IMAGE
    };
  },

  // 加载用户自画像人设（绕过 imageCdn 注入，直接拼绝对路径，跨包动态引用）
  loadPortrait() {
    const user = auth.getCurrentUser();
    console.log('[index.loadPortrait] user=', !!user, 'portraitResult=', user && user.portraitResult, 'key=', user && user.portraitResult && user.portraitResult.key, 'name=', user && user.portraitResult && user.portraitResult.name);
    if (user && user.portraitResult && user.portraitResult.key && user.portraitResult.name) {
      const key = user.portraitResult.key;
      // Android 真机对主包跨包读取分包资源偶发失败：优先读主包 assets/portrait/ 副本（缩后高清）
      // iOS / 开发者工具上两种路径都能读，分包路径优先但主包也放一份兜底
      const imgUrl = '/assets/portrait/' + key + '.png';
      console.log('[index.loadPortrait] set portrait.imgUrl=', imgUrl);
      this.setData({
        portrait: Object.assign({}, user.portraitResult, { imgUrl })
      });
    } else {
      this.setData({ portrait: null });
    }
  },

  loadBanners() {
    request.get('/banners').then((list) => {
      this.setData({ banners: list || [] });
    }).catch(() => {
      this.setData({ banners: [] });
    });
  },

  goLogin() {
    wx.navigateTo({ url: '/pages/login/login' });
  },

  goBlind() {
    wx.navigateTo({ url: '/pages/blindbox/blindbox' });
  },

  goZone() {
    wx.navigateTo({ url: '/pages/zone/zone' });
  },

  /* ---------------- 价格横幅点击：引导开通 VIP月卡 ---------------- */
  onTapPrice() {
    if (!auth.requireLogin('/pages/index/index')) return;
    wx.showModal({
      title: this.data.memberModalTitle || '开通 VIP月卡',
      content: this.data.memberModalContent || '¥29 / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？',
      confirmText: this.data.priceBarCta || '立即开通',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '开通中…', mask: true });
        request.post('/month-card/buy').then(async (result) => {
          if (result && result.orderId) {
            wx.hideLoading();
            try {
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
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '开通失败', icon: 'none' });
        });
      }
    });
  },

  goPortrait() {
    wx.navigateTo({ url: '/subportrait/pages/portrait-result/portrait-result' });
  },

  // 未完成自画像问卷：跳转问卷页
  goPortraitQuiz() {
    wx.navigateTo({ url: '/subportrait/pages/portrait/portrait' });
  },

  onBannerTap(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || item.linkType !== 'page') return;
    // 兼容旧数据 linkUrl 字段与新字段 linkPath
    const path = item.linkPath || item.linkUrl;
    if (!path) return;
    // tabBar 页面用 switchTab，其余用 navigateTo
    const tabPages = ['/pages/index/index', '/pages/message/message', '/pages/mine/mine'];
    if (tabPages.indexOf(path) > -1) {
      wx.switchTab({ url: path });
    } else {
      wx.navigateTo({ url: path, fail: () => {
        wx.showToast({ title: '页面路径无效', icon: 'none' });
      }});
    }
  }
});
