/**
 * pages/team-manage —— 小队二级管理页
 * 从 activity-members 点击小队卡片跳入，承载小队的完整编辑能力：
 *  - 小队名称 / 对外展示地址 / 暗号 / 地图定位（wx.chooseLocation）
 *  - 成员列表：头像、昵称、手机号（默认掩码，点眼睛展开）、移出
 *  - 加入成员入口（从活动未分配成员里选）
 *  - 小队内群发消息按钮
 *  - 解散小队
 */
const request = require('../../utils/request');

function maskPhone(phone) {
  if (!phone) return '';
  const s = String(phone);
  if (s.length < 7) return s;
  return s.slice(0, 3) + '****' + s.slice(-4);
}

Page({
  data: {
    activityId: '',
    teamId: '',
    activityTitle: '',
    name: '',
    address: '',
    code: '',
    latitude: 0,
    longitude: 0,
    locPicked: false,
    members: [],
    memberIds: [],
    allMembers: [],
    unassignedMembers: [],
    // 手机号展开状态：key = memberId，value = true 时显示完整号码
    revealedPhones: {},
    loading: true,
    saving: false,
    showAddMember: false,
    selectedMemberId: '',
    // 本局专属群二维码（小队级字段，存在当前 team.groupQr 上，每个小队独立）
    groupQr: '',
    uploadingQr: false
  },

  onLoad(query) {
    if (!query.activityId || !query.teamId) {
      wx.showToast({ title: '参数缺失', icon: 'none' });
      setTimeout(() => wx.navigateBack({ delta: 1 }), 500);
      return;
    }
    this.setData({ activityId: query.activityId, teamId: query.teamId });
    this.loadData();
  },
  /**
   * 页面恢复可见时：
   *  - wx.chooseLocation（原生地图选点）返回：onShow 必触发，但此时刚 setData 完新坐标，
   *    如果立刻 loadData 会把云端旧值覆盖掉。历史上用 boolean flag 守卫，但 Android 端
   *    success 回调 / onShow 执行顺序不可控，flag 方案多次失效。
   *    → 彻底从 onShow 里移除通用 loadData，只在明确"需要刷新"的场景下才拉。
   *  - admin-message 子页返回：需要刷新成员列表（新消息提示等），跳前设 _needsRefresh。
   */
  onShow() {
    if (this._needsRefresh) {
      this._needsRefresh = false;
      if (this.data.activityId && this.data.teamId) this.loadData();
    }
  },

  /* ===================== 数据加载 ===================== */
  async loadData() {
    this.setData({ loading: true });
    try {
      const res = await request.get('/admin/activities/' + this.data.activityId + '/members');
      const activity = res.activity || {};
      const teams = res.teams || [];
      const team = teams.find((t) => t.id === this.data.teamId);
      if (!team) {
        wx.showToast({ title: '小队已被解散', icon: 'none' });
        setTimeout(() => wx.navigateBack({ delta: 1 }), 800);
        return;
      }
      const allMembers = res.members || [];
      const assignedMap = {};
      teams.forEach((t) => { (t.memberIds || []).forEach((mid) => { assignedMap[mid] = true; }); });
      const unassignedMembers = allMembers.filter((m) => !assignedMap[m.id]);

      // 后端 teamSummary 里的成员可能没带 phone，
      // 用同一次请求里带完整资料的 res.members 补回手机号
      const phoneMap = {};
      allMembers.forEach((m) => { if (m.id && m.phone) phoneMap[m.id] = m.phone; });
      // 同时把 team.memberIds 对 allMembers 再补一次完整用户对象
      const memberMap = {};
      allMembers.forEach((m) => { memberMap[m.id] = m; });

      // 为每个成员附加 fullPhone / maskedPhone / displayPhone
      const members = (team.members || []).map((m) => {
        const userProfile = memberMap[m.id] || {};
        const rawPhone = (m && m.phone) || phoneMap[m.id] || userProfile.phone || '';
        const fullPhone = String(rawPhone);
        return Object.assign({}, m, userProfile, {
          fullPhone: fullPhone,
          maskedPhone: maskPhone(fullPhone),
          displayPhone: maskPhone(fullPhone) // 默认掩码
        });
      });

      this.setData({
        loading: false,
        activityTitle: activity.title || '',
        name: team.name || '',
        address: team.address || '',
        code: team.code || '',
        latitude: team.latitude || 0,
        longitude: team.longitude || 0,
        locPicked: !!(team.latitude && team.longitude),
        members: members,
        memberIds: (team.memberIds || []).slice(),
        allMembers: allMembers,
        unassignedMembers: unassignedMembers,
        groupQr: team.groupQr || ''
      });
      wx.setNavigationBarTitle({ title: team.name || '小队管理' });
    } catch (err) {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    }
  },

  /* ===================== 输入 ===================== */
  onNameInput(e) { this.setData({ name: e.detail.value }); },
  onAddressInput(e) { this.setData({ address: e.detail.value }); },
  onCodeInput(e) { this.setData({ code: e.detail.value }); },

  /* ===================== 选定位 ===================== */
  onChooseLocation() {
    wx.chooseLocation({
      success: (res) => {
        const lat = Number(res.latitude) || 0;
        const lng = Number(res.longitude) || 0;
        const patch = {
          latitude: lat,
          longitude: lng,
          locPicked: true
        };
        if (!this.data.address) {
          patch.address = res.name || res.address || '';
        }
        this.setData(patch);
        // 立即持久化到云端——不等用户点保存。
        // 选点操作后最容易触发 onShow/其他刷新，先存再 setData 也没用，
        // 反过来先 setData 再存也挡不住 loadData 覆盖，所以必须 setData + 立即 save 双保险。
        this._persistLocation(lat, lng, patch.address);
      },
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') > -1) return;
        wx.showToast({ title: '打开地图失败', icon: 'none' });
      }
    });
  },

  /** 小队定位变更后立即持久化（避免被后续 loadData 覆盖） */
  _persistLocation(lat, lng, addressIfUpdated) {
    const payload = {
      name: (this.data.name || '').trim(),
      address: (addressIfUpdated !== undefined ? addressIfUpdated : this.data.address || '').trim(),
      code: (this.data.code || '').trim(),
      latitude: lat || 0,
      longitude: lng || 0
    };
    request.put(
      '/admin/activities/' + this.data.activityId + '/teams/' + this.data.teamId,
      payload
    ).then(() => {
      wx.showToast({ title: '已选地图定位', icon: 'none' });
    }).catch((err) => {
      wx.showToast({ title: '定位保存失败，请点保存修改重试：' + (err.message || ''), icon: 'none', duration: 2500 });
    });
  },

  /* ===================== 保存 ===================== */
  onSave() {
    if (this.data.saving) return;
    const name = (this.data.name || '').trim();
    if (!name) {
      wx.showToast({ title: '小队名称不能为空', icon: 'none' });
      return;
    }
    this.setData({ saving: true });
    wx.showLoading({ title: '保存中…', mask: true });
    request.put(
      '/admin/activities/' + this.data.activityId + '/teams/' + this.data.teamId,
      {
        name: name,
        address: (this.data.address || '').trim(),
        code: (this.data.code || '').trim(),
        latitude: this.data.latitude || 0,
        longitude: this.data.longitude || 0
      }
    ).then(() => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: '已保存', icon: 'success' });
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    });
  },

  /* ===================== 手机号切换显示 ===================== */
  onTogglePhone(e) {
    const id = e.currentTarget.dataset.id;
    const revealed = Object.assign({}, this.data.revealedPhones);
    revealed[id] = !revealed[id];
    // 同时更新 members 里的 displayPhone
    const members = this.data.members.map((m) => {
      if (m.id !== id) return m;
      return Object.assign({}, m, {
        displayPhone: revealed[id] ? (m.fullPhone || '') : (m.maskedPhone || '')
      });
    });
    this.setData({ revealedPhones: revealed, members: members });
  },

  /* ===================== 成员管理 ===================== */
  onOpenAddMember() {
    if (this.data.unassignedMembers.length === 0) {
      wx.showToast({ title: '暂无待分配成员', icon: 'none' });
      return;
    }
    this.setData({ showAddMember: true, selectedMemberId: '' });
  },
  onCloseAddMember() { this.setData({ showAddMember: false }); },
  onSelectAddMember(e) { this.setData({ selectedMemberId: e.currentTarget.dataset.id }); },

  onConfirmAddMember() {
    const userId = this.data.selectedMemberId;
    if (!userId) {
      wx.showToast({ title: '请选择要加入的成员', icon: 'none' });
      return;
    }
    wx.showLoading({ title: '加入中…', mask: true });
    request.post(
      '/admin/activities/' + this.data.activityId + '/teams/' + this.data.teamId + '/members',
      { userId: userId }
    ).then(() => {
      wx.hideLoading();
      this.setData({ showAddMember: false, selectedMemberId: '' });
      wx.showToast({ title: '已加入', icon: 'success' });
      this.loadData();
    }).catch((err) => {
      wx.hideLoading();
      wx.showToast({ title: err.message || '操作失败', icon: 'none' });
    });
  },

  onRemoveMember(e) {
    const userId = e.currentTarget.dataset.userId;
    const nickname = e.currentTarget.dataset.nickname;
    wx.showModal({
      title: '移出成员',
      content: '确定将「' + nickname + '」移出本小队？',
      confirmText: '移出',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.del(
          '/admin/activities/' + this.data.activityId + '/teams/' + this.data.teamId + '/members/' + userId
        ).then(() => {
          wx.hideLoading();
          wx.showToast({ title: '已移出', icon: 'success' });
          this.loadData();
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '操作失败', icon: 'none' });
        });
      }
    });
  },

  /* ===================== 小队内群发消息 ===================== */
  onMessageTeam() {
    if (this.data.members.length === 0) {
      wx.showToast({ title: '小队还没有成员', icon: 'none' });
      return;
    }
    // 跳 admin-message 子页后返回时，需要刷新成员列表（消息角标 / 状态可能变化）
    this._needsRefresh = true;
    wx.navigateTo({
      url: '/pages/admin-message/admin-message?target=team&activityId=' + this.data.activityId + '&teamId=' + this.data.teamId
    });
  },

  /* ===================== 解散小队 ===================== */
  onDisband() {
    wx.showModal({
      title: '解散小队',
      content: '解散后小队成员会回到待匹配池，确定吗？',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.del('/admin/activities/' + this.data.activityId + '/teams/' + this.data.teamId)
          .then(() => {
            wx.hideLoading();
            wx.showToast({ title: '已解散', icon: 'success' });
            setTimeout(() => wx.navigateBack({ delta: 1 }), 600);
          })
          .catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
      }
    });
  },

  /* ===================== 本局专属群二维码（小队级，存 team.groupQr，每个小队独立） ===================== */
  onChooseGroupQr() {
    if (this.data.uploadingQr) {
      wx.showToast({ title: '上传中，请稍候', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const temp = (res.tempFiles || [])[0];
        if (!temp) return;
        if (request.USE_CLOUD) {
          this.setData({ uploadingQr: true });
          const ext = (temp.tempFilePath.split('.').pop() || 'png').toLowerCase();
          const cloudPath = 'team-qr/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
          wx.cloud.uploadFile({
            cloudPath: cloudPath,
            filePath: temp.tempFilePath,
            success: (r) => { this._saveTeamGroupQr(r.fileID); },
            fail: () => {
              wx.showToast({ title: '上传失败', icon: 'none' });
              this.setData({ uploadingQr: false });
            }
          });
        } else {
          const fs = wx.getFileSystemManager();
          fs.saveFile({
            tempFilePath: temp.tempFilePath,
            success: (r) => this._saveTeamGroupQr(r.savedFilePath),
            fail: () => this._saveTeamGroupQr(temp.tempFilePath)
          });
        }
      }
    });
  },
  _saveTeamGroupQr(filePath) {
    request.put(
      '/admin/activities/' + this.data.activityId + '/teams/' + this.data.teamId,
      { groupQr: filePath }
    ).then(() => {
      this.setData({ groupQr: filePath, uploadingQr: false });
      wx.showToast({ title: '已上传', icon: 'success' });
    }).catch((err) => {
      this.setData({ uploadingQr: false });
      wx.showToast({ title: err.message || '保存失败', icon: 'none' });
    });
  },
  onRemoveGroupQr() {
    wx.showModal({
      title: '移除本小队群二维码',
      content: '移除后本小队报名成员将无法在活动详情页查看群二维码，确定吗？',
      confirmText: '移除',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        request.put(
          '/admin/activities/' + this.data.activityId + '/teams/' + this.data.teamId,
          { groupQr: '' }
        ).then(() => {
          this.setData({ groupQr: '' });
          wx.showToast({ title: '已移除', icon: 'success' });
        }).catch((err) => {
          wx.showToast({ title: err.message || '操作失败', icon: 'none' });
        });
      }
    });
  },
  onPreviewGroupQr() {
    if (!this.data.groupQr) return;
    wx.previewImage({ urls: [this.data.groupQr] });
  }
});
