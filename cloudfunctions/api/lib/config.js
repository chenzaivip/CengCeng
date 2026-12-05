// lib/config.js —— 云端运营配置（付费管理：开关 / 价格 / 文案）
// 使用 config 集合单文档（_id='main'）存储。
// payMode 取值：
//   'on'         —— 正常开启付费（真实支付）
//   'free_hint'  —— 关闭付费但保留文案显示（点击付费按钮直接放行成功）
//   'off'        —— 关闭付费 + 隐藏所有付费相关 UI（首页会员卡、我的页会员入口等）
// 所有价格单位为「元」。

const { db, CONFIG } = require('./db');

const DEFAULT_CONFIG = {
  _id: 'main',
  // === 付费三态开关 ===
  payMode: 'on',          // 'on' | 'free_hint' | 'off'

  // === 价格（元） ===
  blindPrice: 19,         // 经典盲盒局次卡价格
  monthCardPrice: 29,     // VIP月卡 30 天价格

  // === 首页底部「价格/会员」通栏卡片 ===
  // 这就是 index.wxml 里写死「经典局/主题局，免费体验」的那个区域
  priceBarTitle: '经典局/主题局，免费体验',
  priceBarSubtitle: '免费体验仅限一次，次卡{{blindPrice}}元，月卡{{monthCardPrice}}元不限次',
  priceBarCta: '立即开通',

  // === 我的页「开通 VIP月卡」弹窗文案 ===
  memberModalTitle: '开通 VIP月卡',
  memberModalContent: '¥{{monthCardPrice}} / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？',

  // === 经典盲盒局列表页底部 Tip（payMode=off 时前端隐藏） ===
  blindboxTipText: '首次参与免费 · 之后单次 ¥{{blindPrice}} · 月卡 ¥{{monthCardPrice}} 不限次',

  updatedAt: 0
};

let cache = null;
let cacheAt = 0;
const CACHE_TTL_MS = 10 * 1000; // 单个云函数实例内缓存 10 秒，减少冷启动外的重复读库

// 首次初始化集合 + 默认文档（幂等）
async function ensureCollection() {
  try {
    await db.createCollection(CONFIG);
  } catch (e) { /* 已存在则忽略 */ }
  try {
    await db.collection(CONFIG).doc('main').get();
  } catch (e) {
    // 文档不存在 → 原子创建。注意 set({ data }) 里不能带 _id
    const initial = Object.assign({}, DEFAULT_CONFIG);
    delete initial._id;
    try {
      await db.collection(CONFIG).doc('main').set({ data: initial });
    } catch (e2) {
      // 极端竞争：并发 init 时别人刚建完，忽略
    }
  }
}

async function load() {
  const now = Date.now();
  if (cache && now - cacheAt < CACHE_TTL_MS) return cache;

  await ensureCollection();
  const res = await db.collection(CONFIG).doc('main').get();
  cache = Object.assign({}, DEFAULT_CONFIG, res.data || {});
  cacheAt = now;
  return cache;
}

async function save(patch) {
  const current = await load();
  const merged = Object.assign({}, current, patch, { updatedAt: Date.now() });
  // 注意：doc(id).set({ data }) 里的 data 不能包含 _id，云开发会报 -501007
  const toSave = Object.assign({}, merged);
  delete toSave._id;
  await db.collection(CONFIG).doc('main').set({ data: toSave });
  cache = merged;
  cacheAt = Date.now();
  return merged;
}

async function getBlindPrice() {
  const c = await load();
  return Number(c.blindPrice) || 19;
}

async function getMonthCardPrice() {
  const c = await load();
  return Number(c.monthCardPrice) || 29;
}

async function getPayMode() {
  const c = await load();
  const mode = c.payMode;
  if (mode === 'on' || mode === 'free_hint' || mode === 'off') return mode;
  return 'on';
}

/** 真实付费是否开启（off / free_hint 都返回 false） */
async function isPayEnabled() {
  return (await getPayMode()) === 'on';
}

/** 是否隐藏所有付费 UI（仅 off 时返回 true） */
async function isPayHidden() {
  return (await getPayMode()) === 'off';
}

/** 清空缓存（测试或手动刷新） */
function clearCache() {
  cache = null;
  cacheAt = 0;
}

module.exports = {
  load,
  save,
  getBlindPrice,
  getMonthCardPrice,
  getPayMode,
  isPayEnabled,
  isPayHidden,
  clearCache
};
