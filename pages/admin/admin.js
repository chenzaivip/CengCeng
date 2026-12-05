// pages/admin/admin.js —— 管理员后台首页（活动管理 / 用户管理已拆成独立二级页）
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');
const auditMock = require('../../utils/mock/audit');

Page({
  data: {
    isAdmin: false,
    isSuper: false,  // 超级管理员：可管理账号
    canAudit: false, // 操作日志查看权限：仅受保护特殊账号
    // 待审核学生认证数量（快捷入口角标）
    pendingCertCount: 0
  },

  onShow() {
    // 云模式先与云端校正登录态（角色可能刚在服务端升级，本地快照仍是旧值），
    // 校正完成后再做入口鉴权，避免超级管理员看不到「账号管理」入口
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
    // 每次展示都实时鉴权：权限被回收/未登录时立即退出后台
    const admin = usersMock.currentAdmin();
    if (!admin) {
      this.setData({ isAdmin: false, isSuper: false, canAudit: false });
      wx.showToast({ title: '无管理员权限', icon: 'none' });
      setTimeout(() => {
        wx.navigateBack({ delta: 1, fail: () => {
          wx.switchTab({ url: '/pages/index/index' });
        }});
      }, 600);
      return;
    }

    this.setData({
      isAdmin: true,
      isSuper: admin.role === 'super',
      canAudit: auditMock.isAuditor(admin)
    });
    this.loadPendingCertCount();
  },

  // 加载待审核学生认证角标数
  loadPendingCertCount() {
    request.get('/admin/student-certs', { status: 'pending' }).then((res) => {
      this.setData({ pendingCertCount: (res.list || []).length });
    }).catch(() => {});
  },

  /* ---------------- 一级入口：活动管理 / 用户管理 ---------------- */
  onActivities() {
    wx.navigateTo({ url: '/pages/admin-activities/admin-activities' });
  },
  onUsers() {
    wx.navigateTo({ url: '/pages/admin-users/admin-users' });
  },

  /* ---------------- 快捷工具入口 ---------------- */
  onVipCards() {
    wx.navigateTo({ url: '/pages/admin-vip-cards/admin-vip-cards' });
  },
  onBanners() {
    wx.navigateTo({ url: '/pages/admin-banners/admin-banners' });
  },
  onPintuan() {
    wx.navigateTo({ url: '/pages/admin-pintuan/admin-pintuan' });
  },
  onShareConfigs() {
    wx.navigateTo({ url: '/pages/admin-share/admin-share' });
  },
  onSourceCodes() {
    wx.navigateTo({ url: '/pages/source-manage/source-manage' });
  },
  onPayments() {
    wx.navigateTo({ url: '/pages/admin-pay/admin-pay' });
  },
  onAuditLogs() {
    wx.navigateTo({ url: '/pages/admin-audit/admin-audit' });
  },
  onOrphanCleanup() {
    wx.navigateTo({ url: '/pages/admin-orphan/admin-orphan' });
  },
  onStudentCerts() {
    wx.navigateTo({ url: '/pages/admin-student-certs/admin-student-certs' });
  },
  onAdminAccounts() {
    wx.navigateTo({ url: '/pages/admin-accounts/admin-accounts' });
  }
});
