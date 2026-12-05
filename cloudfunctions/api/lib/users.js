// lib/users.js —— 云数据库版用户体系
// 会话模型：sessions 集合以微信 openid 为 _id，记录当前登录的 userId；
// 所有需要登录态的接口凭 openid 解析用户，服务端做硬鉴权（不信任前端传参）。
const { db, USERS, SESSIONS, VIP_CARDS, ORDERS, SOURCE_CODES } = require('./db');
const cloud = require('wx-server-sdk');
const { bizError, genUserId } = require('./util');
const sensitive = require('./sensitive');
const avatarUrl = require('./avatar-url');
const messagesMod = require('./messages');
const auditMod = require('./audit');
const portraitMatch = require('./portrait-match');
const payMod = require('./pay');
const configMod = require('./config');

const usersCol = db.collection(USERS);
const sessionsCol = db.collection(SESSIONS);
const vipCardsCol = db.collection(VIP_CARDS);
const ordersCol = db.collection(ORDERS);
const sourceCodesCol = db.collection(SOURCE_CODES);

/* 月卡价格运行时动态读取（由 configMod 提供） */

/* ---------------- 来源码辅助函数 ---------------- */

/**
 * 按 code 查来源码文档（云版）——如果不存在返回 null，不自动创建
 */
async function resolveSourceCode(code) {
  if (!code) return null;
  const res = await sourceCodesCol.where({ code: code }).limit(1).get();
  return res.data[0] || null;
}

/**
 * 来源码注册计数 +1（云版，不阻塞调用方）
 */
async function bumpSourceCount(code) {
  if (!code) return;
  try {
    const doc = await resolveSourceCode(code);
    if (doc) {
      await sourceCodesCol.doc(doc._id).update({ data: { count: (doc.count || 0) + 1 } });
    }
  } catch (e) {
    // 来源码计数失败不应阻塞主链路
  }
}

/**
 * 管理员：列出所有来源码 + 每个码的实际注册人数（以 users 集合为准）
 */
async function adminListSourceCodes(ctx) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const codesRes = await sourceCodesCol.limit(1000).get();
  const codes = codesRes.data || [];
  // 统计实际注册人数（比手动维护的 count 更准确）
  const usersRes = await usersCol.where({ 'source.code': db.RegExp({ regexp: '.*', options: 'i' }) }).limit(10000).get();
  const users = usersRes.data || [];
  // 按 source.code 分组计数
  const counts = {};
  users.forEach((u) => {
    if (u.source && u.source.code) {
      counts[u.source.code] = (counts[u.source.code] || 0) + 1;
    }
  });
  codes.forEach((c) => { c.count = counts[c.code] || 0; });
  codes.sort((a, b) => (b.count || 0) - (a.count || 0));
  return codes;
}

/**
 * 管理员：创建来源码
 */
async function adminCreateSourceCode(ctx, payload) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  payload = payload || {};
  const label = String(payload.label || '').trim();
  const desc = String(payload.desc || '').trim();
  let code = String(payload.code || '').trim();
  if (!label) throw bizError(1401, '请填写来源码名称');
  if (!code) code = 'src_' + Date.now().toString(36);
  if (!/^[a-zA-Z0-9_\-]{2,32}$/.test(code)) throw bizError(1402, '来源码仅允许字母、数字、下划线、短横线，2-32位');
  const existing = await sourceCodesCol.where({ code: code }).limit(1).get();
  if (existing.data[0]) throw bizError(1403, '来源码已存在');
  const doc = {
    code: code,
    label: label,
    desc: desc,
    createTime: Date.now(),
    createdBy: ctx.userId || '',
    count: 0
  };
  const res = await sourceCodesCol.add({ data: doc });
  return Object.assign({ _id: res._id }, doc);
}

/**
 * 管理员：更新来源码（label / desc）
 */
async function adminUpdateSourceCode(ctx, id, patch) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  patch = patch || {};
  const target = await sourceCodesCol.doc(id).get().catch(() => null);
  if (!target || !target.data) throw bizError(1404, '来源码不存在');
  const update = {};
  if (patch.label) update.label = String(patch.label).trim();
  if (patch.desc !== undefined) update.desc = String(patch.desc).trim();
  if (Object.keys(update).length) {
    await sourceCodesCol.doc(id).update({ data: update });
  }
  return (await sourceCodesCol.doc(id).get()).data;
}

/**
 * 管理员：删除来源码（已注册用户的 source 字段保留不动，不影响历史数据）
 */
async function adminDeleteSourceCode(ctx, id) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const target = await sourceCodesCol.doc(id).get().catch(() => null);
  if (!target || !target.data) throw bizError(1404, '来源码不存在');
  await sourceCodesCol.doc(id).remove();
  return { ok: true, removed: target.data };
}

/**
 * 管理员：列出指定来源码下的注册用户（头像、昵称、手机号、注册时间）
 */
async function adminListSourceCodeUsers(ctx, code) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const codeStr = String(code || '').trim();
  if (!codeStr) throw bizError(1401, '来源码不能为空');
  const res = await usersCol
    .where({ 'source.code': codeStr })
    .orderBy('registerTime', 'desc')
    .limit(500)
    .get();
  return (res.data || []).map((u) => ({
    _id: u._id || u.id,
    nickname: u.nickname || '',
    avatar: u.avatar || '',
    phone: u.phone || '',
    registerTime: u.registerTime || u.createTime || 0,
    label: (u.source && u.source.label) || ''
  }));
}

/* ---------------- 基础查询 ---------------- */

async function findById(id) {
  if (!id) return null;
  try {
    const res = await usersCol.doc(id).get();
    return res.data || null;
  } catch (e) {
    return null;
  }
}

async function findByPhone(phone) {
  const res = await usersCol.where({ phone: phone }).limit(1).get();
  return res.data[0] || null;
}

async function findByOpenid(openid) {
  if (!openid) return null;
  const res = await usersCol.where({ openid: openid }).limit(1).get();
  return res.data[0] || null;
}

async function listAll() {
  const res = await usersCol.limit(1000).get();
  return res.data || [];
}

function isSuperRole(role) {
  return role === 'super';
}

function isAdminRole(role) {
  return role === 'admin' || role === 'super';
}

/**
 * 固定超级管理员手机号锚点：该账号始终为超级管理员（可任命其他注册用户为管理员）。
 */
const SUPER_ADMIN_PHONE = '13900000000';

// 超管锚点手机号：历史锚点 + 受保护特殊账号（13941348898，可能为用户自注册的自生成 id）
const SUPER_ANCHOR_PHONES = [SUPER_ADMIN_PHONE, auditMod.AUDITOR_PHONE];

/**
 * 超管锚点自愈：任何时刻读到锚点手机号账号，只要不是 super 就立即落库升级。
 * 不依赖一次性种子迁移，也不受文档 _id 形态影响（兼容早期自行注册生成的文档）。
 */
async function ensureSuperAnchor(account) {
  if (account && SUPER_ANCHOR_PHONES.indexOf(account.phone) > -1 && !isSuperRole(account.role)) {
    try {
      await usersCol.doc(account._id).update({ data: { role: 'super' } });
      account.role = 'super';
    } catch (e) {
      // 落库失败不阻断本次请求，下次仍会重试
    }
  }
  return account;
}

