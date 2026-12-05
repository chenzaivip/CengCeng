// lib/pay.js —— 微信云开发托管支付封装
//
// 说明：
// 1. 商户号（1001803219）绑定在微信云开发控制台「设置 → 微信支付」，代码里不出现任何 APIv3 密钥/证书。
// 2. 使用 cloud.cloudPay.unifiedOrder 托管下单：wx-server-sdk 内部已完成签名与加密，返回给小程序侧可直接调起 wx.requestPayment 的 payment 包。
// 3. 所有金额单位为「分」（¥19 = 1900, ¥29 = 2900）。
// 4. outTradeNo 为业务订单号（已在 orders.js / users.js 里生成），保证幂等。

const cloud = require('wx-server-sdk');
const { bizError } = require('./util');

/**
 * 下单：为业务订单生成微信 JSAPI 支付的 payment 包
 * @param {Object} ctx 云函数 ctx（含 OPENID）
 * @param {Object} opts
 *   - body: string 商品描述，如「蹭蹭 · 经典盲盒局」
 *   - outTradeNo: string 业务订单号（全局唯一，长度 <= 32）
 *   - amountYuan: number 金额（元）
 *   - envId: string 云环境 ID
 *   - functionName: string 当前云函数名（默认 'api'）
 * @returns {Promise<{ payment: Object, outTradeNo: string }>}
 */
async function createPayment(ctx, opts) {
  if (!ctx || !ctx.openid) {
    throw bizError(401, '支付需要微信 openid');
  }
  const body = String(opts.body || '蹭蹭 · 盲盒局').slice(0, 40);
  const outTradeNo = String(opts.outTradeNo || '').slice(0, 32);
  if (!outTradeNo) throw bizError(5001, '缺少订单号');
  const amountYuan = Number(opts.amountYuan);
  if (!amountYuan || amountYuan <= 0) throw bizError(5001, '金额必须大于 0');
  const totalFee = Math.round(amountYuan * 100); // 元 → 分
  // 关键修复一：envId 是云开发托管支付必填参数，不传会返回空 payment。
  // 关键修复二：云开发托管支付（cloud.cloudPay.unifiedOrder）本身按服务商模型设计，
  // 普通商户调用时必须把自己的商户号填入 subMchId，把小程序 AppID 填入 subAppId，
  // 否则微信会返回 returnCode=FAIL / returnMsg="sub_mch_id is empty"。
  const wxContext = cloud.getWXContext();
  const envId = String(opts.envId || wxContext.ENV || cloud.DYNAMIC_CURRENT_ENV || '');
  const functionName = String(opts.functionName || 'api');

  // 商户号 / 小程序 AppID：优先从 ctx / opts 取，取不到从 wxContext 兜底
  const subMchId = String(opts.subMchId || (ctx && ctx.mchId) || '1001803219');
  const subAppId = String(opts.subAppId || wxContext.APPID || '');

  // 注意：wx-server-sdk 的 cloud.cloudPay.unifiedOrder 会做一层参数转换：
  // subMchId → sub_mch_id（SDK 内部自动转）
  // 但业务参数名必须严格匹配微信 V2 支付接口的 snake_case：
  // totalFee ❌ → total_fee ✅
  const params = {
    // 服务商模型必填（SDK 会自动转 sub_mch_id / sub_appid）
    subMchId: subMchId,
    subAppId: subAppId,
    body: body,
    outTradeNo: outTradeNo,
    total_fee: totalFee,     // ✅ snake_case：微信 JSAPI 必须要这个
    spbill_create_ip: '127.0.0.1', // ✅ snake_case
    envId: envId,
    functionName: functionName
  };

  console.log('[pay] unifiedOrder params:', JSON.stringify(params));

  try {
    const res = await cloud.cloudPay.unifiedOrder(params);
    console.log('[pay] unifiedOrder raw res:', JSON.stringify(res));

    // 云开发托管模式返回结构：
    // 成功：{ payment: { timeStamp, nonceStr, package, signType, paySign } }
    // 失败（微信侧业务失败但 SDK 不 throw）：{ returnCode: "FAIL", returnMsg: "xxx" }
    const returnCode = res && res.returnCode;
    const returnMsg = res && res.returnMsg;
    if (returnCode && returnCode !== 'SUCCESS') {
      // 微信侧业务失败，直接透传 returnMsg 让调用方看到根因
      console.error('[pay] unifiedOrder business fail:', returnCode, returnMsg);
      throw bizError(5000, '微信支付下单失败：' + (returnMsg || returnCode));
    }

    const payment = (res && res.payment) || null;
    if (!payment) {
      throw bizError(5000, '支付下单返回为空：' + JSON.stringify(res).slice(0, 200));
    }
    return { payment, outTradeNo };
  } catch (err) {
    console.error('[pay] unifiedOrder failed:', err && err.errMsg || err && err.message, err);
    // 业务失败（returnCode !== SUCCESS）走 bizError 5000 直接透传 returnMsg
    if (err && err.code === 5000) throw err;
    const raw = ((err && err.errMsg) || (err && err.message) || '').toString();
    if (/not.?bind|未配置|merchant.*auth|auth fail/i.test(raw)) {
      throw bizError(5000, '微信支付未配置或权限不足，请确认云开发控制台「设置→微信支付」已正确绑定商户号');
    }
    throw bizError(5000, '支付下单失败：' + (raw || '服务繁忙'));
  }
}

