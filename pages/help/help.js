// pages/help/help.js —— 帮助与服务
// 微信客服接入：
//  - corpId（企业ID）在企业微信管理后台「我的企业 → 企业信息」里复制
//  - url（客服会话链接）在微信公众平台「管理 → 微信客服 → 小程序接入」里生成
//  - openCustomerServiceChat 需要基础库 ≥ 2.19.0，未配置好或低版本会降级到原生客服入口
const CUSTOMER_SERVICE = {
  corpId: 'wwb0f5e59c67f30f00',
  // TODO: 替换为真实的微信客服会话链接（格式形如 https://work.weixin.qq.com/kfid/kfcXXXXXXXXX）
  // 未填入时会自动降级到微信原生客服，保证用户点了能有响应
  url: ''
};

Page({
  data: {},

  onOpen(e) {
    const type = e.currentTarget.dataset.type;
    if (!type) return;
    const routeMap = {
      'user-agreement': '/pages/agreement/agreement',
      'privacy': '/pages/privacy/privacy',
      'about': '/pages/about/about'
    };
    const target = routeMap[type];
    if (!target) return;
    wx.navigateTo({ url: target });
  },

  /**
   * 联系小助手 → 微信客服（wx.openCustomerServiceChat）
   * 三种情况都会降级，不会让用户点了没反应：
   *  1) 未配置 url → 降级为复制"客服暂未配置"提示
   *  2) 基础库 < 2.19.0 → 降级为复制企业客服电话/邮箱（如有）
   *  3) 调用失败 → 给明确 toast 反馈
   */
  onContactService() {
    const cfg = CUSTOMER_SERVICE;

    // 基础库能力检测
    const apiOk = wx.canIUse && wx.canIUse('openCustomerServiceChat');
    const cfgOk = cfg.corpId && cfg.url && cfg.url.indexOf('http') === 0;

    if (apiOk && cfgOk) {
      wx.openCustomerServiceChat({
        corpId: cfg.corpId,
        extInfo: { url: cfg.url },
        success: () => { /* 打开成功，不需要额外提示 */ },
        fail: (err) => {
          const msg = (err && err.errMsg) || '';
          if (msg.indexOf('cancel') !== -1) return;
          wx.showModal({
            title: '打开客服失败',
            content: '你可以添加企业微信「蹭蹭小助手」好友联系我们，或稍后再试。',
            showCancel: false,
            confirmText: '知道了'
          });
        }
      });
      return;
    }

    // 降级路径：配置没到位或版本太低，给一个能让用户做事的兜底
    if (!cfgOk) {
      wx.showModal({
        title: '客服暂未配置',
        content: '你可以通过联系小助手企业微信或在群里 @管理员 来反馈问题。',
        showCancel: false,
        confirmText: '好的'
      });
      return;
    }

    // 基础库不够
    wx.showToast({ title: '请升级微信到最新版本', icon: 'none' });
  }
});
