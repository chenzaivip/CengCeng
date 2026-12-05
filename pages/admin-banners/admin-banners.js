// pages/admin-banners/admin-banners.js —— 管理员首页 Banner 管理
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const cloudConfig = require('../../utils/cloud-config');
const USE_CLOUD = !!cloudConfig.USE_CLOUD;

Page({
  data: {
    isAdmin: false,
    list: [],
    loaded: false,
    // 编辑表单
    showForm: false,
    editingId: '',
    title: '',
    image: '',
    linkType: 'none',
    linkPath: '',
    enabled: true,
    saving: false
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
    request.get('/admin/banners').then((res) => {
      this.setData({ list: res.list || [], loaded: true });
    }).catch((err) => {
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
      this.setData({ loaded: true });
    });
  },

  /* ---------- 表单 ---------- */
  onCreate() {
    this.setData({
      showForm: true,
      editingId: '',
      title: '',
      image: '',
      linkType: 'none',
      linkPath: '',
      enabled: true
    });
  },
  onEdit(e) {
    const item = e.currentTarget.dataset.item;
    this.setData({
      showForm: true,
      editingId: item.id,
      title: item.title || '',
      image: item.image || '',
      linkType: item.linkType || 'none',
      linkPath: item.linkPath || '',
      enabled: item.enabled !== false
    });
  },
  onCloseForm() {
    this.setData({ showForm: false });
  },

  // 阻止弹窗内容区的点击事件冒泡到遮罩层（避免误触关闭）
  onStopTap() {},

  onTitleInput(e) { this.setData({ title: e.detail.value }); },
  onImageInput(e) { this.setData({ image: e.detail.value }); },
  onLinkTypeTap(e) { this.setData({ linkType: e.currentTarget.dataset.type }); },
  onLinkPathInput(e) { this.setData({ linkPath: e.detail.value }); },
  onEnabledToggle() { this.setData({ enabled: !this.data.enabled }); },

  onChooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album'],
      success: (res) => {
        const f = res.tempFiles && res.tempFiles[0];
        if (!f) return;

        if (USE_CLOUD) {
          // 云模式：上传到云存储，获取 cloud:// 文件 ID（可跨用户访问）
          this.uploadToCloud(f.tempFilePath);
        } else {
          // Mock 模式：保存为本地持久文件
          const fs = wx.getFileSystemManager();
          fs.saveFile({
            tempFilePath: f.tempFilePath,
            success: (saved) => this.setData({ image: saved.savedFilePath }),
            fail: () => this.setData({ image: f.tempFilePath })
          });
        }
      }
    });
  },

  /**
   * 云模式：上传图片到云存储，返回 cloud:// 文件 ID
   */
  uploadToCloud(tempFilePath) {
    wx.showLoading({ title: '上传图片中…', mask: true });
    const ext = (tempFilePath.split('.').pop() || 'jpg').split('?')[0];
    const cloudPath = 'banners/' + Date.now() + '_' + Math.floor(Math.random() * 1000) + '.' + ext;
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath,
      success: (upRes) => {
        wx.hideLoading();
        // fileID 形如 cloud://env-xxx/banners/xxx.jpg，image 组件可直接渲染
        this.setData({ image: upRes.fileID });
        wx.showToast({ title: '图片已上传', icon: 'success' });
      },
      fail: (err) => {
        wx.hideLoading();
        console.error('[banner] 云存储上传失败', err);
        wx.showToast({
          title: '上传失败：' + (err.errMsg || '请重试'),
          icon: 'none',
          duration: 3000
        });
      }
    });
  },

  onSave() {
    if (this.data.saving) return;
    if (!this.data.image.trim()) {
      wx.showToast({ title: '请填写图片地址', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    wx.showLoading({ title: '保存中…', mask: true });
    request.post('/admin/banners', {
      id: this.data.editingId || undefined,
      title: this.data.title.trim(),
      image: this.data.image.trim(),
      linkType: this.data.linkType,
      linkPath: this.data.linkType === 'page' ? this.data.linkPath.trim() : '',
      enabled: this.data.enabled
    }).then(() => {
      wx.hideLoading();
      this.setData({ saving: false, showForm: false });
      wx.showToast({ title: '保存成功', icon: 'success' });
      this.loadList();
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    });
  },

  onDelete(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除 Banner',
      content: '确定删除该 Banner 吗？',
      confirmText: '删除',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        request.del('/admin/banners/' + id).then(() => {
          wx.showToast({ title: '已删除', icon: 'success' });
          this.loadList();
        }).catch((err) => {
          wx.showToast({ title: err.message || '删除失败', icon: 'none' });
        });
      }
    });
  },

  onToggleEnabled(e) {
    const item = e.currentTarget.dataset.item;
    request.post('/admin/banners', {
      id: item.id,
      title: item.title,
      image: item.image,
      linkType: item.linkType,
      linkPath: item.linkPath,
      enabled: !item.enabled
    }).then(() => this.loadList())
      .catch((err) => wx.showToast({ title: err.message || '操作失败', icon: 'none' }));
  }
});