/**
 * 查单：服务端主动查询微信订单状态（支付确权用）
 * @param {string} outTradeNo 业务订单号
 * @param {Object} opts { envId, functionName }
 * @returns {Promise<{ tradeState: 'SUCCESS'|'REFUND'|'NOTPAY'|'CLOSED'|'REVOKED'|'USERPAYING'|'PAYERROR', tradeStateDesc: string, totalFee: number }>}
 */
async function queryPayment(outTradeNo, opts) {
  const wxContext = cloud.getWXContext();
  const envId = String(opts && opts.envId || wxContext.ENV || cloud.DYNAMIC_CURRENT_ENV || '');
  const functionName = String(opts && opts.functionName || 'api');
  const subMchId = String(opts && opts.subMchId || '1001803219');
  const subAppId = String(opts && opts.subAppId || wxContext.APPID || '');
  try {
    const res = await cloud.cloudPay.queryOrder({
      subMchId: subMchId,
      subAppId: subAppId,
      out_trade_no: outTradeNo,       // ✅ snake_case
      envId: envId,
      functionName: functionName
    });
    // tradeState: SUCCESS / REFUND / NOTPAY / CLOSED / REVOKED / USERPAYING / PAYERROR
    const data = (res && res.data) || res || {};
    return {
      tradeState: data.tradeState || '',
      tradeStateDesc: data.tradeStateDesc || '',
      totalFee: data.totalFee || 0,
      raw: data
    };
  } catch (err) {
    const raw = ((err && err.errMsg) || (err && err.message) || '').toString();
    throw bizError(5002, '支付查询失败：' + (raw || '服务繁忙'));
  }
}

/**
 * 退款（组队失败 / 取消订单时调用）
 * @param {string} outTradeNo 原业务订单号
 * @param {number} refundAmountYuan 退款金额（元）
 * @param {string} refundNo 退款单号（业务生成，唯一）
 * @param {Object} opts { envId, functionName }
 */
async function refundPayment(outTradeNo, refundAmountYuan, refundNo, opts) {
  const wxContext = cloud.getWXContext();
  const envId = String(opts && opts.envId || wxContext.ENV || cloud.DYNAMIC_CURRENT_ENV || '');
  const functionName = String(opts && opts.functionName || 'api');
  const subMchId = String(opts && opts.subMchId || '1001803219');
  const subAppId = String(opts && opts.subAppId || wxContext.APPID || '');
  const refundFee = Math.round(Number(refundAmountYuan) * 100);
  const totalFee = Math.round(Number((opts && opts.totalFeeYuan) || refundAmountYuan) * 100);
  if (!refundNo) refundNo = outTradeNo + '_R' + Date.now();

  const params = {
    subMchId: subMchId,
    subAppId: subAppId,
    out_trade_no: outTradeNo,      // ✅ snake_case
    out_refund_no: refundNo,       // ✅ snake_case
    total_fee: totalFee,           // ✅ snake_case：原订单金额（分）
    refund_fee: refundFee,         // ✅ snake_case：本次退款金额（分）—— 之前漏了！
    envId: envId,
    functionName: functionName
  };
  console.log('[pay] refund params:', JSON.stringify(params));

  try {
    const res = await cloud.cloudPay.refund(params);
    console.log('[pay] refund raw res:', JSON.stringify(res));
    // 微信 V2 返回 success=SUCCESS 才算受理成功
    const wxSuccess = res && res.returnCode === 'SUCCESS' && res.resultCode === 'SUCCESS';
    return {
      refundStatus: wxSuccess ? 'SUCCESS' : (res && res.resultCode) || 'UNKNOWN',
      outRefundNo: refundNo,
      rawReturnMsg: res && res.returnMsg,
      rawErrCodeDes: res && res.errCodeDes
    };
  } catch (err) {
    const raw = ((err && err.errMsg) || (err && err.message) || '').toString();
    console.log('[pay] refund failed:', raw);
    return { refundStatus: 'FAILED', error: raw, outRefundNo: refundNo };
  }
}

module.exports = {
  createPayment,
  queryPayment,
  refundPayment
};
