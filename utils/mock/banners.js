// utils/mock/banners.js —— 首页 Banner Mock 数据（管理员可配置）
const usersMock = require('./users');

const DB_KEY = 'fb_banners_v1';

const SEED_BANNERS = [
  {
    id: 'b_seed_1',
    title: '随遇盲盒局，首次免费',
    image: '/assets/brand/scene-team-success.png',
    linkType: 'page',
    linkPath: '/pages/blindbox/blindbox',
    enabled: true,
    createdAt: Date.now() - 86400000
  }
];

function loadDb() {
  let list = wx.getStorageSync(DB_KEY);
  if (!Array.isArray(list)) {
    list = SEED_BANNERS.slice();
    wx.setStorageSync(DB_KEY, list);
  }
  return list;
}
function saveDb(list) {
  wx.setStorageSync(DB_KEY, list);
}

function genId() {
  return 'b_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
}

/**
 * 公共接口：获取已启用的 banner 列表
 */
function listEnabled() {
  return loadDb().filter((b) => b.enabled)
    .sort((a, b) => (b.sort || 0) - (a.sort || 0) || b.createdAt - a.createdAt);
}

/**
 * 管理员：获取全部 banner
 */
function adminList() {
  if (!usersMock.currentAdmin()) {
    throw usersMock.bizError(403, '无管理员权限');
  }
  return loadDb().slice().sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * 管理员：创建 / 更新 banner
 * payload: { id?, title, image, linkType: 'page'|'none', linkPath, enabled }
 */
function adminSave(payload) {
  if (!usersMock.currentAdmin()) {
    throw usersMock.bizError(403, '无管理员权限');
  }
  payload = payload || {};
  const list = loadDb();
  const image = String(payload.image || '').trim();
  const linkType = payload.linkType === 'page' ? 'page' : 'none';
  const data = {
    title: String(payload.title || '').trim(),
    image: image,
    linkType: linkType,
    linkPath: linkType === 'page' ? String(payload.linkPath || '').trim() : '',
    enabled: payload.enabled !== false
  };

  if (payload.id) {
    const idx = list.findIndex((b) => b.id === payload.id);
    if (idx === -1) {
      throw usersMock.bizError(1404, 'Banner 不存在');
    }
    list[idx] = Object.assign({}, list[idx], data);
    saveDb(list);
    return list[idx];
  }
  const created = Object.assign({ id: genId(), createdAt: Date.now(), sort: 0 }, data);
  list.push(created);
  saveDb(list);
  return created;
}

/**
 * 管理员：删除 banner
 */
function adminRemove(id) {
  if (!usersMock.currentAdmin()) {
    throw usersMock.bizError(403, '无管理员权限');
  }
  const list = loadDb().filter((b) => b.id !== id);
  saveDb(list);
  return { success: true };
}

module.exports = {
  listEnabled,
  adminList,
  adminSave,
  adminRemove
};
