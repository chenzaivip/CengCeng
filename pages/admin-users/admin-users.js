// pages/admin-users/admin-users.js —— 用户管理（独立二级页，从 admin.js 拆分）
const request = require('../../utils/request');

Page({
  data: {
    userList: [],       // 全量用户（服务端返回）
    filteredList: [],   // 搜索过滤后的展示列表
    keyword: '',        // 搜索关键词（手机号片段 / 昵称片段）
    usersLoaded: false
  },

  onShow() {
    this.loadUsers();
  },

  onPullDownRefresh() {
    this.loadUsers(true);
  },

  /* ---------------- 搜索 ---------------- */
  onSearchInput(e) {
    const keyword = (e.detail.value || '').trim();
    this.setData({ keyword: keyword });
    this.applyFilter(keyword);
  },
  onClearSearch() {
    this.setData({ keyword: '' });
    this.applyFilter('');
  },
  applyFilter(keyword) {
    const list = this.data.userList || [];
    if (!keyword) {
      this.setData({ filteredList: list });
      return;
    }
    const kw = String(keyword).toLowerCase();
    const filtered = list.filter((u) => {
      const phone = String(u.phone || '');
      const nickname = String(u.nickname || '').toLowerCase();
      const id = String(u.id || '').toLowerCase();
      const note = String(u.adminNote || '').toLowerCase();
      return phone.indexOf(kw) > -1
        || nickname.indexOf(kw) > -1
        || id.indexOf(kw) > -1
        || note.indexOf(kw) > -1;
    });
    this.setData({ filteredList: filtered });
  },

  /* ---------------- 用户管理 ---------------- */
  // 装饰用户展示字段（WXML 不支持函数调用，全部预计算）
  decorateUser(item) {
    const roleText = item.role === 'super' ? '超级管理员' : item.role === 'admin' ? '管理员' : '普通用户';
    return Object.assign({}, item, {
      roleText: roleText,
      canBan: item.role !== 'admin' && item.role !== 'super',
      accountText: item.phone ? ('📱 ' + item.phone) : '🐦 微信用户',
      tagText: item.tags && item.tags.length ? item.tags.join(' · ') : '暂无饮食偏好',
      // 自画像问卷完成情况
      portraitText: item.portraitDone ? '已完成' : '未完成',
      portraitDone: !!item.portraitDone,
      hasNote: !!(item.adminNote && item.adminNote.length)
    });
  },

  loadUsers(fromPull) {
    request.get('/admin/users').then((res) => {
      const list = (res.list || []).map((item) => this.decorateUser(item));
      this.setData({
        userList: list,
        usersLoaded: true
      });
      // 应用当前搜索条件
      this.applyFilter(this.data.keyword);
    }).catch(() => {
      this.setData({ usersLoaded: true });
      wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      if (fromPull) wx.stopPullDownRefresh();
    });
  },

  // 查看 / 修改指定用户的完整资料
  onEditUser(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({ url: '/pages/admin-user-edit/admin-user-edit?id=' + id });
  },

  // 给指定用户发送站内消息
  onMessageUser(e) {
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: '/pages/admin-message/admin-message?target=user&id=' + id
    });
  },

  // 禁止 / 恢复报名
  onToggleBan(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.userList.find((item) => item.id === id);
    if (!target) return;

    const willBan = !target.banned;
    wx.showModal({
      title: willBan ? '禁止报名' : '恢复报名',
      content: willBan
        ? '确定禁止「' + target.nickname + '」报名所有活动吗？'
        : '确定恢复「' + target.nickname + '」的报名资格吗？',
      confirmText: willBan ? '禁止' : '恢复',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.post('/admin/users/' + id + '/ban', { banned: willBan })
          .then(() => {
            wx.hideLoading();
            wx.showToast({
              title: willBan ? '已禁止报名' : '已恢复报名',
              icon: 'success'
            });
            this.loadUsers();
          })
          .catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '操作失败', icon: 'none' });
          });
      }
    });
  }
});
