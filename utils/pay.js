// utils/pay.js —— 前端微信支付助手
// 双模式自适应：
// - 云模式（USE_CLOUD=true）：调 wx.requestPayment → 调 confirm 接口由服务端确权
// - Mock 模式（USE_CLOUD=false）：跳过 wx.requestPayment（paySign 为假值），直接调 confirm

const request = require('./request');

/**
 * Promise 封装 wx.requestPayment
 * @param {Object} payment 服务端返回的 payment 包
 * @returns {Promise<void>} 成功 resolve，用户取消/失败 reject（含 code=-2 用户取消 等原始错误码）
 */
function requestPayment(payment) {
  return new Promise((resolve, reject) => {
    if (!payment) {
      reject(new Error('缺少支付参数'));
      return;
    }
    wx.requestPayment({
      timeStamp: payment.timeStamp,
      nonceStr: payment.nonceStr,
      package: payment.package,
      signType: payment.signType || 'RSA',
      paySign: payment.paySign,
      success: () => resolve(),
      fail: (err) => {
        const code = err && err.errMsg ? (err.errMsg.indexOf('cancel') > -1 ? -2 : -1) : -1;
        const error = new Error(err && err.errMsg ? err.errMsg : '支付失败');
        error.code = code;
        reject(error);
      }
    });
  });
}

/**
 * 完整支付流程：调起微信支付 → 调 confirm 接口服务端确权
 *
 * @param {Object} opts
 *   - payment: Object 服务端返回的 payment 包（云模式 + payMode=on 时必需）
 *   - orderId: String 业务订单 ID（活动订单 / 盲盒订单用）
 *   - kind: String 'order' | 'monthcard' —— 决定走哪个 confirm 接口
 *   - payMode: String 'on' | 'free_hint' | 'off' —— 付费模式
 * @returns {Promise<Object>} confirm 接口返回值（云模式为订单详情/月卡开通结果）
 *
 * 行为说明：
 * - payMode !== 'on'：跳过 wx.requestPayment，直接调 confirm（管理员关闭付费但保留文案时）
 * - payMode === 'on' + USE_CLOUD：先调起微信支付，再 confirm
 * - payMode === 'on' + !USE_CLOUD：Mock 模式跳过 wx.requestPayment，直接 confirm
 */
async function payAndConfirm(opts) {
  opts = opts || {};
  const payment = opts.payment;
  const orderId = String(opts.orderId || '');
  const kind = opts.kind === 'monthcard' ? 'monthcard' : 'order';
  const payMode = opts.payMode || 'on';

  if (!orderId) throw new Error('缺少订单 ID');

  // 真实付费模式 + 云模式：先调起微信支付
  // （Mock 模式下 payment 是假的，即使 payMode=on 也跳过，直接 confirm）
  if (request.USE_CLOUD && payMode === 'on') {
    if (!payment) throw new Error('云模式下缺少支付参数');
    await requestPayment(payment);
  }
  // payMode !== 'on'：跳过支付弹窗，直接走 confirm 确权
  // Mock 模式：跳过 wx.requestPayment（paySign 为 mock 假值，调会报错），直接 confirm

  // 服务端确权
  if (kind === 'monthcard') {
    return request.post('/month-card/confirm-buy', { orderId: orderId });
  } else {
    return request.post('/orders/' + orderId + '/confirm-pay');
  }
}

/**
 * 便捷方法：活动/盲盒订单支付
 */
function payOrder(payment, orderId) {
  return payAndConfirm({ payment, orderId, kind: 'order' });
}

/**
 * 便捷方法：月卡支付
 */
function payMonthCard(payment, orderId) {
  return payAndConfirm({ payment, orderId, kind: 'monthcard' });
}

module.exports = {
  requestPayment,
  payAndConfirm,
  payOrder,
  payMonthCard
};
