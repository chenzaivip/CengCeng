// pages/student-verify/student-verify.js —— 学生认证
// 引导用户上传学信网截图提交认证：
// 提交后显示「审核中」，管理员后台审核后展示通过或拒绝结果；拒绝后可重新提交。
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const format = require('../../utils/format');
const app = getApp();

Page({
  data: {
    // 认证状态：'' 未提交 / pending 审核中 / approved 通过 / rejected 拒绝
    certStatus: '',
    submitTimeText: '',
    rejectReason: '',
    // 已选择待提交的截图（本地路径或 cloud fileID）
    image: '',
    submitting: false,
    // 从随遇盲盒局报名入口进入：上传提交后自动返回续接报名
    fromBlindbox: false
  },

  onLoad(options) {
    const fromBlindbox = !!(options && options.from === 'blindbox');
    this.setData({ fromBlindbox: fromBlindbox });
  },

  onShow() {
    // 登录门禁：未登录先去登录
    if (!auth.requireLogin('/pages/student-verify/student-verify')) return;
    const user = auth.getCurrentUser();
    const status = user && user.studentCertStatus ? user.studentCertStatus : '';
    this.setData({
      certStatus: status,
      submitTimeText: user && user.studentCertSubmitAt
        ? format.formatDateTime(user.studentCertSubmitAt)
        : '',
      rejectReason: (user && user.studentCertRejectReason) || '',
      image: ''
    });
  },

  onPullDownRefresh() {
    const user = auth.getCurrentUser();
    const status = user && user.studentCertStatus ? user.studentCertStatus : '';
    this.setData({
      certStatus: status,
      submitTimeText: user && user.studentCertSubmitAt
        ? format.formatDateTime(user.studentCertSubmitAt)
        : '',
      rejectReason: (user && user.studentCertRejectReason) || ''
    });
    // 云模式可刷新会话获取最新审核结果
    if (request.USE_CLOUD) {
      app.syncCloudSession().then((u) => {
        if (u) {
          this.setData({
            certStatus: u.studentCertStatus || '',
            submitTimeText: u.studentCertSubmitAt
              ? format.formatDateTime(u.studentCertSubmitAt)
              : '',
            rejectReason: u.studentCertRejectReason || ''
          });
        }
        wx.stopPullDownRefresh();
      }).catch(() => wx.stopPullDownRefresh());
    } else {
      wx.stopPullDownRefresh();
    }
  },

  /* ---------------- 选择学信网截图 ---------------- */
  onChooseImage() {
    if (this.data.certStatus === 'pending' || this.data.certStatus === 'approved') return;
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const tempFile = res.tempFiles && res.tempFiles[0];
        if (!tempFile) return;

        if (request.USE_CLOUD) {
          // 云模式：上传到云存储，得到 cloud:// fileID 后提交
          wx.showLoading({ title: '上传中…', mask: true });
          const extMatch = /\.(\w+)$/.exec(tempFile.tempFilePath || '');
          const ext = (extMatch && extMatch[1]) || 'png';
          const cloudPath = 'student-cert/' + Date.now() + '-' +
            Math.random().toString(36).slice(2, 8) + '.' + ext;
          wx.cloud.uploadFile({
            cloudPath: cloudPath,
            filePath: tempFile.tempFilePath,
            success: (up) => {
              wx.hideLoading();
              this.setData({ image: up.fileID });
            },
            fail: () => {
              wx.hideLoading();
              wx.showToast({ title: '截图上传失败，请重试', icon: 'none' });
            }
          });
          return;
        }

        // Mock 模式：保存为持久化本地文件
        const fs = wx.getFileSystemManager();
        fs.saveFile({
          tempFilePath: tempFile.tempFilePath,
          success: (saved) => this.setData({ image: saved.savedFilePath }),
          fail: () => this.setData({ image: tempFile.tempFilePath })
        });
      }
    });
  },

  onRemoveImage() {
    if (this.data.submitting) return;
    this.setData({ image: '' });
  },

  // 预览已选截图
  onPreviewImage() {
    if (!this.data.image) return;
    wx.previewImage({ urls: [this.data.image] });
  },

  /* ---------------- 提交认证 ---------------- */
  onSubmit() {
    if (this.data.submitting) return;
    if (this.data.certStatus === 'pending' || this.data.certStatus === 'approved') return;
    if (!this.data.image) {
      wx.showToast({ title: '请先上传学信网截图', icon: 'none' });
      return;
    }
    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中…', mask: true });
    request.post('/user/student-verify', { image: this.data.image }).then((res) => {
      wx.hideLoading();
      app.refreshUser();
      this.setData({
        submitting: false,
        certStatus: res.studentCertStatus || 'pending',
        submitTimeText: res.studentCertSubmitAt
          ? format.formatDateTime(res.studentCertSubmitAt)
          : this.data.submitTimeText,
        image: ''
      });
      wx.showToast({ title: '已提交，等待审核', icon: 'success' });
      // 从盲盒报名入口进入：等待 toast 展示后自动返回，续接报名流程
      if (this.data.fromBlindbox) {
        setTimeout(() => {
          wx.navigateBack({
            delta: 1,
            fail: () => wx.redirectTo({ url: '/pages/blindbox/blindbox' })
          });
        }, 800);
      }
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '提交失败，请重试', icon: 'none' });
    });
  }
});
