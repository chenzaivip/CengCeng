// lib/audit.js —— 操作日志（审计日志）
// 记录所有用户/管理员的有效操作：登录、报名、取消报名、资料修改、自画像、月卡、
// 以及管理员在后台的全部增删改操作。日志含操作者快照、IP、设备类型与时间。
// 仅受保护特殊账号 13941348898 可查询（其他超级管理员也无权查看）。
const { db, OP_LOGS } = require('./db');
const { bizError } = require('./util');

const logsCol = db.collection(OP_LOGS);
const dbCmd = db.command;

/**
 * 受保护特殊账号：该手机号账号不允许被（超级管理员）删除/降权。
 */
const AUDITOR_PHONE = '13941348898';

/**
 * 操作日志查看权限：仅受保护特殊账号 13941348898 开放。
 * 注意：其他超级管理员（如锚点账号 13900000000）也不放行。
 */
function isAuditor(user) {
  return !!user && user.phone === AUDITOR_PHONE;
}

function isProtectedPhone(phone) {
  return String(phone || '') === AUDITOR_PHONE;
}

/* ---------------- 设备信息清洗 ---------------- */

function sanitizeClient(raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const s = (v, max) => String(v == null ? '' : v).trim().slice(0, max || 40);
  return {
    platform: s(raw.platform, 20),   // ios / android / devtools
    model: s(raw.model, 40),         // 机型
    brand: s(raw.brand, 30),         // 厂商
    system: s(raw.system, 60),       // 系统版本
    wxVersion: s(raw.version, 20),   // 微信版本
    sdkVersion: s(raw.SDKVersion, 20)
  };
}

/* ---------------- 操作规则表 ---------------- *
 * 与小程序端 utils/mock/audit.js 保持一致。
 * text 为操作中文名；detail 由路由统一补充。
 */
