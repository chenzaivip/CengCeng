// cloudfunctions/api/index.js —— 蹭蹭 云函数统一入口
// 前端统一通过 wx.cloud.callFunction({ name:'api', data:{ method, url, data } }) 调用，
// 与小程序端 utils/request.js 的 REST 风格路由表一一对应。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const router = require('./lib/router');

exports.main = async (event) => {
  const context = cloud.getWXContext();
  try {
    const data = await router.handle(event || {}, context);
    // 与前端约定的成功响应结构
    return { code: 0, data: data };
  } catch (err) {
    // 业务错误带 code（如 1001/1002/403），前端 reject 时透传
    return {
      code: (err && err.code) || 500,
      message: (err && err.message) || '服务异常，请稍后重试'
    };
  }
};
