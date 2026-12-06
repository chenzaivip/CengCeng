// utils/request.js —— 统一网络请求封装
// 当前 USE_MOCK = true，所有请求走本地 Mock 路由；
// 后续对接真实后端时，仅需把 USE_MOCK 改为 false，并把 BASE_URL 换成线上域名
// （同时在小程序后台配置 request 合法域名），页面层调用代码无需任何改动。

const activitiesMock = require('./mock/activities');
const usersMock = require('./mock/users');
const messagesMock = require('./mock/messages');
const scenesMock = require('./mock/scenes');
const ordersMock = require('./mock/orders');
const bannersMock = require('./mock/banners');
const shareConfigsMock = require('./mock/share-configs');
const auditMock = require('./mock/audit');
const cloudConfig = require('./cloud-config');

// 数据来源开关：
// - USE_CLOUD=true 走微信云开发（云函数 api + 云数据库），多用户实时互通
// - USE_MOCK=true 走本地 Mock 单机演示（USE_CLOUD 优先）
const USE_CLOUD = !!cloudConfig.USE_CLOUD;
const USE_MOCK = !USE_CLOUD;
const BASE_URL = 'https://api.cengceng.example.com'; // 自建后端域名占位
const MOCK_DELAY = 300;                              // 模拟网络耗时（ms）

// 与 mock/users.js 的登录态缓存键保持一致，云模式下登录成功后同步写入，
// 使 auth.getCurrentUser() / app.refreshUser() 在两种模式下行为一致
const CURRENT_USER_KEY = 'fb_current_user_v1';

/* ===================== Mock 路由表 =====================
 * 每个 handler 接收 (payload, params)，返回即响应 data；
 * 抛出 Error（可带 code）会进入调用方 catch。
 */
