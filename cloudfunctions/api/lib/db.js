// lib/db.js —— 云数据库集合访问与首次播种
const cloud = require('wx-server-sdk');
const seed = require('./seed');

const db = cloud.database();

const USERS = 'users';
const SESSIONS = 'sessions';
const ACTIVITIES = 'activities';
const MESSAGES = 'messages';
const MESSAGE_STATES = 'message_states';
const ORDERS = 'orders';
const BANNERS = 'banners';
const VIP_CARDS = 'vip_cards';
const OP_LOGS = 'op_logs';
const SHARE_CONFIGS = 'share_configs';
const CONFIG = 'config';
const SOURCE_CODES = 'source_codes';
const ALL_COLLECTIONS = [USERS, SESSIONS, ACTIVITIES, MESSAGES, MESSAGE_STATES, ORDERS, BANNERS, VIP_CARDS, OP_LOGS, SHARE_CONFIGS, CONFIG, SOURCE_CODES];

// 单个云函数实例（冷启动）内只做一次，避免每次请求都重复建集合/查库
let readyChecked = false;

/**
 * 确保四个集合都已在云数据库中创建（幂等）。
 * 新环境集合不存在时读写会报 -502005，这里在冷启动时统一补齐。
 */
async function ensureCollections() {
  for (const name of ALL_COLLECTIONS) {
    try {
      await db.createCollection(name);
    } catch (e) {
      // 集合已存在时云端返回错误，忽略即可
    }
  }
}

/**
 * 首次使用时自动建集合并在核心集合为空时写入种子数据（幂等）。
 * 任何接口进入前调用一次即可，线上部署后开箱即用。
 */
async function ensureSeeded(force) {
  if (readyChecked && !force) return { skipped: true };
  readyChecked = true;

  // 先保证四个集合全部存在（否则 count / add / set 可能报 -502005）
  await ensureCollections();

  let userCount = 0;
  try {
    userCount = (await db.collection(USERS).count()).total;
  } catch (e) {
    userCount = 0;
  }
  if (userCount > 0 && !force) {
    // 旧库升级：补齐新增的种子管理员账号（幂等，不影响已有数据）
    try {
      await seed.ensureSeedAccounts();
    } catch (e) {
      // 补齐失败不阻塞正常请求
    }
    return { seeded: false, reason: 'users_not_empty' };
  }

  // 空库（或强制初始化）时播种：先清空再写入，避免重复
  if (force) {
    await safeClear(USERS);
    await safeClear(ACTIVITIES);
    await safeClear(MESSAGES);
    await safeClear(MESSAGE_STATES);
    await safeClear(ORDERS);
    await safeClear(BANNERS);
    await safeClear(VIP_CARDS);
  }

  // 逐条写入并忽略 _id 冲突，避免冷启动并发请求时重复播种导致失败
  await safeAddAll(USERS, seed.buildUsers());
  await safeAddAll(ACTIVITIES, seed.buildActivities());
  await safeAddAll(MESSAGES, seed.buildMessages());
  await safeAddAll(ORDERS, seed.buildOrders());
  await safeAddAll(BANNERS, seed.buildBanners());
  return { seeded: true };
}

async function safeAddAll(name, docs) {
  let okCount = 0;
  let lastError = null;
  for (const doc of docs) {
    try {
      await db.collection(name).add({ data: doc });
      okCount += 1;
    } catch (e) {
      // 文档已存在（并发播种/重复 _id）时跳过；其他错误记录
      lastError = e;
    }
  }
  // 一条都没写进去且并非本来就有数据：抛出真实错误，避免静默失败后报“集合/数据异常”
  if (okCount === 0 && docs.length > 0 && lastError) {
    throw lastError;
  }
}

// 清空集合（强制初始化用，忽略不存在文档的错误）
async function safeClear(name) {
  try {
    const res = await db.collection(name).limit(1000).get();
    for (const doc of res.data) {
      await db.collection(name).doc(doc._id).remove();
    }
  } catch (e) {
    // 集合可能尚未创建，忽略
  }
}

module.exports = {
  db,
  USERS,
  SESSIONS,
  ACTIVITIES,
  MESSAGES,
  MESSAGE_STATES,
  ORDERS,
  BANNERS,
  VIP_CARDS,
  OP_LOGS,
  SHARE_CONFIGS,
  CONFIG,
  SOURCE_CODES,
  ensureSeeded
};
