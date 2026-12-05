// pages/admin-accounts/admin-accounts.js —— 超级管理员管理管理员账号
// 仅超级管理员可访问：任命注册用户为管理员 / 新增 / 编辑 / 删除普通管理员账号
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const format = require('../../utils/format');

Page({
  data: {
    loading: true,
    list: [],
    // 任命注册用户
    promotePhone: '',
    promoteUser: null,   // 查询到的注册用户（已装饰）
    promoteSearched: false,
    promoteFocus: false, // 输入框焦点：查询后置 false 强制收起键盘，避免按钮被键盘遮挡
    acting: false,
    // 新增/编辑弹窗：mode = create | edit
    showModal: false,
    modalMode: 'create',
    modalTitle: '新增管理员',
    editingId: '',
    form: {
      phone: '',
      nickname: '',
      password: ''
    },
    saving: false,
    // 新建普通用户表单（modalMode === 'createUser'）
    gender: 'male'
  },

  onShow() {
    // 云模式先与云端校正角色（可能刚被服务端升级为 super，本地快照仍旧），再鉴权
    if (request.USE_CLOUD) {
      request.get('/user').then((user) => {
        usersMock.setLogin(user);
        this.gateAndLoad();
      }).catch(() => {
        this.gateAndLoad();
      });
    } else {
      this.gateAndLoad();
    }
  },

  gateAndLoad() {
    // 每次展示都实时鉴权：仅超级管理员可进入
    const admin = usersMock.currentAdmin();
    if (!admin || admin.role !== 'super') {
      wx.showToast({ title: '仅超级管理员可访问', icon: 'none' });
      setTimeout(() => {
        wx.navigateBack({ delta: 1, fail: () => {
          wx.switchTab({ url: '/pages/index/index' });
        }});
      }, 600);
      return;
    }
    this.loadList();
  },

  /* ---------------- 加载管理员账号列表 ---------------- */
  loadList() {
    this.setData({ loading: true });
    request.get('/admin/accounts').then((res) => {
      const list = (res.list || []).map((item) => ({
        id: item.id,
        nickname: item.nickname,
        avatar: item.avatar,
        phone: item.phone || '未绑定手机号',
        roleText: item.roleText,
        isSuper: item.role === 'super',
        promoted: !!item.promoted,
        protected: !!item.protected,
        isSelf: !!item.isSelf,
        createTimeText: item.createTime
          ? format.formatDateTime(item.createTime) + ' 创建'
          : ''
      }));
      this.setData({ loading: false, list: list });
    }).catch((err) => {
      this.setData({ loading: false });
      wx.showToast({ title: err.message || '加载失败，请稍后重试', icon: 'none' });
    });
  },

  /* ---------------- 任命注册用户：输入与查询 ---------------- */
  // 同步输入框真实焦点状态，供查询时可靠失焦
  onPromoteFocus() {
    this.setData({ promoteFocus: true });
  },

  onPromoteInput(e) {
    const phone = (e.detail.value || '').replace(/[^\d]/g, '').slice(0, 11);
    this.setData({
      promotePhone: phone,
      promoteSearched: false,
      promoteUser: null
    });
  },

  // 拉取全部注册用户（管理员接口），按手机号精确匹配
  onFindUser() {
    const phone = (this.data.promotePhone || '').trim();
    if (!/^1[3-9]\d{9}$/.test(phone)) {
      wx.showToast({ title: '请输入正确的 11 位手机号', icon: 'none' });
      return;
    }
    // 强制输入框失焦、收起键盘，防止结果按钮被键盘/动态布局遮挡导致点不动
    this.setData({ promoteFocus: false });
    wx.showLoading({ title: '查询中…', mask: true });
    request.get('/admin/users').then((res) => {
      wx.hideLoading();
      this._allUsers = res.list || [];
      const raw = this._allUsers.find((item) => item.phone === phone);
      this.setData({
        promoteSearched: true,
        promoteUser: raw ? this.decoratePromoteUser(raw) : null
      });
    }).catch((err) => {
      wx.hideLoading();
      wx.showToast({ title: err.message || '查询失败，请重试', icon: 'none' });
    });
  },

  decoratePromoteUser(item) {
    const isSuper = item.role === 'super';
    const isAdmin = item.role === 'admin';
    return {
      id: item.id,
      nickname: item.nickname,
      avatar: item.avatar,
      phone: item.phone || '',
      isSuper: isSuper,
      isAdmin: isAdmin,
      isUser: !isSuper && !isAdmin,
      roleText: isSuper ? '超级管理员' : isAdmin ? '管理员' : '普通用户'
    };
  },

  // 查询结果内：设为管理员
  onPromoteToAdmin() {
    // 兜底关闭可能残留的 loading（mask 会吞掉 showModal，表现为点击无反应）
    wx.hideLoading();
    if (this.data.acting) {
      wx.showToast({ title: '正在处理中，请稍候', icon: 'none' });
      return;
    }
    const target = this.data.promoteUser;
    if (!target) {
      wx.showToast({ title: '用户信息已失效，请重新查询', icon: 'none' });
      return;
    }
    if (!target.isUser) {
      wx.showToast({ title: '该账号当前不是普通用户，无法任命', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '设为管理员',
      content: '确定将「' + target.nickname + '」设为管理员吗？设为管理员后可进入管理后台，拥有与现有管理员相同的权限，但不能再任命其他管理员。',
      confirmText: '设为管理员',
      confirmColor: '#2BA466',
      success: (res) => {
        if (res.confirm) this.submitRole(target.id, 'admin');
      },
      fail: () => {
        // 极端情况下系统弹窗不可用：直接执行任命，避免流程彻底卡死
        this.submitRole(target.id, 'admin');
      }
    });
  },

  // 查询结果内：取消管理员
  onPromoteRevoke() {
    wx.hideLoading();
    if (this.data.acting) {
      wx.showToast({ title: '正在处理中，请稍候', icon: 'none' });
      return;
    }
    const target = this.data.promoteUser;
    if (!target) {
      wx.showToast({ title: '用户信息已失效，请重新查询', icon: 'none' });
      return;
    }
    if (!target.isAdmin) {
      wx.showToast({ title: '该账号当前不是管理员', icon: 'none' });
      return;
    }
    wx.showModal({
      title: '取消管理员',
      content: '确定取消「' + target.nickname + '」的管理员权限吗？取消后将无法进入管理后台。',
      confirmText: '取消权限',
      confirmColor: '#E04A4A',
      success: (res) => {
        if (res.confirm) this.submitRole(target.id, 'user');
      },
      fail: () => {
        wx.showToast({ title: '系统弹窗异常，请重试', icon: 'none' });
      }
    });
  },

  // 管理员列表内：取消任命管理员
  onDemoteTap(e) {
    if (this.data.acting) return;
    const id = e.currentTarget.dataset.id;
    const target = this.data.list.find((item) => item.id === id);
    if (!target || target.isSuper || target.protected) return;
    const name = e.currentTarget.dataset.name || '该用户';
    wx.showModal({
      title: '取消管理员',
      content: '确定取消「' + name + '」的管理员权限吗？取消后该注册用户将无法进入管理后台。',
      confirmText: '取消权限',
      confirmColor: '#E04A4A',
      success: (res) => {
        if (!res.confirm) return;
        this.submitRole(id, 'user');
      }
    });
  },

  submitRole(userId, role) {
    if (!userId || (role !== 'admin' && role !== 'user')) {
      wx.showToast({ title: '参数异常，请重新查询后再试', icon: 'none' });
      return;
    }
    this.setData({ acting: true });
    wx.showLoading({ title: role === 'admin' ? '设置中…' : '取消中…', mask: true });
    request.post('/admin/users/' + userId + '/role', { role: role }).then(() => {
      wx.hideLoading();
      this.setData({ acting: false });
      wx.showToast({ title: role === 'admin' ? '已设为管理员' : '已取消管理员', icon: 'success' });
      // 刷新管理员列表；若当前有任命查询结果，同步刷新该用户的角色展示
      this.loadList();
      if (this.data.promoteSearched && this._allUsers) {
        const raw = this._allUsers.find((item) => item.id === userId);
        if (raw) {
          raw.role = role;
          this.setData({ promoteUser: this.decoratePromoteUser(raw) });
        } else {
          // 本地列表缓存里找不到时，直接切换当前结果的角色
          const current = this.data.promoteUser;
          if (current && current.id === userId) {
            this.setData({ promoteUser: this.decoratePromoteUser({
              id: current.id, nickname: current.nickname, avatar: current.avatar,
              phone: current.phone, role: role
            }) });
          }
        }
      }
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ acting: false });
      wx.showToast({ title: (err && err.message) || '操作失败，请重试', icon: 'none', duration: 2600 });
    });
  },

  onRetry() {
    this.loadList();
  },

  /* ---------------- 新增管理员 ---------------- */
  onShowCreate() {
    this.setData({
      showModal: true,
      modalMode: 'create',
      modalTitle: '新增管理员',
      editingId: '',
      form: { phone: '', nickname: '', password: '' },
      gender: 'male'
    });
  },

  /* ---------------- 新建普通用户 ---------------- */
  onShowCreateUser() {
    this.setData({
      showModal: true,
      modalMode: 'createUser',
      modalTitle: '新建普通用户',
      editingId: '',
      form: { phone: '', nickname: '', password: '' },
      gender: 'male'
    });
  },

  /* ---------------- 编辑管理员 ---------------- */
  onShowEdit(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.list.find((item) => item.id === id);
    if (!target || target.isSuper || target.protected) return;
    this.setData({
      showModal: true,
      modalMode: 'edit',
      modalTitle: '编辑管理员',
      editingId: id,
      gender: 'male',
      form: {
        phone: target.phone === '未绑定手机号' ? '' : target.phone,
        nickname: target.nickname || '',
        password: ''
      }
    });
  },

  onFormInput(e) {
    const field = e.currentTarget.dataset.field;
    let value = e.detail.value;
    if (field === 'phone') value = value.replace(/[^\d]/g, '');
    this.setData({ ['form.' + field]: value });
  },

  onGenderTap(e) {
    const gender = e.currentTarget.dataset.gender;
    this.setData({ gender: gender });
  },

  onStopTap() {
    // 阻止冒泡，点击弹窗内部不关闭
  },

  onCloseModal() {
    if (this.data.saving) return;
    this.setData({ showModal: false });
  },

  /* ---------------- 保存（新增管理员 / 修改管理员 / 新建普通用户） ---------------- */
  onSaveModal() {
    if (this.data.saving) return;
    const phone = (this.data.form.phone || '').trim();
    const nickname = (this.data.form.nickname || '').trim();
    const password = this.data.form.password || '';
    const isEdit = this.data.modalMode === 'edit';
    const isCreateUser = this.data.modalMode === 'createUser';

    if (!isEdit && !isCreateUser && !nickname) {
      wx.showToast({ title: '请填写管理员昵称', icon: 'none' });
      return;
    }
    if (!/^1\d{10}$/.test(phone)) {
      wx.showToast({ title: '请输入正确的手机号', icon: 'none' });
      return;
    }
    if (!isEdit && password.length < 6) {
      wx.showToast({ title: '密码长度至少 6 位', icon: 'none' });
      return;
    }
    if (isEdit && password && password.length < 6) {
      wx.showToast({ title: '新密码长度至少 6 位', icon: 'none' });
      return;
    }
    if (isCreateUser && this.data.gender !== 'male' && this.data.gender !== 'female') {
      wx.showToast({ title: '请选择性别', icon: 'none' });
      return;
    }

    this.setData({ saving: true });
    wx.showLoading({ title: '保存中…', mask: true });

    let task;
    if (isCreateUser) {
      task = request.post('/admin/users', {
        phone: phone,
        nickname: nickname,
        password: password,
        gender: this.data.gender
      });
    } else if (isEdit) {
      const payload = { phone: phone, nickname: nickname };
      if (password) payload.password = password; // 留空不修改密码
      task = request.put('/admin/accounts/' + this.data.editingId, payload);
    } else {
      task = request.post('/admin/accounts', {
        phone: phone,
        nickname: nickname,
        password: password
      });
    }

    const okText = isCreateUser ? '普通用户已创建' : (isEdit ? '已保存' : '管理员已创建');
    task.then(() => {
      wx.hideLoading();
      this.setData({ saving: false, showModal: false });
      wx.showToast({ title: okText, icon: 'success' });
      this.loadList();
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '保存失败，请重试', icon: 'none' });
    });
  },

  /* ---------------- 删除管理员 ---------------- */
  onDeleteTap(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.list.find((item) => item.id === id);
    if (!target || target.isSuper || target.protected || target.isSelf) return;
    wx.showModal({
      title: '删除管理员',
      content: '确定删除管理员「' + (target.nickname || target.phone) + '」吗？删除后该账号将无法登录后台。',
      confirmText: '删除',
      confirmColor: '#E04A4A',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        request.del('/admin/accounts/' + id).then(() => {
          wx.hideLoading();
          wx.showToast({ title: '已删除', icon: 'success' });
          this.loadList();
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '删除失败，请重试', icon: 'none' });
        });
      }
    });
  }
});
