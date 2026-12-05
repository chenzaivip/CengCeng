// pages/source-users/source-users.js —— 管理员：指定来源码下的注册用户列表
const request = require('../../utils/request');

Page({
  data: {
    code: '',
    label: '',
    users: [],
    loading: false
  },

  onLoad(options) {
    const code = decodeURIComponent((options && options.code) || '');
    const label = decodeURIComponent((options && options.label) || '');
    this.setData({ code: code, label: label });
    wx.setNavigationBarTitle({ title: '来源码用户' });
    this.loadUsers();
  },

  async loadUsers() {
    if (!this.data.code) {
      wx.showToast({ title: '来源码参数缺失', icon: 'none' });
      return;
    }
    this.setData({ loading: true });
    try {
      const raw = await request.get('/admin/source-codes/' + encodeURIComponent(this.data.code) + '/users');
      const users = (raw || []).map((u) => {
        const t = u.registerTime || 0;
        let tStr = '';
        if (t > 0) {
          try {
            const d = new Date(t);
            const pad = (n) => (n < 10 ? '0' + n : n);
            tStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
          } catch (e) { tStr = ''; }
        }
        return Object.assign({}, u, { registerTime: tStr });
      });
      this.setData({ users: users, loading: false });
    } catch (err) {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败', icon: 'none' });
    }
  },

  onViewUser(e) {
    const userId = e.currentTarget.dataset.id;
    if (!userId) return;
    wx.navigateTo({ url: '/pages/admin-user-edit/admin-user-edit?id=' + encodeURIComponent(userId) });
  }
});
