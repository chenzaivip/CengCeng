// pages/admin-pay/admin-pay.js —— 管理员付费管理
// 4 个 tab: switch (开关三态) / price (价格) / copy (文案) / orders (支付订单，从 admin-payments 迁来)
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

const PAY_MODE_META = {
  on:        { label: '开启付费',     desc: '正常收费，用户需真实支付',          color: '#52C41A', icon: '💰' },
  free_hint: { label: '关闭付费+保留文案', desc: '点击付费按钮时直接放行成功，UI 仍显示价格', color: '#FAAD14', icon: '🪪' },
  off:       { label: '关闭付费+隐藏入口', desc: '隐藏首页会员卡、我的页会员入口等所有付费相关 UI', color: '#8C8C8C', icon: '🙈' }
};

Page({
  data: {
    isAdmin: false,
    tab: 'switch',  // switch / price / copy / orders

    // 配置数据
    cfg: {
      payMode: 'on',
      blindPrice: 19,
      monthCardPrice: 29,
      priceBarTitle: '经典局/主题局，免费体验',
      priceBarSubtitle: '免费体验仅限一次，次卡19元，月卡29元不限次',
      priceBarCta: '立即开通',
      memberModalTitle: '开通 VIP月卡',
      memberModalContent: '¥29 / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？',
      blindboxTipText: '首次参与免费 · 之后单次 ¥{{blindPrice}} · 月卡 ¥{{monthCardPrice}} 不限次'
    },
    cfgLoaded: false,
    saving: false,

    // 订单列表（从 admin-payments 原封不动迁来）
    list: [],
    total: 0,
    page: 1,
    size: 20,
    loaded: false,
    loadingMore: false,
    hasMore: true,
    filters: { payStatus: '', kind: '' }
  },

  onLoad() {
    if (!usersMock.currentAdmin()) {
      wx.showToast({ title: '无管理员权限', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 600);
      return;
    }
    this.setData({ isAdmin: true });
    this.loadCfg();
  },

  onShow() {
    if (!this.data.isAdmin) return;
    if (this.data.tab === 'orders' && !this.data.loaded) {
      this.loadList(true);
    }
  },

  onPullDownRefresh() {
    if (this.data.tab === 'orders') this.loadList(true);
    else this.loadCfg();
    wx.stopPullDownRefresh();
  },

  /* ---------- Tab ---------- */
  onTabTap(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ tab });
    if (tab === 'orders' && !this.data.loaded) this.loadList(true);
    if (tab !== 'orders') this.loadCfg();
  },

  /* ---------- 通用：加载配置 ---------- */
  loadCfg() {
    this.setData({ cfgLoaded: false });
    request.get('/admin/price').then((res) => {
      this.setData({
        cfg: Object.assign({}, this.data.cfg, res || {}),
        cfgLoaded: true
      });
    }).catch(() => {
      this.setData({ cfgLoaded: true });
    });
  },

  /* ---------- Tab 1: 开关 ---------- */
  onPayModeTap(e) {
    const mode = e.currentTarget.dataset.mode;
    if (mode === this.data.cfg.payMode) return;
    const meta = PAY_MODE_META[mode];
    wx.showModal({
      title: '切换付费状态',
      content: `当前: ${PAY_MODE_META[this.data.cfg.payMode].label}\n→ ${meta.label}\n\n${meta.desc}`,
      confirmText: '确认切换',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        this.setData({ saving: true });
        request.post('/admin/price', { payMode: mode }).then((cfg) => {
          this.setData({
            saving: false,
            cfg: Object.assign({}, this.data.cfg, cfg || { payMode: mode })
          });
          wx.showToast({ title: '已更新', icon: 'success' });
        }).catch((err) => {
          this.setData({ saving: false });
          wx.showToast({ title: err.message || '更新失败', icon: 'none' });
        });
      }
    });
  },

  /* ---------- Tab 2: 价格 ---------- */
  onBlindPriceInput(e) {
    this.setData({ 'cfg.blindPrice': e.detail.value.replace(/[^\d.]/g, '') });
  },
  onMonthCardPriceInput(e) {
    this.setData({ 'cfg.monthCardPrice': e.detail.value.replace(/[^\d.]/g, '') });
  },
  onSavePrice() {
    const blindPrice = Number(this.data.cfg.blindPrice);
    const monthCardPrice = Number(this.data.cfg.monthCardPrice);
    if (!blindPrice || blindPrice <= 0) return wx.showToast({ title: '次卡价格无效', icon: 'none' });
    if (!monthCardPrice || monthCardPrice <= 0) return wx.showToast({ title: '月卡价格无效', icon: 'none' });
    this.setData({ saving: true });
    wx.showLoading({ title: '保存中…', mask: true });
    request.post('/admin/price', { blindPrice, monthCardPrice }).then((cfg) => {
      wx.hideLoading();
      this.setData({ saving: false, cfg: Object.assign({}, this.data.cfg, cfg || { blindPrice, monthCardPrice }) });
      wx.showToast({ title: '已保存', icon: 'success' });
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    });
  },

  /* ---------- Tab 3: 首页通栏文案 + 弹窗文案 + 盲盒页 Tip ---------- */
  onPriceBarTitleInput(e) { this.setData({ 'cfg.priceBarTitle': e.detail.value }); },
  onPriceBarSubInput(e) { this.setData({ 'cfg.priceBarSubtitle': e.detail.value }); },
  onPriceBarCtaInput(e) { this.setData({ 'cfg.priceBarCta': e.detail.value }); },
  onModalTitleInput(e) { this.setData({ 'cfg.memberModalTitle': e.detail.value }); },
  onModalContentInput(e) { this.setData({ 'cfg.memberModalContent': e.detail.value }); },
  onBlindboxTipInput(e) { this.setData({ 'cfg.blindboxTipText': e.detail.value }); },
  onSaveCopy() {
    const { priceBarTitle, priceBarSubtitle, priceBarCta, memberModalTitle, memberModalContent, blindboxTipText } = this.data.cfg;
    if (!priceBarTitle) return wx.showToast({ title: '通栏标题不能为空', icon: 'none' });
    if (!priceBarSubtitle) return wx.showToast({ title: '通栏副标题不能为空', icon: 'none' });
    if (!priceBarCta) return wx.showToast({ title: '按钮文案不能为空', icon: 'none' });
    if (!memberModalTitle) return wx.showToast({ title: '弹窗标题不能为空', icon: 'none' });
    if (!memberModalContent) return wx.showToast({ title: '弹窗内容不能为空', icon: 'none' });
    this.setData({ saving: true });
    wx.showLoading({ title: '保存中…', mask: true });
    request.post('/admin/price', {
      priceBarTitle, priceBarSubtitle, priceBarCta,
      memberModalTitle, memberModalContent, blindboxTipText
    }).then((cfg) => {
      wx.hideLoading();
      this.setData({ saving: false, cfg: Object.assign({}, this.data.cfg, cfg || {
        priceBarTitle, priceBarSubtitle, priceBarCta,
        memberModalTitle, memberModalContent, blindboxTipText
      }) });
      wx.showToast({ title: '已保存', icon: 'success' });
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    });
  },

  /* ---------- Tab 4: 支付订单（原 admin-payments 完整功能） ---------- */
  loadList(reset) {
    if (!reset && this.data.loadingMore) return;
    if (reset) this.setData({ page: 1, list: [], hasMore: true, loaded: false });
    const page = this.data.page;
    this.setData({ loadingMore: true });

    const params = { page, size: this.data.size };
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
          payAtText: o.payAt ? format.formatFull(o.payAt) : '-'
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
    if (this.data.tab !== 'orders') return;
    if (this.data.hasMore && !this.data.loadingMore) this.loadList(false);
  },

  onFilterTap(e) {
    const key = e.currentTarget.dataset.key;
    const value = e.currentTarget.dataset.value;
    const newVal = this.data.filters[key] === value ? '' : value;
    const filters = Object.assign({}, this.data.filters, {});
    filters[key] = newVal;
    this.setData({ filters });
    this.loadList(true);
  },

  onRefund(e) {
    const item = e.currentTarget.dataset.item;
    if (!item || item.payStatus !== 'paid') return;
    wx.showModal({
      title: '退款',
      content: '订单号：' + item.orderNo + '\n金额：¥' + item.amount + '\n\n确认全额退款？',
      confirmText: '确认退款',
      confirmColor: '#FF4D4F',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '退款中…', mask: true });
        request.post('/admin/orders/' + item.id + '/refund', {
          amount: item.amount, remark: '管理员手动退款'
        }).then(() => {
          wx.hideLoading();
          wx.showToast({ title: '退款申请已提交', icon: 'success' });
          this.loadList(true);
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '退款失败', icon: 'none' });
        });
      }
    });
  },

  onCopyOrderNo(e) {
    wx.setClipboardData({
      data: e.currentTarget.dataset.no,
      success: () => wx.showToast({ title: '已复制', icon: 'none' })
    });
  }
});
