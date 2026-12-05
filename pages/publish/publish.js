// pages/publish/publish.js —— 发布活动
const request = require('../../utils/request');
const auth = require('../../utils/auth');

const CATEGORIES = ['美食', '运动', '桌游', '文艺', '音乐', '主题'];
const FEE_TYPES = [
  { value: 'aa', label: 'AA 均摊' },
  { value: 'fixed', label: '固定人均' },
  { value: 'free', label: '免费活动' }
];

function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

// 默认日期：明天
function defaultDate() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

Page({
  data: {
    categories: CATEGORIES,
    feeTypes: FEE_TYPES,
    form: {
      title: '',
      category: '美食',
      date: defaultDate(),
      time: '19:00',
      location: '',
      minCount: 4,
      maxCount: 6,
      themeTagsText: '',
      feeType: 'aa',
      feeAmount: '',
      desc: '',
      q1Label: '',
      q1Options: '',
      q2Label: '',
      q2Options: ''
    },
    submitting: false
  },

  onLoad() {
    if (!auth.isLoggedIn()) {
      auth.requireLogin('/pages/publish/publish');
      return;
    }
    this.checkAdmin();
  },

  onShow() {
    if (!auth.isLoggedIn()) {
      auth.requireLogin('/pages/publish/publish');
      return;
    }
    this.checkAdmin();
  },

  // 仅管理员可创建组局（普通管理员与超级管理员均可）
  checkAdmin() {
    const user = auth.getCurrentUser();
    const isAdminRole = user && (user.role === 'admin' || user.role === 'super');
    if (!isAdminRole) {
      wx.showModal({
        title: '无权限',
        content: '仅管理员可创建组局，如有需要请联系蹭蹭官方。',
        showCancel: false,
        confirmText: '我知道了',
        success: () => wx.navigateBack()
      });
    }
  },

  /* ---------------- 表单绑定 ---------------- */
  onInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({ ['form.' + field]: e.detail.value });
  },

  onSelectCategory(e) {
    this.setData({ 'form.category': e.currentTarget.dataset.value });
  },

  onSelectFee(e) {
    this.setData({ 'form.feeType': e.currentTarget.dataset.value });
  },

  onDateChange(e) {
    this.setData({ 'form.date': e.detail.value });
  },

  onTimeChange(e) {
    this.setData({ 'form.time': e.detail.value });
  },

  /* ---------------- 组装提交 ---------------- */
  buildPayload() {
    const f = this.data.form;
    const startTime = new Date(f.date + 'T' + f.time + ':00').getTime();

    const questions = [];
    if (f.q1Label.trim() && f.q1Options.trim()) {
      questions.push({ label: f.q1Label, optionsText: f.q1Options });
    }
    if (f.q2Label.trim() && f.q2Options.trim()) {
      questions.push({ label: f.q2Label, optionsText: f.q2Options });
    }

    return {
      title: f.title,
      category: f.category,
      startTime: startTime,
      location: f.location,
      minCount: parseInt(f.minCount, 10),
      maxCount: parseInt(f.maxCount, 10),
      themeTags: f.themeTagsText.split(/[,，、\s]+/).filter(Boolean),
      feeType: f.feeType,
      feeAmount: f.feeAmount,
      desc: f.desc,
      questions: questions
    };
  },

  onPublish() {
    if (this.data.submitting) return;
    if (!auth.requireLogin('/pages/publish/publish')) return;

    const payload = this.buildPayload();
    const error = this.validate(payload);
    if (error) {
      wx.showToast({ title: error, icon: 'none' });
      return;
    }

    wx.showModal({
      title: '确认发布',
      content: '活动发布后将进入报名中状态，确定提交吗？',
      confirmText: '发布',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (res.confirm) this.doPublish(payload);
      }
    });
  },

  validate(p) {
    if (!p.title || !String(p.title).trim()) return '请填写活动标题';
    if (!p.location || !String(p.location).trim()) return '请填写活动地点';
    if (!p.startTime || isNaN(p.startTime)) return '请选择活动时间';
    if (p.startTime <= Date.now()) return '活动时间需要晚于当前时间';
    if (!p.maxCount || p.maxCount < 2) return '人数上限至少为 2 人';
    if (p.maxCount > 100) return '人数上限最多 100 人';
    if (!p.minCount || p.minCount < 2) return '最小成团人数至少为 2 人';
    if (p.minCount > p.maxCount) return '最小成团人数不能大于人数上限';
    if (p.feeType !== 'free' && (!p.feeAmount || Number(p.feeAmount) <= 0)) {
      return '请填写正确的费用金额';
    }
    return '';
  },

  doPublish(payload) {
    this.setData({ submitting: true });
    wx.showLoading({ title: '发布中…', mask: true });
    request.post('/my/activities/publish', payload).then((activity) => {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: '发布成功', icon: 'success' });
      setTimeout(() => {
        wx.redirectTo({
          url: '/pages/activity-detail/activity-detail?id=' + activity.id
        });
      }, 600);
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '发布失败，请重试', icon: 'none' });
    });
  }
});