const ROUTES = [
  // 活动列表（分页）：GET /activities?type=&status=&page=&size=
  ['GET /activities', (payload) => activitiesMock.query(payload)],

  // 我的活动：GET /my/activities?relation=joined|created
  ['GET /my/activities', (payload) => {
    const user = usersMock.me();
    if (!user) {
      const err = new Error('请先登录');
      err.code = 401;
      throw err;
    }
    return activitiesMock.query({
      relation: payload.relation,
      userId: user.id,
      page: payload.page || 1,
      size: payload.size || 20
    });
  }],

  // 活动详情
  ['GET /activities/:id', (payload, params) => activitiesMock.findById(params.id)],

  // 活动报名
  ['POST /activities/:id/signup', (payload, params) => activitiesMock.signup(params.id, payload.signupAnswers)],

  /* ---------- 随遇盲盒局 ---------- */
  // 盲盒池状态
  ['GET /blind/pool', () => ordersMock.blindPool()],
  // 报名盲盒局（首单免费 / 月卡 / ¥19 校验）
  ['POST /blind/signup', () => ordersMock.createBlindOrder()],

  /* ---------- 订单 ---------- */
  // 创建活动订单（问卷答案随订单提交：{ activityId, answers }）
  ['POST /orders', (payload) =>
    ordersMock.createActivityOrder(payload.activityId, payload.answers, payload.signupAnswers)],
  // 我的订单列表：GET /orders?group=all|matching|grouped|finished
  ['GET /orders', (payload) => ordersMock.list(payload.group || 'all')],
  // 订单详情
  ['GET /orders/:id', (payload, params) => ordersMock.findOrderById(params.id)],
  // 取消订单（退改 + 信誉）
  ['POST /orders/:id/cancel', (payload, params) => ordersMock.cancelOrder(params.id)],
  // 活动签到（记录经纬度；超距可传 force=true 强制签到）
  ['POST /orders/:id/checkin', (payload, params) =>
    ordersMock.checkinOrder(params.id, payload.latitude, payload.longitude, !!payload.force)],

  // 订单支付确权（前端调起 wx.requestPayment 成功后调用）
  ['POST /orders/:id/confirm-pay', (payload, params) =>
    ordersMock.confirmOrderPayment(params.id)],

  /* ---------- 同频推荐 ---------- */
  ['GET /recommend', (payload) => ordersMock.recommendations(payload.seed || 0)],

  // 现场动态
  ['GET /scenes', () => scenesMock.getScenes()],

  // 消息列表 / 标记已读 / 未读数
  ['GET /messages', (payload) => ({
    list: messagesMock.list(payload.type),
    unreadCount: messagesMock.unreadCount()
  })],
  ['POST /messages/:id/read', (payload, params) => messagesMock.markRead(params.id)],
  ['POST /messages/read-all', () => messagesMock.markAllRead()],
  ['DELETE /messages/:id', (payload, params) => messagesMock.remove(params.id)],

  // 当前用户信息
  ['GET /user', () => {
    const user = usersMock.me();
    if (!user) {
      const err = new Error('未登录');
      err.code = 401;
      throw err;
    }
    return user;
  }],

  // 微信一键登录（payload.sourceCode 可选，来源追踪）
  ['POST /user/login-wx', (payload) => usersMock.loginByWechat(payload)],
  // 手机号快速验证组件：动态令牌换取手机号（注册/完善资料前调用，无需登录态）
  ['POST /user/wx-phone', (payload) => usersMock.exchangePhoneCode(payload.code)],
  // 手机号密码登录
  ['POST /user/login', (payload) => usersMock.loginByPassword(payload.phone, payload.password)],
  // 注册（性别必填；sourceCode 可选，来源追踪）
  ['POST /user/register', (payload) =>
    usersMock.register(payload.phone, payload.password, payload.nickname, payload.gender, payload.sourceCode)],
  // 编辑资料
  ['PUT /user', (payload) => {
    const next = usersMock.updateProfile(payload);
    // 资料同步到已报名成员列表
    activitiesMock.syncMember(next);
    return next;
  }],
  // 退出登录
  ['POST /user/logout', () => {
    usersMock.logout();
    return { success: true };
  }],
  // 同意新手公约
  ['POST /user/agree-convention', () => usersMock.agreeConvention()],
  // 完成社交心愿（首次登录强制填写）
  ['POST /user/wish', (payload) => usersMock.completeSocialWish(payload)],
  // 学生认证：上传学信网截图后提交
  ['POST /user/student-verify', (payload) => usersMock.submitStudentVerify(payload)],
  // 完成自画像问卷（提交 17 题答案）
  ['POST /user/portrait', (payload) => usersMock.completePortrait(payload && payload.answers)],
  // 开通/续费月卡（Mock 模式下会返回 mock payment 包，再由 confirm-buy 完成开通）
  ['POST /month-card/buy', () => usersMock.buyMonthCard()],
  // 月卡支付确权（前端调起 wx.requestPayment 成功后调用）
  ['POST /month-card/confirm-buy', (payload) => usersMock.confirmBuyMonthCard(payload.orderId)],
  // 兑换会员卡卡密
  ['POST /user/vip-cards/redeem', (payload) => usersMock.redeemVipCard(payload.code)],
  // 获取首页已启用 banner
  ['GET /banners', () => bannersMock.listEnabled()],
  // 普通用户发布活动
  ['POST /my/activities/publish', (payload) => activitiesMock.publishByUser(payload)],

  /* ===================== 管理员后台接口 ===================== */
  // 查看全部注册用户
  ['GET /admin/users', () => ({ list: usersMock.listAllUsers() })],
  // 管理员创建普通用户
  ['POST /admin/users', (payload) => usersMock.adminCreateUser(null, payload)],

  // 查看单个注册用户完整资料
  ['GET /admin/users/:id', (payload, params) => usersMock.adminGetUser(params.id)],

  // 修改任意注册用户资料（保存后同步该用户在所有活动中的成员快照）
  ['PUT /admin/users/:id', (payload, params) => {
    const updated = usersMock.adminUpdateUser(params.id, payload);
    activitiesMock.syncUserById(params.id);
    return updated;
  }],

  // 禁止 / 恢复指定用户报名
  ['POST /admin/users/:id/ban', (payload, params) =>
    usersMock.setBanned(params.id, !!payload.banned)],

  // 设置指定用户信誉分（精确值）
  ['PUT /admin/users/:id/credit', (payload, params) =>
    usersMock.adminSetCredit(params.id, payload.score)],

  // 调整指定用户信誉分（正加负减）
  ['POST /admin/users/:id/credit/adjust', (payload, params) =>
    usersMock.adminAdjustCredit(params.id, payload.delta)],

  // 赠送会员时长 / 取消会员 / 修改到期时间
  ['POST /admin/users/:id/vip', (payload, params) =>
    usersMock.adminSetVip(params.id, payload)],

  /* ---------- 管理员账号管理（仅超级管理员） ---------- */
  // 查看全部管理员账号
  ['GET /admin/accounts', () => usersMock.listAdminAccounts()],
  // 新增管理员账号
  ['POST /admin/accounts', (payload) => usersMock.createAdminAccount(payload)],
  // 修改管理员账号（昵称 / 手机号 / 密码）
  ['PUT /admin/accounts/:id', (payload, params) =>
    usersMock.updateAdminAccount(params.id, payload)],
  // 删除管理员账号
  ['DELETE /admin/accounts/:id', (payload, params) => usersMock.removeAdminAccount(params.id)],

  // 任命注册用户为管理员 / 取消管理员（仅超级管理员）
  ['POST /admin/users/:id/role', (payload, params) =>
    usersMock.adminSetUserRole(params.id, payload.role)],

  // 批量生成会员卡卡密
  ['POST /admin/vip-cards', (payload) => usersMock.adminGenerateVipCards(payload)],

  // 列出所有会员卡卡密
  ['GET /admin/vip-cards', () => ({ list: usersMock.adminListVipCards() })],

  // 来源码管理
  ['GET /admin/source-codes', () => usersMock.listSourceCodesLocal()],
  ['POST /admin/source-codes', (payload) => usersMock.createSourceCodeLocal(payload.label, payload.desc, payload.code)],
  ['PUT /admin/source-codes/:id', (payload, params) => usersMock.updateSourceCodeLocal(params.id, payload)],
  ['DELETE /admin/source-codes/:id', (payload, params) => usersMock.deleteSourceCodeLocal(params.id)],
  ['GET /admin/source-codes/:code/users', (payload, params) => usersMock.listSourceCodeUsersLocal(params.code)],

  // Banner 管理：列表
  ['GET /admin/banners', () => ({ list: bannersMock.adminList() })],
  // Banner 管理：新增 / 修改
  ['POST /admin/banners', (payload) => bannersMock.adminSave(payload)],
  // Banner 管理：删除
  ['DELETE /admin/banners/:id', (payload, params) => bannersMock.adminRemove(params.id)],

  /* ---------------- 页面分享配置（Mock 本地存储） ---------------- */
  ['GET /share-configs', () => shareConfigsMock.listForPublic()],
  ['GET /admin/share-configs', () => shareConfigsMock.adminList()],
  ['POST /admin/share-configs', (payload) => shareConfigsMock.adminSave(null, payload)],

  /* ---------- 管理员：付费管理（Mock） ---------- */
  ['GET /admin/payments', (payload) => ordersMock.adminListPayments(payload)],
  ['POST /admin/orders/:id/refund', (payload, params) =>
    ordersMock.adminRefundOrder(params.id, payload.amount, payload.remark)],

  // 付费配置（价格 + 开关 + 文案）：内存维护一份，进程内共享
  ['GET /admin/price', () => {
    const cfg = global._FUNBOX_PRICE_CONFIG_ || {
      blindPrice: 19, monthCardPrice: 29,
      payMode: 'on',
      priceBarTitle: '经典局/主题局，免费体验',
      priceBarSubtitle: '免费体验仅限一次，次卡19元，月卡29元不限次',
      priceBarCta: '立即开通',
      memberModalTitle: '开通 VIP月卡',
      memberModalContent: '¥29 / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？',
      blindboxTipText: '首次参与免费 · 之后单次 ¥{{blindPrice}} · 月卡 ¥{{monthCardPrice}} 不限次'
    };
    return cfg;
  }],
  ['POST /admin/price', (payload) => {
    const prev = global._FUNBOX_PRICE_CONFIG_ || {
      blindPrice: 19, monthCardPrice: 29,
      payMode: 'on',
      priceBarTitle: '经典局/主题局，免费体验',
      priceBarSubtitle: '免费体验仅限一次，次卡19元，月卡29元不限次',
      priceBarCta: '立即开通',
      memberModalTitle: '开通 VIP月卡',
      memberModalContent: '¥29 / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？',
      blindboxTipText: '首次参与免费 · 之后单次 ¥{{blindPrice}} · 月卡 ¥{{monthCardPrice}} 不限次'
    };
    const patch = {};
    if (payload.blindPrice != null) patch.blindPrice = Number(payload.blindPrice);
    if (payload.monthCardPrice != null) patch.monthCardPrice = Number(payload.monthCardPrice);
    if (payload.payMode != null) patch.payMode = payload.payMode;
    if (payload.priceBarTitle != null) patch.priceBarTitle = String(payload.priceBarTitle);
    if (payload.priceBarSubtitle != null) patch.priceBarSubtitle = String(payload.priceBarSubtitle);
    if (payload.priceBarCta != null) patch.priceBarCta = String(payload.priceBarCta);
    if (payload.memberModalTitle != null) patch.memberModalTitle = String(payload.memberModalTitle);
    if (payload.memberModalContent != null) patch.memberModalContent = String(payload.memberModalContent);
    if (payload.blindboxTipText != null) patch.blindboxTipText = String(payload.blindboxTipText);
    const cfg = Object.assign({}, prev, patch);
    global._FUNBOX_PRICE_CONFIG_ = cfg;
    return cfg;
  }],

  // 公开读：前端拉取付费配置
  ['GET /pay-config', () => {
    const c = global._FUNBOX_PRICE_CONFIG_ || {
      blindPrice: 19, monthCardPrice: 29,
      payMode: 'on',
      priceBarTitle: '经典局/主题局，免费体验',
      priceBarSubtitle: '免费体验仅限一次，次卡19元，月卡29元不限次',
      priceBarCta: '立即开通',
      memberModalTitle: '开通 VIP月卡',
      memberModalContent: '¥29 / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？',
      blindboxTipText: '首次参与免费 · 之后单次 ¥{{blindPrice}} · 月卡 ¥{{monthCardPrice}} 不限次'
    };
    return Object.assign({}, c);
  }],

  // 创建活动
  ['POST /admin/activities', (payload) => activitiesMock.create(payload)],

  // 修改活动
  ['PUT /admin/activities/:id', (payload, params) =>
    activitiesMock.update(params.id, payload)],

  // 设置活动展示报名人数（管理员人为设置）
  ['PUT /admin/activities/:id/display-count', (payload, params) =>
    activitiesMock.setDisplayJoinedCount(params.id, payload.count)],

  // 删除活动
  ['DELETE /admin/activities/:id', (payload, params) =>
    activitiesMock.remove(params.id)],

  // 查看活动已报名成员详情
  ['GET /admin/activities/:id/members', (payload, params) =>
    activitiesMock.listMembers(params.id)],

  // 取消指定用户的活动报名
  ['POST /admin/activities/:id/members/:userId/remove', (payload, params) =>
    activitiesMock.removeMember(params.id, params.userId)],

  // 管理员筛选报名成员：status = selected / rejected / pending
  ['POST /admin/activities/:id/members/:userId/screen', (payload, params) =>
    activitiesMock.setMemberStatus(params.id, params.userId, payload.status)],

  // 随遇盲盒局：管理员创建小队并分配成员（匹配成功）
  ['POST /admin/activities/:id/teams', (payload, params) =>
    activitiesMock.createTeam(
      params.id, payload.memberIds, payload.name,
      payload.address, payload.code, payload.latitude, payload.longitude)],

  // 随遇盲盒局：管理员解散小队
  ['DELETE /admin/activities/:id/teams/:teamId', (payload, params) =>
    activitiesMock.disbandTeam(params.id, params.teamId)],

  // 随遇盲盒局：管理员向小队添加成员
  ['POST /admin/activities/:id/teams/:teamId/members', (payload, params) =>
    activitiesMock.addTeamMember(params.id, params.teamId, payload.userId)],

  // 随遇盲盒局：管理员将成员移出小队
  ['DELETE /admin/activities/:id/teams/:teamId/members/:userId', (payload, params) =>
    activitiesMock.removeTeamMember(params.id, params.teamId, params.userId)],

  // 随遇盲盒局：管理员更新小队信息（名称 / 地址 / 暗号 / 经纬度）
  ['PUT /admin/activities/:id/teams/:teamId', (payload, params) =>
    activitiesMock.updateTeam(params.id, params.teamId, {
      name: payload.name,
      address: payload.address,
      code: payload.code,
      latitude: payload.latitude,
      longitude: payload.longitude,
      groupQr: payload.groupQr
    })],

  // 随遇盲盒局：管理员标记成员匹配失败（单次付费自动退款）
  ['POST /admin/activities/:id/members/:userId/fail', (payload, params) =>
    activitiesMock.failMember(params.id, params.userId)],

  // 随遇盲盒局：管理员重置成员为待匹配
  ['POST /admin/activities/:id/members/:userId/reset', (payload, params) =>
    activitiesMock.resetMember(params.id, params.userId)],

  // 管理员手动修改用户签到状态（手动签到 / 取消签到）
  ['POST /admin/activities/:id/members/:userId/checkin', (payload, params) =>
    ordersMock.adminMemberCheckin(params.id, params.userId, 'checkin')],
  ['POST /admin/activities/:id/members/:userId/uncheckin', (payload, params) =>
    ordersMock.adminMemberCheckin(params.id, params.userId, 'uncheckin')],

  // 精确 userIds 群发（支持 admin-message 三种目标：user / team / activity）
  ['POST /admin/messages', (payload) => {
    const ids = Array.isArray(payload.userIds) ? payload.userIds : [];
    if (ids.length === 0) {
      return { sentCount: 0, skippedCount: 0, failedCount: 0, total: 0 };
    }
    return messagesMock.adminSend({
      userIds: ids,
      title: payload.title,
      desc: payload.desc,
      type: payload.type,
      images: payload.images
    });
  }],

  // 孤儿用户引用排查 / 清理（Mock 模式下无真实孤儿，返回空清单）
  ['GET /admin/orphan-users', () => ({
    summary: { existingUsers: 0, uniqueRefs: 0, orphanRefs: 0 },
    orphanIds: [],
    refs: { activitiesMembers: 0, ordersUserId: 0, messagesUserId: 0 }
  })],
  ['POST /admin/orphan-users/cleanup', (payload) => ({
    cleaned: 0,
    orphanIds: [],
    note: 'Mock 模式下无真实孤儿数据。云端部署后可在云开发控制台查询真实孤儿引用。'
  })],

  // 管理员给指定用户发送站内消息
  ['POST /admin/users/:id/message', (payload, params) => {
    // 校验目标用户存在（内部会做管理员鉴权）
    usersMock.adminGetUser(params.id);
    return messagesMock.adminSend({
      userIds: [params.id],
      title: payload.title,
      desc: payload.desc,
      type: payload.type,
      images: payload.images
    });
  }],

  // 管理员给某活动的全部报名用户群发站内消息（含待筛选/已入选/未入选）
  ['POST /admin/activities/:id/message', (payload, params) => {
    // listMembers 内部做管理员鉴权，同时返回该活动全部报名成员
    const detail = activitiesMock.listMembers(params.id);
    const userIds = detail.members.map((member) => member.id);
    const result = messagesMock.adminSend({
      userIds: userIds,
      title: payload.title,
      desc: payload.desc,
      type: payload.type,
      images: payload.images
    });
    result.activityTitle = detail.activity.title;
    return result;
  }],

  // 学生认证审核：查看申请列表（status=pending 默认 / approved / rejected / all）
  ['GET /admin/student-certs', (payload) =>
    ({ list: usersMock.adminListStudentCerts(payload.status) })],

  // 操作日志查询（仅受保护特殊账号 13941348898，其他超管无权查看）
  ['GET /admin/audit-logs', (payload) =>
    auditMock.listLogs(usersMock.me(), payload)],

  // 学生认证审核：通过 / 拒绝（拒绝需填 reason）
  ['POST /admin/student-certs/:id/review', (payload, params) =>
    usersMock.adminReviewStudentCert(params.id, payload.approve, payload.reason)],

  // 管理员随时修改学生认证状态：激活/直接通过（approved）或取消认证（''）
  ['POST /admin/student-certs/:id/status', (payload, params) =>
    usersMock.adminSetStudentCertStatus(params.id, payload.status)]
];

