// pages/admin-share/admin-share.js —— 管理员：4 个页面分享卡片（转发 + 朋友圈）标题/封面配置
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const shareConfig = require('../../utils/share-config');

Page({
  data: {
    isAdmin: false,
    loaded: false,
    defaultTitle: '',
    defaultImage: '',
    list: [],            // [{ pageKey, pageLabel, title, imageUrl, updatedAt }]
    // 编辑态
    showForm: false,
    editingPageKey: '',
    editingPageLabel: '',
    title: '',
    imageUrl: '',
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

  loadList() {
    this.setData({ loaded: false });
    request.get('/admin/share-configs').then((res) => {
      const pages = res.pages || [];
      const configs = res.configs || {};
      const list = pages.map((p) => configs[p.key] || {
        pageKey: p.key,
        pageLabel: p.label,
        title: res.defaultTitle,
        imageUrl: res.defaultImage
      });
      this.setData({
        list: list,
        defaultTitle: res.defaultTitle || shareConfig.DEFAULT_TITLE,
        defaultImage: res.defaultImage || shareConfig.DEFAULT_IMAGE,
        loaded: true
      });
    }).catch((err) => {
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
      this.setData({ loaded: true });
    });
  },

  onEdit(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const item = this.data.list[idx];
    if (!item) return;
    this.setData({
      showForm: true,
      editingPageKey: item.pageKey,
      editingPageLabel: item.pageLabel,
      title: item.title || '',
      imageUrl: item.imageUrl || ''
    });
  },

  onTitleInput(e) {
    this.setData({ title: e.detail.value });
  },

  // 图片上传（wx.chooseMedia，支持相册 + 拍照）
  async onChooseImage() {
    try {
      const res = await new Promise((resolve, reject) => {
        wx.chooseMedia({
          count: 1,
          mediaType: ['image'],
          sourceType: ['album', 'camera'],
          sizeType: ['compressed'],
          success: resolve,
          fail: reject
        });
      });
      const tempPath = res.tempFiles && res.tempFiles[0] && res.tempFiles[0].tempFilePath;
      if (!tempPath) return;
      this.setData({ imageUrl: tempPath });
    } catch (e) {
      if (e && e.errMsg && e.errMsg.indexOf('cancel') > -1) return;
      wx.showToast({ title: '图片选择失败', icon: 'none' });
    }
  },

  // 清除自定义图片（不回退默认，让用户能选择恢复默认或继续不传图）
  onClearImage() {
    this.setData({ imageUrl: '' });
  },

  onResetImage() {
    this.setData({ imageUrl: this.data.defaultImage });
  },

  onCancel() {
    this.setData({ showForm: false });
  },

  onStopTap() { /* 阻止底部弹窗内部点击冒泡到 mask */ },

  onSave() {
    if (this.data.saving) return;
    const title = String(this.data.title || '').trim();
    if (!title) {
      wx.showToast({ title: '标题不能为空', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    request.post('/admin/share-configs', {
      pageKey: this.data.editingPageKey,
      title: title,
      // 空串 → 服务端回退默认封面；有值（本地 tempFilePath 或 URL）直接存
      imageUrl: String(this.data.imageUrl || '').trim()
    }).then(() => {
      shareConfig.invalidate();
      wx.showToast({ title: '保存成功' });
      this.setData({ showForm: false, saving: false });
      this.loadList();
    }).catch((err) => {
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
      this.setData({ saving: false });
    });
  }
});
