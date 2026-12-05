// lib/util.js —— 云函数通用工具

/**
 * 构造业务错误（带 code，入口层透传给前端）
 */
function bizError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/**
 * 生成业务 ID
 */
function genUserId() {
  return 'u_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
}

function genMessageId() {
  return 'msg_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
}

module.exports = {
  bizError,
  genUserId,
  genMessageId
};
