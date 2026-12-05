// utils/mock/share-configs.js —— 本地 Mock 版页面分享配置
const DEFAULT_TITLE = '蹭蹭 · 一起干饭';
const DEFAULT_IMAGE = '/assets/brand/scene-team-success.png';

const ALLOWED_PAGES = [
  { key: 'index',    path: 'pages/index/index',                           label: '首页' },
  { key: 'blindbox', path: 'pages/blindbox/blindbox',                     label: '经典盲盒局列表' },
  { key: 'zone',     path: 'pages/zone/zone',                             label: '主题盲盒局列表' },
  { key: 'activity', path: 'pages/activity-detail/activity-detail',       label: '主题盲盒局详情' }
];

// 纯前端本地存储（无云数据库时用）
const STORAGE_KEY = 'mock_share_configs';

function load() {
  try {
    return wx.getStorageSync(STORAGE_KEY) || {};
  } catch (e) { return {}; }
}

function save(obj) {
  try { wx.setStorageSync(STORAGE_KEY, obj); } catch (e) {}
}

function listForPublic() {
  const store = load();
  const configs = {};
  ALLOWED_PAGES.forEach((p) => {
    const found = store[p.key];
    configs[p.key] = found || {
      pageKey: p.key,
      pageLabel: p.label,
      title: DEFAULT_TITLE,
      imageUrl: DEFAULT_IMAGE
    };
  });
  return { pages: ALLOWED_PAGES, configs: configs };
}

function adminList(_ctx) {
  const res = listForPublic();
  return Object.assign({}, res, {
    defaultTitle: DEFAULT_TITLE,
    defaultImage: DEFAULT_IMAGE
  });
}

function adminSave(_ctx, payload) {
  payload = payload || {};
  const key = String(payload.pageKey || '').trim();
  if (!key) throw { code: 400, message: '缺少 pageKey' };
  const meta = ALLOWED_PAGES.find((p) => p.key === key);
  if (!meta) throw { code: 400, message: '该页面不允许配置分享' };
  const title = String(payload.title || '').trim().slice(0, 30);
  if (title.length === 0) throw { code: 400, message: '分享标题不能为空' };
  const store = load();
  store[key] = {
    pageKey: key,
    pageLabel: meta.label,
    title: title,
    imageUrl: String(payload.imageUrl || '').trim() || DEFAULT_IMAGE,
    updatedAt: Date.now()
  };
  save(store);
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
