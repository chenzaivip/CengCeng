// pages/admin-user-edit/admin-user-edit.js —— 管理员查看 / 修改任意注册用户完整资料
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const format = require('../../utils/format');
const portraitQ = require('../../utils/portrait-questions');

// 预设兴趣标签（与用户自己的资料编辑页保持一致）
const PRESET_TAGS = [
  '美食', '火锅', '烧烤', '日料', '甜品', '奶茶',
  '探店', '桌游', '运动', '旅行', '摄影', '音乐', '电影', '撸猫'
];
// 可选头像 emoji
const AVATAR_OPTIONS = [
  '🐹', '🍊', '🕊️', '🐱', '🐶', '🐼', '🦊', '🐰', '🐻', '🦁',
  '🐸', '🐧', '🦄', '🐝', '🐳', '🌞', '🌙', '⭐', '🍀', '🛡️'
];
const MAX_TAGS = 8;

// 会员类型选项
const VIP_TYPES = [
  { key: 'day', label: '日卡', days: 1 },
  { key: 'month', label: '月卡', days: 30 },
  { key: 'year', label: '年卡', days: 365 },
  { key: 'permanent', label: '永久卡', days: -1 }
];

Page({
  data: {
    id: '',
    loaded: false,
    // 只读账号信息
    userId: '',
    registerType: '',
    role: 'user',
    roleText: '',
    roleBadge: 'user',
    portraitDone: false,
    portraitText: '未完成',
    portraitRows: [],
    // 社交心愿（只读，仅管理员可见）
    wishDone: false,
    wishText: '未完成',
    wishEnergyText: '',
    wishPurposes: [],
    wishPurposesText: '',
    gender: '',
    genderText: '',
    banned: false,
    canBan: true,
    hasPassword: false,
    creditScore: 100,
    vipPermanent: false,
    monthCardExpireAt: 0,
    vipExpireText: '未开通',
    // 学生认证状态：'' 未认证 / pending 审核中 / approved 已通过 / rejected 已拒绝
    studentCertStatus: '',
    studentCertStatusText: '未认证',
    studentCertImage: '',
    studentCertRejectReason: '',
    certSaving: false,
    // 可编辑字段
    avatar: '🐹',
    avatarOptions: AVATAR_OPTIONS,
    nickname: '',
    phone: '',
    password: '',
    bio: '',
    adminNote: '',
    presetTags: [],
    selectedTags: [],
    // 信誉分编辑
    creditInput: '',
    creditDelta: '',
    // 会员编辑
    vipTypes: VIP_TYPES,
    vipType: 'month',
    vipCustomDays: '',
    vipExpireDate: '',   // yyyy-MM-dd
    vipExpireTime: '',   // HH:mm
    saving: false
  },

  onLoad(options) {
    const id = (options && options.id) || '';
    this.setData({ id: id });

    // 实时管理员鉴权
    if (!usersMock.currentAdmin()) {
      wx.showToast({ title: '无管理员权限', icon: 'none' });
      setTimeout(() => {
        wx.navigateBack({ delta: 1, fail: () => {
          wx.switchTab({ url: '/pages/index/index' });
        }});
      }, 600);
      return;
    }
    this.loadUser(id);
  },

  /* ---------------- 加载用户完整资料 ---------------- */
  loadUser(id) {
    wx.showLoading({ title: '加载中…', mask: true });
    request.get('/admin/users/' + id).then((user) => {
      wx.hideLoading();
      const selectedTags = user.tags || [];
      const gender = user.gender || '';
      const genderText = gender === 'male' ? '男' : gender === 'female' ? '女' : '未填写';
      const vipExpireText = this.formatVipExpire(user);
      const expire = user.monthCardExpireAt || 0;
      const dt = expire ? new Date(expire) : new Date(Date.now() + 30 * 86400000);
      const pad = (n) => (n < 10 ? '0' + n : '' + n);
      const role = user.role || 'user';
      const roleText = role === 'super' ? '超级管理员' : role === 'admin' ? '管理员' : '普通用户';
      const isAdminRole = role === 'admin' || role === 'super';
      this.setData({
        loaded: true,
        userId: user.id,
        registerType: user.registerType,
        role: role,
        roleText: roleText,
        roleBadge: isAdminRole ? 'admin' : 'user',
        portraitDone: !!user.portraitDone,
        portraitText: user.portraitDone
          ? '已完成（' + format.formatFull(user.portraitDone) + '）'
          : '未完成',
        portraitRows: user.portrait ? portraitQ.formatPortraitRows(user.portrait) : [],
        wishDone: !!user.wishDone,
        wishText: user.wishDone
          ? '已完成（' + format.formatFull(user.wishDone) + '）'
          : '未完成',
        wishEnergyText: user.socialWish && user.socialWish.energy
          ? (user.socialWish.energy === 'E' ? 'E人（主动开启话题）' : 'I人（偏安静慢热）')
          : '',
        // 兼容旧数据 purpose 单选字段
        wishPurposes: user.socialWish
          ? (user.socialWish.purposes ||
             (user.socialWish.purpose ? [user.socialWish.purpose] : []))
          : [],
        // WXML {{}} 不支持 .join() 方法调用，需在 JS 侧预拼接为文本
        wishPurposesText: (user.socialWish
          ? (user.socialWish.purposes ||
             (user.socialWish.purpose ? [user.socialWish.purpose] : []))
          : []).join('、'),
        gender: gender,
        genderText: genderText,
        banned: !!user.banned,
        canBan: !isAdminRole,
        hasPassword: !!user.hasPassword,
        creditScore: typeof user.creditScore === 'number' ? user.creditScore : 100,
        creditInput: String(typeof user.creditScore === 'number' ? user.creditScore : 100),
        vipPermanent: !!user.vipPermanent,
        monthCardExpireAt: expire,
        vipExpireText: vipExpireText,
        studentCertStatus: user.studentCertStatus || '',
        studentCertStatusText: ({
          pending: '审核中',
          approved: '已通过',
          rejected: '已拒绝'
        })[user.studentCertStatus] || '未认证',
        studentCertImage: user.studentCertImage || '',
        studentCertRejectReason: user.studentCertRejectReason || '',
        vipExpireDate: dt.getFullYear() + '-' + pad(dt.getMonth() + 1) + '-' + pad(dt.getDate()),
        vipExpireTime: pad(dt.getHours()) + ':' + pad(dt.getMinutes()),
        avatar: user.avatar || '🐹',
        nickname: user.nickname || '',
        phone: user.phone || '',
        password: '',
        bio: user.bio || '',
        adminNote: user.adminNote || '',
        // 注册来源（仅管理员可见）
        sourceLabel: user.source ? (user.source.label || user.source.code) : '',
        sourceCode: user.source ? (user.source.code || '') : '',
        sourceRegisteredAt: (user.source && user.source.registeredAt) ? format.formatFull(user.source.registeredAt) : '',
        selectedTags: selectedTags,
        presetTags: this.buildPresetTags(selectedTags)
      });
    }).catch((err) => {
      wx.hideLoading();
      wx.showToast({ title: err.message || '用户加载失败', icon: 'none' });
    });
  },

  formatVipExpire(user) {
    if (user.vipPermanent) return '永久会员';
    if (user.monthCardExpireAt && user.monthCardExpireAt > Date.now()) {
      return format.formatFull(user.monthCardExpireAt);
    }
    return '未开通';
  },

  /* ---------------- 兴趣标签数据（WXML 不支持函数调用，预算选中态） ---------------- */
  buildPresetTags(selected) {
    return PRESET_TAGS.map((name) => ({
      name: name,
      active: selected.indexOf(name) > -1
    }));
  },
  updateSelectedTags(selected) {
    this.setData({
      selectedTags: selected,
      presetTags: this.buildPresetTags(selected)
    });
  },

  /* ---------------- 表单交互 ---------------- */
  onAvatarTap(e) {
    this.setData({ avatar: e.currentTarget.dataset.avatar });
  },
  // 从相册选择图片作为头像（与资料编辑页一致）
  onChooseImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const tempFile = res.tempFiles && res.tempFiles[0];
        if (!tempFile) return;

        if (request.USE_CLOUD) {
          // 云模式：上传到云存储，得到跨用户可访问的 cloud:// fileID
          wx.showLoading({ title: '上传中…', mask: true });
          const extMatch = /\.(\w+)$/.exec(tempFile.tempFilePath || '');
          const ext = (extMatch && extMatch[1]) || 'png';
          const cloudPath = 'avatars/' + Date.now() + '-' +
            Math.random().toString(36).slice(2, 8) + '.' + ext;
          wx.cloud.uploadFile({
            cloudPath: cloudPath,
            filePath: tempFile.tempFilePath,
            success: (up) => {
              wx.hideLoading();
              this.setData({ avatar: up.fileID });
            },
            fail: () => {
              wx.hideLoading();
              wx.showToast({ title: '头像上传失败，请重试', icon: 'none' });
            }
          });
          return;
        }

        // Mock 模式：保存为持久化本地文件
        const fs = wx.getFileSystemManager();
        fs.saveFile({
          tempFilePath: tempFile.tempFilePath,
          success: (saved) => this.setData({ avatar: saved.savedFilePath }),
          fail: () => this.setData({ avatar: tempFile.tempFilePath })
        });
      }
    });
  },
  onNicknameInput(e) {
    this.setData({ nickname: e.detail.value });
  },
  onPhoneInput(e) {
    // 仅允许数字
    this.setData({ phone: e.detail.value.replace(/[^\d]/g, '') });
  },
  onPasswordInput(e) {
    this.setData({ password: e.detail.value });
  },
  onBioInput(e) {
    this.setData({ bio: e.detail.value });
  },
  onNoteInput(e) {
    this.setData({ adminNote: e.detail.value });
  },

  onToggleTag(e) {
    const tag = e.currentTarget.dataset.tag;
    const selected = this.data.selectedTags.slice();
    const idx = selected.indexOf(tag);
    if (idx > -1) {
      selected.splice(idx, 1);
    } else {
      if (selected.length >= MAX_TAGS) {
        wx.showToast({ title: '最多选择 ' + MAX_TAGS + ' 个饮食偏好', icon: 'none' });
        return;
      }
      selected.push(tag);
    }
    this.updateSelectedTags(selected);
  },

  onAddCustomTag() {
    if (this.data.selectedTags.length >= MAX_TAGS) {
      wx.showToast({ title: '最多添加 ' + MAX_TAGS + ' 个饮食偏好', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '添加饮食偏好',
      editable: true,
      placeholderText: '如：露营、剧本杀、螺蛳粉',
      success: (res) => {
        if (!res.confirm) return;
        const tag = (res.content || '').trim();
        if (!tag) return;
        if (tag.length > 8) {
          wx.showToast({ title: '标签最多 8 个字', icon: 'none' });
          return;
        }
        if (this.data.selectedTags.indexOf(tag) > -1) {
          wx.showToast({ title: '该标签已存在', icon: 'none' });
          return;
        }
        this.updateSelectedTags(this.data.selectedTags.concat(tag));
      }
    });
  },

  onRemoveTag(e) {
    const tag = e.currentTarget.dataset.tag;
    this.updateSelectedTags(this.data.selectedTags.filter((item) => item !== tag));
  },

  /* ---------------- 保存修改 ---------------- */
  onSave() {
    if (this.data.saving) return;

    const nickname = (this.data.nickname || '').trim();
    if (!nickname) {
      wx.showToast({ title: '请填写昵称', icon: 'none' });
      return;
    }
    const phone = (this.data.phone || '').trim();
    if (phone && !/^1\d{10}$/.test(phone)) {
      wx.showToast({ title: '手机号格式不正确', icon: 'none' });
      return;
    }

    this.setData({ saving: true });
    wx.showLoading({ title: '保存中…', mask: true });

    request.put('/admin/users/' + this.data.id, {
      avatar: this.data.avatar,
      nickname: nickname,
      phone: phone,
      password: this.data.password, // 空字符串服务端会忽略，不修改原密码
      bio: (this.data.bio || '').trim(),
      tags: this.data.selectedTags,
      adminNote: (this.data.adminNote || '').trim()
    }).then(() => {
      wx.hideLoading();
      this.setData({ saving: false, password: '' });
      wx.showToast({ title: '保存成功', icon: 'success' });
      // 返回上一页（报名管理 / 用户列表），其 onShow 会自动刷新
      setTimeout(() => {
        wx.navigateBack({ delta: 1 });
      }, 700);
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '保存失败，请重试', icon: 'none' });
    });
  },

  /* ---------------- 快捷封禁 / 恢复（与用户列表同一接口） ---------------- */
  onToggleBan() {
    const willBan = !this.data.banned;
    wx.showModal({
      title: willBan ? '禁止报名' : '恢复报名',
      content: willBan
        ? '确定禁止该用户报名所有活动吗？'
        : '确定恢复该用户的报名资格吗？',
      confirmText: willBan ? '禁止' : '恢复',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/admin/users/' + this.data.id + '/ban', { banned: willBan })
          .then(() => {
            wx.hideLoading();
            this.setData({ banned: willBan });
            wx.showToast({ title: willBan ? '已禁止报名' : '已恢复报名', icon: 'success' });
          })
          .catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
      }
    });
  },

  /* ---------------- 信誉分管理 ---------------- */
  onCreditInput(e) {
    this.setData({ creditInput: e.detail.value.replace(/[^\d-]/g, '') });
  },
  onCreditDeltaInput(e) {
    this.setData({ creditDelta: e.detail.value.replace(/[^\d-]/g, '') });
  },
  onSetCredit() {
    const score = parseInt(this.data.creditInput, 10);
    if (isNaN(score)) {
      wx.showToast({ title: '请输入信誉分', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '保存中…', mask: true });
    request.put('/admin/users/' + this.data.id + '/credit', { score: score })
      .then((res) => {
        wx.hideLoading();
        this.setData({ creditScore: res.creditScore, creditInput: String(res.creditScore) });
        wx.showToast({ title: '信誉分已更新', icon: 'success' });
      })
      .catch((err) => {
        wx.hideLoading();
        wx.showToast({ title: err.message || '操作失败', icon: 'none' });
      });
  },
  onAdjustCredit() {
    const delta = parseInt(this.data.creditDelta, 10);
    if (isNaN(delta)) {
      wx.showToast({ title: '请输入调整值', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '处理中…', mask: true });
    request.post('/admin/users/' + this.data.id + '/credit/adjust', { delta: delta })
      .then((res) => {
        wx.hideLoading();
        this.setData({ creditScore: res.creditScore, creditInput: String(res.creditScore), creditDelta: '' });
        wx.showToast({ title: (delta > 0 ? '+' : '') + delta + ' 信誉分', icon: 'success' });
      })
      .catch((err) => {
        wx.hideLoading();
        wx.showToast({ title: err.message || '操作失败', icon: 'none' });
      });
  },

  /* ---------------- 会员管理 ---------------- */
  onVipTypeTap(e) {
    this.setData({ vipType: e.currentTarget.dataset.key });
  },
  onVipDaysInput(e) {
    this.setData({ vipCustomDays: e.detail.value.replace(/[^\d]/g, '') });
  },
  onVipExpireDateChange(e) {
    this.setData({ vipExpireDate: e.detail.value });
  },
  onVipExpireTimeChange(e) {
    this.setData({ vipExpireTime: e.detail.value });
  },

  onGiftVip() {
    const type = this.data.vipType;
    const days = this.data.vipCustomDays ? parseInt(this.data.vipCustomDays, 10) : undefined;
    const vip = this.data.vipTypes.find((t) => t.key === type);
    const label = vip ? vip.label : type;
    const daysText = type === 'permanent' ? '永久' : (days || vip.days) + ' 天';
    wx.showModal({
      title: '赠送会员',
      content: '确定赠送「' + label + '」(' + daysText + ')给该用户吗？',
      confirmText: '赠送',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/admin/users/' + this.data.id + '/vip', {
          action: 'gift', type: type, days: days
        }).then((r) => {
          wx.hideLoading();
          this.setData({
            vipPermanent: r.vipPermanent,
            monthCardExpireAt: r.monthCardExpireAt,
            vipExpireText: this.formatVipExpire(r),
            vipCustomDays: ''
          });
          wx.showToast({ title: '会员已赠送', icon: 'success' });
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '操作失败', icon: 'none' });
        });
      }
    });
  },

  onSetVipExpire() {
    const dt = new Date(this.data.vipExpireDate + ' ' + this.data.vipExpireTime);
    if (isNaN(dt.getTime())) {
      wx.showToast({ title: '请选择有效的到期时间', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '处理中…', mask: true });
    request.post('/admin/users/' + this.data.id + '/vip', {
      action: 'setExpire', expireAt: dt.getTime()
    }).then((r) => {
      wx.hideLoading();
      this.setData({
        vipPermanent: r.vipPermanent,
        monthCardExpireAt: r.monthCardExpireAt,
        vipExpireText: this.formatVipExpire(r)
      });
      wx.showToast({ title: '到期时间已更新', icon: 'success' });
    }).catch((err) => {
      wx.hideLoading();
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    });
  },

  onCancelVip() {
    wx.showModal({
      title: '取消会员',
      content: '确定取消该用户的会员资格吗？',
      confirmText: '取消会员',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/admin/users/' + this.data.id + '/vip', { action: 'cancel' })
          .then((r) => {
            wx.hideLoading();
            this.setData({
              vipPermanent: r.vipPermanent,
              monthCardExpireAt: r.monthCardExpireAt,
              vipExpireText: '未开通'
            });
            wx.showToast({ title: '会员已取消', icon: 'success' });
          })
          .catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
      }
    });
  },

  /* ---------------- 学生认证管理 ---------------- */
  // 预览学信网截图
  onPreviewCertImage() {
    if (!this.data.studentCertImage) return;
    wx.previewImage({ urls: [this.data.studentCertImage] });
  },

  // 本地同步认证状态文案
  setCertState(status) {
    const textMap = { pending: '审核中', approved: '已通过', rejected: '已拒绝' };
    this.setData({
      studentCertStatus: status,
      studentCertStatusText: textMap[status] || '未认证',
      studentCertRejectReason: ''
    });
  },

  // 通过 / 激活 / 为未认证用户直接认证
  onApproveCert() {
    if (this.data.certSaving) return;
    const isPending = this.data.studentCertStatus === 'pending';
    wx.showModal({
      title: isPending ? '通过学生认证' : '激活学生认证',
      content: isPending
        ? '确定通过该用户的学生认证吗？'
        : '确定直接将该用户设为学生认证已通过吗？无需用户上传学信网截图。',
      confirmText: '通过认证',
      confirmColor: '#34C759',
      success: (res) => {
        if (!res.confirm) return;
        this.submitCertStatus('approved', '已通过认证');
      }
    });
  },

  // 取消认证（已通过 → 未认证，用户可重新提交申请）
  onCancelCert() {
    if (this.data.certSaving) return;
    wx.showModal({
      title: '取消学生认证',
      content: '确定取消该用户的学生认证吗？取消后该用户可重新提交认证申请。',
      confirmText: '取消认证',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        this.submitCertStatus('', '已取消认证');
      }
    });
  },

  submitCertStatus(status, okText) {
    this.setData({ certSaving: true });
    wx.showLoading({ title: '处理中…', mask: true });
    request.post('/admin/student-certs/' + this.data.id + '/status', { status: status })
      .then(() => {
        wx.hideLoading();
        this.setData({ certSaving: false });
        this.setCertState(status);
        wx.showToast({ title: okText, icon: 'success' });
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ certSaving: false });
        wx.showToast({ title: err.message || '操作失败', icon: 'none' });
      });
  }
});
