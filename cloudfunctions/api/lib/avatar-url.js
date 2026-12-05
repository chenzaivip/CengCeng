// lib/avatar-url.js —— 云存储头像临时链接解析
// 背景：云存储默认权限为「仅创建者可读写」时，用户上传的头像 cloud:// fileID
//       其他用户无权直接加载（只有本人可见）。云函数以管理员身份调用
//       getTempFileURL 换取带签名的临时 HTTPS 链接，对任何文件均有效，
//       从而保证头像对所有用户可见。临时链接有效期约 2 小时，需随接口实时换取。
const cloud = require('wx-server-sdk');

/**
 * 批量把 cloud:// fileID 解析为临时 HTTPS 链接（自动去重）
 * @param {Array<String>} fileIds fileID 列表（非 cloud:// 自动忽略）
 * @returns {Object} { fileID: tempFileURL }
 */
async function resolveFileIds(fileIds) {
  const map = {};
  const ids = Array.from(new Set(
    (fileIds || []).filter((id) => typeof id === 'string' && /^cloud:\/\//i.test(id))
  ));
  if (!ids.length) return map;
  try {
    const res = await cloud.getTempFileURL({ fileList: ids });
    (res.fileList || []).forEach((item) => {
      if (item.status === 0 && item.tempFileURL) {
        map[item.fileID] = item.tempFileURL;
      }
    });
  } catch (e) {
    // 换取失败时返回空映射，调用方保留原值（cloud://），不阻塞主流程
  }
  return map;
}

module.exports = { resolveFileIds };