/**
 * 简单的路径模式匹配：/activities/:id
 */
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
    if (matched) return { handler, params, template };
  }
  return null;
}

/**
 * 采集当前设备信息（用于操作日志：设备类型/机型/系统/微信版本），全局缓存一次
 */
let cachedClientInfo = null;
function getClientInfo() {
  if (cachedClientInfo) return cachedClientInfo;
  let info = {};
  try {
    info = wx.getSystemInfoSync() || {};
  } catch (e) {
    info = {};
  }
  cachedClientInfo = {
    platform: info.platform || '',  // ios / android / devtools
    model: info.model || '',
    brand: info.brand || '',
    system: info.system || '',
    version: info.version || '',
    SDKVersion: info.SDKVersion || ''
  };
  return cachedClientInfo;
}

/**
 * 解析 url 中的 query string
 */
function parseQuery(url) {
  const query = {};
  const qIndex = url.indexOf('?');
  if (qIndex === -1) return { pathname: url, query };
  const pairs = url.slice(qIndex + 1).split('&');
  pairs.forEach((pair) => {
    if (!pair) return;
    const idx = pair.indexOf('=');
    const key = idx === -1 ? pair : pair.slice(0, idx);
    const value = idx === -1 ? '' : decodeURIComponent(pair.slice(idx + 1));
    query[key] = value;
  });
  return { pathname: url.slice(0, qIndex), query };
}

