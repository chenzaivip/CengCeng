// pages/portrait-result/portrait-result.js —— 一句话自画像展示页
// 由自画像问卷选择题答案确定性生成；支持从底部按钮重新填写问卷。
const auth = require('../../../utils/auth');
const imageCdn = require('../../../utils/image-cdn');

Page({
  data: {
    loaded: false,
    hasResult: false,
    result: null,
    fromSubmit: false,  // 首次完成问卷跳转而来：显示「知道了 + 重新填写」双按钮
    redirect: ''        // 提交来源页携带的回跳路径（如报名流程）
  },

  onLoad(options) {
    const fromSubmit = !!(options && options.from === 'submit');
    const redirect = (options && options.redirect) || '';
    this.setData({ fromSubmit: fromSubmit, redirect: redirect });
    this.refresh();
  },

  onShow() {
    // 重新填写问卷返回后刷新最新结果
    this.refresh();
  },

  refresh() {
    const user = auth.getCurrentUser();
    let result = user && user.portraitResult ? user.portraitResult : null;
    // 确保 imageCdn 注入 data（本页面是分包页面，可能不继承 app.js 的全局 patch）
    if (!this.data.imageCdn) {
      this.setData({ imageCdn: imageCdn });
    }
    if (result) {
      // 三级 fallback（和首页 loadPortrait 逻辑对齐）：
      //   1. 云存储 CDN cloud://
      //   2. subportrait 分包高清原图（512×512）
      //   3. 主包 portrait-mini 缩图（兜底）
      const key = result.key;
      const p = (imageCdn.portrait && imageCdn.portrait[key]) || {};
      const imgUrl = p.cloud
        || ('/subportrait/assets/portrait/' + key + '.png');
      result = Object.assign({}, result, { imgUrl });
    }
    this.setData({
      loaded: true,
      hasResult: !!result,
      result: result
    });
  },

  // 重新填写问卷（提交后回到本页，onShow 自动刷新）
  onRefill() {
    wx.navigateTo({ url: '/subportrait/pages/portrait/portrait' });
  },

  // 「知道了」：返回来源页继续流程（如报名），无来源页则回首页
  onGotIt() {
    const pages = getCurrentPages();
    if (pages.length > 1) {
      wx.navigateBack({
        delta: 1,
        fail: () => this.fallbackHome()
      });
      return;
    }
    const url = this.data.redirect;
    if (url) {
      wx.redirectTo({
        url: url,
        fail: () => { wx.reLaunch({ url: url }); }
      });
      return;
    }
    this.fallbackHome();
  },

  fallbackHome() {
    wx.switchTab({
      url: '/pages/index/index',
      fail: () => { wx.reLaunch({ url: '/pages/index/index' }); }
    });
  },

  // 无结果时去完成问卷
  goPortrait() {
    wx.navigateTo({ url: '/subportrait/pages/portrait/portrait' });
  }
});
