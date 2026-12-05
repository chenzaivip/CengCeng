// lib/pintuan.js —— 拼团板块配置（复用 CONFIG 集合，一条 key="pintuan"）
// 图片统一支持 cloud:// 存储（跨用户 HTTPS 临时链接解析）
const { db, CONFIG } = require('./db');
const { bizError } = require('./util');
const fileUrl = require('./avatar-url');

const col = db.collection(CONFIG);
const KEY = 'pintuan';

const DEFAULT = {
  key: KEY,
  enabled: true,
  banners: [],   // [{ image: cloud://..., linkType: 'none|page|miniProgram|shortLink', linkAppId, linkPath, linkShortLink }]
  icons: [],     // [{ id, icon, text, enabled, linkType, linkAppId, linkPath, linkShortLink }]
  buttons: [],   // 同上
  updateTime: 0
};

function cleanLinkType(type) {
  type = String(type || 'none');
  return type === 'page' || type === 'miniProgram' || type === 'shortLink' ? type : 'none';
}
function cleanBanners(raw) {
  // 向后兼容旧数据：如果存的是 bannerImages 数组（纯图片），包装成 banners
  if (!Array.isArray(raw)) {
    // 再兼容最老：bannerImage 单图字符串
    if (typeof raw === 'string' && raw.trim()) {
      return [{ image: raw.trim(), linkType: 'none', linkAppId: '', linkPath: '', linkShortLink: '' }];
    }
    return [];
  }
  return raw.slice(0, 10).map((b) => {
    if (!b) return null;
    // 兼容元素可能是字符串（旧 bannerImages）
    if (typeof b === 'string') {
      return { image: b.trim(), linkType: 'none', linkAppId: '', linkPath: '', linkShortLink: '' };
    }
    const linkType = cleanLinkType(b.linkType);
    return {
      image: String(b.image || b.src || '').trim(),
      linkType: linkType,
      linkAppId: linkType === 'miniProgram' ? String(b.linkAppId || '').trim() : '',
      linkPath: (linkType === 'miniProgram' || linkType === 'page') ? String(b.linkPath || '').trim() : '',
      linkShortLink: linkType === 'shortLink' ? String(b.linkShortLink || '').trim() : ''
    };
  }).filter((b) => b && b.image);
}
function cleanList(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.map((item, idx) => {
    if (!item) return null;
    const linkType = cleanLinkType(item.linkType);
    return {
      id: String(item.id || ('p_' + idx + '_' + Date.now())),
      icon: String(item.icon || '').trim(),
      text: String(item.text || '').trim(),
      enabled: item.enabled !== false,
      linkType: linkType,
      linkAppId: linkType === 'miniProgram' ? String(item.linkAppId || '').trim() : '',
      linkPath: (linkType === 'miniProgram' || linkType === 'page') ? String(item.linkPath || '').trim() : '',
      linkShortLink: linkType === 'shortLink' ? String(item.linkShortLink || '').trim() : ''
    };
  }).filter((x) => x !== null && (x.icon || x.text));
}

/** 幂等：CONFIG 里没有 pintuan 这条文档时自动写默认值 */
async function ensureDoc() {
  try {
    const res = await col.doc(KEY).get();
    if (res.data) return res.data;
  } catch (e) { /* 不存在则补 */ }
  await col.add({ data: Object.assign({}, DEFAULT, { createTime: Date.now(), updateTime: Date.now() }) });
  return Object.assign({}, DEFAULT);
}

/** 把配置里所有 cloud:// 图片 fileID 批量换成 HTTPS 临时链接 */
async function resolveImages(doc) {
  const targets = [];
  (doc.banners || []).forEach((b) => targets.push(b.image));
  (doc.icons || []).forEach((i) => targets.push(i.icon));
  (doc.buttons || []).forEach((i) => targets.push(i.icon));
  const map = await fileUrl.resolveFileIds(targets.filter(Boolean));

  const out = Object.assign({}, doc);
  out.banners = cleanBanners(doc.banners).map((b) =>
    b.image && map[b.image] ? Object.assign({}, b, { image: map[b.image] }) : Object.assign({}, b)
  );
  out.icons = cleanList(doc.icons).map((item) =>
    item.icon && map[item.icon] ? Object.assign({}, item, { icon: map[item.icon] }) : Object.assign({}, item)
  );
  out.buttons = cleanList(doc.buttons).map((item) =>
    item.icon && map[item.icon] ? Object.assign({}, item, { icon: map[item.icon] }) : Object.assign({}, item)
  );
  return out;
}

/* ---------- 公开读 ---------- */
async function getPublic() {
  const raw = await ensureDoc();
  // 兼容旧字段 bannerImages + bannerImage → 合并到 banners
  let banners = cleanBanners(raw.banners);
  if (!banners.length) {
    let legacy;
    if (Array.isArray(raw.bannerImages)) legacy = raw.bannerImages.filter(Boolean);
    else if (typeof raw.bannerImage === 'string' && raw.bannerImage.trim()) legacy = [raw.bannerImage.trim()];
    if (legacy && legacy.length) {
      const linkType = cleanLinkType(raw.bannerLinkType);
      banners = legacy.map((img) => ({
        image: img,
        linkType: linkType,
        linkAppId: linkType === 'miniProgram' ? String(raw.bannerLinkAppId || '').trim() : '',
        linkPath: (linkType === 'miniProgram' || linkType === 'page') ? String(raw.bannerLinkPath || '').trim() : '',
        linkShortLink: linkType === 'shortLink' ? String(raw.bannerLinkShortLink || '').trim() : ''
      }));
    }
  }
  const merged = Object.assign({}, raw, { banners });
  const out = await resolveImages(merged);
  return {
    enabled: !!out.enabled,
    banners: out.banners,
    icons: out.icons || [],
    buttons: out.buttons || [],
    updateTime: out.updateTime || 0
  };
}

/* ---------- 管理端：原始完整配置 ---------- */
async function adminGet(ctx) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const raw = await ensureDoc();
  // 兼容旧 bannerImages/bannerImage → banners
  let banners = cleanBanners(raw.banners);
  if (!banners.length) {
    let legacy;
    if (Array.isArray(raw.bannerImages)) legacy = raw.bannerImages.filter(Boolean);
    else if (typeof raw.bannerImage === 'string' && raw.bannerImage.trim()) legacy = [raw.bannerImage.trim()];
    if (legacy && legacy.length) {
      const linkType = cleanLinkType(raw.bannerLinkType);
      banners = legacy.map((img) => ({
        image: img,
        linkType: linkType,
        linkAppId: linkType === 'miniProgram' ? String(raw.bannerLinkAppId || '').trim() : '',
        linkPath: (linkType === 'miniProgram' || linkType === 'page') ? String(raw.bannerLinkPath || '').trim() : '',
        linkShortLink: linkType === 'shortLink' ? String(raw.bannerLinkShortLink || '').trim() : ''
      }));
    }
  }
  return Object.assign({}, raw, { banners });
}

/* ---------- 管理端：整块保存 ---------- */
async function adminSave(ctx, payload) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const p = payload || {};

  const banners = cleanBanners(p.banners);

  const data = {
    key: KEY,
    enabled: p.enabled !== false,
    banners: banners,
    icons: cleanList(p.icons),
    buttons: cleanList(p.buttons),
    updateTime: Date.now()
  };

  await col.doc(KEY).set({ data: data });
  return { success: true };
}

module.exports = { getPublic, adminGet, adminSave, DEFAULT: Object.assign({}, DEFAULT) };
