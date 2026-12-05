// utils/mock/messages.js —— 消息 Mock 数据
// 类型 type：activity 活动通知 / group 组局动态 / system 系统消息
// userId 有值表示仅该用户可见（如管理员筛选结果通知）；无值为全员公共消息
//
// 已读 / 删除状态为「用户 × 消息」维度（fb_msg_state_v1）：
// 公共消息本体全员共享，但每个用户的已读与隐藏相互独立；
// 删除 = 仅对本人隐藏，不物理删除消息，不影响其他用户。

const usersMock = require('./users');

const DB_KEY = 'fb_messages_v1';
const STATE_KEY = 'fb_msg_state_v1';

// x 分钟前的时间戳
const ago = (minutes) => Date.now() - minutes * 60 * 1000;

function buildSeed() {
  // 不再提供全员公共演示消息：
  // 新用户首次登录时，仅会收到一条定向的「欢迎来到蹭蹭」消息（见 users.js 注册/首登逻辑）
  return [];
}

let db = null;
let stateDb = null;

function loadDb() {
  if (db) return db;
  const cached = wx.getStorageSync(DB_KEY);
  if (cached && cached.length) {
    // 一次性迁移：清除旧版本遗留的全员公共消息（userId 为空，如报名成功提醒/欢迎语等 7 条种子），
    // 避免老缓存里仍有大量与新用户无关的无效消息
    const cleaned = cached.filter((row) => !!row.userId);
    db = cleaned;
    if (cleaned.length !== cached.length) {
      wx.setStorageSync(DB_KEY, cleaned);
    }
  } else {
    db = buildSeed();
    wx.setStorageSync(DB_KEY, db);
  }
  return db;
}

function persist() {
  wx.setStorageSync(DB_KEY, db);
}

/* ===================== 用户 × 消息 状态 =====================
 * 结构：{ [userId]: { [messageId]: { read, hidden, readAt, hiddenAt } } }
 */
function loadStateDb() {
  if (stateDb) return stateDb;
  const cached = wx.getStorageSync(STATE_KEY);
  stateDb = cached && typeof cached === 'object' ? cached : {};
  return stateDb;
}

function persistState() {
  wx.setStorageSync(STATE_KEY, loadStateDb());
}

function currentUserId() {
  const me = usersMock.me();
  return me ? me.id : '';
}

/**
 * 当前用户的消息状态表（不存在时创建空表）
 */
function myState() {
  const all = loadStateDb();
  const userId = currentUserId();
  if (!all[userId]) all[userId] = {};
  return all[userId];
}

/**
 * 一条消息对当前用户是否已读
 * 优先取用户级状态；定向消息历史行上的 read 仅属于本人，可兜底；
 * 公共消息行上的 read 可能是其他用户标记的，一律忽略。
 */
function isReadForMe(row, state) {
  if (state && state.read) return true;
  if (row.userId && row.read) return true;
  return false;
}

/**
 * 把用户级已读 / 隐藏状态装饰到消息行上，并剔除本人已隐藏的消息
 */
function applyUserState(rows) {
  const state = myState();
  return rows
    .filter((row) => {
      const st = state[row.id];
      return !(st && st.hidden);
    })
    .map((row) => Object.assign({}, row, {
      read: isReadForMe(row, state[row.id])
    }));
}

/**
 * 当前用户可见的消息：无 userId 的公共消息 + 投递给本人的消息
 */
function visibleRows() {
  const myId = currentUserId();
  return loadDb().filter((item) => !item.userId || item.userId === myId);
}

/**
 * 按类型筛选消息（type 为空时返回全部），按时间倒序
 */
function list(type) {
  let rows = visibleRows();
  if (type) {
    rows = rows.filter((item) => item.type === type);
  }
  rows.sort((a, b) => b.time - a.time);
  return applyUserState(rows);
}

/**
 * 标记单条消息已读（仅写入本人的用户级状态，不改动消息本体）
 */
function markRead(id) {
  const myId = currentUserId();
  const target = loadDb().find((item) => item.id === id);
  if (!target) {
    throw bizError(404, '消息不存在');
  }
  if (target.userId && target.userId !== myId) {
    throw bizError(403, '无权操作该消息');
  }
  const state = myState();
  const current = state[id] || {};
  if (!current.read) {
    state[id] = Object.assign({}, current, { read: true, readAt: Date.now() });
    persistState();
  }
  return Object.assign({}, target, { read: true });
}