const RULES = {
  // 登录注册
  'POST /user/login-wx': { action: 'login', group: 'auth', text: '微信一键登录' },
  'POST /user/login': { action: 'login', group: 'auth', text: '账号密码登录' },
  'POST /user/register': { action: 'register', group: 'auth', text: '注册账号' },
  // 报名 / 取消
  'POST /activities/:id/signup': { action: 'signup', group: 'signup', text: '报名活动' },
  'POST /blind/signup': { action: 'signup_blind', group: 'signup', text: '报名随遇盲盒局' },
  'POST /orders/:id/cancel': { action: 'cancel_signup', group: 'signup', text: '取消报名' },
  // 资料 / 问卷 / 权益
  'POST /user/portrait': { action: 'portrait', group: 'profile', text: '填写自画像问卷' },
  'POST /month-card/buy': { action: 'month_card', group: 'rights', text: '开通/续费月卡' },
  'POST /user/vip-cards/redeem': { action: 'vip_redeem', group: 'rights', text: '兑换会员卡' },
  // 发布活动（管理员身份的普通用户）
  'POST /my/activities/publish': { action: 'publish_activity', group: 'admin', text: '发布活动' },

  // ===== 管理员：活动 =====
  'POST /admin/activities': { action: 'admin_activity_create', group: 'admin', text: '创建活动' },
  'PUT /admin/activities/:id': { action: 'admin_activity_update', group: 'admin', text: '修改活动' },
  'DELETE /admin/activities/:id': { action: 'admin_activity_delete', group: 'admin', text: '删除活动' },
  'PUT /admin/activities/:id/display-count': { action: 'admin_activity_display', group: 'admin', text: '设置活动展示人数' },
  'POST /admin/activities/:id/members/:userId/remove': { action: 'admin_member_remove', group: 'admin', text: '移除活动报名成员' },
  'POST /admin/activities/:id/members/:userId/screen': { action: 'admin_member_screen', group: 'admin', text: '筛选报名成员' },
  'POST /admin/activities/:id/members/:userId/fail': { action: 'admin_member_fail', group: 'admin', text: '标记成员匹配失败' },
  'POST /admin/activities/:id/members/:userId/reset': { action: 'admin_member_reset', group: 'admin', text: '重置成员匹配状态' },
  'POST /admin/activities/:id/teams': { action: 'admin_team_create', group: 'admin', text: '创建小队' },
  'DELETE /admin/activities/:id/teams/:teamId': { action: 'admin_team_disband', group: 'admin', text: '解散小队' },
  'POST /admin/activities/:id/teams/:teamId/members': { action: 'admin_team_add', group: 'admin', text: '添加小队成员' },
  'DELETE /admin/activities/:id/teams/:teamId/members/:userId': { action: 'admin_team_remove', group: 'admin', text: '移出小队成员' },
  'PUT /admin/activities/:id/teams/:teamId': { action: 'admin_team_rename', group: 'admin', text: '重命名小队' },
  // ===== 管理员：用户 =====
  'PUT /admin/users/:id': { action: 'admin_user_update', group: 'admin', text: '修改用户资料' },
  'POST /admin/users/:id/ban': { action: 'admin_user_ban', group: 'admin', text: '禁止/恢复用户报名' },
  'PUT /admin/users/:id/credit': { action: 'admin_credit_set', group: 'admin', text: '设置用户信誉分' },
  'POST /admin/users/:id/credit/adjust': { action: 'admin_credit_adjust', group: 'admin', text: '调整用户信誉分' },
  'POST /admin/users/:id/vip': { action: 'admin_user_vip', group: 'admin', text: '设置用户会员权益' },
  'POST /admin/users/:id/message': { action: 'admin_message_user', group: 'admin', text: '发送站内消息（指定用户）' },
  'POST /admin/activities/:id/message': { action: 'admin_message_activity', group: 'admin', text: '群发站内消息（活动成员）' },
  // ===== 管理员：认证 / 账号 / 卡密 / Banner =====
  'POST /admin/student-certs/:id/review': { action: 'admin_cert_review', group: 'admin', text: '审核学生认证' },
  'POST /admin/student-certs/:id/status': { action: 'admin_cert_status', group: 'admin', text: '修改学生认证状态' },
  'POST /admin/accounts': { action: 'admin_account_create', group: 'admin', text: '新增管理员账号' },
  'PUT /admin/accounts/:id': { action: 'admin_account_update', group: 'admin', text: '修改管理员账号' },
  'DELETE /admin/accounts/:id': { action: 'admin_account_delete', group: 'admin', text: '删除管理员账号' },
  'POST /admin/users/:id/role': { action: 'admin_role_set', group: 'admin', text: '任命/取消管理员' },
  'POST /admin/vip-cards': { action: 'admin_vipcard_generate', group: 'admin', text: '生成会员卡卡密' },
  'POST /admin/banners': { action: 'admin_banner_save', group: 'admin', text: '新增/修改 Banner' },
  'DELETE /admin/banners/:id': { action: 'admin_banner_delete', group: 'admin', text: '删除 Banner' },
  // ===== 用户：消息已读 =====
  'POST /messages/:id/read': { action: 'message_read', group: 'message', text: '阅读站内消息' },
  'POST /messages/read-all': { action: 'message_read_all', group: 'message', text: '一键全部已读' }
};

// 资料字段 → 独立操作类型（一次保存可能同时修改多项，逐项记录）
const PROFILE_FIELD_RULES = {
  avatar: { action: 'profile_avatar', group: 'profile', text: '修改头像' },
  nickname: { action: 'profile_nickname', group: 'profile', text: '修改昵称' },
  gender: { action: 'profile_gender', group: 'profile', text: '修改性别' },
  bio: { action: 'profile_bio', group: 'profile', text: '修改个人简介' },
  tags: { action: 'profile_tags', group: 'profile', text: '修改饮食偏好标签' },
  phone: { action: 'profile_phone', group: 'profile', text: '修改手机号' }
};

// 仅记录这些方法（GET 为查询类操作，不产生审计记录）
const MUTATING_METHODS = { POST: 1, PUT: 1, DELETE: 1 };

// 登录/注册路由：以返回账号作为操作者（调用时可能尚无会话，或会话属于旧账号）
const AUTH_TEMPLATES = {
  'POST /user/login-wx': 1,
  'POST /user/login': 1,
  'POST /user/register': 1
};

/* ---------------- 明细拼装 ---------------- */

