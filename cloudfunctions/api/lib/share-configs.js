// lib/share-configs.js —— 页面分享卡片（转发给朋友 / 朋友圈）后台配置
// 公开读 + 管理员写；title / imageUrl 两字段，按 pageKey 索引。
const { db, SHARE_CONFIGS } = require('./db');
const { bizError } = require('./util');

const col = db.collection(SHARE_CONFIGS);

// 固定允许被配置的 4 个分享页面（仅这 4 个页面允许分享）
const ALLOWED_PAGES = [
  { key: 'index',         path: 'pages/index/index',        label: '首页' },
  { key: 'blindbox',      path: 'pages/blindbox/blindbox',  label: '经典盲盒局列表' },
  { key: 'zone',          path: 'pages/zone/zone',          label: '主题盲盒局列表' },
  { key: 'activity',      path: 'pages/activity-detail/activity-detail', label: '主题盲盒局详情' }
];

// 默认封面 / 标题
const DEFAULT_TITLE = '蹭蹭 · 一起干饭';
const DEFAULT_IMAGE = '/assets/brand/scene-team-success.png';

async function listEnabled() {
  const all = await col.limit(50).get();
  return (all.data || []).map((c) => resolveOne(c));
}

function resolveOne(c) {
  if (!c) return null;
  // 本地静态资源不需要转临时 HTTPS；云存储 fileID 才需要，但管理员这里主要存本地路径
  return {
    pageKey: c.pageKey,
    pageLabel: c.pageLabel,
    title: c.title || DEFAULT_TITLE,
    imageUrl: c.imageUrl || DEFAULT_IMAGE,
    updatedAt: c.updatedAt || c.createTime || 0
  };
}

// 公开读取所有允许页面的分享配置（供各页面 onShow 预加载）
async function listForPublic() {
  const all = await listEnabled();
  const map = {};
  ALLOWED_PAGES.forEach((p) => {
    const found = all.find((x) => x.pageKey === p.key);
    map[p.key] = found || {
      pageKey: p.key,
      pageLabel: p.label,
      title: DEFAULT_TITLE,
      imageUrl: DEFAULT_IMAGE
    };
  });
  return { pages: ALLOWED_PAGES, configs: map };
}

// 管理员列表（同公开，但会加 updatedAt）
async function adminList(ctx) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const all = await listEnabled();
  const map = {};
  ALLOWED_PAGES.forEach((p) => {
    const found = all.find((x) => x.pageKey === p.key);
    map[p.key] = found || {
      pageKey: p.key,
      pageLabel: p.label,
      title: DEFAULT_TITLE,
      imageUrl: DEFAULT_IMAGE
    };
  });
  return {
    pages: ALLOWED_PAGES,
    configs: map,
    defaultTitle: DEFAULT_TITLE,
    defaultImage: DEFAULT_IMAGE
  };
}

// 管理员保存单个页面的分享配置；upsert 按 pageKey
async function adminSave(ctx, payload) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  payload = payload || {};
  const key = String(payload.pageKey || '').trim();
  if (!key) throw bizError(400, '缺少 pageKey');
  const meta = ALLOWED_PAGES.find((p) => p.key === key);
  if (!meta) throw bizError(400, '该页面不允许配置分享');

  const title = String(payload.title || '').trim().slice(0, 30);
  const imageUrl = String(payload.imageUrl || '').trim();
  if (title.length === 0) throw bizError(400, '分享标题不能为空');

  const data = {
    pageKey: key,
    pageLabel: meta.label,
    title: title,
    imageUrl: imageUrl || DEFAULT_IMAGE,
    updatedAt: Date.now()
  };

  // 用 upsert 模式：先查再 set
  const q = await col.where({ pageKey: key }).limit(1).get();
  if (q.data && q.data.length > 0) {
    await col.doc(q.data[0]._id).update({ data });
  } else {
    const id = 'sc_' + key;
    await col.add({ data: Object.assign({ _id: id, createTime: Date.now() }, data) });
  }
  return { success: true, pageKey: key };
}

module.exports = {
  ALLOWED_PAGES,
  DEFAULT_TITLE,
  DEFAULT_IMAGE,
  listForPublic,
  adminList,
  adminSave
};
