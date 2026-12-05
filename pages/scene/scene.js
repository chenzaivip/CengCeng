// pages/scene/scene.js —— 现场：进行中 / 即将开始的活动动态聚合
const request = require('../../utils/request');
const format = require('../../utils/format');
const auth = require('../../utils/auth');

Page({
  data: {
    ongoing: [],   // 进行中
    upcoming: [],  // 即将开始
    loaded: false,
    loading: false
  },

  onShow() {
    // 资料完善门禁：已登录但手机号/性别不完整时，强制跳转完善页
    if (!auth.requireCompleteProfile()) return;
    // 首次进入加载；后续通过下拉刷新更新
    if (!this.data.loaded) {
      this.loadScenes();
    }
  },

  onPullDownRefresh() {
    this.loadScenes();
  },

  // 统一装饰时间文案，供模板直接展示
  decorate(list) {
    return list.map((item) => Object.assign({}, item, {
      startTimeText: format.formatDateTime(item.startTime)
    }));
  },

  loadScenes() {
    if (this.data.loading) {
      wx.stopPullDownRefresh();
      return;
    }
    this.setData({ loading: true });

    request.get('/scenes').then((list) => {
      this.setData({
        ongoing: this.decorate(list.filter((item) => item.status === 'ongoing')),
        upcoming: this.decorate(list.filter((item) => item.status === 'upcoming')),
        loaded: true,
        loading: false
      });
    }).catch(() => {
      this.setData({ loading: false, loaded: true });
      wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      wx.stopPullDownRefresh();
    });
  },

  onRetry() {
    this.loadScenes();
  },

  // 点击现场动态可跳转到对应活动详情
  onTapFeed(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: '/pages/activity-detail/activity-detail?id=' + id
    });
  }
});