// 从 payload 中提取少量安全字段拼出操作明细
function buildDetail(rule, payload, params, result) {
  payload = payload || {};
  params = params || {};
  result = result || {};
  const parts = [];
  const push = (v) => {
    const text = String(v == null ? '' : v).trim();
    if (text) parts.push(text.slice(0, 40));
  };

  // 活动标题优先取返回值，其次取提交值
  if (result.title) push('「' + result.title + '」');
  else if (payload.title) push('「' + payload.title + '」');
  if (payload.nickname && rule.action !== 'admin_role_set') push('昵称：' + payload.nickname);
  if (payload.phone && !/login|register/.test(rule.action)) push('手机号：' + payload.phone);
  if (payload.status && /screen|cert_status/.test(rule.action)) push('状态：' + payload.status);
  if (payload.role && rule.action === 'admin_role_set') {
    push(payload.role === 'admin' ? '任命为管理员' : '取消管理员');
  }
  if (payload.banned !== undefined && rule.action === 'admin_user_ban') {
    push(payload.banned ? '禁止报名' : '恢复报名');
  }
  if (payload.score !== undefined && rule.action === 'admin_credit_set') push('信誉分：' + payload.score);
  if (payload.delta !== undefined && rule.action === 'admin_credit_adjust') push('调整：' + payload.delta);
  if (payload.count !== undefined && rule.action === 'admin_activity_display') {
    push(Number(payload.count) > 0 ? '展示人数：' + payload.count : '恢复跟随实际人数');
  }
  if (payload.approve !== undefined && rule.action === 'admin_cert_review') {
    push(payload.approve ? '审核通过' : '审核拒绝');
  }
  if (payload.name && /team/.test(rule.action)) push('小队：' + payload.name);
  if (payload.reason) push('原因：' + payload.reason);
  // 路径参数（目标 ID），便于追溯
  if (params.userId) push('目标用户：' + params.userId);
  if (params.teamId) push('小队：' + params.teamId);

  return parts.join('，').slice(0, 120);
}

/* ---------------- 日志条目构造（路由调用） ---------------- */

function actorSnapshot(user) {
  if (!user) return { actorId: '', actorName: '未登录', actorPhone: '', actorRole: 'user' };
  return {
    actorId: user.id || user._id || '',
    actorName: user.nickname || '未命名食客',
    actorPhone: user.phone || '',
    actorRole: user.role || 'user'
  };
}

/**
 * 根据本次请求构造 0~N 条日志
 * @param {Object} args {method, template, payload, params, result, actor, ip, client}
 * @returns {Array} 待写入日志
 */
