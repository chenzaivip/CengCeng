// utils/avatar.js —— 头像规范化工具（前端展示层兜底）
// 项目统一使用 emoji 头像。任何 URL / base64 形式的头像一律替换为 emoji，
// 避免长字符串被当作文本渲染造成乱码。

/**
 * 规范化头像值：
 * - 云存储 fileID（cloud://）与本地持久化文件（wxfile://）直接放行，
 *   <image> 组件原生支持，且云文件对所有用户可见
 * - 其余网络 URL / base64 一律替换为兜底 emoji，避免长字符串渲染乱码
 * @param {String} avatar 原始头像值
 * @param {String} fallback 兜底 emoji，默认 🐹
 */
function normalizeAvatar(avatar, fallback) {
  const fb = fallback || '🐹';
  if (!avatar || typeof avatar !== 'string') return fb;
  const trimmed = avatar.trim();
  if (!trimmed) return fb;
  // 云存储 fileID / 本地持久化文件路径：合法头像，直接放行
  if (/^cloud:\/\//i.test(trimmed)) return trimmed;
  if (/^wxfile:\/\//i.test(trimmed)) return trimmed;
  // 含 :// 的其余 URL（http/https/file 等）
  if (trimmed.indexOf('://') > -1) return fb;
  if (/^(https?|cloud|wxfile|file):/i.test(trimmed)) return fb;
  // base64 data URI
  if (trimmed.indexOf('data:image') === 0) return fb;
  // qlogo.cn 微信默认头像
  if (trimmed.indexOf('qlogo.cn') > -1) return fb;
  return trimmed;
}

module.exports = { normalizeAvatar };
