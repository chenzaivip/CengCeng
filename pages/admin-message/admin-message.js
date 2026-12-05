// pages/admin-message/admin-message.js —— 管理员发送站内消息（支持图片）
// target=user：发送给指定用户；target=activity：群发给某活动的全部报名用户
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');

const TITLE_MAX = 30;
const DESC_MAX = 200;

Page({
  data: {
    target: 'user', // user / activity / team
    targetId: '',   // userId / activityId / teamId
    activityId: '', // team 模式下需要活动 id 来查小队成员
    // 接收人信息
    loaded: false,
    loadError: false,
    receiver: null,   // user 目标：{nickname, avatar, accountText}
    activity: null,   // activity 目标：{title, cover}
    team: null,       // team 目标：{name, count}
    recipientUserIds: [], // 精确接收人 ID 列表（三种模式通用）
    recipientCount: 0,
    recipientNames: '',
    // 表单
    title: '',
    desc: '',
    images: [],
    msgType: 'system',
    typeOptions: [
      { value: 'system', label: '系统消息', active: true },
      { value: 'activity', label: '活动通知', active: false }
    ],
    titleMax: TITLE_MAX,
    descMax: DESC_MAX,
    sending: false,
    uploadingImage: false
  },

  onLoad(options) {
    const target = (options && options.target) || 'user';
    // 同时兼容多种 URL 参数命名：
    //  - 单人定向（admin-users 跳）：?target=user&id=userId
    //  - 活动群发（activity-members 跳）：?target=activity&id=activityId
    //  - 小队群发（team-manage 跳）：?target=team&activityId=xxx&teamId=yyy
    let id = (options && options.id) || '';
    if (!id && target === 'team') id = (options && options.teamId) || '';
    const activityId = (options && options.activityId) || '';
    this.setData({ target: target, targetId: id, activityId: activityId });
    if (!id || !usersMock.currentAdmin()) {
      this.setData({ loaded: true, loadError: true });
      return;
    }
    this.loadTarget();
  },

  loadTarget() {
    this.setData({ loaded: false, loadError: false });
    if (this.data.target === 'user') {
      request.get('/admin/users/' + this.data.targetId)
        .then((user) => {
          this.setData({
            loaded: true,
            receiver: {
              nickname: user.nickname,
              avatar: user.avatar,
              gender: user.gender || '',
              accountText: user.phone ? ('📱 ' + user.phone) : '微信用户'
            },
            recipientUserIds: [user.id],
            recipientCount: 1,
            recipientNames: user.nickname
          });
        })
        .catch(() => { this.setData({ loaded: true, loadError: true }); });
    } else if (this.data.target === 'team') {
      // 小队内群发：先查活动成员 → 定位到小队 → 取 memberIds
      request.get('/admin/activities/' + this.data.activityId + '/members')
        .then((res) => {
          const teams = res.teams || [];
          const team = teams.find((t) => t.id === this.data.targetId);
          if (!team) {
            console.error('[admin-message] team branch: team not found in res.teams', {
              targetId: this.data.targetId,
              activityId: this.data.activityId,
              teamsCount: teams.length,
              teamIds: teams.map((t) => t.id)
            });
            this.setData({ loaded: true, loadError: true });
            wx.showToast({ title: '小队不存在', icon: 'none' });
            return;
          }
          const ids = (team.memberIds || []).slice();
          const allMembers = res.members || [];
          const names = ids.map((mid) => {
            const m = allMembers.find((x) => x.id === mid);
            return m ? m.nickname : '';
          }).filter(Boolean);
          let preview = names.slice(0, 3).join('、');
          if (names.length > 3) preview += ' 等';
          this.setData({
            loaded: true,
            team: { name: team.name, count: ids.length },
            recipientUserIds: ids,
            recipientCount: ids.length,
            recipientNames: preview || '小队暂无成员'
          });
        })
        .catch(() => { this.setData({ loaded: true, loadError: true }); });
    } else {
      // target === 'activity'
      request.get('/admin/activities/' + this.data.targetId + '/members')
        .then((res) => {
          const allMembers = res.members || [];
          const names = allMembers.map((m) => m.nickname);
          let preview = names.slice(0, 3).join('、');
          if (names.length > 3) preview += ' 等';
          const ids = allMembers.map((m) => m.id);
          this.setData({
            loaded: true,
            activity: res.activity,
            recipientUserIds: ids,
            recipientCount: ids.length,
            recipientNames: preview || '暂无报名用户'
          });
        })
        .catch(() => { this.setData({ loaded: true, loadError: true }); });
    }
  },

  onRetry() { this.loadTarget(); },

  onTitleInput(e) {
    this.setData({ title: e.detail.value });
  },

  onDescInput(e) {
    this.setData({ desc: e.detail.value });
  },

  onSelectType(e) {
    const value = e.currentTarget.dataset.value;
    const typeOptions = this.data.typeOptions.map((item) => ({
      value: item.value,
      label: item.label,
      active: item.value === value
    }));
    this.setData({ msgType: value, typeOptions: typeOptions });
  },

  // 选图（最多 3 张，已选不超过 3 张时可继续选）
  onChooseImage() {
    const remaining = Math.max(0, 3 - this.data.images.length);
    if (remaining <= 0) {
      wx.showToast({ title: '最多 3 张图片', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      sizeType: ['compressed'],
      success: (res) => {
        const newFiles = (res.tempFiles || []).map((f) => f.tempFilePath);
        this.setData({ images: this.data.images.concat(newFiles).slice(0, 3) });
      }
    });
  },

  // 删除已选图片
  onRemoveImage(e) {
    const idx = Number(e.currentTarget.dataset.index);
    const list = this.data.images.slice();
    list.splice(idx, 1);
    this.setData({ images: list });
  },

  // 把临时图片上传到云存储，返回上传后的 fileID 数组
  uploadImages(tempFiles) {
    if (!tempFiles || tempFiles.length === 0) return Promise.resolve([]);
    this.setData({ uploadingImage: true });
    wx.showLoading({ title: '上传图片…', mask: true });

    const uploadOne = (path, i) => new Promise((resolve, reject) => {
      const cloudPath = 'messages/admin/' + Date.now() + '_' + i + '.jpg';
      wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: path,
        success: (res) => resolve(res.fileID),
        fail: reject
      });
    });
    return Promise.all(tempFiles.map((p, i) => uploadOne(p, i)))
      .then((fileIDs) => {
        wx.hideLoading();
        this.setData({ uploadingImage: false });
        return fileIDs;
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ uploadingImage: false });
        console.error('[admin-message] uploadImages failed:', err);
        throw err;
      });
  },

  onSend() {
    if (this.data.sending) return;
    const title = (this.data.title || '').trim();
    const desc = (this.data.desc || '').trim();
    if (!title) {
      wx.showToast({ title: '请填写消息标题', icon: 'none' });
      return;
    }
    if (!desc) {
      wx.showToast({ title: '请填写消息内容', icon: 'none' });
      return;
    }
    if (this.data.recipientUserIds.length === 0) {
      wx.showToast({ title: '暂无可发送的接收人', icon: 'none' });
      return;
    }
    const targetLabel = this.data.target === 'team'
      ? ('小队「' + (this.data.team ? this.data.team.name : '') + '」')
      : (this.data.target === 'activity'
          ? ('活动「' + (this.data.activity ? this.data.activity.title : '') + '」的全部报名用户')
          : ('用户「' + (this.data.receiver ? this.data.receiver.nickname : '') + '」'));
    const picTip = this.data.images.length > 0 ? ('（含' + this.data.images.length + '张图片）') : '';
    wx.showModal({
      title: '确认发送',
      content: '确定向' + targetLabel + '发送这条站内消息' + picTip + '吗？',
      confirmText: '发送',
      confirmColor: '#5B9BFF',
      success: (res) => { if (res.confirm) this.doSend(); }
    });
  },

  doSend() {
    this.setData({ sending: true });
    wx.showLoading({ title: '发送中…', mask: true });
    const uploadPromise = (this.data.images.length > 0)
      ? this.uploadImages(this.data.images)
      : Promise.resolve([]);

    uploadPromise
      .then((fileIDs) => {
        const payload = {
          userIds: this.data.recipientUserIds.slice(), // 精确接收人数组
          title: (this.data.title || '').trim(),
          desc: (this.data.desc || '').trim(),
          type: this.data.msgType
        };
        if (fileIDs.length > 0) payload.images = fileIDs;
        // 三种目标统一走 adminSend 精确 userIds 接口
        return request.post('/admin/messages', payload);
      })
      .then((result) => {
        wx.hideLoading();
        this.setData({ sending: false });
        wx.showToast({ title: '已发送给 ' + result.sentCount + ' 人', icon: 'success' });
        setTimeout(() => wx.navigateBack({ delta: 1 }), 900);
      })
      .catch((err) => {
        wx.hideLoading();
        this.setData({ sending: false });
        wx.showToast({ title: err.message || '发送失败，请重试', icon: 'none' });
      });
  }
});
