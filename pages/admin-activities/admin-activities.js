// pages/admin-activities/admin-activities.js —— 活动管理（独立二级页，从 admin.js 拆分）
const request = require('../../utils/request');
const format = require('../../utils/format');

Page({
  data: {
    activityList: [],
    activityTotal: 0,
    activitiesLoaded: false,
    // 展示报名人数编辑弹窗
    displayCountModal: {
      visible: false,
      activityId: '',
      activityTitle: '',
      value: '',
      actualCount: 0
    }
  },

  onShow() {
    // 从编辑页返回时刷新活动列表（可能刚创建/修改过）
    this.loadActivities();
  },

  onPullDownRefresh() {
    this.loadActivities(true);
  },

  /* ---------------- 活动管理 ---------------- */
  // 装饰活动卡片需要的展示字段（WXML 中不调用函数）
  decorateActivity(item) {
    return Object.assign({}, item, {
      typeText: format.typeText(item.type),
      statusText: format.statusText(item.status),
      startTimeText: format.formatDateTime(item.startTime),
      feeTextVal: item.fee && item.fee.text ? item.fee.text : format.feeText(item.fee),
      // 用户侧实际展示人数（虚拟基数 + 真实增减联动）
      displayCountText: item.displayJoinedCount > 0
        ? ('当前展示 ' + format.displayJoined(item) + ' 人（基数 ' + item.displayJoinedCount + '）')
        : '（跟随实际）'
    });
  },

  loadActivities(fromPull) {
    request.get('/activities', { page: 1, size: 100 }).then((res) => {
      this.setData({
        activityList: res.list.map((item) => this.decorateActivity(item)),
        activityTotal: res.total,
        activitiesLoaded: true
      });
    }).catch(() => {
      this.setData({ activitiesLoaded: true });
      wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      if (fromPull) wx.stopPullDownRefresh();
    });
  },

  // 创建活动
  onCreate() {
    wx.navigateTo({ url: '/pages/activity-edit/activity-edit' });
  },

  // 编辑活动
  onEdit(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/activity-edit/activity-edit?id=' + id });
  },

  // 修改活动展示报名人数
  onEditDisplayCount(e) {
    const id = e.currentTarget.dataset.id;
    const val = e.currentTarget.dataset.val;
    const target = this.data.activityList.find((item) => item.id === id);
    if (!target) return;
    this.setData({
      displayCountModal: {
        visible: true,
        activityId: id,
        activityTitle: target.title,
        value: String(val || ''),
        actualCount: target.joinedCount
      }
    });
  },

  onDisplayCountInput(e) {
    this.setData({ 'displayCountModal.value': e.detail.value });
  },

  onDisplayCountCancel() {
    this.setData({ 'displayCountModal.visible': false });
  },

  onDisplayCountConfirm() {
    const modal = this.data.displayCountModal;
    const count = parseInt(modal.value, 10);
    if (isNaN(count) || count < 0) {
      wx.showToast({ title: '请输入 0 或正整数', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '保存中…', mask: true });
    request.put('/admin/activities/' + modal.activityId + '/display-count', { count: count })
      .then(() => {
        wx.hideLoading();
        wx.showToast({ title: count > 0 ? '已设置展示人数' : '已恢复跟随实际', icon: 'success' });
        this.setData({ 'displayCountModal.visible': false });
        this.loadActivities();
      })
      .catch((err) => {
        wx.hideLoading();
        wx.showToast({ title: err.message || '保存失败', icon: 'none' });
      });
  },

  // 查看活动报名成员 / 取消报名
  onMembers(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/activity-members/activity-members?id=' + id });
  },

  // 删除活动（二次确认）
  onDelete(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.activityList.find((item) => item.id === id);
    wx.showModal({
      title: '删除活动',
      content: '确定删除「' + (target ? target.title : '该活动') + '」吗？删除后不可恢复。',
      confirmText: '删除',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '删除中…', mask: true });
        request.del('/admin/activities/' + id).then(() => {
          wx.hideLoading();
          wx.showToast({ title: '已删除', icon: 'success' });
          this.loadActivities();
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '删除失败', icon: 'none' });
        });
      }
    });
  }
});
