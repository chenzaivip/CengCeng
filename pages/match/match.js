// pages/match/match.js —— 智能匹配：同频搭子 + 志趣活动推荐
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const avatarUtil = require('../../utils/avatar');

Page({
  data: {
    buddies: [],
    activities: [],
    seed: 0,
    loading: true,
    refreshing: false
  },

  onLoad() {
    if (auth.isLoggedIn()) {
      this.loadRecommend();
    } else {
      this.setData({ loading: false });
    }
  },

  onShow() {
    // 登录后回到本页自动加载
    if (!this.data.loading && auth.isLoggedIn() && !this.data.buddies.length) {
      this.loadRecommend();
    }
  },

  onPullDownRefresh() {
    this.loadRecommend();
  },

  /* ---------------- 加载推荐 ---------------- */
  loadRecommend() {
    if (!auth.requireLogin('/pages/match/match')) {
      wx.stopPullDownRefresh();
      return;
    }
    this.setData({ loading: true, refreshing: true });
    request.get('/recommend', { seed: this.data.seed }).then((res) => {
      const buddies = (res.buddies || []).map((b) => ({
        ...b,
        avatar: avatarUtil.normalizeAvatar(b.avatar, '🐹')
      }));
      this.setData({
        buddies: buddies,
        activities: res.activities,
        loading: false,
        refreshing: false
      });
    }).catch((err) => {
      this.setData({ loading: false, refreshing: false });
      wx.showToast({ title: err.message || '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      wx.stopPullDownRefresh();
    });
  },

  // 换一批
  onChangeBatch() {
    if (this.data.refreshing) return;
    this.setData({ seed: this.data.seed + 1 });
    this.loadRecommend();
  },

  /* ---------------- 跳转 ---------------- */
  onCardTap(e) {
    // 安卓部分机型自定义组件事件 e.detail 偶发丢失，用节点 dataset 兜底，
    // 避免 id=undefined 跳进详情页触发「活动加载失败」
    const id = (e.detail && e.detail.id) || (e.currentTarget && e.currentTarget.dataset.id);
    if (!id) {
      wx.showToast({ title: '信息加载失败，请下拉刷新', icon: 'none' });
      return;
    }
    wx.navigateTo({
      url: '/pages/activity-detail/activity-detail?id=' + id
    });
  },

  onGoLogin() {
    wx.navigateTo({
      url: '/pages/login/login?redirect=' + encodeURIComponent('/pages/match/match')
    });
  }
});
