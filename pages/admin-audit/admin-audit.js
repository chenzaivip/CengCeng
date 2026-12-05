// pages/admin-audit/admin-audit.js —— 操作日志（审计日志）
// 仅受保护特殊账号 13941348898 可查看（其他超级管理员也无权访问）。
// 记录全员（普通用户/管理员/超管/自己）的每一次有效操作：IP、设备类型、具体时间。
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const auditMock = require('../../utils/mock/audit');
const format = require('../../utils/format');

const PAGE_SIZE = 20;

// 操作分类筛选（与云端 actionGroup 对应）
const GROUP_OPTIONS = [
  { code: '', label: '全部操作' },
  { code: 'auth', label: '登录注册' },
  { code: 'signup', label: '报名/取消' },
  { code: 'profile', label: '资料与问卷' },
  { code: 'rights', label: '会员权益' },
  { code: 'admin', label: '管理员操作' }
];

function roleText(role) {
  if (role === 'super') return '超级管理员';
  if (role === 'admin') return '管理员';
  return '普通用户';
}

// 设备类型 + 机型 + 系统 + 微信版本
function deviceText(device) {
  device = device || {};
  const parts = [];
  if (device.platform === 'ios') parts.push('iOS');
  else if (device.platform === 'android') parts.push('Android');
  else if (device.platform === 'devtools') parts.push('开发者工具');
  else parts.push(device.platform || '未知设备');
  if (device.model) parts.push(device.model);
  if (device.system) parts.push(device.system);
  if (device.wxVersion) parts.push('微信 ' + device.wxVersion);
  return parts.join(' · ') || '未知设备';
}

Page({
  data: {
    allowed: false,
    groupOptions: GROUP_OPTIONS,
    groupLabels: GROUP_OPTIONS.map((item) => item.label),
    groupIndex: 0,
    keyword: '',
    list: [],
    page: 1,
    total: 0,
    loading: false,
    loaded: false,
    showEmpty: false,
    noMore: false
  },

  onShow() {
    // 云模式先校正登录态（角色可能刚在服务端升级/变更），再鉴权
    if (request.USE_CLOUD) {
      request.get('/user').then((user) => {
        usersMock.setLogin(user);
        this.gateAndRefresh();
      }).catch(() => {
        this.gateAndRefresh();
      });
    } else {
      this.gateAndRefresh();
    }
  },

  gateAndRefresh() {
    const admin = usersMock.currentAdmin ? usersMock.currentAdmin() : null;
    const me = usersMock.me();
    const actor = admin || me;
    if (!actor || !auditMock.isAuditor(actor)) {
      this.setData({ allowed: false });
      wx.showToast({ title: '无操作日志查看权限', icon: 'none' });
      setTimeout(() => {
        wx.navigateBack({ delta: 1, fail: () => {
          wx.switchTab({ url: '/pages/index/index' });
        }});
      }, 700);
      return;
    }
    this.setData({ allowed: true });
    this.refresh();
  },

  onPullDownRefresh() {
    this.refresh(true);
  },

  onReachBottom() {
    if (this.data.noMore || this.data.loading) return;
    this.loadPage(this.data.page + 1);
  },

  /* ---------------- 筛选 ---------------- */
  onGroupChange(e) {
    const index = Number(e.detail.value);
    if (index === this.data.groupIndex) return;
    this.setData({ groupIndex: index });
    this.refresh();
  },

  onKeywordInput(e) {
    this.setData({ keyword: e.detail.value });
  },

  onKeywordConfirm() {
    this.refresh();
  },

  onClearKeyword() {
    if (!this.data.keyword) return;
    this.setData({ keyword: '' });
    this.refresh();
  },

  /* ---------------- 数据加载 ---------------- */
  refresh(fromPull) {
    this.setData({ page: 1, noMore: false, list: [], loaded: false, showEmpty: false });
    this.loadPage(1, fromPull);
  },

  loadPage(page, fromPull) {
    if (this.data.loading) return;
    this.setData({ loading: true });
    const group = GROUP_OPTIONS[this.data.groupIndex].code;
    const params = {
      page: page,
      size: PAGE_SIZE,
      group: group,
      keyword: (this.data.keyword || '').trim()
    };
    request.get('/admin/audit-logs', params).then((res) => {
      const list = (res.list || []).map((item) => this.decorate(item));
      const merged = page === 1 ? list : this.data.list.concat(list);
      this.setData({
        list: merged,
        total: res.total || 0,
        page: page,
        loading: false,
        loaded: true,
        showEmpty: merged.length === 0,
        noMore: merged.length >= (res.total || 0) || list.length < PAGE_SIZE
      });
    }).catch((err) => {
      this.setData({ loading: false, loaded: true, showEmpty: this.data.list.length === 0 });
      wx.showToast({ title: err.message || '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      if (fromPull) wx.stopPullDownRefresh();
    });
  },

  decorate(item) {
    const device = item.device || {};
    return {
      id: item._id || item.id,
      actorName: item.actorName || '未知用户',
      actorPhone: item.actorPhone || '未绑定手机号',
      roleText: roleText(item.actorRole),
      roleClass: item.actorRole === 'super'
        ? 'super'
        : item.actorRole === 'admin' ? 'admin' : 'user',
      actionText: item.actionText || '操作',
      actionGroup: item.actionGroup || '',
      detail: item.detail || '',
      ip: item.ip || '未采集到',
      deviceText: deviceText(device),
      timeText: format.formatFull(item.time)
    };
  }
});