/**
 * 确保默认超级管理员账号存在（手机号 13900000000，密码 admin123）。
 * 如果账号已存在 → 保证 role 为 super（同 ensureSuperAnchor 逻辑）。
 * 如果账号不存在 → 自动创建一个新的，方便管理员登录后台。
 * 业务依赖：管理员后台「账号管理」页、登录 by password 入口都会触发。
 *
 * 关键约束：云数据库里必须让 _id 和业务 id 都等于 'u_admin'，与 seed.js 的种子账号
 * 保持完全一致——因为 setSession 存的是 account.id（业务 id），而 resolveUserByOpenid
 * 调 findById 时用 usersCol.doc(id) 查的是 MongoDB _id。两者一致才能串起整个会话链路。
 */
async function ensureDefaultSuperAdmin() {
  const phone = '13900000000';
  // 1. 先按固定 _id 查：和 seed.js 的种子账号保持相同 _id
  let account = null;
  try {
    const res = await usersCol.doc('u_admin').get();
    account = res.data;
  } catch (e) {
    // 固定 _id 不存在 → 继续
  }
  // 2. 如果按固定 _id 没找到，再按手机号查（可能是用户自注册的）
  if (!account) {
    account = await findByPhone(phone);
    if (account) {
      // 找到了但 _id 不是 'u_admin'（自注册/迁移过来的）：幂等升级为 super
      return ensureSuperAnchor(account);
    }
  } else {
    // 按固定 _id 找到了：保证 role=super，然后返回
    return ensureSuperAnchor(account);
  }

  // 3. 真的没有 → 用固定 _id 显式创建，和 seed.js 保持完全一致
  const now = Date.now();
  const doc = {
    _id: 'u_admin',
    id: 'u_admin',
    phone: phone,
    password: 'admin123',
    openid: '',
    role: 'super',
    banned: false,
    nickname: '蹭蹭管理员',
    avatar: '🛡️',
    gender: 'male',
    bio: '蹭蹭 官方管理员，专治各种鸽局。',
    tags: ['官方'],
    creditScore: 100,
    creditBadge: '',
    creditChange: [],
    monthCardExpireAt: 0,
    vipPermanent: true,
    conventionAgreedAt: 0,
    portraitDone: 0,
    portrait: null,
    portraitResult: null,
    freeUsed: false,
    studentCertStatus: '',
    studentCertImage: '',
    studentCertSubmitAt: 0,
    signupCount: 0,
    freeParticipationUsed: false,
    firstMonthCardBought: false,
    signup: [],
    messages: [],
    pushToken: '',
    createTime: now,
    lastLoginAt: now,
    adminNote: ''
  };
  try {
    await usersCol.add({ data: doc });
    console.log('[users.ensureDefaultSuperAdmin] recreated super admin account (_id=u_admin) for ' + phone);
    return doc;
  } catch (e) {
    console.error('[users.ensureDefaultSuperAdmin] create failed:', e && e.message);
    return null;
  }
}

function toPublic(account) {
  const avatar = normalizeAvatar(account.avatar, '🐹');
  return {
    id: account.id,
    phone: account.phone || '',
    openid: account.openid || '',
    role: account.role || 'user',
    banned: !!account.banned,
    nickname: account.nickname || '未命名食客',
    avatar: avatar,
    gender: account.gender || '',
    genderModified: !!account.genderModified,
    bio: account.bio || '',
    tags: account.tags || [],
    creditScore: typeof account.creditScore === 'number' ? account.creditScore : 100,
    freeUsed: !!account.freeUsed,
    monthCardExpireAt: account.monthCardExpireAt || 0,
    vipPermanent: !!account.vipPermanent,
    conventionAgreedAt: account.conventionAgreedAt || 0,
    portraitDone: account.portraitDone || 0,
    portraitResult: account.portraitResult || null,
    // 社交心愿：{ energy: 'E'/'I', purposes: string[] }，wishDone 为完成时间戳（0=未填写）
    socialWish: account.socialWish || null,
    wishDone: account.wishDone || 0,
    // 学生认证：状态 '' 未提交 / pending 审核中 / approved 通过 / rejected 拒绝
    studentCertStatus: account.studentCertStatus || '',
    studentCertImage: account.studentCertImage || '',
    studentCertSubmitAt: account.studentCertSubmitAt || 0,
    studentCertReviewAt: account.studentCertReviewAt || 0,
    studentCertRejectReason: account.studentCertRejectReason || '',
    // 兼容字段：审核通过后为时间戳，未通过为 0
    studentVerified: account.studentCertStatus === 'approved'
      ? (account.studentCertReviewAt || account.studentCertSubmitAt || 0)
      : 0
    // source 字段仅对管理员可见（adminGetUser 会显式追加），toPublic 不暴露给普通用户
  };
}

// 管理员可见的附加字段（备注 / 自画像答案 / 来源码仅管理员可见，不进入 toPublic 通用输出）
function withAdminFields(account, detail) {
  detail.adminNote = account.adminNote || '';
  detail.portrait = account.portrait || null;
  detail.source = account.source || null;
  return detail;
}

function isProfileComplete(user) {
  if (!user) return false;
  return /^1[3-9]\d{9}$/.test(user.phone || '') &&
    (user.gender === 'male' || user.gender === 'female');
}

async function isBanned(userId) {
  const account = await findById(userId);
  return !!(account && account.banned);
}

/* ---------------- 会话 ---------------- */

// 会话 key：优先用微信 openid；openid 为空时（如部分调试环境）用兜底 key，
// 保证手机号登录的会话在 openid 缺失时仍可被解析。
function sessionKey(openid) {
  return openid || '__fb_no_openid__';
}

async function resolveUserByOpenid(openid) {
  const key = sessionKey(openid);
  try {
    const res = await sessionsCol.doc(key).get();
    const session = res.data;
    if (session && session.userId) {
      const account = await findById(session.userId);
      return await ensureSuperAnchor(account);
    }
  } catch (e) {
    return null;
  }
  return null;
}

async function setSession(openid, userId) {
  await sessionsCol.doc(sessionKey(openid)).set({
    data: { userId: userId, loginTime: Date.now() }
  });
}

async function clearSession(openid) {
  try {
    await sessionsCol.doc(sessionKey(openid)).remove();
  } catch (e) {
    // 无会话忽略
  }
}

/* ---------------- 登录 / 注册 ---------------- */

/**
 * 规范化头像值：
 * - 云存储 fileID（cloud://）为合法头像，直接放行（<image> 原生支持且跨用户可见），
 *   用户上传的头像文件均保存在云存储中
 * - 其余 URL 形式（qlogo.cn / http(s):// / wxfile:// 等）一律替换为 emoji 兜底，
 *   避免长 URL 当作文本渲染造成乱码，或本地路径在其他用户设备上失效
 */
function normalizeAvatar(avatarUrl, fallback) {
  if (!avatarUrl || typeof avatarUrl !== 'string') return fallback || '🐹';
  const trimmed = avatarUrl.trim();
  if (/^cloud:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.indexOf('://') > -1) return fallback || '🐹';
  if (/^(https?|cloud|wxfile|file):/i.test(trimmed)) return fallback || '🐹';
  if (trimmed.indexOf('data:image') === 0) return fallback || '🐹';
  return trimmed;
}

/**
 * 随机 5 位字符后缀（小写字母+数字）
 */
