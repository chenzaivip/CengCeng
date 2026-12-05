// pages/profile-edit/profile-edit.js —— 个人资料编辑
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const app = getApp();

// 预设兴趣标签
const PRESET_TAGS = [
  '美食', '火锅', '烧烤', '日料', '甜品', '奶茶',
  '探店', '桌游', '运动', '旅行', '摄影', '音乐', '电影', '撸猫'
];
const MAX_TAGS = 8; // 最多选择/添加的标签数

Page({
  data: {
    avatar: '🐹',
    avatarChanged: false, // 本次进入页面后是否主动更换过头像（用于操作日志精准记录）
    nickname: '',
    gender: '',
    genderLocked: false, // 性别仅可修改一次，改过即锁定
    genderText: '',
    phone: '',
    bio: '',
    portraitDone: false, // 自画像问卷是否已完成
    portraitText: '',
    hasPortraitResult: false, // 是否已生成一句话画像
    // WXML 表达式不支持函数调用，预设标签预算为 { name, active } 结构
    presetTags: [],
    selectedTags: [], // 已选标签（含自定义）
    saving: false
  },

  onLoad() {
    const user = auth.getCurrentUser();
    if (!user) {
      // 未登录直接进入：跳登录并记录回跳
      auth.requireLogin('/pages/profile-edit/profile-edit');
      return;
    }
    const selectedTags = (user.tags || []).slice();
    this.setData({
      avatar: user.avatar || '🐹',
      nickname: user.nickname || '',
      gender: user.gender || '',
      genderLocked: !!user.genderModified,
      genderText: this.genderLabel(user.gender),
      phone: user.phone || '',
      bio: user.bio || '',
      selectedTags: selectedTags,
      presetTags: this.buildPresetTags(selectedTags)
    });
    this.refreshPortrait();
  },

  onShow() {
    // 从自画像问卷页返回时刷新完成状态
    this.refreshPortrait();
  },

  // 刷新自画像问卷完成状态展示
  refreshPortrait() {
    const user = auth.getCurrentUser();
    const done = !!user && !!user.portraitDone;
    const result = user && user.portraitResult ? user.portraitResult : null;
    let text = done ? '已完成' : '未完成，去填写';
    // 已生成一句话画像时展示画像名称
    if (result && result.name) text = result.name;
    this.setData({
      portraitDone: done,
      hasPortraitResult: !!result,
      portraitText: text
    });
  },

  // 点击自画像条目：已有画像结果 → 画像展示页；否则进入问卷
  goPortrait() {
    if (this.data.hasPortraitResult) {
      wx.navigateTo({ url: '/subportrait/pages/portrait-result/portrait-result' });
      return;
    }
    wx.navigateTo({ url: '/subportrait/pages/portrait/portrait' });
  },

  // 性别枚举 → 展示文案
  genderLabel(gender) {
    if (gender === 'male') return '男';
    if (gender === 'female') return '女';
    return '未设置';
  },

  // 选择性别（仅未锁定时可操作）
  onPickGender(e) {
    if (this.data.genderLocked) return;
    const gender = e.currentTarget.dataset.gender;
    if (gender !== 'male' && gender !== 'female') return;
    this.setData({ gender: gender });
  },

  // 根据已选标签计算预设标签的选中态
  buildPresetTags(selected) {
    return PRESET_TAGS.map((name) => ({
      name: name,
      active: selected.indexOf(name) > -1
    }));
  },

  // 统一更新已选标签并同步预设标签选中态
  updateSelectedTags(selected) {
    this.setData({
      selectedTags: selected,
      presetTags: this.buildPresetTags(selected)
    });
  },

  /* ---------------- 修改头像 ---------------- */
  onChangeAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const tempFile = res.tempFiles && res.tempFiles[0];
        if (!tempFile) return;

        if (request.USE_CLOUD) {
          // 云模式：上传到云存储，得到跨用户可访问的 cloud:// fileID，
          // 头像地址保存到云端后其他用户也能正常展示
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
              this.setData({ avatar: up.fileID, avatarChanged: true });
            },
            fail: () => {
              wx.hideLoading();
              wx.showToast({ title: '头像上传失败，请重试', icon: 'none' });
            }
          });
          return;
        }

        // Mock 模式：保存为持久化本地文件（临时文件路径在重启后可能失效）
        const fs = wx.getFileSystemManager();
        fs.saveFile({
          tempFilePath: tempFile.tempFilePath,
          success: (saved) => {
            this.setData({ avatar: saved.savedFilePath, avatarChanged: true });
          },
          fail: () => {
            // 保存失败时退而使用临时路径，本次会话仍可预览
            this.setData({ avatar: tempFile.tempFilePath, avatarChanged: true });
          }
        });
      },
      fail: () => {
        // 用户取消选择时不做任何提示
      }
    });
  },

  /* ---------------- 输入昵称 / 简介 ---------------- */
  onNicknameInput(e) {
    this.setData({ nickname: e.detail.value });
  },
  onBioInput(e) {
    this.setData({ bio: e.detail.value });
  },

  /* ---------------- 兴趣标签 ---------------- */
  // 点击预设标签：多选切换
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

  // 添加自定义标签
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
        const selected = this.data.selectedTags.concat(tag);
        this.updateSelectedTags(selected);
      }
    });
  },

  // 删除已选标签
  onRemoveTag(e) {
    const tag = e.currentTarget.dataset.tag;
    const selected = this.data.selectedTags.filter((item) => item !== tag);
    this.updateSelectedTags(selected);
  },

  /* ---------------- 保存 ---------------- */
  onSave() {
    if (this.data.saving) return;

    const nickname = (this.data.nickname || '').trim();
    // 昵称为空时禁止保存
    if (!nickname) {
      wx.showToast({ title: '请填写昵称', icon: 'none' });
      return;
    }

    this.setData({ saving: true });
    wx.showLoading({ title: '保存中…', mask: true });

    const payload = {
      avatar: this.data.avatar,
      avatarChanged: this.data.avatarChanged,
      nickname: nickname,
      bio: (this.data.bio || '').trim(),
      tags: this.data.selectedTags
    };
    // 性别未锁定时一并提交（后端强校验「仅可修改一次」）
    if (!this.data.genderLocked && this.data.gender) {
      payload.gender = this.data.gender;
    }

    request.put('/user', payload).then((user) => {
      wx.hideLoading();
      this.setData({
        saving: false,
        // 服务端已记录本次修改，立即锁定性别并刷新展示
        genderLocked: !!user.genderModified,
        genderText: this.genderLabel(user.gender)
      });
      // 同步全局登录态
      app.globalData.userInfo = user;
      wx.showToast({ title: '保存成功', icon: 'success' });
      // 返回「我的」页，其 onShow 会自动刷新展示
      setTimeout(() => {
        wx.navigateBack({ delta: 1 });
      }, 700);
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '保存失败，请重试', icon: 'none' });
    });
  }
});