/**
 * 一键标记所有消息已读（仅影响本人）
 */
function markAllRead() {
  const state = myState();
  const now = Date.now();
  let changed = 0;
  visibleRows().forEach((row) => {
    const current = state[row.id] || {};
    if (current.hidden) return;
    if (!isReadForMe(row, current)) {
      state[row.id] = Object.assign({}, current, { read: true, readAt: now });
      changed += 1;
    }
  });
  if (changed > 0) persistState();
  return { updated: changed };
}

/**
 * 删除消息 = 仅对当前用户隐藏（公共消息不影响其他用户，消息本体保留）
 */
function remove(id) {
  const myId = currentUserId();
  const target = loadDb().find((item) => item.id === id);
  if (!target) {
    throw bizError(404, '消息不存在');
  }
  if (target.userId && target.userId !== myId) {
    throw bizError(403, '无权删除该消息');
  }
  const state = myState();
  const current = state[id] || {};
  if (!current.hidden) {
    state[id] = Object.assign({}, current, { hidden: true, hiddenAt: Date.now() });
    persistState();
  }
  return { ok: true };
}

/**
 * 未读消息总数（用户级：本人可见、未隐藏、未读）
 */
function unreadCount() {
  const state = myState();
  return visibleRows().filter((row) => {
    const current = state[row.id];
    if (current && current.hidden) return false;
    return !isReadForMe(row, current);
  }).length;
}

/**
 * 投递一条消息（管理员筛选结果等场景调用）
 * @param {Object} message { userId, type, title, desc }
 */
function pushMessage(message) {
  const row = {
    id: 'msg_' + Date.now() + '_' + Math.floor(Math.random() * 100000),
    userId: message.userId || '',
    type: message.type || 'activity',
    title: message.title,
    desc: message.desc,
    time: Date.now(),
    read: false
  };
  loadDb().unshift(row);
  persist();
  return row;
}

/**
 * 构造业务错误对象（附带 code，便于 request 层透传）
 */
function bizError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/**
 * 管理员站内群发：向一批用户各投递一条相同消息
 * 服务端（Mock）做管理员鉴权与内容校验，前端仅做交互
 * @param {Object} payload { userIds:[], title, desc, type }
 * @returns {{sentCount:Number}}
 */
function adminSend(payload) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  payload = payload || {};

  const title = String(payload.title || '').trim();
  const desc = String(payload.desc || '').trim();
  if (!title) {
    throw bizError(1501, '请填写消息标题');
  }
  if (title.length > 30) {
    throw bizError(1501, '消息标题最多 30 个字');
  }
  if (!desc) {
    throw bizError(1502, '请填写消息内容');
  }
  if (desc.length > 200) {
    throw bizError(1502, '消息内容最多 200 个字');
  }

  // 可选图片消息：max 3 张
  let imageList = [];
  if (Array.isArray(payload.images)) {
    imageList = payload.images.map((u) => String(u || '').trim()).filter(Boolean).slice(0, 3);
  } else if (payload.image) {
    imageList = [String(payload.image).trim()].filter(Boolean);
  }

  const type = payload.type === 'activity' ? 'activity' : 'system';

  // 接收人去重，并过滤掉账号库中不存在的用户
  const validIds = {};
  usersMock.internalListAll().forEach((account) => {
    validIds[account.id] = true;
  });
  const userIds = [];
  const seen = {};
  (payload.userIds || []).forEach((uid) => {
    if (uid && validIds[uid] && !seen[uid]) {
      seen[uid] = true;
      userIds.push(uid);
    }
  });
  if (userIds.length === 0) {
    throw bizError(1503, '接收人不存在或已注销');
  }

  // 每个接收人生成独立消息（各自的已读/隐藏状态均为用户级，互不影响）
  const baseRow = {
    userId: '',
    type: type,
    title: title,
    desc: desc,
    time: 0,
    read: false
  };
  if (imageList.length > 0) {
    baseRow.images = imageList;
  }
  userIds.forEach((uid, index) => {
    // 错开 1ms 保证 id 不重复
    const row = Object.assign({}, baseRow, {
      id: 'msg_' + Date.now() + '_' + index + '_' + Math.floor(Math.random() * 100000),
      userId: uid,
      time: Date.now() + index
    });
    loadDb().unshift(row);
  });
  persist();

  return { sentCount: userIds.length };
}

module.exports = {
  list,
  markRead,
  markAllRead,
  remove,
  unreadCount,
  pushMessage,
  adminSend
};
