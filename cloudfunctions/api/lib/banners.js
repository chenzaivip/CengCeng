// lib/banners.js —— 云数据库版 Banner 管理
const { db, BANNERS } = require('./db');
const { bizError } = require('./util');
const fileUrl = require('./avatar-url');

const col = db.collection(BANNERS);

async function listAll() {
  const res = await col.limit(1000).get();
  return res.data || [];
}

/**
 * 把 banner 图片中的 cloud:// fileID 批量换成临时 HTTPS 链接。
 * 云存储默认「仅创建者可读写」时，管理员上传的 banner 其他用户直接
 * 加载 cloud:// 会失败（只有上传者本人能看到），统一在此解析。
 */
async function resolveImages(rows) {
  const map = await fileUrl.resolveFileIds(rows.map((b) => b.image));
  return rows.map((b) => (map[b.image]
    ? Object.assign({}, b, { image: map[b.image] })
    : b));
}

async function listEnabled() {
  const all = await listAll();
  const enabled = all
    .filter((b) => b.enabled)
    .sort((a, b) => (b.sort || 0) - (a.sort || 0) || b.createTime - a.createTime);
  return resolveImages(enabled);
}

async function adminList(ctx) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const all = await listAll();
  const sorted = all.sort((a, b) => b.createTime - a.createTime);
  return { list: await resolveImages(sorted) };
}

async function adminSave(ctx, payload) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  payload = payload || {};

  const linkType = payload.linkType === 'page' ? 'page' : 'none';
  const data = {
    image: String(payload.image || '').trim(),
    title: String(payload.title || '').trim(),
    desc: String(payload.desc || '').trim(),
    linkType: linkType,
    linkPath: linkType === 'page' ? String(payload.linkPath || '').trim() : '',
    enabled: payload.enabled !== false,
    sort: Number(payload.sort) || 0
  };

  if (payload.id) {
    await col.doc(payload.id).update({ data: data });
    return { success: true, id: payload.id };
  } else {
    const id = 'b_' + Date.now();
    data._id = id;
    data.id = id;
    data.createTime = Date.now();
    await col.add({ data: data });
    return { success: true, id: id };
  }
}

async function adminRemove(ctx, id) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  try {
    await col.doc(id).remove();
  } catch (e) {
    throw bizError(404, 'Banner 不存在');
  }
  return { success: true, id: id };
}

module.exports = {
  listEnabled,
  adminList,
  adminSave,
  adminRemove
};