function genRandomSuffix() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let suffix = '';
  for (let i = 0; i < 5; i += 1) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return suffix;
}

/**
 * 生成默认昵称：前缀 + 随机5位字符，如「微信用户abc12」「用户abc12」
 */
function genDefaultNickname(prefix) {
  return (prefix || '用户') + genRandomSuffix();
}

/**
 * 生成微信默认昵称：微信用户 + 随机5位字符（小写字母+数字），如「微信用户abc12」
 */
function genWechatNickname() {
  return genDefaultNickname('微信用户');
}

/**
 * 微信一键登录：首次登录自动建档（手机号/性别留空，前端强制完善）
 */
async function loginByWechat(ctx, payload) {
  payload = payload || {};
  let account = await findByOpenid(ctx.openid);

  // 已存在的微信账号若被封禁，拒绝登录
  if (account && account.banned) {
    throw bizError(1004, '账号已被封禁，如有疑问请联系管理员');
  }

  const avatar = normalizeAvatar(payload.avatarUrl, '🕊️');
  // 微信默认昵称为「微信用户」，需追加随机后缀保证可区分
  const nick = (!payload.nickName || payload.nickName === '微信用户')
    ? genWechatNickname()
    : payload.nickName;

  let isNewAccount = false;
  if (account) {
    // 已存在账号：绝不覆盖用户已设置的昵称。
    // 新版微信 getUserProfile 恒返回匿名「微信用户」，若用其覆盖会把用户昵称冲掉；
    // 仅当昵称字段为空（历史脏数据）时补一个默认昵称。
    const update = {};
    if (!account.nickname) {
      update.nickname = nick;
    }
    // 仅在云端头像为空或仍是微信默认头像时才覆盖，避免用户手动设置的emoji被覆盖
    if (!account.avatar || account.avatar.indexOf('qlogo.cn') > -1) {
      update.avatar = avatar;
    }
    if (Object.keys(update).length) {
      await usersCol.doc(account._id).update({ data: update });
      account = Object.assign({}, account, update);
    }
  } else {
    isNewAccount = true;
    // 来源追踪：仅新建档时写入 source
    const sourceCode = payload.sourceCode ? String(payload.sourceCode).trim() : '';
    const sourceDoc = sourceCode ? await resolveSourceCode(sourceCode) : null;
    const source = sourceDoc ? {
      code: sourceDoc.code,
      label: sourceDoc.label,
      registeredAt: Date.now()
    } : null;

    account = {
      _id: genUserId(),
      id: '',
      openid: ctx.openid,
      phone: '',
      password: '',
      role: 'user',
      banned: false,
      nickname: nick,
      avatar: avatar,
      gender: '',
      bio: '这个人很神秘，什么都没有留下～',
      tags: [],
      createTime: Date.now()
    };
    if (source) account.source = source;
    account.id = account._id;
    await usersCol.add({ data: account });
    // 来源码计数 +1（异步，不阻塞登录）
    if (sourceCode) bumpSourceCount(sourceCode).catch(() => {});
  }

  await setSession(ctx.openid, account.id);

  // 首次微信登录（新建账号）：仅投递一条「欢迎来到蹭蹭」消息
  if (isNewAccount) {
    await messagesMod.pushMessage({
      userId: account.id,
      type: 'system',
      title: '欢迎来到蹭蹭',
      desc: '完善资料后，去发现一场同频饭局吧～'
    });
  }
  return toPublic(account);
}

/**
 * 手机号 + 密码登录
 */
async function loginByPassword(ctx, phone, password) {
  // 超管手机号专用：确保账号存在（被删了就自动补建）
  // 只在超管登录时补建，避免每次普通用户登录都查一次 users 集合
  const trimmedPhone = String(phone || '').trim();
  if (trimmedPhone === '13900000000') {
    const admin = await ensureDefaultSuperAdmin();
    if (admin && String(admin.phone) === trimmedPhone) {
      // 用补建出来的 admin 账号直接走后续校验
      return finalizeLogin(ctx, admin, password);
    }
  }
  const account = await findByPhone(trimmedPhone);
  if (!account) {
    throw bizError(1101, '该手机号未注册，请先注册');
  }
  return finalizeLogin(ctx, account, password);
}

// 登录后统一校验 + 发 token
async function finalizeLogin(ctx, account, password) {
  if (account.password !== password) {
    throw bizError(1102, '手机号或密码错误');
  }
  // 封禁账号禁止登录
  if (account.banned) {
    throw bizError(1004, '账号已被封禁，如有疑问请联系管理员');
  }
  // 超管锚点：任何时刻读到锚点手机号账号，只要不是 super 就立即落库升级
  await ensureSuperAnchor(account);
  await setSession(ctx.openid, account.id);
  return toPublic(account);
}

/**
 * 手机号快速验证组件：用按钮回调中的动态令牌 code 换取平台验证过的手机号
 * 文档：https://developers.weixin.qq.com/miniprogram/dev/framework/open-ability/getPhoneNumber.html
 * code 有效期 5 分钟、仅可消费一次；该能力仅对非个人主体且已认证的小程序开放
 */
async function exchangePhoneCode(code) {
  code = String(code || '').trim();
  if (!code) {
    throw bizError(1501, '未获取到手机号授权，请重新点击授权按钮');
  }
  let result;
  try {
    result = await cloud.openapi.phonenumber.getPhoneNumber({ code: code });
  } catch (err) {
    const errCode = err && (err.errCode || err.errcode);
    // 41001/40013 access_token 问题；-1 系统繁忙；常见还有未开通权限类错误
    const hint = errCode === 41001 || errCode === 40013
      ? '小程序登录态异常，请重新进入后再试'
      : '手机号验证服务暂不可用，请稍后重试';
    throw bizError(1502, hint);
  }
  const info = (result && result.phoneInfo) || result || {};
  // 新接口返回 phoneInfo.phoneNumber；兼容旧字段
  const phone = String(info.phoneNumber || info.purePhoneNumber || '').replace(/^86/, '');
  if (!/^1[3-9]\d{9}$/.test(phone)) {
    throw bizError(1503, '未获取到有效的手机号，请重新授权');
  }
  return { phone: phone, countryCode: String(info.countryCode || '86') };
}

/**
 * 注册（手机号 + 密码 + 性别必填）
 */
async function register(ctx, phone, password, nickname, gender, sourceCode) {
  phone = String(phone || '').trim();
  if (await findByPhone(phone)) {
    throw bizError(1103, '该手机号已注册，请直接登录');
  }
  if (gender !== 'male' && gender !== 'female') {
    throw bizError(1104, '请选择性别');
  }
  const id = genUserId();
  const regNickname = nickname ? String(nickname).trim() : '';
  if (regNickname) sensitive.assertClean(regNickname, '昵称');

  // 来源追踪：从来源码字典查 label，或仅存 code
  const sourceDoc = sourceCode ? await resolveSourceCode(sourceCode) : null;
  const source = sourceDoc ? {
    code: sourceDoc.code,
    label: sourceDoc.label,
    registeredAt: Date.now()
  } : null;

  const account = {
    _id: id,
    id: id,
    phone: phone,
    password: password,
    openid: '',
    role: 'user',
    banned: false,
    nickname: regNickname || genDefaultNickname('用户'),
    avatar: '🐹',
    gender: gender,
    bio: '',
    tags: [],
    createTime: Date.now()
  };
  if (source) account.source = source;
  await usersCol.add({ data: account });
  // 来源码计数 +1（异步，不阻塞注册）
  if (sourceCode) bumpSourceCount(sourceCode).catch(() => {});
  await setSession(ctx.openid, id);
  // 新用户仅收到一条「欢迎来到蹭蹭」定向消息，不推送其他无效消息
  await messagesMod.pushMessage({
    userId: id,
    type: 'system',
    title: '欢迎来到蹭蹭',
    desc: '完善资料后，去发现一场同频饭局吧～'
  });
  return toPublic(account);
}

