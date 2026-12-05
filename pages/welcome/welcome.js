// pages/welcome/welcome.js —— 启动加载页（欢迎页）
// 霓虹饭盒玻璃卡风格展示，定时自动进入首页，轻触可立即跳过

const HOME_URL = '/pages/index/index';

Page({
  data: {
    entering: false
  },

  onLoad() {
    // 展示 2.4s 后自动进入首页
    this.enterTimer = setTimeout(() => {
      this.enterHome();
    }, 2400);
  },

  enterHome() {
    if (this.data.entering) return;
    this.setData({ entering: true });
    setTimeout(() => {
      wx.reLaunch({ url: HOME_URL });
    }, 300);
  },

  // 轻触画面立即进入
  onTapSkip() {
    if (this.data.entering) return;
    clearTimeout(this.enterTimer);
    this.enterHome();
  },

  onUnload() {
    clearTimeout(this.enterTimer);
  }
});
