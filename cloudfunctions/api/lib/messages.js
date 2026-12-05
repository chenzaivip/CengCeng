// lib/messages.js —— 云数据库版站内消息
// 公共消息 userId 为 ''（全员可见）；定向消息 userId 为接收人 ID（仅本人可见）。
//
// 已读 / 删除为「用户 × 消息」维度，存于 message_states 集合：
// 文档 { userId, messageId, read, hidden, readAt, hiddenAt }
// 公共消息本体全员共享，个人的已读与隐藏相互独立；
// 删除 = 仅对本人隐藏（hidden），不物理删除消息，不影响其他用户。
const { db, MESSAGES, MESSAGE_STATES, USERS } = require('./db');
const { bizError, genMessageId } = require('./util');
const auditMod = require('./audit');

const messagesCol = db.collection(MESSAGES);
const stateCol = db.collection(MESSAGE_STATES);
const _ = db.command;

/* ---------------- 历史公共消息一次性清理 ----------------
 * 现行设计所有消息均为用户级定向消息（userId 必填），不存在公共消息。
 * 但云数据库中仍残留旧版本播种的 7 条全员公共消息（userId:''，如
 * 报名成功提醒/欢迎语等），每个新用户都会看到。容器启动后首次查询时
 * 将其物理删除，仅执行一次。
 */
let legacyPurged = false;
async function purgeLegacyPublic() {
  if (legacyPurged) return;
  legacyPurged = true;
  try {
    const res = await messagesCol.where({ userId: '' }).limit(100).get();
    for (const row of res.data || []) {
      await messagesCol.doc(row._id).remove();
    }
  } catch (e) {
    // 清理失败不阻塞正常查询，下次容器重启后重试
  }
}

function currentUserId(ctx) {
  return ctx.user ? ctx.user.id : '';
}

/**
 * 当前用户可见的消息查询条件
 */
function visibleWhere(user) {
  const myId = user ? user.id : '';
  // 公共消息 + 投递给本人的消息
  return _.or([{ userId: '' }, { userId: myId }]);
}

/**
 * 读取当前用户的全部消息状态，组装 messageId -> state
 */
async function stateMap(ctx) {
  const res = await stateCol.where({ userId: currentUserId(ctx) }).limit(1000).get();
  const map = {};
  (res.data || []).forEach((row) => {
    map[row.messageId] = row;
  });
  return map;
}

/**
 * 一条消息对当前用户是否已读：
 * 优先取用户级状态；定向消息历史行上的 read 仅属于本人，可兜底；
 * 公共消息行上的 read 可能是其他用户标记的，一律忽略。
 */
function isReadForMe(row, state) {
  if (state && state.read) return true;
  if (row.userId && row.read) return true;
  return false;
}

/**
 * 按「文档 _id」或「业务字段 id」定位消息。
 * 兼容历史数据：旧版播种时未指定 _id，云端自动生成 _id 而业务 id 为 msg_xx，
 * 此时列表用 id 展示正常，但 doc(id) 按 _id 查找会 404。
 */
async function findMessageByKey(key) {
  if (!key) return null;
  try {
    const doc = (await messagesCol.doc(key).get()).data;
    if (doc) return doc;
  } catch (e) {
    // 不是文档 _id，继续按业务 id 查找
  }
  const res = await messagesCol.where({ id: key }).limit(1).get();
  return (res.data && res.data[0]) || null;
}

// 用户级状态（已读/隐藏）使用的稳定键：优先业务 id，缺失时退回 _id
function stateKeyOf(row) {
  return (row && (row.id || row._id)) || '';
}

/**
 * 校验消息存在且对当前用户可见，返回消息本体
 */
async function requireVisibleMessage(ctx, key) {
  const doc = await findMessageByKey(key);
  if (!doc) throw bizError(404, '消息不存在');
  const myId = currentUserId(ctx);
  if (doc.userId && doc.userId !== myId) {
    throw bizError(403, '无权操作该消息');
  }
  return doc;
}

/**
 * 写入（upsert）当前用户对一条消息的状态补丁
 */
async function patchState(ctx, row, patch) {
  const userId = currentUserId(ctx);
  const messageId = stateKeyOf(row);
  const docId = 'st_' + userId + '_' + messageId;
  let existing = null;
  try {
    const raw = (await stateCol.doc(docId).get()).data;
    if (raw) {
      // 剔除数据库保留字段：写入（set）不允许携带 _id / _openid，否则报 -501007 invalid parameters
      existing = Object.assign({}, raw);
      delete existing._id;
      delete existing._openid;
    }
  } catch (e) {
    // 状态尚不存在
  }
  const now = Date.now();
  await stateCol.doc(docId).set({
    data: Object.assign(
      { userId: userId, messageId: messageId, read: false, hidden: false, createdAt: now },
      existing || {},
      patch,
      { updatedAt: now }
    )
  });
}