/**
 * 管理员创建普通用户（手机号 + 密码 + 性别）
 * - 必须管理员权限
 * - 自动分配 role='user'、freeUsed=false、学生认证空态、月卡空态
 * - 不自动 setSession（管理员创建别人的账号）
 */
async function adminCreateUser(ctx, payload) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  payload = payload || {};
  const phone = String(payload.phone || '').trim();
  const password = String(payload.password || '');
  const nickname = String(payload.nickname || '').trim();
  const gender = String(payload.gender || '');

  if (!phone) throw bizError(1101, '请输入手机号');
  if (!/^1\d{10}$/.test(phone)) throw bizError(1101, '手机号格式不正确');
  if (!password || password.length < 6) throw bizError(1306, '密码长度至少 6 位');
  if (gender !== 'male' && gender !== 'female') throw bizError(1104, '请选择性别');
  if (await findByPhone(phone)) throw bizError(1103, '该手机号已注册');
  if (nickname) sensitive.assertClean(nickname, '昵称');

  const id = genUserId();
  const account = {
    _id: id,
    id: id,
    phone: phone,
    password: password,
    openid: '',
    role: 'user',
    banned: false,
    nickname: nickname || genDefaultNickname('用户'),
    avatar: '🐹',
    gender: gender,
    bio: '',
    tags: [],
    portraitDone: 0,
    portrait: null,
    portraitResult: null,
    freeUsed: false,
    studentCertStatus: '',
    membershipExpire: 0,
    credit: 100,
    createTime: Date.now()
  };
  await usersCol.add({ data: account });
  // 审计日志
  await auditMod.recordFromRoute({
    ctx: ctx,
    userId: ctx.user && ctx.user.id,
    action: 'admin_create_user',
    targetType: 'user',
    targetId: id,
    targetSnapshot: { phone: phone, nickname: account.nickname },
    text: `管理员创建普通用户 ${phone}`
  }).catch(() => {});
  return toPublic(account);
}

/**
 * 更新当前登录用户资料
 */
async function updateProfile(ctx, patch) {
  const current = ctx.user;
  if (!current) {
    throw bizError(401, '请先登录');
  }
  patch = patch || {};
  const update = {};

  if (patch.phone !== undefined) {
    const nextPhone = String(patch.phone).trim();
    if (!/^1[3-9]\d{9}$/.test(nextPhone)) {
      throw bizError(1201, '请输入正确的手机号');
    }
    const duplicated = await findByPhone(nextPhone);
    if (duplicated && duplicated.id !== current.id) {
      throw bizError(1202, '该手机号已被其他账号绑定');
    }
    update.phone = nextPhone;
  }

  if (patch.gender !== undefined) {
    if (patch.gender !== 'male' && patch.gender !== 'female') {
      throw bizError(1203, '请选择性别');
    }
    const currentGender = current.gender || '';
    // 性别仅允许修改一次（首次从空补填属于初始资料完善，不计入修改次数）
    if (patch.gender !== currentGender) {
      if (currentGender && current.genderModified) {
        throw bizError(1204, '性别仅可修改一次，如需修改请联系客服');
      }
      update.gender = patch.gender;
      if (currentGender) update.genderModified = true;
    }
  }

  if (patch.nickname !== undefined) {
    const nick = String(patch.nickname || '').trim();
    if (!nick) throw bizError(1209, '昵称不能为空');
    sensitive.assertClean(nick, '昵称');
    update.nickname = nick;
  }
  if (patch.avatar !== undefined) update.avatar = patch.avatar;
  if (patch.bio !== undefined) {
    const bio = String(patch.bio || '');
    sensitive.assertClean(bio, '简介');
    update.bio = bio;
  }
  if (Array.isArray(patch.tags)) {
    patch.tags.forEach((t) => sensitive.assertClean(t, '兴趣标签'));
    update.tags = patch.tags;
  }

  const mergedAccount = Object.assign({}, current, update);
  if (Object.keys(update).length) {
    await usersCol.doc(current._id).update({ data: update });
  }
  const pub = toPublic(mergedAccount);
  // 头像换成临时链接，保证各种存储权限下都可加载
  const urlMap = await avatarUrl.resolveFileIds([pub.avatar]);
  if (urlMap[pub.avatar]) pub.avatar = urlMap[pub.avatar];
  return pub;
}

/* ---------------- 管理员能力 ---------------- */

async function listAllUsers(ctx) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const accounts = await listAll();
  const list = accounts.map((account) => withAdminFields(account, toPublic(account)));
  // 头像批量换成临时链接
  const urlMap = await avatarUrl.resolveFileIds(list.map((item) => item.avatar));
  list.forEach((item) => {
    if (urlMap[item.avatar]) item.avatar = urlMap[item.avatar];
  });
  return list;
}

async function adminGetUser(ctx, id) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const account = await findById(id);
  if (!account) throw bizError(1302, '用户不存在');
  const detail = withAdminFields(account, toPublic(account));
  detail.hasPassword = !!account.password;
  detail.registerType = account.openid ? (account.phone ? '微信+手机' : '微信') : '手机号';
  // 头像与学信网截图统一换成临时链接，确保管理员可查看
  const fileIds = [detail.avatar, detail.studentCertImage].filter(Boolean);
  const urlMap = await avatarUrl.resolveFileIds(fileIds);
  if (urlMap[detail.avatar]) detail.avatar = urlMap[detail.avatar];
  if (detail.studentCertImage && urlMap[detail.studentCertImage]) {
    detail.studentCertImage = urlMap[detail.studentCertImage];
  }
  return detail;
}

