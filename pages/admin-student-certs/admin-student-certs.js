// pages/admin-student-certs/admin-student-certs.js —— 学生认证审核
// 管理员查看用户上传的学信网截图，通过或拒绝（拒绝需填写原因）
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const format = require('../../utils/format');

Page({
  data: {
    // 当前筛选：pending 待审核 / approved 已通过 / rejected 已拒绝
    status: 'pending',
    loading: true,
    list: [],
    reviewing: false
  },

  onLoad() {
    // 请求序号：快速切换页签时，只采用最后一次请求的结果，
    // 避免旧页签（如待审核/已拒绝）的响应晚到后覆盖新列表
    this._reqSeq = 0;
  },

  onShow() {
    // 实时管理员鉴权
    const admin = usersMock.currentAdmin();
    if (!admin) {
      wx.showToast({ title: '无管理员权限', icon: 'none' });
      setTimeout(() => {
        wx.navigateBack({ delta: 1, fail: () => {
          wx.switchTab({ url: '/pages/index/index' });
        }});
      }, 600);
      return;
    }
    this.loadList();
  },

  onPullDownRefresh() {
    this.loadList(true);
  },

  /* ---------------- 切换状态页签 ---------------- */
  onSwitchStatus(e) {
    const status = e.currentTarget.dataset.status;
    if (status === this.data.status) return;
    this.setData({ status: status, loading: true, list: [] });
    this.loadList();
  },

  /* ---------------- 加载申请列表 ---------------- */
  loadList(fromPull) {
    const seq = ++this._reqSeq;
    this.setData({ loading: true });
    request.get('/admin/student-certs', { status: this.data.status }).then((res) => {
      // 过期响应（切页签后旧请求才返回）直接丢弃，避免旧分类数据叠加到新列表
      if (seq !== this._reqSeq) return;
      const list = (res.list || []).map((item) => ({
        id: item.id,
        // 复合 key：切分类后强制整行重建，避免自定义组件节点复用时残留旧背景
        rowKey: this.data.status + '-' + item.id,
        nickname: item.nickname,
        avatar: item.avatar,
        phone: item.phone || (item.openid ? '微信用户' : '未绑定手机号'),
        image: item.studentCertImage,
        submitTimeText: format.formatDateTime(item.studentCertSubmitAt),
        reviewTimeText: item.studentCertReviewAt
          ? format.formatDateTime(item.studentCertReviewAt)
          : '',
        rejectReason: item.studentCertRejectReason || ''
      }));
      this.setData({ loading: false, list: list });
    }).catch((err) => {
      if (seq !== this._reqSeq) return;
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      if (fromPull) wx.stopPullDownRefresh();
    });
  },

  /* ---------------- 预览学信网截图 ---------------- */
  onPreviewImage(e) {
    const url = e.currentTarget.dataset.url;
    if (!url) return;
    wx.previewImage({ urls: [url] });
  },

  /* ---------------- 通过认证 ---------------- */
  onApprove(e) {
    if (this.data.reviewing) return;
    const id = e.currentTarget.dataset.id;
    const target = this.data.list.find((item) => item.id === id);
    wx.showModal({
      title: '通过学生认证',
      content: '确定通过「' + (target ? target.nickname : '该用户') + '」的学生认证吗？',
      confirmText: '通过',
      confirmColor: '#34C759',
      success: (res) => {
        if (!res.confirm) return;
        this.submitReview(id, true, '');
      }
    });
  },

  /* ---------------- 拒绝认证（填写原因） ---------------- */
  onReject(e) {
    if (this.data.reviewing) return;
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '拒绝学生认证',
      editable: true,
      placeholderText: '请填写拒绝原因，将展示给用户',
      success: (res) => {
        if (!res.confirm) return;
        const reason = (res.content || '').trim();
        if (!reason) {
          wx.showToast({ title: '请填写拒绝原因', icon: 'none' });
          return;
        }
        this.submitReview(id, false, reason);
      }
    });
  },

  /* ---------------- 提交审核结果 ---------------- */
  submitReview(id, approve, reason) {
    this.setData({ reviewing: true });
    wx.showLoading({ title: '提交中…', mask: true });
    request.post('/admin/student-certs/' + id + '/review', {
      approve: approve,
      reason: reason
    }).then(() => {
      wx.hideLoading();
      this.setData({ reviewing: false });
      wx.showToast({ title: approve ? '已通过认证' : '已拒绝', icon: 'success' });
      this.loadList();
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ reviewing: false });
      wx.showToast({ title: err.message || '操作失败，请重试', icon: 'none' });
    });
  },

  /* ---------------- 取消已通过的学生认证 ---------------- */
  onCancelCert(e) {
    if (this.data.reviewing) return;
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || '该用户';
    wx.showModal({
      title: '取消学生认证',
      content: '确定取消「' + name + '」的学生认证吗？取消后该用户可重新提交认证申请。',
      confirmText: '取消认证',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        this.submitStatus(id, '', '已取消认证');
      }
    });
  },

  /* ---------------- 再次激活 / 直接通过认证 ---------------- */
  onActivateCert(e) {
    if (this.data.reviewing) return;
    const id = e.currentTarget.dataset.id;
    const name = e.currentTarget.dataset.name || '该用户';
    wx.showModal({
      title: '激活学生认证',
      content: '确定直接通过「' + name + '」的学生认证吗？',
      confirmText: '通过认证',
      confirmColor: '#34C759',
      success: (res) => {
        if (!res.confirm) return;
        this.submitStatus(id, 'approved', '已通过认证');
      }
    });
  },

  /* ---------------- 直接设置认证状态（不要求有待审核申请） ---------------- */
  submitStatus(id, status, okText) {
    this.setData({ reviewing: true });
    wx.showLoading({ title: '提交中…', mask: true });
    request.post('/admin/student-certs/' + id + '/status', { status: status }).then(() => {
      wx.hideLoading();
      this.setData({ reviewing: false });
      wx.showToast({ title: okText, icon: 'success' });
      this.loadList();
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ reviewing: false });
      wx.showToast({ title: err.message || '操作失败，请重试', icon: 'none' });
    });
  }
});