/**
 * 核心请求方法
 * @param {Object} options { url, method, data, header }
 * @returns {Promise<any>} resolve 业务数据，reject Error（含 message/code）
 */
/**
 * 云模式下把登录/资料变更同步到本地登录态缓存，
 * 让 auth.getCurrentUser() 等同步读取在云模式下同样可用
 */
function syncLocalSession(method, url, data) {
  const isLogin = method === 'POST' &&
    (url.indexOf('/user/login') === 0 || url.indexOf('/user/register') === 0);
  const isProfileUpdate = method === 'PUT' && url.indexOf('/user') === 0;
  const isFetchUser = method === 'GET' && (url === '/user' || url.indexOf('/user?') === 0);
  const isLogout = method === 'POST' && url.indexOf('/user/logout') === 0;
  // 权益变更接口：返回的是局部字段，需合并到本地用户快照
  const isAgreeConvention = method === 'POST' && url.indexOf('/user/agree-convention') === 0;
  const isCompletePortrait = method === 'POST' && url.indexOf('/user/portrait') === 0;
  const isCompleteWish = method === 'POST' && url.indexOf('/user/wish') === 0;
  const isStudentVerify = method === 'POST' && url.indexOf('/user/student-verify') === 0;
  const isBuyMonthCard = method === 'POST' && url.indexOf('/month-card/buy') === 0;
  const isConfirmBuyMonthCard = method === 'POST' && url.indexOf('/month-card/confirm-buy') === 0;
  const isConfirmOrderPay = method === 'POST' && url.indexOf('/orders/') === 0 && url.indexOf('/confirm-pay') > -1;
  const isRedeemVipCard = method === 'POST' && url.indexOf('/user/vip-cards/redeem') === 0;

  if (isLogout) {
    wx.removeStorageSync(CURRENT_USER_KEY);
  } else if (isLogin || isProfileUpdate || isFetchUser) {
    if (data && data.id) {
      wx.setStorageSync(CURRENT_USER_KEY, data);
    }
  } else if (isAgreeConvention || isCompletePortrait || isCompleteWish ||
             isConfirmBuyMonthCard || isConfirmOrderPay || isBuyMonthCard ||
             isRedeemVipCard || isStudentVerify) {
    // 合并局部字段到本地用户快照，避免跳转后因字段未同步而被重复拦截
    const current = wx.getStorageSync(CURRENT_USER_KEY);
    if (current && data) {
      const merged = Object.assign({}, current, data);
      wx.setStorageSync(CURRENT_USER_KEY, merged);
    }
  }
}