async function adminUpdateUser(ctx, id, patch) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  patch = patch || {};
  const target = await findById(id);
  if (!target) throw bizError(1302, '用户不存在');

  // 管理员账号（含超级管理员）的资料仅超级管理员可修改
  if (isAdminRole(target.role) && !isSuperRole(ctx.admin.role)) {
    throw bizError(403, '管理员账号仅超级管理员可修改');
  }

  const update = {};

  const nickname = String(patch.nickname === undefined ? target.nickname : patch.nickname).trim();
  if (!nickname) throw bizError(1303, '请填写昵称');
  if (nickname.length > 16) throw bizError(1303, '昵称最多 16 个字');
  sensitive.assertClean(nickname, '昵称');
  update.nickname = nickname;

  if (patch.phone !== undefined) {
    const phone = String(patch.phone).trim();
    if (phone) {
      if (!/^1\d{10}$/.test(phone)) throw bizError(1304, '手机号格式不正确');
      const duplicated = await findByPhone(phone);
      if (duplicated && duplicated.id !== id) throw bizError(1305, '该手机号已被其他账号绑定');
    }
    if (!phone && !target.openid) {
      throw bizError(1304, '手机号注册的账号必须保留手机号');
    }
    update.phone = phone;
  }

  if (patch.password !== undefined && String(patch.password) !== '') {
    const password = String(patch.password);
    if (password.length < 6) throw bizError(1306, '密码长度至少 6 位');
    update.password = password;
  }

  if (patch.avatar !== undefined && String(patch.avatar)) {
    update.avatar = String(patch.avatar);
  }
  if (patch.bio !== undefined) {
    const bio = String(patch.bio).trim().slice(0, 60);
    sensitive.assertClean(bio, '简介');
    update.bio = bio;
  }
  if (Array.isArray(patch.tags)) {
    const seen = {};
    update.tags = patch.tags
      .map((tag) => String(tag || '').trim())
      .filter((tag) => tag && !seen[tag] && (seen[tag] = true))
      .slice(0, 8);
    update.tags.forEach((tag) => sensitive.assertClean(tag, '兴趣标签'));
  }
  if (patch.gender !== undefined && (patch.gender === 'male' || patch.gender === 'female')) {
    update.gender = patch.gender;
  }

  // 用户备注（仅管理员可见）
  if (patch.adminNote !== undefined) {
    update.adminNote = String(patch.adminNote).trim().slice(0, 100);
  }

  await usersCol.doc(target._id).update({ data: update });
  return adminGetUser(ctx, id);
}

async function setBanned(ctx, userId, banned) {
  const admin = ctx.admin;
  if (!admin) throw bizError(403, '无管理员权限');
  if (userId === admin.id) {
    throw bizError(1301, '不能对管理员自己执行该操作');
  }
  const target = await findById(userId);
  if (!target) throw bizError(1302, '用户不存在');
  // 管理员账号不可被封禁
  if (isAdminRole(target.role)) {
    throw bizError(1301, '管理员账号不可执行该操作');
  }
  await usersCol.doc(target._id).update({ data: { banned: !!banned } });
  return { id: target.id, banned: !!banned };
}

/* ---------------- 新手公约 ---------------- */

async function agreeConvention(ctx) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  await usersCol.doc(user._id).update({ data: { conventionAgreedAt: Date.now() } });
  return { conventionAgreedAt: Date.now() };
}

/* ---------------- 社交心愿 ---------------- */

// 社交心愿选项白名单（与 pages/wish/wish.js 保持一致）
const WISH_ENERGY_VALUES = ['E', 'I'];
const WISH_PURPOSE_VALUES = ['认识新朋友', '交换想法', '探店干饭', '打发时间', '拓展人脉'];

/**
 * 完成社交心愿：保存两题答案并记录完成时间，
 * 作为首次登录后正常使用服务的前置条件（强制填写）。
 */
async function completeSocialWish(ctx, payload) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  payload = payload || {};
  const energy = String(payload.energy || '').trim();
  if (WISH_ENERGY_VALUES.indexOf(energy) === -1) {
    throw bizError(1205, '请选择你的社交能量倾向');
  }
  // Q2 目的为多选：数组每项必须命中白名单，去重，至少 1 项
  const purposes = Array.isArray(payload.purposes)
    ? payload.purposes.map((v) => String(v || '').trim())
    : [];
  const validPurposes = [];
  purposes.forEach((p) => {
    if (WISH_PURPOSE_VALUES.indexOf(p) === -1) {
      throw bizError(1206, '目的选项不合法：' + p);
    }
    if (validPurposes.indexOf(p) === -1) validPurposes.push(p);
  });
  if (!validPurposes.length) {
    throw bizError(1206, '请选择至少一个目的');
  }
  const socialWish = { energy: energy, purposes: validPurposes };
  const done = Date.now();
  await usersCol.doc(user._id).update({
    data: { socialWish: socialWish, wishDone: done }
  });
  return { wishDone: done, socialWish: socialWish };
}

/**
 * 提交学生认证：上传学信网截图（cloud:// fileID）后调用，
 * 状态置为「审核中」，由管理员在后台审核，通过后才点亮认证标识。
 */
async function submitStudentVerify(ctx, payload) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  const image = String((payload && payload.image) || '').trim();
  if (!/^cloud:\/\//i.test(image)) {
    throw bizError(1208, '请先上传学信网截图');
  }
  if (user.studentCertStatus === 'pending') {
    throw bizError(1210, '认证申请正在审核中，请勿重复提交');
  }
  if (user.studentCertStatus === 'approved') {
    throw bizError(1211, '你已通过学生认证，无需重复提交');
  }
  const submitAt = Date.now();
  await usersCol.doc(user._id).update({
    data: {
      studentCertStatus: 'pending',
      studentCertImage: image,
      studentCertSubmitAt: submitAt,
      studentCertReviewAt: 0,
      studentCertRejectReason: '',
      studentVerified: 0
    }
  });
  return { studentCertStatus: 'pending', studentCertSubmitAt: submitAt };
}

/* ---------------- 学生认证（管理员审核） ---------------- */

/**
 * 查询学生认证申请列表（管理员）
 * @param {String} status pending（默认）/ approved / rejected / all
 * 截图 cloud fileID 批量换成临时 HTTPS 链接，确保管理员可查看
 */
async function adminListStudentCerts(ctx, status) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const filter = status || 'pending';
  const snap = await usersCol
    .where({ studentCertStatus: filter === 'all'
      ? { $exists: true, $ne: '' }
      : filter })
    .orderBy('studentCertSubmitAt', 'desc')
    .get();
  const list = snap.data
    .filter((account) => account.studentCertStatus &&
      (filter === 'all' || account.studentCertStatus === filter))
    .map((account) => withAdminFields(account, toPublic(account)));

  // 批量换取截图临时链接
  const imageIds = list.map((item) => item.studentCertImage).filter(Boolean);
  const imageMap = await avatarUrl.resolveFileIds(imageIds);
  list.forEach((item) => {
    if (imageMap[item.studentCertImage]) {
      item.studentCertImage = imageMap[item.studentCertImage];
    }
  });
  return { list: list };
}

/**
 * 审核学生认证（管理员）
 * @param {String} userId 被审核用户
 * @param {Boolean} approved 是否通过
 * @param {String} reason 拒绝原因（拒绝必填）
 */
async function adminReviewStudentCert(ctx, userId, approved, reason) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const account = await findById(userId);
  if (!account) throw bizError(1302, '用户不存在');
  if (account.studentCertStatus !== 'pending') {
    throw bizError(1310, '该申请已审核，请勿重复操作');
  }
  const reviewAt = Date.now();
  let updateData = { studentCertReviewAt: reviewAt };
  if (approved) {
    updateData.studentCertStatus = 'approved';
    updateData.studentCertRejectReason = '';
    updateData.studentVerified = reviewAt;
  } else {
    const rejectReason = String(reason || '').trim();
    if (!rejectReason) throw bizError(1311, '请填写拒绝原因');
    updateData.studentCertStatus = 'rejected';
    updateData.studentCertRejectReason = rejectReason.slice(0, 60);
    updateData.studentVerified = 0;
  }
  await usersCol.doc(userId).update({ data: updateData });
  return {
    id: userId,
    studentCertStatus: updateData.studentCertStatus,
    studentCertReviewAt: reviewAt
  };
}

/**
 * 管理员直接设置学生认证状态（随时可改，不要求用户提交过申请）
 * @param {String} userId 目标用户
 * @param {String} status 'approved' 直接通过 / 再次激活；'' 取消认证
 */
