// pages/admin-pintuan/admin-pintuan.js —— 拼团板块管理端
// 复用 CONFIG 集合里 key="pintuan" 的文档；上传走 cloud.uploadFile → 存 cloud://
const request = require('../../utils/request');

function genId() { return 'p_' + Date.now() + '_' + Math.floor(Math.random() * 10000); }
function newEmptyItem() {
  return {
    id: genId(),
    icon: '', text: '', enabled: true,
    linkType: 'none', linkAppId: '', linkPath: '', linkShortLink: ''
  };
}
function newBannerItem() {
  return {
    image: '',
    linkType: 'none',
    linkAppId: '',
    linkPath: '',
    linkShortLink: ''
  };
}

Page({
  data: {
    loading: true,
    saving: false,
    enabled: true,

    banners: [],   // [{ image, linkType, linkAppId, linkPath }]

    icons: [],
    buttons: [],

    bannerOpen: true,
    iconsOpen: true,
    buttonsOpen: true
  },

  onLoad() { this.load(); },

  load() {
    this.setData({ loading: true });
    request.get('/admin/pintuan').then((cfg) => {
      let banners = [];
      if (Array.isArray(cfg.banners)) banners = cfg.banners.filter(Boolean);
      else if (Array.isArray(cfg.bannerImages)) {
        // 兼容旧字段：bannerImages 数组（纯图片字符串）
        const linkType = cfg.bannerLinkType || 'none';
        const linkAppId = cfg.bannerLinkAppId || '';
        const linkPath = cfg.bannerLinkPath || '';
        banners = cfg.bannerImages.filter(Boolean).map((img) => ({
          image: img, linkType, linkAppId, linkPath
        }));
      } else if (cfg.bannerImage && String(cfg.bannerImage).trim()) {
        const linkType = cfg.bannerLinkType || 'none';
        banners = [{
          image: String(cfg.bannerImage).trim(),
          linkType: linkType,
          linkAppId: linkType === 'miniProgram' ? (cfg.bannerLinkAppId || '') : '',
          linkPath: (linkType === 'miniProgram' || linkType === 'page') ? (cfg.bannerLinkPath || '') : ''
        }];
      }
      this.setData({
        loading: false,
        enabled: cfg.enabled !== false,
        banners: banners.length ? banners : [],
        icons: (cfg.icons || []).map((x) => Object.assign({}, newEmptyItem(), x)),
        buttons: (cfg.buttons || []).map((x) => Object.assign({}, newEmptyItem(), x))
      });
    }).catch((err) => {
      this.setData({ loading: false });
      wx.showToast({ title: err && err.message || '加载失败', icon: 'none' });
    });
  },

  onToggleEnabled(e) { this.setData({ enabled: !!e.detail.value }); },
  onToggleBanner() { this.setData({ bannerOpen: !this.data.bannerOpen }); },
  onToggleIcons() { this.setData({ iconsOpen: !this.data.iconsOpen }); },
  onToggleButtons() { this.setData({ buttonsOpen: !this.data.buttonsOpen }); },

  /* ---------- Banner（多图：上传/删除/排序/每项独立跳转） ---------- */
  onUploadBanner() {
    const remain = 10 - this.data.banners.length;
    if (remain <= 0) { wx.showToast({ title: 'Banner 最多 10 张', icon: 'none' }); return; }
    wx.chooseMedia({
      count: remain, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'],
      success: (res) => {
        wx.showLoading({ title: '上传中 0/' + res.tempFiles.length });
        const files = res.tempFiles;
        const uploaded = [];
        let done = 0;
        files.forEach((f, i) => {
          const ext = f.tempFilePath.match(/\.(\w+)$/);
          const suffix = ext ? ext[1] : 'png';
          const cloudPath = 'pintuan/banner/' + Date.now() + '_' + i + '_' + Math.floor(Math.random() * 1000) + '.' + suffix;
          wx.cloud.uploadFile({
            cloudPath: cloudPath, filePath: f.tempFilePath,
            success: (r) => {
              uploaded.push(r.fileID);
              done++;
              wx.showLoading({ title: '上传中 ' + done + '/' + files.length });
              if (done === files.length) {
                wx.hideLoading();
                const add = uploaded.map((img) => Object.assign({}, newBannerItem(), { image: img }));
                this.setData({ banners: this.data.banners.concat(add) });
              }
            },
            fail: () => {
              done++;
              wx.showLoading({ title: '上传中 ' + done + '/' + files.length });
              if (done === files.length) {
                wx.hideLoading();
                wx.showToast({ title: '部分上传失败', icon: 'none' });
                const add = uploaded.map((img) => Object.assign({}, newBannerItem(), { image: img }));
                this.setData({ banners: this.data.banners.concat(add) });
              }
            }
          });
        });
      }
    });
  },
  onRemoveBanner(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.banners.slice(); list.splice(idx, 1);
    this.setData({ banners: list });
  },
  onMoveBannerUp(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    if (idx <= 0) return;
    const list = this.data.banners.slice();
    [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
    this.setData({ banners: list });
  },
  onMoveBannerDown(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.banners.slice();
    if (idx >= list.length - 1) return;
    [list[idx], list[idx + 1]] = [list[idx + 1], list[idx]];
    this.setData({ banners: list });
  },
  onBannerLinkType(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.banners.slice();
    list[idx] = Object.assign({}, list[idx], { linkType: e.detail.value });
    this.setData({ banners: list });
  },
  onBannerLinkAppId(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.banners.slice();
    list[idx] = Object.assign({}, list[idx], { linkAppId: e.detail.value });
    this.setData({ banners: list });
  },
  onBannerLinkPath(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.banners.slice();
    list[idx] = Object.assign({}, list[idx], { linkPath: e.detail.value });
    this.setData({ banners: list });
  },
  onBannerLinkShortLink(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.banners.slice();
    list[idx] = Object.assign({}, list[idx], { linkShortLink: e.detail.value });
    this.setData({ banners: list });
  },

  /* ---------- Icons ---------- */
  onAddIcon() {
    if (this.data.icons.length >= 20) { wx.showToast({ title: '最多 20 个', icon: 'none' }); return; }
    this.setData({ icons: this.data.icons.concat(newEmptyItem()) });
  },
  onRemoveIcon(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.icons.slice(); list.splice(idx, 1);
    this.setData({ icons: list });
  },
  onUploadIcon(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'],
      success: (res) => {
        wx.showLoading({ title: '上传中' });
        const f = res.tempFiles[0];
        const ext = f.tempFilePath.match(/\.(\w+)$/);
        const suffix = ext ? ext[1] : 'png';
        const cloudPath = 'pintuan/icon/' + Date.now() + '_' + Math.floor(Math.random() * 1000) + '.' + suffix;
        wx.cloud.uploadFile({
          cloudPath: cloudPath, filePath: f.tempFilePath,
          success: (r) => {
            wx.hideLoading();
            const list = this.data.icons.slice();
            list[idx] = Object.assign({}, list[idx], { icon: r.fileID });
            this.setData({ icons: list });
          },
          fail: () => { wx.hideLoading(); wx.showToast({ title: '上传失败', icon: 'none' }); }
        });
      }
    });
  },
  onClearIcon(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.icons.slice();
    list[idx] = Object.assign({}, list[idx], { icon: '' });
    this.setData({ icons: list });
  },
  onIconField(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const key = e.currentTarget.dataset.key;
    const list = this.data.icons.slice();
    list[idx] = Object.assign({}, list[idx], { [key]: key === 'enabled' ? !!e.detail.value : e.detail.value });
    this.setData({ icons: list });
  },
  onIconLinkType(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.icons.slice();
    list[idx] = Object.assign({}, list[idx], { linkType: e.detail.value });
    this.setData({ icons: list });
  },

  /* ---------- Buttons ---------- */
  onAddButton() {
    if (this.data.buttons.length >= 10) { wx.showToast({ title: '最多 10 个', icon: 'none' }); return; }
    this.setData({ buttons: this.data.buttons.concat(newEmptyItem()) });
  },
  onRemoveButton(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.buttons.slice(); list.splice(idx, 1);
    this.setData({ buttons: list });
  },
  onUploadButton(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'],
      success: (res) => {
        wx.showLoading({ title: '上传中' });
        const f = res.tempFiles[0];
        const ext = f.tempFilePath.match(/\.(\w+)$/);
        const suffix = ext ? ext[1] : 'png';
        const cloudPath = 'pintuan/button/' + Date.now() + '_' + Math.floor(Math.random() * 1000) + '.' + suffix;
        wx.cloud.uploadFile({
          cloudPath: cloudPath, filePath: f.tempFilePath,
          success: (r) => {
            wx.hideLoading();
            const list = this.data.buttons.slice();
            list[idx] = Object.assign({}, list[idx], { icon: r.fileID });
            this.setData({ buttons: list });
          },
          fail: () => { wx.hideLoading(); wx.showToast({ title: '上传失败', icon: 'none' }); }
        });
      }
    });
  },
  onClearButton(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.buttons.slice();
    list[idx] = Object.assign({}, list[idx], { icon: '' });
    this.setData({ buttons: list });
  },
  onButtonField(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const key = e.currentTarget.dataset.key;
    const list = this.data.buttons.slice();
    list[idx] = Object.assign({}, list[idx], { [key]: key === 'enabled' ? !!e.detail.value : e.detail.value });
    this.setData({ buttons: list });
  },
  onButtonLinkType(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.buttons.slice();
    list[idx] = Object.assign({}, list[idx], { linkType: e.detail.value });
    this.setData({ buttons: list });
  },

  /* ---------- 整块保存 ---------- */
  onSave() {
    if (this.data.saving) return;
    this.setData({ saving: true });

    const payload = {
      enabled: this.data.enabled,
      banners: this.data.banners.map((b) => ({
        image: b.image,
        linkType: b.linkType,
        linkAppId: b.linkAppId,
        linkPath: b.linkPath,
        linkShortLink: b.linkShortLink
      })),
      icons: this.data.icons.map((it) => ({
        id: it.id, icon: it.icon, text: it.text, enabled: it.enabled,
        linkType: it.linkType, linkAppId: it.linkAppId, linkPath: it.linkPath,
        linkShortLink: it.linkShortLink
      })),
      buttons: this.data.buttons.map((it) => ({
        id: it.id, icon: it.icon, text: it.text, enabled: it.enabled,
        linkType: it.linkType, linkAppId: it.linkAppId, linkPath: it.linkPath,
        linkShortLink: it.linkShortLink
      }))
    };

    request.post('/admin/pintuan', payload).then(() => {
      this.setData({ saving: false });
      wx.showToast({ title: '保存成功' });
    }).catch((err) => {
      this.setData({ saving: false });
      wx.showToast({ title: err && err.message || '保存失败', icon: 'none' });
    });
  }
});
