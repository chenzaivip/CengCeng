// pages/source-manage/source-manage.js —— 管理员：来源码管理 + 注册来源统计 + 分享卡片
const request = require('../../utils/request');
const auth = require('../../utils/auth');

// 默认分享模板（管理员未自定义时使用）
const DEFAULT_SHARE_TITLE = '🐹 蹭蹭 | 一起来开蹭的饭局';
const DEFAULT_SHARE_IMAGE = ''; // 空字符串时微信会用小程序首页截图

Page({
  data: {
    codes: [],
    totalUsers: 0,
    loading: false,
    defaultTitle: DEFAULT_SHARE_TITLE,
    defaultImage: '/assets/brand/scene-team-success.png',
    // 创建弹窗
    showCreate: false,
    newLabel: '',
    newDesc: '',
    newCode: '',
    submitting: false,
    // 编辑弹窗
    showEdit: false,
    editId: '',
    editCode: '',     // 只读展示，code 固定不变
    editLabel: '',
    editDesc: '',
    // 分享弹窗
    showShare: false,
    shareDraft: null,   // { code, label, title, imageUrl }
    shareImagePreview: '',
    titleLen: 0
  },

  onShow() {
    this.loadCodes();
    // 确保右上角转发菜单可用
    try { wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage'] }); } catch (e) {}
  },

  /* ============ 转发给好友（onShareAppMessage） ============ */
  // 微信小程序点击右上角"..."→"转发给朋友" 或 open-type="share" 按钮触发
  onShareAppMessage() {
    const draft = this.data.shareDraft;
    if (!draft) {
      // 没选来源码的兜底：跳到首页
      return {
        title: DEFAULT_SHARE_TITLE,
        path: '/pages/index/index'
      };
    }
    const title = (draft.title || DEFAULT_SHARE_TITLE).trim();
    const path = `/pages/index/index?source=${encodeURIComponent(draft.code)}`;
    const imageUrl = draft.imageUrl || '';
    const payload = { title: title, path: path };
    if (imageUrl) payload.imageUrl = imageUrl;
    return payload;
  },

  /* ============ 朋友圈（可选） ============ */
  onShareTimeline() {
    const draft = this.data.shareDraft;
    if (!draft) return { title: DEFAULT_SHARE_TITLE, query: '' };
    return {
      title: draft.title || DEFAULT_SHARE_TITLE,
      query: `source=${encodeURIComponent(draft.code)}`
    };
  },

  async loadCodes() {
    this.setData({ loading: true });
    try {
      const codes = await request.get('/admin/source-codes');
      const list = codes || [];
      const totalUsers = list.reduce((sum, c) => sum + (c.count || 0), 0);
      this.setData({ codes: list, totalUsers: totalUsers, loading: false });
    } catch (err) {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    }
  },

  /* ---------------- 创建来源码 ---------------- */
  onCreate() {
    this.setData({ showCreate: true, newLabel: '', newDesc: '', newCode: '' });
  },
  onCancelCreate() {
    this.setData({ showCreate: false });
  },
  onInputLabel(e) { this.setData({ newLabel: e.detail.value }); },
  onInputDesc(e) { this.setData({ newDesc: e.detail.value }); },
  onInputCode(e) { this.setData({ newCode: e.detail.value.trim() }); },

  async onSubmitCreate() {
    if (this.data.submitting) return;
    const label = this.data.newLabel.trim();
    if (!label) { wx.showToast({ title: '请填写来源码名称', icon: 'none' }); return; }
    this.setData({ submitting: true });
    try {
      await request.post('/admin/source-codes', {
        label: label, desc: this.data.newDesc.trim(), code: this.data.newCode.trim()
      });
      wx.showToast({ title: '创建成功', icon: 'success' });
      this.setData({ showCreate: false, submitting: false });
      this.loadCodes();
    } catch (err) {
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '创建失败', icon: 'none' });
    }
  },

  /* ---------------- 编辑来源码 ---------------- */
  onEdit(e) {
    const id = e.currentTarget.dataset.id;
    const code = e.currentTarget.dataset.code;
    const label = e.currentTarget.dataset.label || '';
    const desc = e.currentTarget.dataset.desc || '';
    this.setData({
      showEdit: true,
      editId: id,
      editCode: code,
      editLabel: label,
      editDesc: desc
    });
  },
  onCancelEdit() {
    this.setData({ showEdit: false });
  },
  onInputEditLabel(e) { this.setData({ editLabel: e.detail.value }); },
  onInputEditDesc(e) { this.setData({ editDesc: e.detail.value }); },

  async onSubmitEdit() {
    if (this.data.submitting) return;
    const label = this.data.editLabel.trim();
    if (!label) { wx.showToast({ title: '请填写来源码名称', icon: 'none' }); return; }
    this.setData({ submitting: true });
    try {
      await request.put(`/admin/source-codes/${this.data.editId}`, {
        label: label,
        desc: this.data.editDesc.trim()
      });
      wx.showToast({ title: '已更新', icon: 'success' });
      this.setData({ showEdit: false, submitting: false });
      this.loadCodes();
    } catch (err) {
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '更新失败', icon: 'none' });
    }
  },

  /* ---------------- 分享来源码 ---------------- */

  // 打开分享弹窗
  onOpenShare(e) {
    const code = e.currentTarget.dataset.code;
    const label = e.currentTarget.dataset.label;
    // 默认标题带渠道名，方便管理员识别
    const draft = {
      code: code,
      label: label,
      title: `🐹 蹭蹭 | ${label || '一起来开蹭'}`,
      imageUrl: ''
    };
    this.setData({
      showShare: true,
      shareDraft: draft,
      shareImagePreview: '',
      titleLen: (draft.title || '').length
    });
  },

  // 关闭分享弹窗
  onCloseShare() {
    this.setData({ showShare: false, shareDraft: null, shareImagePreview: '' });
  },

  onShareInputTitle(e) {
    const v = e.detail.value;
    this.setData({
      'shareDraft.title': v,
      titleLen: (v || '').length
    });
  },

  // 管理员上传分享卡片图片
  async onShareChooseImage() {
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
      this.setData({
        'shareDraft.imageUrl': tempPath,
        shareImagePreview: tempPath
      });
    } catch (e) {
      if (e && e.errMsg && e.errMsg.indexOf('cancel') > -1) return;
      wx.showToast({ title: '图片选择失败', icon: 'none' });
    }
  },

  // 清除分享图片
  onShareClearImage() {
    this.setData({
      'shareDraft.imageUrl': '',
      shareImagePreview: ''
    });
  },

  /* ---------------- 复制路径 / 投放指引 ---------------- */

  onCopyLink(e) {
    const code = e.currentTarget.dataset.code;
    const url = `pages/index/index?source=${encodeURIComponent(code)}`;
    wx.setClipboardData({
      data: url,
      success: () => {
        wx.showModal({
          title: '已复制页面路径',
          content: `${url}\n\n微信开发者工具打开"预览 → 二维码"，可将此路径嵌入小程序码（scene 字段填 ${code}）`,
          showCancel: false,
          confirmText: '知道了'
        });
      }
    });
  },

  onCopyShortLink(e) {
    const code = e.currentTarget.dataset.code;
    const path = `pages/index/index?source=${encodeURIComponent(code)}`;
    const hint = `【来源码：${code}】\n页面路径：${path}\n\n投放建议：\n1. 短信/链接投放：直接用此路径生成小程序码\n2. 线下物料：云函数调 wxacode.getUnlimited({ scene: '${code}', page: 'pages/index/index' })`;
    wx.setClipboardData({
      data: hint,
      success: () => wx.showToast({ title: '投放指引已复制', icon: 'success' })
    });
  },

  async onDelete(e) {
    const id = e.currentTarget.dataset.id;
    const label = e.currentTarget.dataset.label;
    const res = await wx.showModal({
      title: '确认删除',
      content: `删除来源码「${label}」后，新用户无法通过它进入，但已注册用户的来源记录不受影响。`,
      confirmText: '删除',
      confirmColor: '#E64340'
    });
    if (!res.confirm) return;
    try {
      await request.del(`/admin/source-codes/${id}`);
      wx.showToast({ title: '已删除', icon: 'success' });
      this.loadCodes();
    } catch (err) {
      wx.showToast({ title: err.message || '删除失败', icon: 'none' });
    }
  },

  /* ---------------- 空态 ---------------- */
  onGoCreate() { this.onCreate(); },

  onOpenUsers(e) {
    const code = e.currentTarget.dataset.code;
    const label = e.currentTarget.dataset.label;
    if (!code) return;
    wx.navigateTo({
      url: '/pages/source-users/source-users?code=' + encodeURIComponent(code) +
        '&label=' + encodeURIComponent(label || '')
    });
  },
  // 旧抽屉弹窗方法已废弃，保留空函数防止 WXML 残留绑定
  onCloseUsers() {},
  onViewUser() {},

  /* ---------------- 工具 ---------------- */
  // 阻止事件冒泡的空函数（WXML modal 层 catchtap 绑定，防止内部点击传到 mask）
  onStopTap() { /* noop: 阻止冒泡 */ }
});