async function adminSetStudentCertStatus(ctx, userId, status) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const account = await findById(userId);
  if (!account) throw bizError(1302, '用户不存在');
  const now = Date.now();
  let updateData;
  if (status === 'approved') {
    updateData = {
      studentCertStatus: 'approved',
      studentCertReviewAt: now,
      studentCertRejectReason: '',
      studentVerified: now
    };
    // 从未提交过申请（管理员直接认证）时补一个提交时间，保证资料展示完整
    if (!account.studentCertSubmitAt) {
      updateData.studentCertSubmitAt = now;
    }
  } else if (status === '' || status === 'none') {
    // 取消认证：清空状态，保留用户曾上传的截图与提交时间；用户之后可重新提交申请
    updateData = {
      studentCertStatus: '',
      studentCertReviewAt: now,
      studentCertRejectReason: '',
      studentVerified: 0
    };
  } else {
    throw bizError(1312, '不支持的认证状态');
  }
  await usersCol.doc(userId).update({ data: updateData });
  return {
    id: userId,
    studentCertStatus: updateData.studentCertStatus,
    studentCertReviewAt: now
  };
}

/* ---------------- 自画像问卷 ---------------- */

/**
 * 完成自画像问卷：保存 17 题答案并记录完成时间，作为首次报名组局的前置条件。
 * 题目 key 与前端 utils/portrait-questions.js 保持一致（云函数无法引用前端目录，此处内联维护）。
 */
const PORTRAIT_SINGLE_KEYS = ['mbti', 'role', 'restMode', 'chatStyle', 'budget', 'drink'];
const PORTRAIT_MULTI_KEYS = ['dislikeBehavior', 'purpose', 'partnerTrait', 'hobbies', 'topics', 'avoidTopic', 'cuisine', 'time'];
const PORTRAIT_TEXT_KEYS = ['deepTopic', 'dietAvoid', 'special'];

function sanitizePortrait(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  PORTRAIT_SINGLE_KEYS.forEach((k) => {
    out[k] = typeof src[k] === 'string' ? src[k].trim().slice(0, 20) : '';
  });
  PORTRAIT_MULTI_KEYS.forEach((k) => {
    out[k] = Array.isArray(src[k])
      ? src[k].filter((v) => typeof v === 'string')
          .map((v) => v.trim().slice(0, 20))
          .filter(Boolean)
          .slice(0, 12)
      : [];
  });
  PORTRAIT_TEXT_KEYS.forEach((k) => {
    out[k] = typeof src[k] === 'string' ? src[k].trim().slice(0, 100) : '';
  });
  return out;
}

async function completePortrait(ctx, payload) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  payload = payload || {};
  const portrait = sanitizePortrait(payload.answers);
  // 自画像结果由服务端基于清洗后的答案生成，不依赖、不信任客户端上送的 result
  // （避免客户端伪造 / 白名单不匹配导致 portraitResult 为 null 写入数据库失败 -502001）
  const portraitResult = portraitMatch.generatePortrait(portrait);
  // 自画像问卷文本字段敏感词拦截
  PORTRAIT_TEXT_KEYS.forEach((k) => sensitive.assertClean(portrait[k], '问卷内容'));
  const done = Date.now();
  // 仅写入有值字段，避免 null/undefined 触发云数据库 -502001「数据库请求失败」
  const updateData = { portraitDone: done, portrait: portrait };
  if (portraitResult) updateData.portraitResult = portraitResult;
  try {
    await usersCol.doc(user._id).update({ data: updateData });
  } catch (e) {
    const errCode = e && (e.errCode || e.code);
    // 文档不存在时用 set 兜底（兼容历史脏数据：会话指向的 userId 文档缺失）
    if (errCode === -502001 || /not exist|document/i.test((e && e.errMsg) || '')) {
      try {
        await usersCol.doc(user._id).set({ data: updateData });
      } catch (e2) {
        throw bizError(1610, '自画像保存失败，请重试');
      }
    } else {
      throw bizError(1610, '自画像保存失败，请稍后重试');
    }
  }
  return { portraitDone: done, portrait: portrait, portraitResult: portraitResult };
}

/* ---------------- 管理员账号管理（仅超级管理员） ---------------- */

function requireSuper(ctx) {
  if (!ctx.admin || !isSuperRole(ctx.admin.role)) {
    throw bizError(403, '仅超级管理员可管理管理员账号');
  }
}

// 查看全部管理员账号（超级管理员）
async function listAdminAccounts(ctx) {
  requireSuper(ctx);
  const accounts = await listAll();
  return {
    list: accounts
      .filter((account) => isAdminRole(account.role))
      .map((account) => {
        const item = toPublic(account);
        item.roleText = isSuperRole(account.role) ? '超级管理员' : '管理员';
        item.createTime = account.createTime || 0;
        item.isSelf = (account._id || account.id) === (ctx.admin._id || ctx.admin.id);
        // 是否由超管从注册用户中任命（此类账号只能"取消管理员"，不能按登录账号编辑/删除）
        item.promoted = !!account.promotedBy;
        // 受保护特殊账号：不允许超级管理员删除/降权
        item.protected = auditMod.isProtectedPhone(account.phone);
        return item;
      })
  };
}

// 新增管理员账号（超级管理员）
async function createAdminAccount(ctx, payload) {
  requireSuper(ctx);
  payload = payload || {};
  const phone = String(payload.phone || '').trim();
  const password = String(payload.password || '');
  const nickname = String(payload.nickname || '').trim();

  if (!/^1[3-9]\d{9}$/.test(phone)) throw bizError(1304, '请输入正确的手机号');
  if (password.length < 6) throw bizError(1306, '密码长度至少 6 位');
  if (!nickname) throw bizError(1303, '请填写管理员昵称');
  if (nickname.length > 16) throw bizError(1303, '昵称最多 16 个字');
  sensitive.assertClean(nickname, '昵称');
  if (await findByPhone(phone)) throw bizError(1305, '该手机号已被其他账号绑定');

  const id = genUserId();
  const account = {
    _id: id,
    id: id,
    phone: phone,
    password: password,
    openid: '',
    role: 'admin',
    banned: false,
    nickname: nickname,
    avatar: '🛡️',
    gender: '',
    bio: '蹭蹭 管理员',
    tags: [],
    creditScore: 100,
    freeUsed: false,
    monthCardExpireAt: 0,
    vipPermanent: false,
    conventionAgreedAt: 0,
    portraitDone: 0,
    createTime: Date.now()
  };
  await usersCol.add({ data: account });
  return { id: id };
}

