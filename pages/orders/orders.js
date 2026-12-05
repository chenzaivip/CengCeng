// pages/orders/orders.js —— 我的订单列表
const request = require('../../utils/request');
const auth = require('../../utils/auth');

const GROUPS = [
  { value: 'all', label: '全部' },
  { value: 'matching', label: '报名中' },
  { value: 'grouped', label: '已成团' },
  { value: 'finished', label: '已结束' }
];

// 各分组无订单时的母版形象与文案（同一分组形象固定一致）
const EMPTY_MAP = {
  all: {
    image: '/assets/brand/scene-no-order.png',
    title: '暂无订单',
    desc: '去首页开个盲盒或挑个活动吧～'
  },
  matching: {
    image: '/assets/brand/scene-no-order.png',
    title: '暂无报名中的订单',
    desc: '报名后可在这里查看报名进度～'
  },
  grouped: {
    image: '/assets/brand/scene-team-success.png',
    title: '还没有已成团的订单',
    desc: '开个盲盒，遇见合拍的饭搭子～'
  },
  finished: {
    image: '/assets/brand/scene-no-order.png',
    title: '暂无已结束的订单',
    desc: ''
  }
};

Page({
  data: {
    groups: GROUPS,
    activeGroup: 'all',
    list: [],
    loading: true,
    isLoggedIn: false,
    emptyInfo: EMPTY_MAP.all
  },

  onLoad() {
    if (auth.isLoggedIn()) {
      this.loadOrders();
    } else {
      this.setData({ loading: false });
    }
  },

  onShow() {
    if (auth.isLoggedIn()) {
      this.loadOrders();
    }
  },

  onPullDownRefresh() {
    this.loadOrders();
  },

  onSelectGroup(e) {
    const value = e.currentTarget.dataset.value;
    if (value === this.data.activeGroup) return;
    this.setData({ activeGroup: value, emptyInfo: EMPTY_MAP[value] || EMPTY_MAP.all });
    this.loadOrders();
  },

  loadOrders() {
    if (!auth.requireLogin('/pages/orders/orders')) {
      this.setData({ isLoggedIn: false });
      wx.stopPullDownRefresh();
      return;
    }
    this.setData({ isLoggedIn: true });
    this.setData({ loading: true });
    request.get('/orders', { group: this.data.activeGroup }).then((res) => {
      this.setData({ list: res.list, loading: false });
    }).catch((err) => {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      wx.stopPullDownRefresh();
    });
  },

  onTapOrder(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: '/pages/order-detail/order-detail?id=' + id
    });
  },

  onGoLogin() {
    wx.navigateTo({
      url: '/pages/login/login?redirect=' + encodeURIComponent('/pages/orders/orders')
    });
  }
});
