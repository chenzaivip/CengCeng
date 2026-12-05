// pages/admin-vip-cards/admin-vip-cards.js —— 管理员会员卡卡密管理
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const format = require('../../utils/format');

const VIP_TYPES = [
  { key: 'day', label: '日卡', days: 1 },
  { key: 'month', label: '月卡', days: 30 },
  { key: 'year', label: '年卡', days: 365 },
  { key: 'permanent', label: '永久卡', days: -1 }
];

Page({
  data: {
    isAdmin: false,
    vipTypes: VIP_TYPES,
    vipType: 'month',
    count: '5',
    customDays: '',
    generating: false,
    list: [],
    loaded: false
  },

  onLoad() {
    if (!usersMock.currentAdmin()) {
      wx.showToast({ title: '无管理员权限', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 600);
      return;
    }
    this.setData({ isAdmin: true });
    this.loadList();
  },

  onShow() {
    if (this.data.isAdmin) this.loadList();
  },

  loadList() {
    this.setData({ loaded: false });
    request.get('/admin/vip-cards').then((res) => {
      const list = (res.list || []).map((c) => Object.assign({}, c, {
        typeText: (VIP_TYPES.find((t) => t.key === c.type) || {}).label || c.type,
        daysText: c.type === 'permanent' ? '永久' : c.days + '天',
        createdAtText: format.formatFull(c.createdAt),
        usedAtText: c.usedAt ? format.formatFull(c.usedAt) : '',
        statusText: c.status === 'used' ? '已使用' : '未使用'
      }));
      this.setData({ list: list, loaded: true });
    }).catch((err) => {
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
      this.setData({ loaded: true });
    });
  },

  onVipTypeTap(e) {
    this.setData({ vipType: e.currentTarget.dataset.key });
  },
  onCountInput(e) {
    this.setData({ count: e.detail.value.replace(/[^\d]/g, '') });
  },
  onDaysInput(e) {
    this.setData({ customDays: e.detail.value.replace(/[^\d]/g, '') });
  },

  onGenerate() {
    if (this.data.generating) return;
    const count = parseInt(this.data.count, 10);
    if (!count || count < 1) {
      wx.showToast({ title: '请输入数量', icon: 'none' });
      return;
    }
    const type = this.data.vipType;
    const days = this.data.customDays ? parseInt(this.data.customDays, 10) : undefined;
    const typeLabel = (VIP_TYPES.find((t) => t.key === type) || {}).label;

    this.setData({ generating: true });
    wx.showLoading({ title: '生成中…', mask: true });
    request.post('/admin/vip-cards', { type: type, count: count, days: days })
      .then((created) => {
        wx.hideLoading();
        this.setData({ generating: false, count: '', customDays: '' });
        wx.showModal({
          title: '生成成功',
          content: '已生成 ' + created.length + ' 张' + typeLabel + '卡密，可在下方列表查看与复制。',
          showCancel: false,
          confirmText: '好的'
        });
        this.loadList();
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ generating: false });
        wx.showToast({ title: err.message || '生成失败', icon: 'none' });
      });
  },

  onCopyCode(e) {
    const code = e.currentTarget.dataset.code;
    wx.setClipboardData({
      data: code,
      success: () => wx.showToast({ title: '卡密已复制', icon: 'success' })
    });
  }
});