/* ---------- 微信云开发模式 ---------- */
function callCloud(method, url, data) {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name: 'api',
      data: { method: method, url: url, data: data },
      success(res) {
        const body = (res && res.result) || {};
        if (body.code === 0) {
          syncLocalSession(method, url, body.data);
          resolve(body.data);
        } else {
          const err = new Error(body.message || '请求失败，请稍后重试');
          err.code = body.code;
          reject(err);
        }
      },
      fail(err) {
        const raw = (err && (err.errMsg || err.message)) || '';
        let message = '云服务异常，请检查网络后重试';
        if (raw.indexOf('-501000') > -1 || raw.indexOf('env') > -1 && raw.indexOf('invalid') > -1) {
          message = '云环境 ID 配置错误，请检查 cloud-config.js 的 ENV_ID';
        } else if (raw.indexOf('-404011') > -1 || raw.indexOf('FunctionName') > -1 || raw.indexOf('not found') > -1) {
          message = '云函数 api 未部署，请先在开发者工具中上传并部署';
        } else if (raw.indexOf('-501001') > -1) {
          message = '云环境不存在或未初始化，请确认已开通云开发';
        } else if (raw.indexOf('-502005') > -1) {
          message = '云数据库集合不存在，请重新部署最新版 api 云函数或在云控制台手动建集合';
        } else if (raw.indexOf('-502001') > -1 || raw.indexOf('502001') > -1) {
          message = '云数据库请求失败，请重新部署最新版 api 云函数后重试';
        } else if (raw.indexOf('501007') > -1) {
          message = '云函数执行异常，请稍后重试（如持续出现请重新部署 api 云函数）';
        } else if (raw) {
          message = raw;
        }
        const error = new Error(message);
        error.raw = raw;
        reject(error);
      }
    });
  });
}

