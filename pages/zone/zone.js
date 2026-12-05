// pages/zone/zone.js —— 同频志趣专区（月卡专属活动）
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const format = require('../../utils/format');
const shareConfig = require('../../utils/share-config');
const pay = require('../../utils/pay');

Page({
  data: {
    categories: ['全部'],
    activeCategory: '全部',
    allList: [],
    showList: [],
    loading: true,
    hasMonthCard: false,
    cardExpireText: ''
  },

  onLoad() {
    this.refreshCardStatus();
    this.loadZone();
  },

  onShow() {
    // 开通月卡 / 报名 / 取消报名返回后刷新：人数进度（含管理员设置的虚拟人数）
    // 需随用户报名与取消同步增减，不能只使用内存中的旧列表
    this.refreshCardStatus();
    if (this._loaded) this.loadZone();
    // 预加载分享卡片配置
    this.loadShareConfig();
  },

  loadZone() {
    this.setData({ loading: true });
    request.get('/activities', { vip: 'true', page: 1, size: 50 }).then((res) => {
      const categories = ['全部'];
      res.list.forEach((item) => {
        if (item.category && categories.indexOf(item.category) === -1) {
          categories.push(item.category);
        }
      });
      this._loaded = true;
      this.setData({
        allList: res.list,
        categories: categories,
        loading: false
      });
      this.filterList();
    }).catch(() => {
      this.setData({ loading: false });
      wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      wx.stopPullDownRefresh();
    });
  },

  onPullDownRefresh() {
    this.loadZone();
  },

  /* ---------------- 分类切换 ---------------- */
  onSelectCategory(e) {
    const category = e.currentTarget.dataset.category;
    if (category === this.data.activeCategory) return;
    this.setData({ activeCategory: category });
    this.filterList();
  },

  filterList() {
    const list = this.data.activeCategory === '全部'
      ? this.data.allList
      : this.data.allList.filter((item) => item.category === this.data.activeCategory);
    this.setData({ showList: list });
  },

  /* ---------------- 月卡状态 ---------------- */
  refreshCardStatus() {
    const user = auth.getCurrentUser();
    if (!user) {
      this.setData({ hasMonthCard: false, cardExpireText: '' });
      return;
    }
    const isVip = !!user.vipPermanent || (user.monthCardExpireAt || 0) > Date.now();
    const text = user.vipPermanent ? '永久会员' : (isVip ? format.formatDateTime(user.monthCardExpireAt) + ' 到期' : '');
    this.setData({
      hasMonthCard: isVip,
      cardExpireText: text
    });
  },

  // 开通月卡
  onBuyCard() {
    if (!auth.requireLogin('/pages/zone/zone')) return;
    wx.showModal({
      title: '开通 VIP月卡',
      content: '¥29 / 30 天，期内经典盲盒局不限次、主题盲盒局随心报',
      confirmText: '立即开通',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '开通中…', mask: true });
        request.post('/month-card/buy').then(async (result) => {
          if (result && result.payment && result.orderId) {
            wx.hideLoading();
            try {
              await pay.payMonthCard(result.payment, result.orderId);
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
          this.setData({ hasMonthCard: true });
          wx.showToast({ title: '开通成功', icon: 'success' });
          // 月卡生效后重新加载当前页的活动列表（月卡专属活动会显示出来）
          setTimeout(() => this.loadList(), 300);
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '开通失败', icon: 'none' });
        });
      }
    });
  },

  /* ---------------- 活动详情 ---------------- */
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

  loadShareConfig() {
    shareConfig.get('zone').then((cfg) => {
      this.setData({
        shareTitle: cfg.title,
        shareImage: cfg.imageUrl
      });
    });
  },
  // 转发给朋友（同频限定局列表）
  onShareAppMessage() {
    return {
      title: this.data.shareTitle || shareConfig.DEFAULT_TITLE,
      path: '/pages/zone/zone',
      imageUrl: this.data.shareImage || shareConfig.DEFAULT_IMAGE
    };
  },
  // 分享到朋友圈（同频限定局列表）
  onShareTimeline() {
    return {
      title: this.data.shareTitle || shareConfig.DEFAULT_TITLE,
      imageUrl: this.data.shareImage || shareConfig.DEFAULT_IMAGE
    };
  }
});