function buildEntries(args) {
  const method = String(args.method || '').toUpperCase();
  if (!MUTATING_METHODS[method]) return [];
  const template = args.template || '';
  const payload = args.payload || {};
  const params = args.params || {};
  const result = args.result || null;

  // 登录/注册成功后以返回账号作为操作者
  let actor = args.actor;
  if (AUTH_TEMPLATES[template] && result && result.id && result.role) actor = result;
  if (!actor && result && result.id && result.role) actor = result;

  const base = Object.assign({
    time: Date.now(),
    ip: args.ip || '',
    device: args.client || sanitizeClient(payload._client)
  }, actorSnapshot(actor));

  const entries = [];
  const pushEntry = (rule, detail) => {
    entries.push(Object.assign({}, base, {
      action: rule.action,
      actionText: rule.text,
      actionGroup: rule.group || 'other',
      detail: detail || ''
    }));
  };

  // PUT /user：仅当字段相对操作者当前快照真正发生变化时才拆分记录，
  // 避免资料页「全量保存」把未改动字段误记为修改。
  if (template === 'PUT /user') {
    const oldUser = actor || {};
    // 头像：以客户端 avatarChanged 显式标记为准（头像可能为 cloudID/临时 URL，无法可靠比对）
    if (payload.avatarChanged === true) {
      pushEntry(PROFILE_FIELD_RULES.avatar, '已更换头像图片');
    }
    if (payload.nickname !== undefined &&
        String(payload.nickname || '').trim() !== String(oldUser.nickname || '').trim()) {
      pushEntry(PROFILE_FIELD_RULES.nickname, String(payload.nickname || '').trim().slice(0, 40));
    }
    if (payload.gender !== undefined && payload.gender !== (oldUser.gender || '')) {
      const genderText = payload.gender === 'male' ? '男' : payload.gender === 'female' ? '女' : '';
      pushEntry(PROFILE_FIELD_RULES.gender, genderText);
    }
    if (payload.bio !== undefined &&
        String(payload.bio || '') !== String(oldUser.bio || '')) {
      pushEntry(PROFILE_FIELD_RULES.bio, String(payload.bio || '').slice(0, 40));
    }
    if (Array.isArray(payload.tags)) {
      const oldTags = Array.isArray(oldUser.tags) ? oldUser.tags : [];
      let changed = payload.tags.length !== oldTags.length;
      if (!changed) changed = payload.tags.some((tag, i) => tag !== oldTags[i]);
      if (changed) {
        pushEntry(PROFILE_FIELD_RULES.tags,
          payload.tags.length ? '标签：' + payload.tags.join('、').slice(0, 40) : '已清空饮食偏好标签');
      }
    }
    if (payload.phone !== undefined &&
        String(payload.phone || '') !== String(oldUser.phone || '')) {
      pushEntry(PROFILE_FIELD_RULES.phone, '新手机号：' + payload.phone);
    }
    return entries;
  }

  // POST /orders：按下单类型区分报名
  if (template === 'POST /orders') {
    if (payload.kind === 'blind') {
      pushEntry(RULES['POST /blind/signup']);
    } else {
      const rule = RULES['POST /activities/:id/signup'];
      pushEntry(rule, payload.activityId ? '活动：' + payload.activityId : '');
    }
    return entries;
  }

  let rule = RULES[template];

  // 兜底：任意未列名的 /admin 增删改，统一记为管理员操作，保证「所有管理员操作」无遗漏
  if (!rule && template.indexOf('/admin/') > -1) {
    rule = {
      action: 'admin_op',
      group: 'admin',
      text: '管理员操作'
    };
  }
  if (rule) pushEntry(rule, buildDetail(rule, payload, params, result));
  return entries;
}

/* ---------------- 写入 ---------------- */

async function recordFromRoute(args) {
  try {
    const entries = buildEntries(args);
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      // add 自动生成 _id；另存业务 id 保持与其他文档风格一致
      const addRes = await logsCol.add({ data: Object.assign({}, entry) });
      entry.logId = addRes._id || '';
    }
  } catch (e) {
    // 审计失败绝不阻断业务主流程
    console.error('[audit] record failed:', e && e.message);
  }
}

/* ---------------- 查询（仅审计员） ---------------- */

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 分页查询操作日志（按时间倒序）
 * query: { page, size, group, action, keyword }
 */
async function listLogs(ctx, query) {
  query = query || {};
  if (!isAuditor(ctx.user)) throw bizError(403, '无操作日志查看权限');

  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const size = Math.min(50, Math.max(1, parseInt(query.size, 10) || 20));

  const cmds = [];
  if (query.group) cmds.push({ actionGroup: String(query.group) });
  if (query.action) cmds.push({ action: String(query.action) });
  const keyword = String(query.keyword || '').trim().slice(0, 20);
  if (keyword) {
    const reg = db.RegExp({ regexp: escapeRegExp(keyword), options: 'i' });
    cmds.push(dbCmd.or([{ actorName: reg }, { actorPhone: reg }]));
  }

  let q = logsCol;
  if (cmds.length) {
    q = logsCol.where(cmds.length === 1 ? cmds[0] : dbCmd.and(cmds));
  }

  let total = 0;
  try {
    total = (await q.count()).total;
  } catch (e) {
    total = 0;
  }
  let list = [];
  try {
    const res = await q.orderBy('time', 'desc').skip((page - 1) * size).limit(size).get();
    list = res.data || [];
  } catch (e) {
    list = [];
  }
  return { list: list, total: total, page: page, size: size };
}

module.exports = {
  AUDITOR_PHONE,
  isAuditor,
  isProtectedPhone,
  sanitizeClient,
  recordFromRoute,
  listLogs
};