function request(options) {
  const url = options.url || '';
  const method = (options.method || 'GET').toUpperCase();
  // 设备信息随每个请求上送（服务端提取后剥离，不进入业务载荷），用于操作日志
  const data = Object.assign({}, options.data || {}, { _client: getClientInfo() });

  /* ---------- 微信云开发模式 ---------- */
  if (USE_CLOUD) {
    return callCloud(method, url, data);
  }

  /* ---------- 自建后端 HTTP 模式（预留） ---------- */
  if (!USE_MOCK) {
    const parsed = parseQuery(url);
    return new Promise((resolve, reject) => {
      wx.request({
        url: BASE_URL + parsed.pathname,
        method: method,
        data: method === 'GET' ? Object.assign({}, parsed.query, data) : data,
        header: Object.assign({ 'content-type': 'application/json' }, options.header),
        success(res) {
          const body = res.data || {};
          if (res.statusCode >= 200 && res.statusCode < 300 && body.code === 0) {
            resolve(body.data);
          } else {
            reject(new Error(body.message || '请求失败，请稍后重试'));
          }
        },
        fail() {
          // 统一网络异常提示
          reject(new Error('网络异常，请检查网络后重试'));
        }
      });
    });
  }

  /* ---------- Mock 模式 ---------- */
  const parsed = parseQuery(url);
  const payload = method === 'GET'
    ? Object.assign({}, parsed.query, data)
    : data;
  // 提取并剥离设备信息（仅用于操作日志，不进入业务函数）
  const clientInfo = auditMock.sanitizeClient(payload._client);
  delete payload._client;
  const route = matchRoute(method, parsed.pathname);

  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (!route) {
        reject(new Error('接口不存在：' + method + ' ' + url));
        return;
      }
      try {
        // 操作者快照必须在业务执行前获取：PUT /user 的字段变更要与旧值比对
        const actorBefore = usersMock.me();
        const result = route.handler(payload, route.params);
        // 业务成功后写操作日志（登录类接口以返回账号作为操作者，见 audit 内 AUTH_TEMPLATES）
        auditMock.recordFromRoute({
          method: method,
          template: route.template,
          payload: payload,
          params: route.params,
          result: result,
          actor: actorBefore,
          client: clientInfo
        });
        resolve(result);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(err.message || '服务异常'));
      }
    }, MOCK_DELAY);
  });
}

// 语义化快捷方法
request.get = (url, data, header) => request({ url, method: 'GET', data, header });
request.post = (url, data, header) => request({ url, method: 'POST', data, header });
request.put = (url, data, header) => request({ url, method: 'PUT', data, header });
request.del = (url, data, header) => request({ url, method: 'DELETE', data, header });

// 暴露当前数据模式，供 app.js 等做差异化处理
request.USE_CLOUD = USE_CLOUD;

module.exports = request;