// 修改管理员账号：昵称 / 手机号 / 密码（超级管理员）
async function updateAdminAccount(ctx, id, payload) {
  requireSuper(ctx);
  payload = payload || {};
  const target = await findById(id);
  if (!target || !isAdminRole(target.role)) throw bizError(1302, '管理员账号不存在');
  if (target.promotedBy) throw bizError(1301, '任命的管理员请使用"取消管理员"');

  const update = {};
  if (payload.nickname !== undefined) {
    const nickname = String(payload.nickname).trim();
    if (!nickname) throw bizError(1303, '请填写管理员昵称');
    if (nickname.length > 16) throw bizError(1303, '昵称最多 16 个字');
    sensitive.assertClean(nickname, '昵称');
    update.nickname = nickname;
  }
  if (payload.phone !== undefined) {
    const phone = String(payload.phone).trim();
    if (!/^1[3-9]\d{9}$/.test(phone)) throw bizError(1304, '请输入正确的手机号');
    const duplicated = await findByPhone(phone);
    if (duplicated && duplicated.id !== id) throw bizError(1305, '该手机号已被其他账号绑定');
    update.phone = phone;
  }
  if (payload.password !== undefined && String(payload.password) !== '') {
    const password = String(payload.password);
    if (password.length < 6) throw bizError(1306, '密码长度至少 6 位');
    update.password = password;
  }
  if (!Object.keys(update).length) throw bizError(1201, '请填写需要修改的内容');

  await usersCol.doc(target._id).update({ data: update });
  return { id: id };
}

// 删除管理员账号（超级管理员；不可删除自己与其他超级管理员）
async function removeAdminAccount(ctx, id) {
  requireSuper(ctx);
  const target = await findById(id);
  if (!target || !isAdminRole(target.role)) throw bizError(1302, '管理员账号不存在');
  if (auditMod.isProtectedPhone(target.phone)) {
    throw bizError(1301, '该账号为受保护的特殊账号，不允许删除');
  }
  if (target.promotedBy) throw bizError(1301, '任命的管理员请使用"取消管理员"，不可直接删除');
  if (target.id === ctx.admin.id) throw bizError(1301, '不能删除当前登录的账号');
  if (isSuperRole(target.role)) throw bizError(1301, '超级管理员账号不可删除');

  await usersCol.doc(target._id).remove();
  return { id: id };
}

/**
 * 任命/取消注册用户的管理员角色（仅超级管理员）
 * @param {String} userId 注册用户 ID
 * @param {String} role 'admin' 任命 / 'user' 取消管理员
 * 被任命者拥有与现有管理员相同的后台权限，但角色仍为 admin，不能再任命他人。
 */
async function adminSetUserRole(ctx, userId, role) {
  requireSuper(ctx);
  if (role !== 'admin' && role !== 'user') throw bizError(1307, '角色参数不合法');
  const target = await findById(userId);
  if (!target) throw bizError(1302, '用户不存在');
  if (auditMod.isProtectedPhone(target.phone)) {
    throw bizError(1301, '该账号为受保护的特殊账号，不允许变更角色');
  }
  if (isSuperRole(target.role)) throw bizError(1301, '不能修改超级管理员');
  if (target.id === ctx.admin.id) throw bizError(1301, '不能修改自己的角色');

  const data = role === 'admin'
    ? { role: 'admin', promotedBy: ctx.admin.id, promotedAt: Date.now() }
    : { role: 'user', promotedBy: '', promotedAt: 0 };
  await usersCol.doc(target._id).update({ data: data });
  return { id: userId, role: role };
}

/* ---------------- 月卡 / 会员权益 ---------------- */

/**
 * 购买月卡（真实微信支付）
 * - 创建 kind='monthcard' 的订单落库，payStatus='unpaid'
 * - 调 cloud.cloudPay.unifiedOrder 下单，返回 payment 包给前端
 * - 前端调起 wx.requestPayment 后调 confirmBuyMonthCard 确权开通
 */
async function buyMonthCard(ctx) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');

  const cfg = await configMod.load();
  const monthCardPrice = Number(cfg.monthCardPrice) || 29;
  const payMode = cfg.payMode || 'on';
  const orderId = 'mc_' + Date.now();
  const orderNo = 'MC' + Date.now() + String(Math.floor(Math.random() * 90) + 10);
  const now = Date.now();

  const order = {
    _id: orderId,
    id: orderId,
    orderNo: orderNo,
    userId: user.id,
    kind: 'monthcard',
    activityId: '',
    title: '蹭蹭 · VIP月卡 30 天',
    cover: '💎',
    amount: monthCardPrice,
    priceType: 'single',
    payStatus: payMode === 'on' ? 'unpaid' : 'free',
    payAt: payMode === 'on' ? 0 : now,
    payTransactionId: payMode === 'on' ? '' : 'free_mode_' + now,
    status: 'active',
    createdAt: now
  };

  await ordersCol.add({ data: order });

  // payMode !== 'on'：跳过真实支付，confirmBuyMonthCard 会识别 payStatus='free' 直接开通
  if (payMode !== 'on') {
    return { orderId, orderNo, amount: monthCardPrice, payment: null };
  }

  // 真实付费：下单微信支付
  const payResult = await payMod.createPayment(ctx, {
    body: '蹭蹭 · VIP月卡 30天',
    outTradeNo: orderNo,
    amountYuan: monthCardPrice
  });

  return {
    orderId,
    orderNo,
    amount: monthCardPrice,
    payment: payResult.payment
  };
}

/**
 * 月卡支付确认：服务端查单成功后再开通月卡
 * - 纯服务端确权：不信任前端任何"已支付"参数
 * - 幂等：已 paid 的订单直接返回
 */
async function confirmBuyMonthCard(ctx, orderId) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  orderId = String(orderId || '').trim();
  if (!orderId) throw bizError(401, '缺少订单号');

  let order;
  try {
    const res = await ordersCol.doc(orderId).get();
    order = res.data;
  } catch (e) {
    order = null;
  }
  if (!order) throw bizError(404, '订单不存在');
  if (order.userId !== user.id) throw bizError(403, '无权操作该订单');
  if (order.kind !== 'monthcard') throw bizError(5003, '订单类型不匹配');

  // 幂等：已开通则直接返回
  if (order.payStatus === 'paid') {
    const refreshed = await findById(user.id);
    return {
      monthCardExpireAt: refreshed ? refreshed.monthCardExpireAt || 0 : 0,
      vipPermanent: refreshed ? !!refreshed.vipPermanent : false,
      alreadyPaid: true
    };
  }
  // payMode !== 'on' 时 buy 已把 payStatus 置为 'free'，跳过查单直接开通
  const isFreeMode = order.payStatus === 'free';
  if (!isFreeMode && order.payStatus !== 'unpaid') {
    throw bizError(5003, '订单当前状态不可确认支付');
  }

  // 真实付费模式：服务端查单并校验金额
  let query = { tradeState: 'SUCCESS' };
  let orderPrice = Number(order.amount || 0);
  if (!isFreeMode) {
    query = await payMod.queryPayment(order.orderNo);
    if (query.tradeState !== 'SUCCESS') {
      throw bizError(5004, '支付尚未完成（状态：' + query.tradeStateDesc + '）');
    }
    const expectedFen = Math.round(orderPrice * 100);
    const actualFen = Number(query.totalFee || 0);
    if (expectedFen > 0 && actualFen !== expectedFen) {
      throw bizError(5005, '支付金额与订单不符');
    }
  }

  // flip 订单状态 + 写入月卡到期时间（给 decorate 展示用）
  const payAt = Date.now();
  await ordersCol.doc(order._id).update({
    data: {
      payStatus: 'paid',
      payAt: payAt,
      payTransactionId: isFreeMode ? (order.payTransactionId || 'free_mode') : ((query.raw && query.raw.transactionId) || '')
    }
  });

  // 开通月卡（在当前到期时间基础上续 30 天）
  const base = user.monthCardExpireAt && user.monthCardExpireAt > payAt ? user.monthCardExpireAt : payAt;
  const expireAt = base + 30 * 24 * 60 * 60 * 1000;
  await usersCol.doc(user._id).update({
    data: { monthCardExpireAt: expireAt }
  });
  // 同步把到期时间写回订单（decorate 直接用 order.startTime 渲染时间）
  await ordersCol.doc(order._id).update({ data: { startTime: expireAt, status: 'paid' } });

  // 推送成功消息
  await messagesMod.pushMessage({
    userId: user.id,
    type: 'system',
    title: '🎉 月卡开通成功',
    desc: '¥' + orderPrice + ' 已支付，月卡有效期至 ' +
      new Date(expireAt).toLocaleDateString('zh-CN') + '，期内经典盲盒局不限次、主题盲盒局随心报～'
  });

  return {
    orderId: orderId,
    monthCardExpireAt: expireAt,
    vipPermanent: false
  };
}

