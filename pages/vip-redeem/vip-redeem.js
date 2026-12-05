// pages/vip-redeem/vip-redeem.js —— 邀请有礼（预留页）
const auth = require('../../utils/auth');

Page({
  data: {
    myInviteCode: 'FB' + Date.now().toString(36).toUpperCase().slice(-6),
    invitedCount: 0,
    rewardText: ''
  },

  onLoad() {
    if (!auth.isLoggedIn()) {
      auth.requireLogin('/pages/vip-redeem/vip-redeem');
    }
    // 预留：从服务端拉取邀请码、已邀请人数、累计奖励
    // 此处暂用本地演示数据
    this.setData({
      invitedCount: 0,
      rewardText: '暂无奖励记录'
    });
  },

  onCopyCode() {
    wx.setClipboardData({
      data: this.data.myInviteCode,
      success: () => {
        wx.showToast({ title: '邀请码已复制', icon: 'success' });
      }
    });
  },

  onComingSoon() {
    wx.showToast({ title: '功能即将上线，敬请期待', icon: 'none' });
  }
});
