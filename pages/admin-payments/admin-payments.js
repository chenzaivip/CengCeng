// pages/admin-payments/admin-payments.js —— 管理员支付管理
// 1) 支付订单列表（过滤 + 分页 + 手动退款）
// 2) 价格配置（次卡 / 月卡）
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const format = require('../../utils/format');

const PAY_STATUS_MAP = {
  unpaid: { label: '待支付', color: '#FF7A45' },
  paid: { label: '已支付', color: '#52C41A' },
  free: { label: '免费/月卡', color: '#8C8C8C' },
  refunded: { label: '已退款', color: '#FF4D4F' }
};

const KIND_MAP = {
  blind: '经典盲盒局',
  activity: '主题活动',
  monthcard: '月卡'
};

Page({
  data: {
    isAdmin: false,
    // 两个 tab：list / price
    tab: 'list',

    // 订单列表
    list: [],
    total: 0,
    page: 1,
    size: 20,
    loaded: false,
    loadingMore: false,
    hasMore: true,
    filters: {
      payStatus: '',   // '' / 'paid' / 'unpaid' / 'refunded'
      kind: ''         // '' / 'blind' / 'activity' / 'monthcard'
    },

    // 价格配置
    price: { blindPrice: 19, monthCardPrice: 29 },
    priceLoaded: false,
    priceSaving: false
  },

  onLoad() {
    if (!usersMock.currentAdmin()) {
      wx.showToast({ title: '无管理员权限', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 600);
      return;
    }
    this.setData({ isAdmin: true });
    this.loadList(true);
  },

  onShow() {
    if (this.data.isAdmin) {
      if (this.data.tab === 'price') this.loadPrice();
    }
  },

  onUnload() {},

  /* ---------- Tab 切换 ---------- */
  onTabTap(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ tab: tab });
    if (tab === 'price') this.loadPrice();
  },

  /* ---------- 订单列表 ---------- */
  loadList(reset) {
    if (!reset && this.data.loadingMore) return;
    if (reset) {
      this.setData({ page: 1, list: [], hasMore: true, loaded: false });
    }
    const page = this.data.page;
    this.setData({ loadingMore: true });

    const params = {
      page: page,
      size: this.data.size
    };
    if (this.data.filters.payStatus) params.payStatus = this.data.filters.payStatus;
    if (this.data.filters.kind) params.kind = this.data.filters.kind;

    request.get('/admin/payments', params).then((res) => {
      const formatted = (res.list || []).map((o) => {
        const ps = PAY_STATUS_MAP[o.payStatus] || { label: o.payStatus || '-', color: '#999' };
        return Object.assign({}, o, {
          kindText: KIND_MAP[o.kind] || o.kind || '-',
          payStatusText: ps.label,
          payStatusColor: ps.color,
          amountText: '¥' + (o.amount || 0),
          createdAtText: o.createdAt ? format.formatFull(o.createdAt) : '',
          payAtText: o.payAt ? format.formatFull(o.payAt) : '-',
          statusBadge: o.status || ''
        });
      });
      this.setData({
        list: reset ? formatted : this.data.list.concat(formatted),
        total: res.total || 0,
        page: page + 1,
        hasMore: formatted.length >= this.data.size,
        loaded: true,
        loadingMore: false
      });
    }).catch((err) => {
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
      this.setData({ loaded: true, loadingMore: false });
    });
  },

  onReachBottom() {
    if (this.data.tab !== 'list') return;
    if (this.data.hasMore && !this.data.loadingMore) {
      this.loadList(false);
    }
  },

  onPullDownRefresh() {
    if (this.data.tab === 'list') this.loadList(true);
    else if (this.data.tab === 'price') this.loadPrice();
    wx.stopPullDownRefresh();
  },

  /* ---------- 过滤器 ---------- */
  onFilterTap(e) {
    const key = e.currentTarget.dataset.key;    // payStatus / kind
    const value = e.currentTarget.dataset.value; // 点击当前值则置空
    const newVal = this.data.filters[key] === value ? '' : value;
    const filters = Object.assign({}, this.data.filters, {});
    filters[key] = newVal;
    this.setData({ filters: filters });
    this.loadList(true);
  },

  /* ---------- 订单详情 / 退款 ---------- */
  onRefund(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || item.payStatus !== 'paid') return;
    wx.showModal({
      title: '退款',
      content: '订单号：' + item.orderNo + '\n金额：¥' + item.amount + '\n\n确认全额退款？微信会在 1-3 个工作日原路退回。',
      confirmText: '确认退款',
      confirmColor: '#FF4D4F',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '退款中…', mask: true });
        request.post('/admin/orders/' + item.id + '/refund', {
          amount: item.amount,
          remark: '管理员手动退款'
        }).then((result) => {
          wx.hideLoading();
          if (result && result.alreadyRefunded) {
            wx.showToast({ title: '订单已退款', icon: 'none' });
          } else {
            wx.showToast({ title: '退款申请已提交', icon: 'success' });
          }
          this.loadList(true);
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '退款失败', icon: 'none' });
        });
      }
    });
  },

  onCopyOrderNo(e) {
    const no = e.currentTarget.dataset.no;
    wx.setClipboardData({
      data: no,
      success: () => wx.showToast({ title: '订单号已复制', icon: 'none' })
    });
  },

  /* ---------- 价格配置 ---------- */
  loadPrice() {
    this.setData({ priceLoaded: false });
    request.get('/admin/price').then((res) => {
      this.setData({
        price: {
          blindPrice: res.blindPrice != null ? res.blindPrice : 19,
          monthCardPrice: res.monthCardPrice != null ? res.monthCardPrice : 29
        },
        priceLoaded: true
      });
    }).catch((err) => {
      // 首次配置可能集合不存在，给个默认值
      this.setData({ priceLoaded: true });
    });
  },

  onBlindPriceInput(e) {
    this.setData({
      'price.blindPrice': e.detail.value.replace(/[^\d.]/g, '')
    });
  },

  onMonthCardPriceInput(e) {
    this.setData({
      'price.monthCardPrice': e.detail.value.replace(/[^\d.]/g, '')
    });
  },

  onSavePrice() {
    const blindPrice = Number(this.data.price.blindPrice);
    const monthCardPrice = Number(this.data.price.monthCardPrice);
    if (!blindPrice || blindPrice <= 0) {
      wx.showToast({ title: '请输入有效的次卡价格', icon: 'none' });
      return;
    }
    if (!monthCardPrice || monthCardPrice <= 0) {
      wx.showToast({ title: '请输入有效的月卡价格', icon: 'none' });
      return;
    }
    this.setData({ priceSaving: true });
    wx.showLoading({ title: '保存中…', mask: true });
    request.post('/admin/price', {
      blindPrice: blindPrice,
      monthCardPrice: monthCardPrice
    }).then((res) => {
      wx.hideLoading();
      this.setData({ priceSaving: false, price: { blindPrice: blindPrice, monthCardPrice: monthCardPrice } });
      wx.showToast({ title: '已保存', icon: 'success' });
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ priceSaving: false });
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    });
  }
});
