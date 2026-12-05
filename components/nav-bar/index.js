// components/nav-bar/index.js —— 全站统一自定义导航（与首页/消息页/我的页一致）
Component({
  properties: {
    // 居中标题
    title: { type: String, value: '' },
    // 是否展示左上角返回按钮（非 Tab 页默认展示）
    showBack: { type: Boolean, value: true },
    // 返回层数
    backDelta: { type: Number, value: 1 }
  },
  data: {
    statusBarHeight: 20,
    navBarHeight: 44
  },
  lifetimes: {
    attached() {
      // 计算状态栏高度与标题栏高度（与右上角胶囊按钮对齐）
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
    }
  },
  methods: {
    onBack() {
      const pages = getCurrentPages();
      if (pages.length > 1) {
        wx.navigateBack({
          delta: this.data.backDelta,
          fail: () => this.goHome()
        });
      } else {
        this.goHome();
      }
    },
    goHome() {
      wx.switchTab({
        url: '/pages/index/index',
        fail: () => wx.reLaunch({ url: '/pages/index/index' })
      });
    }
  }
});
