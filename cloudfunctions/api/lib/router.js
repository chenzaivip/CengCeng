// lib/router.js —— 云端路由分发，与小程序端 utils/request.js 的路由表保持一致
const { ensureSeeded } = require('./db');
const usersMod = require('./users');
const activitiesMod = require('./activities');
const messagesMod = require('./messages');
const scenesMod = require('./scenes');
const ordersMod = require('./orders');
const bannersMod = require('./banners');
const pintuanMod = require('./pintuan');
const shareConfigsMod = require('./share-configs');
const auditMod = require('./audit');
const { bizError } = require('./util');

// 内部初始化口令（仅 initdb 云函数调用，强制重建种子数据）
const SEED_TOKEN = 'funbox-seed-2026';

/* 路由表：['METHOD /path/:param', async (payload, params, ctx) => result] */
const ROUTES = [
  ['GET /activities', (payload) => activitiesMod.query(payload)],

  ['GET /my/activities', (payload, params, ctx) => {
    if (!ctx.user) throw bizError(401, '请先登录');
    return activitiesMod.query({
      relation: payload.relation,
      userId: ctx.user.id,
      page: payload.page || 1,
      size: payload.size || 20
    });
  }],

  ['GET /activities/:id', (payload, params, ctx) => activitiesMod.decorateForDetail(params.id, ctx)],

  ['POST /activities/:id/signup', (payload, params, ctx) =>
    activitiesMod.signup(ctx, params.id, payload.signupAnswers)],

  ['GET /scenes', () => scenesMod.getScenes()],

  ['GET /messages', async (payload, params, ctx) => ({
    list: await messagesMod.list(ctx, payload.type),
    unreadCount: await messagesMod.unreadCount(ctx)
  })],

  ['POST /messages/:id/read', (payload, params, ctx) =>
    messagesMod.markRead(ctx, params.id)],
  ['POST /messages/read-all', (payload, params, ctx) =>
    messagesMod.markAllRead(ctx)],

  ['DELETE /messages/:id', (payload, params, ctx) =>
    messagesMod.remove(ctx, params.id)],

  ['GET /user', (payload, params, ctx) => {
    if (!ctx.user) throw bizError(401, '未登录');
    return usersMod.toPublic(ctx.user);
  }],

  ['POST /user/login-wx', (payload, params, ctx) =>
    usersMod.loginByWechat(ctx, payload)],

  // 手机号快速验证组件：动态令牌 code 换取平台验证过的手机号（注册/完善资料前调用，无需登录态）
  ['POST /user/wx-phone', (payload) =>
    usersMod.exchangePhoneCode(payload && payload.code)],

  ['POST /user/login', (payload, params, ctx) =>
    usersMod.loginByPassword(ctx, payload.phone, payload.password)],

  ['POST /user/register', (payload, params, ctx) =>
    usersMod.register(ctx, payload.phone, payload.password, payload.nickname, payload.gender)],

  ['PUT /user', async (payload, params, ctx) => {
    const next = await usersMod.updateProfile(ctx, payload);
    await activitiesMod.syncMember(next);
    return next;
  }],

  ['POST /user/logout', async (payload, params, ctx) => {
    await usersMod.clearSession(ctx.openid);
    return { success: true };
  }],

  /* ---------------- 盲盒 / 订单 / 推荐 ---------------- */
  ['GET /blind/pool', (payload, params, ctx) => ordersMod.blindPool(ctx)],

  ['POST /blind/signup', (payload, params, ctx) => ordersMod.createBlindOrder(ctx)],

  ['POST /orders', (payload, params, ctx) => {
    if (payload.kind === 'blind') {
      return ordersMod.createBlindOrder(ctx);
    }
    return ordersMod.createActivityOrder(ctx, payload.activityId, payload.answers, payload.signupAnswers);
  }],

  ['GET /orders', (payload, params, ctx) => ordersMod.list(ctx, payload.group)],

  ['GET /orders/:id', (payload, params, ctx) => ordersMod.findOrderById(ctx, params.id)],

  ['POST /orders/:id/cancel', (payload, params, ctx) => ordersMod.cancelOrder(ctx, params.id)],

  // 活动签到（记录经纬度；超距可传 force=true 强制签到）
  ['POST /orders/:id/checkin', (payload, params, ctx) =>
    ordersMod.checkinOrder(ctx, params.id, payload.latitude, payload.longitude, !!payload.force)],

  // 订单支付确权：前端调起 wx.requestPayment 成功后调用
  // 服务端主动查询微信支付状态，确认 SUCCESS 后 flip payStatus → 'paid'
  ['POST /orders/:id/confirm-pay', (payload, params, ctx) =>
    ordersMod.confirmOrderPayment(ctx, params.id)],

  // 用户自助退款：按时间窗自动决定全额 / 50% / 不可退
  ['POST /orders/:id/refund', (payload, params, ctx) =>
    ordersMod.selfRefundOrder(ctx, params.id, payload)],

  ['GET /recommend', (payload, params, ctx) => ordersMod.recommendations(ctx, payload.seed)],

  /* ---------------- 用户权益 ---------------- */
  ['POST /user/agree-convention', (payload, params, ctx) => usersMod.agreeConvention(ctx)],

  // 完成社交心愿（首次登录强制填写：能量倾向 + 核心目的）
  ['POST /user/wish', (payload, params, ctx) => usersMod.completeSocialWish(ctx, payload)],

  // 学生认证：上传学信网截图后提交（进入待审核）
  ['POST /user/student-verify', (payload, params, ctx) => usersMod.submitStudentVerify(ctx, payload)],

  // 学生认证审核（管理员）：申请列表 / 通过或拒绝
  ['GET /admin/student-certs', (payload, params, ctx) =>
    usersMod.adminListStudentCerts(ctx, payload.status)],
  ['POST /admin/student-certs/:id/review', (payload, params, ctx) =>
    usersMod.adminReviewStudentCert(ctx, params.id, payload.approve, payload.reason)],
  // 管理员随时修改学生认证状态：激活/直接通过（approved）或取消认证（''）
  ['POST /admin/student-certs/:id/status', (payload, params, ctx) =>
    usersMod.adminSetStudentCertStatus(ctx, params.id, payload.status)],

  // 完成自画像问卷（17 题答案 + 完成时间戳）
  ['POST /user/portrait', (payload, params, ctx) => usersMod.completePortrait(ctx, payload)],

  ['POST /month-card/buy', (payload, params, ctx) => usersMod.buyMonthCard(ctx)],

  // 月卡支付确权：前端调起 wx.requestPayment 成功后调用
  ['POST /month-card/confirm-buy', (payload, params, ctx) =>
    usersMod.confirmBuyMonthCard(ctx, payload.orderId)],

  ['POST /user/vip-cards/redeem', (payload, params, ctx) => usersMod.redeemVipCard(ctx, payload.code)],

  ['GET /banners', () => bannersMod.listEnabled()],

  /* ---------------- 拼团板块 ---------------- */
  ['GET /pintuan', () => pintuanMod.getPublic()],
  ['GET /admin/pintuan', (payload, params, ctx) => pintuanMod.adminGet(ctx)],
  ['POST /admin/pintuan', (payload, params, ctx) => pintuanMod.adminSave(ctx, payload)],

  ['POST /my/activities/publish', (payload, params, ctx) => activitiesMod.publishByUser(ctx, payload)],

  /* ---------------- 管理员 ---------------- */
  ['GET /admin/users', async (payload, params, ctx) => ({
    list: await usersMod.listAllUsers(ctx)
  })],

  // 管理员创建普通用户（手机号 + 密码 + 性别 + 可选昵称）
  ['POST /admin/users', async (payload, params, ctx) =>
    usersMod.adminCreateUser(ctx, payload)],

  ['GET /admin/users/:id', (payload, params, ctx) =>
    usersMod.adminGetUser(ctx, params.id)],

  ['PUT /admin/users/:id', async (payload, params, ctx) => {
    const updated = await usersMod.adminUpdateUser(ctx, params.id, payload);
    await activitiesMod.syncUserById(params.id);
    return updated;
  }],

  ['POST /admin/users/:id/ban', (payload, params, ctx) =>
    usersMod.setBanned(ctx, params.id, !!payload.banned)],

  ['POST /admin/activities', (payload, params, ctx) =>
    activitiesMod.create(ctx, payload)],

  ['PUT /admin/activities/:id', (payload, params, ctx) =>
    activitiesMod.update(ctx, params.id, payload)],

  // 设置活动展示报名人数（管理员人为设置）
  ['PUT /admin/activities/:id/display-count', (payload, params, ctx) =>
    activitiesMod.setDisplayJoinedCount(ctx, params.id, payload.count)],

  ['DELETE /admin/activities/:id', (payload, params, ctx) =>
    activitiesMod.remove(ctx, params.id)],

  ['GET /admin/activities/:id/members', (payload, params, ctx) =>
    activitiesMod.listMembers(ctx, params.id)],

  ['POST /admin/activities/:id/members/:userId/remove', (payload, params, ctx) =>
    activitiesMod.removeMember(ctx, params.id, params.userId)],

  ['POST /admin/activities/:id/members/:userId/screen', (payload, params, ctx) =>
    activitiesMod.setMemberStatus(ctx, params.id, params.userId, payload.status)],

  // 精确 userIds 群发（支持 admin-message 三种目标：user / team / activity）
  ['POST /admin/messages', async (payload, params, ctx) => {
    const ids = Array.isArray(payload.userIds) ? payload.userIds : [];
    if (ids.length === 0) throw bizError(400, '接收人列表不能为空');
    return messagesMod.adminSend(ctx, {
      userIds: ids,
      title: payload.title,
      desc: payload.desc,
      type: payload.type,
      images: payload.images
    });
  }],

  ['POST /admin/users/:id/message', async (payload, params, ctx) => {
    await usersMod.adminGetUser(ctx, params.id);
    return messagesMod.adminSend(ctx, {
      userIds: [params.id],
      title: payload.title,
      desc: payload.desc,
      type: payload.type,
      images: payload.images
    });
  }],

  ['POST /admin/activities/:id/message', async (payload, params, ctx) => {
    const detail = await activitiesMod.listMembers(ctx, params.id);
    const result = await messagesMod.adminSend(ctx, {
      userIds: detail.members.map((member) => member.id),
      title: payload.title,
      desc: payload.desc,
      type: payload.type,
      images: payload.images
    });
    result.activityTitle = detail.activity.title;
    return result;
  }],

  /* ---------------- 管理员：信誉分 / 会员 / 卡密 ---------------- */
  ['PUT /admin/users/:id/credit', (payload, params, ctx) =>
    usersMod.adminSetCredit(ctx, params.id, payload.score)],

  ['POST /admin/users/:id/credit/adjust', (payload, params, ctx) =>
    usersMod.adminAdjustCredit(ctx, params.id, payload.delta)],

  ['POST /admin/users/:id/vip', (payload, params, ctx) =>
    usersMod.adminSetVip(ctx, params.id, payload)],

  /* ---------------- 管理员：管理员账号管理（仅超级管理员） ---------------- */
  ['GET /admin/accounts', (payload, params, ctx) => usersMod.listAdminAccounts(ctx)],

  ['POST /admin/accounts', (payload, params, ctx) => usersMod.createAdminAccount(ctx, payload)],

  ['PUT /admin/accounts/:id', (payload, params, ctx) =>
    usersMod.updateAdminAccount(ctx, params.id, payload)],

  ['DELETE /admin/accounts/:id', (payload, params, ctx) => usersMod.removeAdminAccount(ctx, params.id)],

  // 任命注册用户为管理员 / 取消管理员（仅超级管理员）
  ['POST /admin/users/:id/role', (payload, params, ctx) =>
    usersMod.adminSetUserRole(ctx, params.id, payload.role)],

  /* ---------------- 管理员：来源码管理 ---------------- */
  ['GET /admin/source-codes', (payload, params, ctx) => usersMod.adminListSourceCodes(ctx)],
  ['POST /admin/source-codes', (payload, params, ctx) => usersMod.adminCreateSourceCode(ctx, payload)],
  ['PUT /admin/source-codes/:id', (payload, params, ctx) => usersMod.adminUpdateSourceCode(ctx, params.id, payload)],
  ['DELETE /admin/source-codes/:id', (payload, params, ctx) => usersMod.adminDeleteSourceCode(ctx, params.id)],
  ['GET /admin/source-codes/:code/users', (payload, params, ctx) => usersMod.adminListSourceCodeUsers(ctx, params.code)],

  ['POST /admin/vip-cards', (payload, params, ctx) =>
    usersMod.adminGenerateVipCards(ctx, payload)],

  ['GET /admin/vip-cards', (payload, params, ctx) =>
    usersMod.adminListVipCards(ctx)],

  /* ---------------- 管理员：Banner ---------------- */
  ['GET /admin/banners', (payload, params, ctx) => bannersMod.adminList(ctx)],

  ['POST /admin/banners', (payload, params, ctx) => bannersMod.adminSave(ctx, payload)],

  ['DELETE /admin/banners/:id', (payload, params, ctx) => bannersMod.adminRemove(ctx, params.id)],

  /* ---------------- 页面分享配置（公开读 + 管理员写） ---------------- */
  ['GET /share-configs', () => shareConfigsMod.listForPublic()],

  ['GET /admin/share-configs', (payload, params, ctx) => shareConfigsMod.adminList(ctx)],

  ['POST /admin/share-configs', (payload, params, ctx) => shareConfigsMod.adminSave(ctx, payload)],

  /* ---------------- 管理员：支付管理 ---------------- */
  ['GET /admin/payments', (payload, params, ctx) =>
    ordersMod.adminListPayments(ctx, payload)],

  // 手动退款（payload.amount 可覆盖；不传则全额退款）
  ['POST /admin/orders/:id/refund', (payload, params, ctx) =>
    ordersMod.adminRefundOrder(ctx, params.id, payload.amount, payload.remark)],

  ['GET /admin/price', async (payload, params, ctx) => {
    if (!ctx.admin) throw bizError(403, '无管理员权限');
    return await require('./config').load();
  }],

  ['POST /admin/price', async (payload, params, ctx) => {
    if (!ctx.admin) throw bizError(403, '无管理员权限');
    const patch = {};
    if (payload.blindPrice != null) patch.blindPrice = Number(payload.blindPrice);
    if (payload.monthCardPrice != null) patch.monthCardPrice = Number(payload.monthCardPrice);
    if (payload.payMode != null) {
      if (['on', 'free_hint', 'off'].indexOf(payload.payMode) < 0) {
        throw bizError(400, 'payMode 必须是 on / free_hint / off');
      }
      patch.payMode = payload.payMode;
    }
    if (payload.priceBarTitle != null) patch.priceBarTitle = String(payload.priceBarTitle).slice(0, 40);
    if (payload.priceBarSubtitle != null) patch.priceBarSubtitle = String(payload.priceBarSubtitle).slice(0, 80);
    if (payload.priceBarCta != null) patch.priceBarCta = String(payload.priceBarCta).slice(0, 20);
    if (payload.memberModalTitle != null) patch.memberModalTitle = String(payload.memberModalTitle).slice(0, 40);
    if (payload.memberModalContent != null) patch.memberModalContent = String(payload.memberModalContent).slice(0, 200);
    if (payload.blindboxTipText != null) patch.blindboxTipText = String(payload.blindboxTipText).slice(0, 120);
    const cfg = await require('./config').save(patch);
    require('./config').clearCache();
    return cfg;
  }],

  // 公开读：前端拉取付费配置（价格 + 开关 + 文案），任何人可读
  ['GET /pay-config', async () => {
    const c = await require('./config').load();
    // 返回给前端的字段裁剪：不含 updatedAt / _id 等实现细节
    return {
      payMode: c.payMode,
      blindPrice: c.blindPrice,
      monthCardPrice: c.monthCardPrice,
      priceBarTitle: c.priceBarTitle,
      priceBarSubtitle: c.priceBarSubtitle,
      priceBarCta: c.priceBarCta,
      memberModalTitle: c.memberModalTitle,
      memberModalContent: c.memberModalContent,
      blindboxTipText: c.blindboxTipText
    };
  }],

  /* ---------------- 管理员：操作日志（仅受保护特殊账号 13941348898） ---------------- */
  ['GET /admin/audit-logs', (payload, params, ctx) =>
    auditMod.listLogs(ctx, payload)],

  /* ---------------- 管理员：孤儿用户引用排查 / 清理 ---------------- */
  // 查询所有集合里 userId 引用了已不存在账号的"孤儿"记录
  ['GET /admin/orphan-users', async (payload, params, ctx) => {
    if (!ctx.admin) throw bizError(403, '无管理员权限');
    const { db, USERS, ACTIVITIES, ORDERS, MESSAGES } = require('./db');
    const usersCol = db.collection(USERS);
    const activitiesCol = db.collection(ACTIVITIES);
    const ordersCol = db.collection(ORDERS);
    const messagesCol = db.collection(MESSAGES);
    const dbCmd = db.command;

    // 1. 账号库现有 user id 集合
    const uRes = await usersCol.limit(1000).get();
    const existingIds = new Set((uRes.data || []).map((u) => String(u._id)));

    // 2. 从各集合收集被引用的 userId
    const refs = {
      activitiesMembers: [],
      ordersUserId: [],
      messagesUserId: []
    };

    const aRes = await activitiesCol.limit(1000).get();
    (aRes.data || []).forEach((act) => {
      (act.members || []).forEach((m) => { if (m && m.id) refs.activitiesMembers.push(String(m.id)); });
      (act.teams || []).forEach((t) => { (t.memberIds || []).forEach((mid) => refs.activitiesMembers.push(String(mid))); });
    });

    const oRes = await ordersCol.limit(1000).get();
    (oRes.data || []).forEach((ord) => {
      if (ord.userId) refs.ordersUserId.push(String(ord.userId));
      (ord.members || []).forEach((m) => { if (m && m.id) refs.activitiesMembers.push(String(m.id)); });
    });

    const mRes = await messagesCol.limit(500).get();
    (mRes.data || []).forEach((msg) => { if (msg.userId) refs.messagesUserId.push(String(msg.userId)); });

    // 3. 去重后找孤儿
    const allRefIds = new Set([].concat(refs.activitiesMembers, refs.ordersUserId, refs.messagesUserId));
    const orphanIds = [];
    allRefIds.forEach((id) => { if (!existingIds.has(id) && id && id !== '') orphanIds.push(id); });

    return {
      summary: {
        existingUsers: existingIds.size,
        uniqueRefs: allRefIds.size,
        orphanRefs: orphanIds.length
      },
      orphanIds: orphanIds.slice(0, 200),
      refs: {
        activitiesMembers: refs.activitiesMembers.length,
        ordersUserId: refs.ordersUserId.length,
        messagesUserId: refs.messagesUserId.length
      }
    };
  }],

  // 执行清理（保守做法：只登记孤儿引用，不物理删除集合里的整条记录）
  ['POST /admin/orphan-users/cleanup', async (payload, params, ctx) => {
    if (!ctx.admin) throw bizError(403, '无管理员权限');
    const { db, USERS, ACTIVITIES, ORDERS, MESSAGES } = require('./db');
    const uRes = await db.collection(USERS).limit(1000).get();
    const existing = new Set((uRes.data || []).map((u) => String(u._id)));
    const aRes = await db.collection(ACTIVITIES).limit(1000).get();
    const oRes = await db.collection(ORDERS).limit(1000).get();
    const mRes = await db.collection(MESSAGES).limit(500).get();
    const allRefs = new Set();
    (aRes.data || []).forEach((a) => {
      (a.members || []).forEach((m) => { if (m && m.id) allRefs.add(String(m.id)); });
      (a.teams || []).forEach((t) => { (t.memberIds || []).forEach((mid) => allRefs.add(String(mid))); });
    });
    (oRes.data || []).forEach((o) => {
      if (o.userId) allRefs.add(String(o.userId));
      (o.members || []).forEach((m) => { if (m && m.id) allRefs.add(String(m.id)); });
    });
    (mRes.data || []).forEach((m) => { if (m.userId) allRefs.add(String(m.userId)); });
    const orphanIds = [];
    allRefs.forEach((id) => { if (!existing.has(id) && id) orphanIds.push(id); });
    // 保守登记：不物理删记录，只返回让管理员在云开发控制台手动处理
    return {
      cleaned: orphanIds.length,
      orphanIds: orphanIds.slice(0, 200),
      note: '已列出 ' + orphanIds.length + ' 条孤儿用户引用。如需物理删除相关记录，请在云开发控制台用这些 orphanIds 手动排查。本接口不做物理删除以避免误删有效数据。'
    };
  }],

  /* ---------------- 管理员：小队匹配 ---------------- */
  ['POST /admin/activities/:id/teams', (payload, params, ctx) =>
    activitiesMod.createTeam(
      ctx, params.id, payload.memberIds, payload.name,
      payload.address, payload.code, payload.latitude, payload.longitude)],

  ['DELETE /admin/activities/:id/teams/:teamId', (payload, params, ctx) =>
    activitiesMod.disbandTeam(ctx, params.id, params.teamId)],

  ['POST /admin/activities/:id/teams/:teamId/members', (payload, params, ctx) =>
    activitiesMod.addTeamMember(ctx, params.id, params.teamId, payload.userId)],

  ['DELETE /admin/activities/:id/teams/:teamId/members/:userId', (payload, params, ctx) =>
    activitiesMod.removeTeamMember(ctx, params.id, params.teamId, params.userId)],

  ['PUT /admin/activities/:id/teams/:teamId', (payload, params, ctx) =>
    activitiesMod.updateTeam(ctx, params.id, params.teamId, {
      name: payload.name,
      address: payload.address,
      code: payload.code,
      latitude: payload.latitude,
      longitude: payload.longitude,
      groupQr: payload.groupQr
    })],

  ['POST /admin/activities/:id/members/:userId/fail', (payload, params, ctx) =>
    activitiesMod.failMember(ctx, params.id, params.userId)],

  ['POST /admin/activities/:id/members/:userId/reset', (payload, params, ctx) =>
    activitiesMod.resetMember(ctx, params.id, params.userId)],

  // 管理员手动修改用户签到状态（手动签到 / 取消签到）
  ['POST /admin/activities/:id/members/:userId/checkin', (payload, params, ctx) =>
    ordersMod.adminMemberCheckin(ctx, params.id, params.userId, 'checkin')],
  ['POST /admin/activities/:id/members/:userId/uncheckin', (payload, params, ctx) =>
    ordersMod.adminMemberCheckin(ctx, params.id, params.userId, 'uncheckin')],

  // 内部：重建种子数据（仅 initdb 凭口令调用）
  ['POST /system/seed', async (payload) => {
    if (payload.token !== SEED_TOKEN) throw bizError(403, '禁止访问');
    return ensureSeeded(true);
  }]
];