async function list(ctx, type) {
  await purgeLegacyPublic();
  let query = messagesCol.where(visibleWhere(ctx.user));
  if (type) {
    query = messagesCol.where(_.and([visibleWhere(ctx.user), { type: type }]));
  }
  const res = await query.orderBy('time', 'desc').limit(200).get();
  const rows = res.data || [];
  const map = await stateMap(ctx);
  return rows
    .filter((row) => {
      const state = map[stateKeyOf(row)];
      return !(state && state.hidden);
    })
    .map((row) => Object.assign({}, row, {
      read: isReadForMe(row, map[stateKeyOf(row)])
    }));
}

async function markRead(ctx, id) {
  const row = await requireVisibleMessage(ctx, id);
  const map = await stateMap(ctx);
  const state = map[stateKeyOf(row)];
  const wasUnread = !isReadForMe(row, state);
  if (wasUnread) {
    await patchState(ctx, row, { read: true, readAt: Date.now() });
  }
  // 审计日志：记录用户阅读了这条消息，并注明消息标题
  try {
    await auditMod.recordFromRoute({
      method: 'POST',
      template: 'POST /messages/:id/read',
      payload: {},
      params: { id: String(id).slice(0, 40) },
      result: { title: row.title || '', id: row._id || id },
      actor: ctx.user,
      ip: (ctx._client && ctx._client.ip) || '',
      client: undefined // 让 audit 自己处理
    });
  } catch (e) { /* 审计失败不阻塞主流程 */ }
  return Object.assign({}, row, { read: true });
}

/**
 * 一键标记所有消息已读（仅影响本人）
 */
async function markAllRead(ctx) {
  const queryRes = await messagesCol.where(visibleWhere(ctx.user)).limit(200).get();
  const rows = queryRes.data || [];
  const map = await stateMap(ctx);
  const now = Date.now();
  const targets = rows.filter((row) => {
    const state = map[stateKeyOf(row)];
    if (state && state.hidden) return false;
    return !isReadForMe(row, state);
  });
  // 分批并发写入状态
  for (let i = 0; i < targets.length; i += 5) {
    const batch = targets.slice(i, i + 5);
    await Promise.all(batch.map((row) =>
      patchState(ctx, row, { read: true, readAt: now })
    ));
  }
  return { updated: targets.length };
}

/**
 * 删除消息 = 仅对当前用户隐藏（公共消息不影响他人，消息本体保留）
 */
async function remove(ctx, key) {
  const row = await requireVisibleMessage(ctx, key);
  const map = await stateMap(ctx);
  const state = map[stateKeyOf(row)];
  if (!state || !state.hidden) {
    await patchState(ctx, row, { hidden: true, hiddenAt: Date.now() });
  }
  return { ok: true };
}

async function unreadCount(ctx) {
  await purgeLegacyPublic();
  const queryRes = await messagesCol.where(visibleWhere(ctx.user)).limit(200).get();
  const rows = queryRes.data || [];
  const map = await stateMap(ctx);
  return rows.filter((row) => {
    const state = map[stateKeyOf(row)];
    if (state && state.hidden) return false;
    return !isReadForMe(row, state);
  }).length;
}

/**
 * 投递一条定向消息（活动筛选通知等）
 */
async function pushMessage(message) {
  const id = genMessageId();
  const row = {
    _id: id,
    id: id,
    userId: message.userId || '',
    type: message.type || 'activity',
    title: message.title,
    desc: message.desc,
    time: Date.now(),
    read: false
  };
  await messagesCol.add({ data: row });
  return row;
}

/**
 * 管理员群发：向一批用户各投递一条消息（独立的用户级已读/隐藏状态）
 */
async function adminSend(ctx, payload) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  payload = payload || {};

  const title = String(payload.title || '').trim();
  const desc = String(payload.desc || '').trim();
  if (!title) throw bizError(1501, '请填写消息标题');
  if (title.length > 30) throw bizError(1501, '消息标题最多 30 个字');
  if (!desc) throw bizError(1502, '请填写消息内容');
  if (desc.length > 200) throw bizError(1502, '消息内容最多 200 个字');

  // 可选图片消息：max 3 张
  let imageList = [];
  if (Array.isArray(payload.images)) {
    imageList = payload.images
      .map((u) => String(u || '').trim())
      .filter((u) => u.length > 0 && u.length < 512)
      .slice(0, 3);
  }
  if (payload.image && imageList.length === 0) {
    imageList = [String(payload.image).trim()].filter((u) => u);
  }

  const type = payload.type === 'activity' ? 'activity' : 'system';

  // 去重，并过滤不存在的用户
  const userRes = await db.collection(USERS).limit(1000).get();
  const validIds = {};
  (userRes.data || []).forEach((u) => { validIds[u.id] = true; });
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

  const now = Date.now();
  const baseDoc = {
    userId: '',
    type: type,
    title: title,
    desc: desc,
    time: 0,
    read: false
  };
  if (imageList.length > 0) {
    baseDoc.images = imageList;
  }
  for (let i = 0; i < userIds.length; i++) {
    const id = genMessageId() + '_' + i;
    await messagesCol.add({
      data: Object.assign({}, baseDoc, {
        _id: id,
        id: id,
        userId: userIds[i],
        time: now + i
      })
    });
  }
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
