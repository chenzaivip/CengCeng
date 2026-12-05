// pages/admin-orphan/admin-orphan.js —— 孤儿用户引用排查 / 清理
// 仅限超级管理员访问。扫描 activities / orders / messages 三集合里 userId
// 引用了 users 库里不存在账号的"孤儿"记录，并返回 orphanIds 清单。
// 清理为保守模式：不物理删除活动/订单/消息整条记录，仅登记孤儿 ID 供管理员手动处理。
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');

Page({
  data: {
    isAdmin: false,
    loading: false,
    cleaning: false,
    summary: null,     // { existingUsers, uniqueRefs, orphanRefs }
    refs: null,        // { activitiesMembers, ordersUserId, messagesUserId }
    orphanIds: [],     // string[]
    scannedAt: '',
    lastError: ''
  },

  onShow() {
    // 仅超级管理员 / 审计员可见
    const current = usersMock.currentAdmin && usersMock.currentAdmin();
    const role = current && current.role;
    const canAccess = role === 'super' || role === 'admin';
    this.setData({ isAdmin: !!canAccess });
    if (!canAccess) {
      wx.showModal({
        title: '权限不足',
        content: '仅管理员可进入此页面',
        showCancel: false,
        success: () => wx.navigateBack({ delta: 1 })
      });
    }
  },

  /* ---------------- 扫描 ---------------- */
  onScan() {
    if (!this.data.isAdmin) return;
    this.setData({ loading: true, lastError: '' });
    wx.showLoading({ title: '扫描中…', mask: true });
    request.get('/admin/orphan-users').then((res) => {
      wx.hideLoading();
      this.setData({
        loading: false,
        summary: res.summary || null,
        refs: res.refs || null,
        orphanIds: res.orphanIds || [],
        scannedAt: new Date().toLocaleString()
      });
      if ((res.summary && res.summary.orphanRefs) === 0 && (!res.orphanIds || res.orphanIds.length === 0)) {
        wx.showToast({ title: '数据很干净，没有孤儿引用', icon: 'success' });
      } else {
        wx.showToast({ title: '发现 ' + (res.orphanIds || []).length + ' 条孤儿引用', icon: 'none' });
      }
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ loading: false, lastError: err.message || '扫描失败' });
      wx.showToast({ title: err.message || '扫描失败', icon: 'none' });
    });
  },

  /* ---------------- 清理登记（保守模式） ---------------- */
  onCleanup() {
    if (!this.data.isAdmin || this.data.cleaning) return;
    const count = this.data.orphanIds.length;
    if (count === 0) {
      wx.showToast({ title: '当前没有可清理的孤儿 ID', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '执行清理登记',
      content: '将登记当前已扫描到的 ' + count + ' 条孤儿用户引用。\n\n注意：本操作不会物理删除活动/订单/消息整条记录，仅返回孤儿 ID 清单供管理员对照处理。\n\n是否继续？',
      confirmText: '继续',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        this.doCleanup();
      }
    });
  },

  doCleanup() {
    this.setData({ cleaning: true });
    wx.showLoading({ title: '清理中…', mask: true });
    request.post('/admin/orphan-users/cleanup', { orphanIds: this.data.orphanIds })
      .then((res) => {
        wx.hideLoading();
        this.setData({ cleaning: false });
        wx.showToast({ title: '已登记 ' + (res.cleaned || 0) + ' 条', icon: 'success' });
        // 重新扫描一遍确认
        setTimeout(() => this.onScan(), 600);
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ cleaning: false });
        wx.showToast({ title: err.message || '清理失败', icon: 'none' });
      });
  },

  /* ---------------- 辅助 ---------------- */
  onCopyId(e) {
    const id = e.currentTarget.dataset.id;
    wx.setClipboardData({
      data: String(id),
      success: () => wx.showToast({ title: '孤儿 ID 已复制', icon: 'none' })
    });
  },

  onCopyAll() {
    if (this.data.orphanIds.length === 0) return;
    wx.setClipboardData({
      data: this.data.orphanIds.join('\n'),
      success: () => wx.showToast({ title: '全部孤儿 ID 已复制（' + this.data.orphanIds.length + ' 条）', icon: 'none' })
    });
  },

  onNavigateCloudConsole() {
    // 小程序里无法直接跳云开发控制台，打开用户中心引导
    wx.showModal({
      title: '后续处理',
      content: '孤儿 ID 复制后，请在微信开发者工具「云开发」控制台中分别查询 activities / orders / messages 三集合，手动删除或修正相关记录。\n\n每条孤儿 ID 后面都有备注说明来自哪个集合。',
      showCancel: false,
      confirmText: '知道了'
    });
  }
});