function matchRoute(method, pathname) {
  const targetSegs = pathname.split('/').filter(Boolean);
  for (let i = 0; i < ROUTES.length; i++) {
    const [template, handler] = ROUTES[i];
    const [routeMethod, pattern] = template.split(' ');
    if (routeMethod !== method) continue;

    const patternSegs = pattern.split('/').filter(Boolean);
    if (patternSegs.length !== targetSegs.length) continue;

    const params = {};
    let matched = true;
    for (let j = 0; j < patternSegs.length; j++) {
      if (patternSegs[j].charAt(0) === ':') {
        params[patternSegs[j].slice(1)] = decodeURIComponent(targetSegs[j]);
      } else if (patternSegs[j] !== targetSegs[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return { handler: handler, params: params, template: template };
  }
  return null;
}

function parseQuery(url) {
  const query = {};
  const qIndex = url.indexOf('?');
  if (qIndex === -1) return { pathname: url, query: query };
  url.slice(qIndex + 1).split('&').forEach((pair) => {
    if (!pair) return;
    const idx = pair.indexOf('=');
    const key = idx === -1 ? pair : pair.slice(0, idx);
    const value = idx === -1 ? '' : decodeURIComponent(pair.slice(idx + 1));
    query[key] = value;
  });
  return { pathname: url.slice(0, qIndex), query: query };
}

/**
 * 统一处理入口
 * @param {Object} event { method, url, data }
 * @param {Object} context 微信云函数上下文（含 OPENID）
 */
async function handle(event, context) {
  // 首次请求自动播种（每个冷启动实例检查一次）
  await ensureSeeded(false);

  const method = (event.method || 'GET').toUpperCase();
  const parsed = parseQuery(event.url || '');
  const payload = method === 'GET'
    ? Object.assign({}, parsed.query, event.data || {})
    : (event.data || {});

  // 客户端设备信息随每个请求上送（用于操作日志），提取后从业务载荷中剥离
  const clientInfo = auditMod.sanitizeClient(payload._client);
  delete payload._client;

  const route = matchRoute(method, parsed.pathname);
  if (!route) {
    throw bizError(404, '接口不存在：' + method + ' ' + parsed.pathname);
  }

  // 凭 openid 解析登录会话（admin / super 均视为管理员角色）
  const openid = context.OPENID || '';
  const sessionUser = await usersMod.resolveUserByOpenid(openid);
  const ctx = {
    openid: openid,
    user: sessionUser,
    admin: sessionUser && usersMod.isAdminRole(sessionUser.role) ? sessionUser : null,
    // 审计上下文：客户端 IP（云网关提供）与设备信息
    ip: context.CLIENTIP || '',
    client: clientInfo
  };

  const result = await route.handler(payload, route.params, ctx);

  // 业务成功后写入操作日志（失败/抛错不记录；写入异常不影响主流程）
  await auditMod.recordFromRoute({
    method: method,
    template: route.template,
    payload: payload,
    params: route.params,
    result: result,
    actor: ctx.user,
    ip: ctx.ip,
    client: clientInfo
  });

  return result;
}

module.exports = { handle };