async function markFreeUsed(userId) {
  const account = await findById(userId);
  if (!account) return;
  await usersCol.doc(account._id).update({ data: { freeUsed: true } });
}

async function adjustCredit(userId, delta) {
  const account = await findById(userId);
  if (!account) return;
  const next = Math.max(0, Math.min(100, (account.creditScore || 100) + delta));
  await usersCol.doc(account._id).update({ data: { creditScore: next } });
}

/* ---------------- 管理员：信誉分 ---------------- */

async function adminSetCredit(ctx, userId, score) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const target = await findById(userId);
  if (!target) throw bizError(1302, '用户不存在');
  const next = Math.max(0, Math.min(100, Number(score) || 0));
  await usersCol.doc(target._id).update({ data: { creditScore: next } });
  return { id: target.id, creditScore: next };
}

async function adminAdjustCredit(ctx, userId, delta) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const target = await findById(userId);
  if (!target) throw bizError(1302, '用户不存在');
  const next = Math.max(0, Math.min(100, (target.creditScore || 100) + Number(delta || 0)));
  await usersCol.doc(target._id).update({ data: { creditScore: next } });
  return { id: target.id, creditScore: next, delta: Number(delta || 0) };
}

/* ---------------- 管理员：会员 ---------------- */

async function adminSetVip(ctx, userId, payload) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const target = await findById(userId);
  if (!target) throw bizError(1302, '用户不存在');
  payload = payload || {};
  const action = payload.action || 'gift';
  const now = Date.now();
  const update = {};

  if (action === 'cancel') {
    update.vipPermanent = false;
    update.monthCardExpireAt = 0;
  } else if (action === 'setExpire') {
    update.vipPermanent = false;
    update.monthCardExpireAt = Number(payload.expireAt) || 0;
  } else {
    // gift：赠送日/月/年/永久卡
    const cardType = payload.type || payload.cardType || 'month';
    if (cardType === 'permanent') {
      update.vipPermanent = true;
      update.monthCardExpireAt = 0;
    } else {
      const days = cardType === 'day' ? 1 : cardType === 'month' ? 30 : cardType === 'year' ? 365 : Number(payload.days) || 30;
      const base = target.monthCardExpireAt && target.monthCardExpireAt > now ? target.monthCardExpireAt : now;
      update.vipPermanent = false;
      update.monthCardExpireAt = base + days * 24 * 60 * 60 * 1000;
    }
  }

  await usersCol.doc(target._id).update({ data: update });
  const refreshed = await findById(userId);
  return toPublic(refreshed);
}

/* ---------------- 卡密 ---------------- */

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 12; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
    if (i === 3 || i === 7) code += '-';
  }
  return code;
}

async function adminGenerateVipCards(ctx, payload) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  payload = payload || {};
  const count = Math.min(100, Math.max(1, Number(payload.count) || 1));
  const cardType = payload.cardType || 'month';
  const days = cardType === 'day' ? 1 : cardType === 'month' ? 30 : cardType === 'year' ? 365 : 0;
  const cards = [];
  for (let i = 0; i < count; i++) {
    const code = randomCode();
    const card = {
      _id: code,
      id: code,
      code: code,
      cardType: cardType,
      days: days,
      permanent: cardType === 'permanent',
      used: false,
      usedBy: '',
      usedAt: 0,
      createdAt: Date.now()
    };
    await vipCardsCol.add({ data: card });
    cards.push(card);
  }
  return { list: cards };
}

async function adminListVipCards(ctx) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const res = await vipCardsCol.limit(1000).get();
  return { list: (res.data || []).sort((a, b) => b.createdAt - a.createdAt) };
}

async function redeemVipCard(ctx, code) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  code = String(code || '').trim().toUpperCase();
  if (!code) throw bizError(1501, '请输入卡密');

  let card;
  try {
    const res = await vipCardsCol.doc(code).get();
    card = res.data;
  } catch (e) {
    card = null;
  }
  if (!card) {
    // 可能是带横线的格式，尝试去掉横线查找
    const plain = code.replace(/-/g, '');
    const allRes = await vipCardsCol.limit(1000).get();
    card = (allRes.data || []).find((c) => c.code.replace(/-/g, '') === plain);
  }
  if (!card) throw bizError(1502, '卡密不存在');
  if (card.used) throw bizError(1503, '该卡密已被使用');

  const now = Date.now();
  const update = {};
  if (card.permanent) {
    update.vipPermanent = true;
    update.monthCardExpireAt = 0;
  } else {
    const base = user.monthCardExpireAt && user.monthCardExpireAt > now ? user.monthCardExpireAt : now;
    update.vipPermanent = false;
    update.monthCardExpireAt = base + card.days * 24 * 60 * 60 * 1000;
  }
  await usersCol.doc(user._id).update({ data: update });
  await vipCardsCol.doc(card._id).update({ data: { used: true, usedBy: user.id, usedAt: now } });

  return {
    success: true,
    cardType: card.cardType,
    days: card.days,
    permanent: card.permanent,
    monthCardExpireAt: update.monthCardExpireAt || 0,
    vipPermanent: !!update.vipPermanent
  };
}

module.exports = {
  resolveUserByOpenid,
  clearSession,
  exchangePhoneCode,
  loginByWechat,
  loginByPassword,
  register,
  updateProfile,
  isProfileComplete,
  isBanned,
  findById,
  findByPhone,
  listAll,
  toPublic,
  listAllUsers,
  adminGetUser,
  adminCreateUser,
  adminUpdateUser,
  setBanned,
  agreeConvention,
  completeSocialWish,
  submitStudentVerify,
  adminListStudentCerts,
  adminReviewStudentCert,
  adminSetStudentCertStatus,
  buyMonthCard,
  confirmBuyMonthCard,
  markFreeUsed,
  adjustCredit,
  adminSetCredit,
  adminAdjustCredit,
  adminSetVip,
  adminGenerateVipCards,
  adminListVipCards,
  redeemVipCard,
  completePortrait,
  listAdminAccounts,
  createAdminAccount,
  updateAdminAccount,
  removeAdminAccount,
  adminSetUserRole,
  isAdminRole,
  isSuperRole,
  normalizeAvatar,
  ensureDefaultSuperAdmin,
  ensureSuperAnchor,
  // 来源码管理
  adminListSourceCodes,
  adminCreateSourceCode,
  adminUpdateSourceCode,
  adminDeleteSourceCode,
  adminListSourceCodeUsers
};
