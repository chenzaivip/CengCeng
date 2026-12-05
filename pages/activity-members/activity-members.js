// pages/activity-members/activity-members.js —— 管理员活动报名成员 / 小队概览
// 小队的完整编辑能力（名称/地址/暗号/定位/成员管理/解散）已下沉到子页 team-manage
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const format = require('../../utils/format');
const avatarUtil = require('../../utils/avatar');

function formatSignupAnswers(answers) {
  if (!answers) return null;
  const dietary = answers.dietary || {};
  let dietText = '无';
  if (dietary.enabled) {
    const parts = (dietary.items || []).slice();
    if (dietary.other) parts.push('其他：' + dietary.other);
    if (parts.length) dietText = parts.join('、');
  }
  const remarkText = String(answers.remark || '').trim();
  return {
    locText: (answers.locations || []).join('；') || '未选择',
    priceText: answers.price || '未选择',
    dietText: dietText,
    remarkText: remarkText,
    hasRemark: !!remarkText
  };
}

Page({
  data: {
    activityId: '',
    activity: null,
    teams: [],
    members: [],
    loaded: false,
    loadError: false,
    statusTextVal: '',
    typeText: '',
    screening: false,
    isClassic: false,
    isTeamBased: false,
    hasPendingMembers: false,
    // 创建小队表单（极简，只选成员+起名字；地址/暗号/定位到 team-manage 里编辑）
    selectedIds: [],
    teamName: '',
    showTeamForm: false,
    creating: false
  },

  onLoad(options) {
    this.setData({ activityId: (options && options.id) || '' });
  },

  onShow() {
    if (!usersMock.currentAdmin()) {
      wx.showToast({ title: '无管理员权限', icon: 'none' });
      setTimeout(() => {
        wx.navigateBack({ delta: 1, fail: () => { wx.switchTab({ url: '/pages/index/index' }); }});
      }, 600);
      return;
    }
    if (this.data.activityId) this.loadMembers();
  },

  onPullDownRefresh() { this.loadMembers(true); },

  loadMembers(fromPull) {
    this.setData({ loadError: false });
    request.get('/admin/activities/' + this.data.activityId + '/members')
      .then((res) => {
        const members = (res.members || []).map((member) => {
          const signupStatus = member.signupStatus || 'pending';
          const signupInfo = formatSignupAnswers(member.signupAnswers);
          return {
            id: member.id,
            order: member.order,
            avatar: avatarUtil.normalizeAvatar(member.avatar, '🐹'),
            nickname: member.nickname,
            gender: member.gender || '',
            phone: member.phone || '',
            role: member.role,
            banned: member.banned,
            bio: member.bio,
            signupStatus: signupStatus,
            signupStatusText: this.statusLabel(signupStatus),
            isPending: signupStatus === 'pending',
            isSelected: signupStatus === 'selected',
            isRejected: signupStatus === 'rejected',
            isMatched: signupStatus === 'matched',
            isFailed: signupStatus === 'failed',
            teamId: member.teamId || '',
            teamName: member.teamName || '',
            accountText: member.phone ? ('📱 ' + member.phone) : '🐦 微信用户',
            tagText: member.tags && member.tags.length ? member.tags.join(' · ') : '暂无饮食偏好',
            signupInfo: signupInfo,
            hasSignupInfo: !!signupInfo,
            hasCheckin: !!member.checkin,
            checkinText: member.checkin ? format.formatDateTime(member.checkin.time) : '',
            checkinLocText: member.checkin
              ? (Number(member.checkin.latitude).toFixed(6) + ', ' + Number(member.checkin.longitude).toFixed(6))
              : '',
            checkinForced: !!(member.checkin && member.checkin.forced)
          };
        });
        const teams = (res.teams || []).map((team) => ({
          ...team,
          members: (team.members || []).map((m) => ({
            ...m,
            avatar: avatarUtil.normalizeAvatar(m.avatar, '🐹')
          }))
        }));
        this.setData({
          activity: res.activity,
          teams: teams,
          members: members,
          loaded: true,
          isClassic: res.activity.type === 'classic',
          isTeamBased: res.activity.type === 'classic' || res.activity.type === 'theme',
          hasPendingMembers: members.some((m) => m.isPending),
          statusTextVal: format.statusText(res.activity.status),
          typeText: format.typeText(res.activity.type)
        });
      })
      .catch(() => {
        this.setData({ loaded: true, loadError: true });
        wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' });
      })
      .then(() => { if (fromPull) wx.stopPullDownRefresh(); });
  },

  onRetry() { this.loadMembers(); },
  onTapMember(e) {
    wx.navigateTo({ url: '/pages/admin-user-edit/admin-user-edit?id=' + e.currentTarget.dataset.id });
  },
  onMessageActivity(e) {
    wx.navigateTo({ url: '/pages/admin-message/admin-message?target=activity&id=' + ((e.currentTarget.dataset.id) || this.data.activityId) });
  },

  onRemove(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.members.find((item) => item.id === id);
    wx.showModal({
      title: '取消报名',
      content: '确定取消「' + (target ? target.nickname : '该用户') + '」对本活动的报名吗？',
      confirmText: '取消报名',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/admin/activities/' + this.data.activityId + '/members/' + id + '/remove')
          .then((result) => {
            wx.hideLoading();
            wx.showToast({ title: '已取消报名', icon: 'success' });
            if (this.data.activity) {
              this.setData({
                'activity.joinedCount': result.joinedCount,
                'activity.status': result.status,
                statusTextVal: format.statusText(result.status)
              });
            }
            this.loadMembers();
          }).catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
      }
    });
  },

  /* ---------------- 管理员：手动签到 / 取消签到 ---------------- */
  onManualCheckin(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.members.find((item) => item.id === id);
    if (!target) return;
    wx.showModal({
      title: '手动签到',
      content: '确定为「' + target.nickname + '」手动标记已签到吗？\n\n将标注为「⚠️ 强制签到（管理员代签）」。',
      confirmText: '确认代签',
      confirmColor: '#2E7D53',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/admin/activities/' + this.data.activityId + '/members/' + id + '/checkin')
          .then(() => {
            wx.hideLoading();
            wx.showToast({ title: '已手动签到', icon: 'success' });
            this.loadMembers();
          }).catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
      }
    });
  },
  onUncheckin(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.members.find((item) => item.id === id);
    if (!target) return;
    wx.showModal({
      title: '取消签到',
      content: '确定取消「' + target.nickname + '」的签到记录吗？',
      confirmText: '确认取消',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/admin/activities/' + this.data.activityId + '/members/' + id + '/uncheckin')
          .then(() => {
            wx.hideLoading();
            wx.showToast({ title: '已取消签到', icon: 'success' });
            this.loadMembers();
          }).catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
      }
    });
  },

  onScreen(e) {
    if (this.data.screening) return;
    const id = e.currentTarget.dataset.id;
    const status = e.currentTarget.dataset.status;
    const target = this.data.members.find((item) => item.id === id);
    if (!target) return;
    const confirmOpt = {
      selected: { title: '确认入选', content: '确定将「' + target.nickname + '」标记为已入选吗？' },
      rejected: { title: '标记未入选', content: '确定将「' + target.nickname + '」标记为未入选吗？' },
      pending: { title: '重置为待筛选', content: '确定将「' + target.nickname + '」重新置为待筛选吗？' }
    }[status];
    if (!confirmOpt) return;
    wx.showModal({
      title: confirmOpt.title,
      content: confirmOpt.content,
      confirmText: '确定',
      confirmColor: '#5B9BFF',
      success: (res) => { if (!res.confirm) return; this.doScreen(id, status); }
    });
  },

  doScreen(userId, status) {
    this.setData({ screening: true });
    wx.showLoading({ title: '提交中…', mask: true });
    request.post('/admin/activities/' + this.data.activityId + '/members/' + userId + '/screen', { status: status })
      .then((result) => {
        wx.hideLoading();
        this.setData({ screening: false });
        if (this.data.activity && result.activity) {
          this.setData({
            'activity.joinedCount': result.activity.joinedCount,
            'activity.status': result.activity.status,
            statusTextVal: format.statusText(result.activity.status)
          });
        }
        wx.showToast({
          title: status === 'selected' ? '已入选' : (status === 'rejected' ? '已标记未入选' : '已重置待筛选'),
          icon: 'success'
        });
        this.loadMembers();
      }).catch((err) => {
        wx.hideLoading();
        this.setData({ screening: false });
        if (err.code === 1405) wx.showToast({ title: err.message || '入选名额已满', icon: 'none' });
        else wx.showToast({ title: err.message || '操作失败', icon: 'none' });
      });
  },

  /* ===================== 小队概览 ===================== */
  statusLabel(status) {
    return {
      pending: '已报名·组队中',
      matched: '组队成功',
      failed: '组队失败',
      selected: '已入选',
      rejected: '未入选'
    }[status] || status;
  },

  // 点击小队卡片 → 进入小队二级管理页
  onOpenTeamManage(e) {
    const teamId = e.currentTarget.dataset.teamid;
    wx.navigateTo({
      url: '/pages/team-manage/team-manage?activityId=' + this.data.activityId + '&teamId=' + teamId
    });
  },

  onFailMember(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.members.find((m) => m.id === id);
    wx.showModal({
      title: '标记组队失败',
      content: '确定将「' + (target ? target.nickname : '该用户') + '」标记为组队失败吗？',
      confirmText: '标记失败',
      confirmColor: '#E74C3C',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/admin/activities/' + this.data.activityId + '/members/' + id + '/fail')
          .then(() => { wx.hideLoading(); wx.showToast({ title: '已标记组队失败', icon: 'success' }); this.loadMembers(); })
          .catch((err) => { wx.hideLoading(); wx.showToast({ title: err.message || '操作失败', icon: 'none' }); });
      }
    });
  },

  onResetMember(e) {
    const id = e.currentTarget.dataset.id;
    wx.showLoading({ title: '处理中…', mask: true });
    request.post('/admin/activities/' + this.data.activityId + '/members/' + id + '/reset')
      .then(() => { wx.hideLoading(); wx.showToast({ title: '已重置为待组队', icon: 'success' }); this.loadMembers(); })
      .catch((err) => { wx.hideLoading(); wx.showToast({ title: err.message || '操作失败', icon: 'none' }); });
  },

  /* ===================== 创建小队（极简版，只选成员+起名字） ===================== */
  onToggleSelect(e) {
    const id = e.currentTarget.dataset.id;
    let selected = this.data.selectedIds.slice();
    const idx = selected.indexOf(id);
    if (idx > -1) selected.splice(idx, 1); else selected.push(id);
    this.setData({ selectedIds: selected });
  },

  onTeamNameInput(e) { this.setData({ teamName: e.detail.value }); },

  onOpenTeamForm() { this.setData({ showTeamForm: true, teamName: '', selectedIds: [] }); },
  onCloseTeamForm() { this.setData({ showTeamForm: false }); },

  onCreateTeam() {
    if (this.data.creating) return;
    if (this.data.selectedIds.length < 2) {
      wx.showToast({ title: '请至少选择 2 名成员', icon: 'none' });
      return;
    }
    if (this.data.selectedIds.length < 5) {
      wx.showModal({
        title: '小队人数偏少',
        content: '当前选择了 ' + this.data.selectedIds.length + ' 人，建议每队 5-6 人。是否继续创建？',
        confirmText: '继续创建',
        confirmColor: '#5B9BFF',
        success: (res) => { if (res.confirm) this.doCreateTeam(); }
      });
      return;
    }
    this.doCreateTeam();
  },

  doCreateTeam() {
    this.setData({ creating: true });
    wx.showLoading({ title: '创建小队…', mask: true });
    // 创建时先只传 name + memberIds；address/code/lat/lng 留空，
    // 创建后管理员在 team-manage 二级页补全
    request.post('/admin/activities/' + this.data.activityId + '/teams', {
      memberIds: this.data.selectedIds,
      name: this.data.teamName.trim(),
      address: '',
      code: '',
      latitude: 0,
      longitude: 0
    }).then((res) => {
      wx.hideLoading();
      this.setData({ creating: false, showTeamForm: false, selectedIds: [], teamName: '' });
      wx.showToast({ title: '小队已创建，可点卡片补全信息', icon: 'success' });
      // 自动跳进新建小队的管理页
      if (res && res.teams && res.teams.length) {
        const newTeam = res.teams.find((t) => t.memberIds && t.memberIds.length === this.data.selectedIds.length);
        if (newTeam && newTeam.id) {
          setTimeout(() => {
            wx.navigateTo({
              url: '/pages/team-manage/team-manage?activityId=' + this.data.activityId + '&teamId=' + newTeam.id
            });
          }, 500);
        }
      }
      this.loadMembers();
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ creating: false });
      wx.showToast({ title: err.message || '创建失败', icon: 'none' });
    });
  }
});
