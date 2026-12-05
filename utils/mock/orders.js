// utils/mock/orders.js —— 订单 / 盲盒匹配 Mock"服务端"
// 职责：
// 1. 随遇盲盒局：盲盒池、首单免费/¥19 单次/月卡权益校验、即时成团
// 2. 活动订单：问卷联动、VIP 月卡校验、支付金额、拼团中/已成团
// 3. 分阶段解锁：成团且开场前 2 小时解锁地点、行程、集结指引
// 4. 退改与信誉：拼团中可全退；临近开场取消扣信誉分；未成团自动退款
// 5. 智能推荐：基于标签匹配同频搭子与活动

const usersMock = require('./users');
const activitiesMock = require('./activities');
const messagesMock = require('./messages');
const format = require('../format');

const DB_KEY = 'fb_orders_v1';

/* ---------- 业务常量 ---------- */
const BLIND_PRICE = 19;        // 随遇盲盒局单次价
const MONTH_CARD_PRICE = 29;   // 月卡价
const BLIND_MIN = 4;           // 盲盒最小成团
const BLIND_MAX = 6;           // 盲盒最大成团
const HOUR_MS = 3600 * 1000;
const UNLOCK_LEAD_MS = 24 * HOUR_MS;   // 开场前 24 小时解锁（2026.11 从 2h 调整到 24h）
const FINISH_AFTER_MS = 3 * HOUR_MS;  // 开场 3 小时后视为已结束
const CHECKIN_EARLY_MS = 1 * HOUR_MS;   // 开场前 1 小时开放签到
const CHECKIN_LATE_MS = 30 * 60000;     // 开场后 30 分钟签到截止
const CREDIT_LIMIT = 60;              // 信誉分低于 60 限制报名

/* ---------- 盲盒等待池虚拟饭友（当前已有 3 人等待） ---------- */
const BLIND_WAITING = [
  { id: 'b_01', nickname: '考拉仔', avatar: '🐨', tags: ['日料', '安静'] },
  { id: 'b_02', nickname: '柠檬', avatar: '🐱', tags: ['奶茶', '探店'] },
  { id: 'b_03', nickname: '阿柴', avatar: '🐶', tags: ['烧烤', '桌游'] }
];

// 盲盒局解锁后的"惊喜地点"（解锁前保密）
const BLIND_LOCATION = '海珠区 · 惊喜小馆（江南西青凤大街 12 号）';
const BLIND_GUIDE = '接头暗号：「今天你带饭盒了吗？」，寻找举黄色饭盒标识的局长～';

// 盲盒默认话题卡
const DEFAULT_BLIND_TOPICS = [
  '如果用一道菜形容你自己，你是什么菜？',
  '最近最想安利的一家小店是哪家？',
  '先猜一猜：同桌的 TA 是 E 人还是 I 人？',
  '这学期在学校最期待完成的一件小事？'
];

// 盲盒行程
const BLIND_SCHEDULE = [
  '开场前 10 分钟 · 到店凭暗号找到饭盒小队',
  '准点开饭 · 30 秒盲盒自我介绍一轮',
  '用餐中 · 话题卡引导，轻松不尴尬',
  '饭后自由 · 自愿转场，平安返校'
];

// 普通活动行程
const ACTIVITY_SCHEDULE = [
  '开场前 10 分钟 · 认准黄色饭盒标识签到',
  '全员到齐 · 一句话自我介绍 + 话题卡引导',
  '活动进行 · 跟随局长节奏，轻松参与',
  '结束后 · 自愿转场，群里互道平安'
];

/* ---------- 错误工具 ---------- */
function bizError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/* ---------- 本地"数据库" ---------- */
let db = null;

function loadDb() {
  if (db) return db;
  const cached = wx.getStorageSync(DB_KEY);
  if (cached && cached.length) {
    db = cached;
  } else {
    db = buildSeedOrders();
    wx.setStorageSync(DB_KEY, db);
  }
  return db;
}

function persist() {
  wx.setStorageSync(DB_KEY, db);
}

/**
 * 盲盒晚餐场次时间：今天 19:00，已过则顺延至明天 19:00
 */
function blindSessionStart() {
  const d = new Date();
  d.setHours(19, 0, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function userSnapshot(user) {
  return {
    id: user.id,
    nickname: user.nickname,
    avatar: usersMock.normalizeAvatar(user.avatar, '🐹'),
    gender: user.gender || '',
    tags: user.tags || [],
    status: 'selected'
  };
}

/* ---------- 种子订单（演示账号 u_1001 阿橘） ---------- */
function buildSeedOrders() {
  const now = Date.now();
  const orders = [];

  // 仅当 a_c_07 中预置了 u_1001 的报名时才建立对应订单（与活动种子联动）
  let a07 = null;
  try {
    a07 = activitiesMock.findById('a_c_07');
  } catch (e) {
    a07 = null;
  }
  const hasA07Signup = a07 && a07.members.some((m) => m.id === 'u_1001');

  /* 订单 1：随遇盲盒局 · 已成团且已解锁（开场约 80 分钟后，落在 2 小时解锁窗口内） */
  // 开场时间：约 80 分钟后，向上取整到 5 分钟，保证时间整洁
  const unlockStart = Math.ceil((now + 80 * 60000) / (5 * 60000)) * (5 * 60000);
  orders.push({
    id: 'o_demo_01',
    orderNo: 'FB20260920001',
    userId: 'u_1001',
    kind: 'blind',
    activityId: '',
    title: '随遇盲盒局 · 惊喜用餐夜',
    cover: '🎁',
    category: '盲盒',
    startTime: unlockStart,
    amount: 0,
    priceType: 'free',
    status: 'grouped',
    answers: [],
    members: BLIND_WAITING.map((m) => Object.assign({}, m, { status: 'selected' }))
      .concat([{ id: 'u_1001', nickname: '阿橘', avatar: '🍊', tags: ['美食', '火锅', '探店'], status: 'selected' }]),
    createdAt: now - 2 * 24 * HOUR_MS,
    groupedAt: now - 2 * 24 * HOUR_MS + 30 * HOUR_MS
  });

  /* 订单 2：普通活动 · 拼团中（2/3，下班一起嗦碗粉） */
  if (hasA07Signup) {
    orders.push({
      id: 'o_demo_02',
      orderNo: 'FB20260927002',
      userId: 'u_1001',
      kind: 'activity',
      activityId: 'a_c_07',
      title: a07.title,
      cover: a07.cover,
      category: a07.category,
      startTime: a07.startTime,
      amount: a07.fee.amount,
      priceType: 'normal',
      status: 'matching',
      answers: [],
      members: a07.members
        .filter((m) => m.status !== 'rejected')
        .map((m) => Object.assign(userSnapshot(m), { status: m.status || 'pending' })),
      createdAt: now - 2 * HOUR_MS
    });
  }

  /* 订单 3：随遇盲盒局 · 已结束（历史记录演示） */
  orders.push({
    id: 'o_demo_03',
    orderNo: 'FB20260919003',
    userId: 'u_1001',
    kind: 'blind',
    activityId: '',
    title: '随遇盲盒局 · 周末用餐场',
    cover: '🎁',
    category: '盲盒',
    startTime: now - 2 * 24 * HOUR_MS,
    amount: BLIND_PRICE,
    priceType: 'single',
    status: 'finished',
    answers: [],
    members: [
      { id: 'b_04', nickname: '鲸鱼', avatar: '🐳', tags: ['运动'], status: 'selected' },
      { id: 'b_05', nickname: '白白', avatar: '🐰', tags: ['甜品'], status: 'selected' },
      { id: 'b_06', nickname: '猪猪包', avatar: '🐷', tags: ['美食'], status: 'selected' },
      { id: 'u_1001', nickname: '阿橘', avatar: '🍊', tags: ['美食'], status: 'selected' }
    ],
    createdAt: now - 3 * 24 * HOUR_MS,
    groupedAt: now - 3 * 24 * HOUR_MS + HOUR_MS
  });

  return orders;
}

/* ---------- 通用前置校验 ---------- */
function precheck() {
  const user = usersMock.me();
  if (!user) {
    throw bizError(401, '请先登录');
  }
  if (usersMock.isBanned(user.id)) {
    throw bizError(1004, '你已被禁止报名活动，如有疑问请联系管理员');
  }
  if (!usersMock.isProfileComplete(user)) {
    throw bizError(1005, '请先完善手机号与性别后再报名');
  }
  // 新手公约强确认（业务规则 2）
  if (!user.conventionAgreedAt) {
    throw bizError(1601, '报名前请先阅读并同意《组局新手公约》');
  }
  // 自画像问卷改为自愿填写：仅报名同频限定局（theme）时强制校验（见 createActivityOrder）
  // 信誉门槛（业务规则 4）
  const score = typeof user.creditScore === 'number' ? user.creditScore : 100;
  if (score < CREDIT_LIMIT) {
    throw bizError(1606, '信誉分过低（' + score + ' 分），暂无法报名，请守信履约恢复信誉');
  }
  return user;
}

/* ===================== 随遇盲盒局 ===================== */

/**
 * 盲盒池状态：等待人数 + 场次时间 + 我是否已在局中
 */
function blindPool() {
  const me = usersMock.me();
  let joined = false;
  if (me) {
    joined = loadDb().some((o) =>
      o.userId === me.id && o.kind === 'blind' &&
      ['matching', 'grouped', 'ongoing'].indexOf(o.status) > -1);
  }
  return {
    startTime: blindSessionStart(),
    timeText: format.formatDateTime(blindSessionStart()),
    waitingCount: BLIND_WAITING.length,
    waiting: BLIND_WAITING,
    min: BLIND_MIN,
    max: BLIND_MAX,
    joined: joined
  };
}

/**
 * 报名随遇盲盒局
 * 价格规则：首次免费 → 月卡免费 → ¥19 单次
 * 成团规则：池内已有 3 人，加入后 4 人达到最小成团数，立即成团
 */
function createBlindOrder() {
  const user = precheck();

  const duplicated = loadDb().find((o) =>
    o.userId === user.id && o.kind === 'blind' &&
    ['matching', 'grouped', 'ongoing'].indexOf(o.status) > -1);
  if (duplicated) {
    const err = bizError(1602, '你已有进行中的盲盒局，请先查看订单');
    err.orderId = duplicated.id;
    throw err;
  }

  // 价格权益校验（业务规则 1）
  const payMode = global._FUNBOX_PRICE_CONFIG_?.payMode || 'on';
  const payEnabled = payMode === 'on';
  let priceType;
  let payStatus;
  let amount;
  if (!user.freeUsed) {
    priceType = 'free';
    payStatus = 'free';
    amount = 0;
  } else if (usersMock.hasMonthCard(user)) {
    priceType = 'monthcard';
    payStatus = 'free';
    amount = 0;
  } else if (!payEnabled) {
    // payMode !== 'on'：关闭付费，一律视为免费（不消耗 freeUsed）
    priceType = 'free';
    payStatus = 'free';
    amount = 0;
  } else {
    priceType = 'single';
    payStatus = 'unpaid';
    amount = BLIND_PRICE;
  }

  // 消耗免费权益
  if (priceType === 'free') {
    usersMock.markFreeUsed(user.id);
  }

  const start = blindSessionStart();
  // 3 位等待饭友 + 当前用户 = 4 人，立即成团
  const members = BLIND_WAITING.map((m) => Object.assign({}, m, { status: 'selected' }))
    .concat([Object.assign(userSnapshot(user), { status: 'selected' })]);

  const order = {
    id: 'o_' + Date.now(),
    orderNo: 'FB' + Date.now() + String(Math.floor(Math.random() * 90) + 10),
    userId: user.id,
    kind: 'blind',
    activityId: '',
    title: '随遇盲盒局 · ' + (start === blindSessionStart() ? '惊喜用餐夜' : '用餐局'),
    cover: '🎁',
    category: '盲盒',
    startTime: start,
    amount: amount,
    priceType: priceType,
    payStatus: payStatus,
    payAt: 0,
    payTransactionId: '',
    status: 'grouped',
    answers: [],
    members: members,
    createdAt: Date.now(),
    groupedAt: Date.now()
  };

  loadDb().push(order);
  persist();

  // 组队成功通知（开场前 2 小时再解锁详情）
  // 单次付费等确认支付后再推送，避免未支付用户收到"组队成功"
  if (payStatus !== 'unpaid') {
    messagesMock.pushMessage({
      userId: user.id,
      type: 'activity',
      title: '🎉 盲盒组队成功！',
      desc: '你的随遇盲盒局已组队成功，开场前 24 小时将解锁具体地点与话题卡，记得准时赴约～'
    });
  }

  const decorated = decorate(order);
  // 单次付费订单返回 mock payment 包
  if (payStatus === 'unpaid') {
    decorated.payment = {
      timeStamp: String(Math.floor(Date.now() / 1000)),
      nonceStr: 'mock_' + Math.random().toString(36).slice(2, 10),
      package: 'prepay_id=mock_prepay_id_' + Date.now(),
      signType: 'RSA',
      paySign: 'MOCK_PAY_SIGN'
    };
  }
  return decorated;
}

/* ===================== 活动订单（同频限定局 / 普通局） ===================== */

/**
 * 校验并归一化问卷答案
 * @param {Array} questions 活动问卷定义
 * @param {Object} answerMap { questionId: answer }
 */
function normalizeAnswers(questions, answerMap) {
  answerMap = answerMap || {};
  const records = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const answer = String(answerMap[q.id] || '').trim();
    if (!answer) {
      throw bizError(1604, '请完成全部专项问卷后再报名');
    }
    records.push({ questionId: q.id, question: q.label, answer: answer });
  }
  return records;
}

/**
 * 创建活动订单
 * @param {String} activityId 活动 ID
 * @param {Object} answerMap 问卷答案
 */
function createActivityOrder(activityId, answerMap, signupAnswers) {
  const user = precheck();
  const activity = activitiesMock.findById(activityId);

  // 自画像问卷门禁：仅报名同频限定局（theme）时强制完成，随遇盲盒局自愿填写
  if (activity.type === 'theme' && !user.portraitDone) {
    throw bizError(1607, '报名同频限定局前请先完成「自画像问卷」');
  }

  // 重复报名
  if (activity.members.some((m) => m.id === user.id)) {
    throw bizError(1605, '你已报名该活动，可在订单列表查看');
  }
  if (activity.status === 'full') {
    throw bizError(1002, '名额已满');
  }
  if (activity.status === 'closed') {
    throw bizError(1003, '活动已截止报名');
  }
  // 防御性兜底：即使 findById 漏刷了时间，直接比 startTime 也能挡住已开场活动
  if (activity.startTime && Date.now() >= activity.startTime) {
    throw bizError(1003, '活动已截止报名');
  }
  // 专项问卷联动（业务规则 5）主题盲盒局（vip=true）：月卡门禁
  // payMode !== 'on'（关闭付费）时跳过，所有用户都能免费报名
  const payMode = global._FUNBOX_PRICE_CONFIG_?.payMode || 'on';
  if (payMode === 'on' && activity.vip && !usersMock.hasMonthCard(user) && user.freeUsed) {
    throw bizError(1603, '主题盲盒局为月卡专属，开通 ¥' + MONTH_CARD_PRICE + ' 月卡即可报名');
  }
  // 学生专属活动：仅已认证或已提交待审核用户允许报名
  if (activity.studentOnly) {
    const status = user.studentCertStatus || '';
    if (status !== 'approved' && status !== 'pending') {
      throw bizError(1608, '该活动为「学生专属」，请先在「我的 → 学生认证」上传学信网截图，提交后即可继续报名');
    }
  }
  // 专项问卷联动（业务规则 5）
  let answerRecords = [];
  if (activity.questions && activity.questions.length) {
    answerRecords = normalizeAnswers(activity.questions, answerMap);
  }

  // 写入活动报名记录（初始待筛选，管理员可在后台筛选）
  const updated = activitiesMock.signup(activityId, signupAnswers);

  // 金额：AA/免费现场结算（订单金额 0）；固定价支付
  let amount = 0;
  if (updated.fee.type === 'fixed') amount = updated.fee.amount;

  // 首次免费权益扩展：经典盲盒局 + 主题盲盒局（vip=true）共享一次免费机会
  const isEligibleForFirstFree = updated.type === 'classic' || !!updated.vip;
  const payMode2 = global._FUNBOX_PRICE_CONFIG_?.payMode || 'on';
  const payEnabled = payMode2 === 'on';
  let priceType = 'normal';
  let payStatus = 'free';
  if (isEligibleForFirstFree && !user.freeUsed) {
    priceType = 'free';
    payStatus = 'free';
    amount = 0;
    usersMock.markFreeUsed(user.id);
  } else if (isEligibleForFirstFree && usersMock.hasMonthCard(user)) {
    priceType = 'monthcard';
    payStatus = 'free';
    amount = 0;
  } else if (isEligibleForFirstFree && !payEnabled) {
    // payMode !== 'on'：关闭付费，一律视为免费（不强制消耗 freeUsed）
    priceType = 'free';
    payStatus = 'free';
    amount = 0;
  } else if (isEligibleForFirstFree && updated.fee.type === 'fixed') {
    priceType = 'single';
    payStatus = 'unpaid';
    amount = updated.fee.amount || 19;
  } else if (updated.fee.type === 'fixed') {
    priceType = 'normal';
    payStatus = 'paid';
  } else {
    payStatus = 'free';
  }

  // 报名当下本人为 pending（待筛选），组队成功只能由管理员筛选/组队操作触发，
  // 新订单固定 matching，不按人数判定 grouped、不发组队成功消息。
  const order = {
    id: 'o_' + Date.now(),
    orderNo: 'FB' + Date.now() + String(Math.floor(Math.random() * 90) + 10),
    userId: user.id,
    kind: 'activity',
    activityId: activityId,
    activityType: updated.type || 'classic',
    // 主题盲盒局（月卡专属）快照：与经典盲盒局同为组队制（管理员匹配小队）
    vip: !!updated.vip,
    title: updated.title,
    cover: updated.cover,
    category: updated.category,
    startTime: updated.startTime,
    amount: amount,
    priceType: priceType,
    payStatus: payStatus,
    payAt: 0,
    payTransactionId: '',
    status: 'matching',
    answers: answerRecords,
    signupAnswers: signupAnswers || null,
    members: updated.members
      .filter((m) => m.status !== 'rejected')
      .map((m) => Object.assign(userSnapshot(m), {
        status: m.status || 'pending',
        signupAnswers: m.signupAnswers || null
      })),
    createdAt: Date.now(),
    groupedAt: 0
  };

  loadDb().push(order);
  persist();

  // 同频限定局（vip）与盲盒局同为组队匹配制，统一通知文案
  // 单次付费等确认支付后再推送，避免未支付用户收到"报名成功"
  if (payStatus !== 'unpaid') {
    messagesMock.pushMessage({
      userId: user.id,
      type: 'activity',
      title: '报名成功，组队中',
      desc: '「' + updated.title + '」报名成功！组队结果将第一时间通知你，开场前 24 小时解锁地点详情与话题卡～'
    });
  }

  const decorated = decorate(order);
  // 单次付费订单返回 mock payment 包
  if (payStatus === 'unpaid') {
    decorated.payment = {
      timeStamp: String(Math.floor(Date.now() / 1000)),
      nonceStr: 'mock_' + Math.random().toString(36).slice(2, 10),
      package: 'prepay_id=mock_prepay_id_' + Date.now(),
      signType: 'RSA',
      paySign: 'MOCK_PAY_SIGN'
    };
  }
  return decorated;
}

/* ===================== 状态同步 / 解锁 ===================== */

/**
 * 根据时间与活动实时数据同步订单状态
 * - 活动订单：人数变化影响 拼团中/已成团；开场时仍未成团结算为失败并退款
 * - 全部订单：开场后进行中；开场 3 小时后已结束
 */
function syncStatus(order) {
  const now = Date.now();
  const start = order.startTime;
  if (order.status === 'cancelled' || order.status === 'failed') return;

  if (order.kind === 'activity') {
    let activity = null;
    try {
      activity = activitiesMock.findById(order.activityId);
    } catch (e) {
      activity = null;
    }
    if (activity) {
      const members = activity.members || [];
      const activeMembers = members.filter((m) => m.status !== 'rejected' && m.status !== 'failed');
      order.currentCount = activeMembers.length;
      order.minCount = activity.minCount;
      order.maxCount = activity.maxCount;
      order.members = members
        .filter((m) => m.status !== 'rejected')
        .map((m) => Object.assign(userSnapshot(m), {
          status: m.status || 'pending',
          teamId: m.teamId || ''
        }));

      // 订单状态跟随本人的报名状态（classic / theme 统一口径）：
      // selected/matched → 组队成功；rejected/failed → 组队失败；pending 且未开场 → 组队中。
      if (now < start) {
        const myMember = members.find((m) => m.id === order.userId);
        const myStatus = myMember ? (myMember.status || 'pending') : 'pending';
        if (myStatus === 'selected' || myStatus === 'matched') {
          order.status = 'grouped';
          order.groupedAt = order.groupedAt || now;
        } else if (myStatus === 'rejected' || myStatus === 'failed') {
          order.status = 'failed';
          order.failedAt = order.failedAt || now;
        } else {
          order.status = 'matching';
        }
      }
    }
  }

  // 时间轴结算
  if (order.status === 'cancelled' || order.status === 'failed') return;
  if (now >= start) {
    if (order.kind === 'activity' && order.status === 'matching') {
      // 异常边界：报名截止（开场）仍未成团结算失败，原路退款
      markFailed(order);
    } else if (now > start + FINISH_AFTER_MS) {
      order.status = 'finished';
    } else {
      order.status = 'ongoing';
    }
  }
}

/**
 * 组队失败：原路退款 + 通知
 */
function markFailed(order) {
  order.status = 'failed';
  order.refundAmount = order.amount;
  order.refunded = true;
  order.failedAt = Date.now();
  // 开场仍未入选：同步活动成员的个人状态为失败，避免成员仍停留在"组队中"
  let linkedAct = null;
  if (order.kind === 'activity' && order.activityId) {
    try {
      linkedAct = activitiesMock.findById(order.activityId);
      if (linkedAct) {
        activitiesMock.settleMemberFailed(order.activityId, order.userId);
      }
    } catch (e) {}
  }
  // 失败消息提醒：组队制活动（盲盒局 / 同频限定局）口径统一为"组队失败"
  messagesMock.pushMessage({
    userId: order.userId,
    type: 'activity',
    title: '组队失败通知',
    desc: '「' + order.title + '」报名截止时未达到组队人数，报名费 ¥' + order.amount +
      ' 已原路退还，期待下一场与你相遇～'
  });
}

/**
 * 昵称掩码：仅显示首位字符，其余字符以星号代替
 * 如「桃桃」→「桃*」，「Lemon」→「L****」
 */
function maskNickname(name) {
  const text = String(name || '');
  if (!text) return '*';
  let stars = '';
  for (let i = 1; i < text.length; i += 1) {
    stars += '*';
  }
  return text.charAt(0) + stars;
}

/**
 * 订单展示字段装饰（状态文案、解锁信息、话题卡、价格文案等）
 */
function decorate(order) {
  const now = Date.now();
  const start = order.startTime;

  const STATUS_TEXT = {
    matching: '组队中',
    grouped: '组队成功',
    ongoing: '进行中',
    finished: '已结束',
    failed: '组队失败',
    cancelled: '已取消'
  };

  const PRICE_TYPE_TEXT = {
    free: '首次免费',
    single: '单次付费 ¥' + BLIND_PRICE,
    monthcard: '月卡权益',
    normal: order.amount > 0 ? '已支付 ¥' + order.amount : '费用现场结算'
  };

  // 解锁计算：成团（含进行中/已结束）且进入开场前 2 小时窗口（业务规则 3）
  const groupedLike = ['grouped', 'ongoing', 'finished'].indexOf(order.status) > -1;
  const unlockAt = start - UNLOCK_LEAD_MS;
  const timeUnlocked = groupedLike && now >= unlockAt;

  // 随遇盲盒局（classic 活动）：仅入选成员可见地点
  let myStatus = '';
  let isSelected = true;
  let myTeamName = '';
  let myTeamMembers = [];
  // 关联活动（组队制判断 / vip / 地点 / 话题卡 / 虚拟人数统一复用）
  let linkedActivity = null;
  if (order.kind === 'activity' && order.activityId) {
    try {
      linkedActivity = activitiesMock.findById(order.activityId);
    } catch (e) {
      linkedActivity = null;
    }
  }
  // 预先拉取整活动所有成员的签到状态（供小队成员头像绿标使用）
  let activityCheckinMap = {};
  if (linkedActivity) {
    try {
      activityCheckinMap = checkinMapForActivity(linkedActivity._id || linkedActivity.id);
    } catch (e) { activityCheckinMap = {}; }
  }
  // 组队制活动判定（与 cloud orders.js 保持一致）：
  // classic（随遇盲盒局）+ theme（主题盲盒局）都是小队匹配制
  const isClassicBlind = order.kind === 'activity' && (
    order.activityType === 'classic' ||
    order.category === '盲盒' || /盲盒|随遇/.test(order.title || '') ||
    (linkedActivity && linkedActivity.type === 'classic')
  );
  const isThemeBlind = order.kind === 'activity' && (
    order.activityType === 'theme' ||
    order.category === '主题' ||
    (linkedActivity && linkedActivity.type === 'theme')
  );
  const isTeamBasedActivity = isClassicBlind || isThemeBlind;
  // 同频限定局（月卡专属）标签：展示用，和组队制解耦
  const isVipActivity = order.kind === 'activity' &&
    (order.vip === true || (order.vip === undefined && !!(linkedActivity && linkedActivity.vip)));
  if (isTeamBasedActivity) {
    const me = usersMock.me();
    const myMember = (order.members || []).find((m) => m.id === (me && me.id));
    myStatus = myMember ? (myMember.status || 'pending') : '';
    isSelected = myStatus === 'matched' || myStatus === 'selected';
    // 本人所属小队及成员
    if (myMember && myMember.teamId) {
      try {
        const act = activitiesMock.findById(order.activityId);
        const team = (act.teams || []).find((t) => t.id === myMember.teamId);
        if (team) {
          myTeamName = team.name;
          const memberMap = {};
          (act.members || []).forEach((m) => { memberMap[m.id] = m; });
          myTeamMembers = (team.memberIds || [])
            .map((mid) => memberMap[mid])
            .filter(Boolean)
            .map((m) => ({
              id: m.id,
              nickname: m.nickname,
              avatar: m.avatar,
              gender: m.gender || '',
              isMe: !!(me && m.id === me.id),
              // 每个成员的签到记录，供头像角标判断
              checkin: activityCheckinMap[m.id] || null
            }));
        }
      } catch (e) {}
    }
  }
  // 订单进入终态时以订单状态为准（历史数据成员个人状态可能未同步，仍为 pending）
  if (order.status === 'failed' && (myStatus === 'pending' || !myStatus)) {
    myStatus = 'failed';
  } else if (order.status === 'cancelled' && myStatus !== 'matched') {
    myStatus = 'cancelled';
  }

  // 组队制活动（盲盒局 / 主题盲盒局）：仅匹配成功（matched）成员在 2 小时窗口内可见地点；
  // 普通固定 fee 活动维持时间解锁，不限制成员状态
  const unlocked = timeUnlocked && (!isTeamBasedActivity || isSelected);

  // 倒计时文案
  let countdownText = '';
  if (!unlocked && groupedLike) {
    if (isTeamBasedActivity && !isSelected) {
      countdownText = '组队成功的成员可查看地点，请等待组队结果';
    } else {
      countdownText = '开场前 24 小时解锁（' + format.formatDateTime(unlockAt) + '）';
    }
  } else if (order.status === 'matching') {
    countdownText = '组队成功后，开场前 24 小时解锁详细信息';
  }

  // 地点 / 行程 / 指引
  let location = '';
  let teamCode = '';
  let schedule = [];
  let guide = '';
  if (unlocked) {
    if (order.kind === 'blind') {
      location = BLIND_LOCATION;
      schedule = BLIND_SCHEDULE;
      guide = BLIND_GUIDE;
    } else {
      // 小队制活动（classic / theme）：优先用本人所属小队的独立 address / code / 经纬度；
      // 找不到时降级回活动级 location（向后兼容历史未配置小队地址的数据）
      if (isTeamBasedActivity && linkedActivity && myStatus === 'matched') {
        const me = usersMock.me();
        const myMember = (linkedActivity.members || []).find((m) => m.id === (me && me.id));
        if (myMember && myMember.teamId) {
          const team = (linkedActivity.teams || []).find((t) => t.id === myMember.teamId);
          if (team) {
            if (team.address) location = team.address;
            if (team.code) teamCode = team.code;
            // 小队地理定位
            if (team.latitude && team.longitude) {
              locationGeo = {
                latitude: Number(team.latitude),
                longitude: Number(team.longitude),
                name: team.address || location,
                address: team.address || location
              };
            }
          }
        }
      }
      if (!location) {
        location = order.location || (linkedActivity ? linkedActivity.location : '') || '地点详情已解锁';
      }
      schedule = ACTIVITY_SCHEDULE;
      guide = '现场认准黄色饭盒标识，局长会在门口等大家，有事可随时联系～';
    }
  }

  // 话题卡：成团（含进行中/已结束）后可见
  let topics = [];
  if (groupedLike) {
    if (order.kind === 'blind') {
      topics = DEFAULT_BLIND_TOPICS;
    } else {
      topics = linkedActivity && linkedActivity.topicCards ? linkedActivity.topicCards : [];
    }
  }

  // 关联活动：判断是否设置了虚拟展示人数（设置后列表不暴露真实报名人数）
  const hideCountVal = !!(linkedActivity && linkedActivity.displayJoinedCount > 0);

  const memberCount = (order.members || []).length;
  const needCount = order.kind === 'blind' ? BLIND_MIN : (order.minCount || 4);
  const targetCount = order.kind === 'blind' ? BLIND_MAX : (order.maxCount || needCount);
  const percentVal = Math.max(0, Math.min(100, Math.round((memberCount / targetCount) * 100)));

  // 归一化所有成员头像，避免 URL 字符串当作文本渲染造成乱码
  const members = (order.members || []).map((m) =>
    Object.assign({}, m, { avatar: usersMock.normalizeAvatar(m.avatar, '🐹') }));
  // 归一化我的小队成员头像
  const myTeamMembersNormalized = (myTeamMembers || []).map((m) =>
    Object.assign({}, m, { avatar: usersMock.normalizeAvatar(m.avatar, '🐹') }));

  // 开场前 2 小时以外：小队成员头像毛玻璃模糊、昵称掩码（盲盒局 / 主题盲盒局）
  const teamMasked = isTeamBasedActivity && groupedLike && !unlocked;
  const myTeamMembersView = myTeamMembersNormalized.map((m) => teamMasked
    ? Object.assign({}, m, { displayName: maskNickname(m.nickname) })
    : m);

  // ============ 月卡订单（kind === 'monthcard'）专用展示覆盖 ============
  let statusTextVal = STATUS_TEXT[order.status] || order.status;
  let kindTextVal = order.kind === 'blind' ? '经典盲盒局' : (order.category || '活动') + '局';
  let timeTextVal = format.formatDateTime(start);
  let priceTypeTextVal = PRICE_TYPE_TEXT[order.priceType] || '';

  if (order.kind === 'monthcard') {
    statusTextVal = order.payStatus === 'paid'
      ? '已开通'
      : order.payStatus === 'unpaid' ? '待支付'
      : '已取消';
    kindTextVal = 'VIP月卡 30 天';
    timeTextVal = (order.startTime && order.startTime > 0)
      ? format.formatDateTime(order.startTime)
      : '—';
    priceTypeTextVal = order.amount > 0 ? 'VIP月卡 ¥' + order.amount : '月卡权益';
  }

  return Object.assign({}, order, {
    members: members,
    myTeamMembers: myTeamMembersView,
    teamMasked: teamMasked,
    isVipActivity: isVipActivity,
    isClassicBlind: isClassicBlind,
    isThemeBlind: isThemeBlind,
    isTeamBasedActivity: isTeamBasedActivity,
    statusTextVal: statusTextVal,
    kindTextVal: kindTextVal,
    timeTextVal: timeTextVal,
    priceTypeTextVal: priceTypeTextVal,
    myStatus: myStatus,
    myStatusText: myStatus === 'matched' || myStatus === 'selected' ? '组队成功'
      : myStatus === 'failed' || myStatus === 'rejected' ? '组队失败'
      : myStatus === 'cancelled' ? '已取消'
      : '已报名，组队中',
    isSelected: isSelected,
    myTeamName: myTeamName,
    unlock: {
      unlocked: unlocked,
      countdownText: countdownText,
      location: location,
      teamCode: teamCode,
      schedule: schedule,
      guide: guide
    },
    topics: topics,
    memberCountVal: memberCount,
    needCountVal: needCount,
    targetCountVal: targetCount,
    percentVal: percentVal,
    hideCountVal: hideCountVal,
    checkinTextVal: order.checkin && order.checkin.time ? format.formatDateTime(order.checkin.time) : '',
    canCancelVal: (order.status === 'matching' || order.status === 'grouped') && now < start
  });
}

/* ===================== 查询 / 详情 / 取消 ===================== */

/**
 * 我的订单列表
 * @param {String} group all / matching / grouped / finished
 */
function list(group) {
  const me = usersMock.me();
  if (!me) {
    throw bizError(401, '请先登录');
  }
  const GROUP_MAP = {
    all: null,
    matching: ['matching'],
    grouped: ['grouped', 'ongoing'],
    finished: ['finished', 'failed', 'cancelled']
  };
  const allow = GROUP_MAP[group] || GROUP_MAP.all;

  let changed = false;
  const orders = loadDb()
    .filter((o) => o.userId === me.id)
    .filter((o) => !allow || allow.indexOf(o.status) > -1)
    .map((o) => {
      const before = o.status;
      syncStatus(o);
      if (before !== o.status) changed = true;
      return decorate(o);
    });

  orders.sort((a, b) => b.createdAt - a.createdAt);
  if (changed) persist();
  return { list: orders };
}

/**
 * 订单详情
 */
function findOrderById(id) {
  const me = usersMock.me();
  if (!me) {
    throw bizError(401, '请先登录');
  }
  const order = loadDb().find((o) => o.id === id);
  if (!order) {
    throw bizError(404, '订单不存在');
  }
  if (order.userId !== me.id) {
    throw bizError(403, '无权查看该订单');
  }
  const before = order.status;
  syncStatus(order);
  if (before !== order.status) persist();
  return decorate(order);
}

/**
 * 取消订单（退改规则 + 信誉扣减，业务规则 4）
 * - 组队中：全额退款
 * - 组队成功且开场 24 小时前：全额退款
 * - 开场前 24~2 小时：退还 50%，扣信誉 10 分
 * - 开场前 2 小时内：不退，扣信誉 10 分
 */
function cancelOrder(id) {
  const me = usersMock.me();
  if (!me) {
    throw bizError(401, '请先登录');
  }
  const order = loadDb().find((o) => o.id === id);
  if (!order) {
    throw bizError(404, '订单不存在');
  }
  if (order.userId !== me.id) {
    throw bizError(403, '无权操作该订单');
  }
  syncStatus(order);

  if (['cancelled', 'failed', 'finished'].indexOf(order.status) > -1) {
    throw bizError(1610, '当前订单状态不可取消');
  }
  if (order.status === 'ongoing') {
    throw bizError(1611, '活动已开场，无法取消，请联系局长或离场');
  }

  const now = Date.now();
  const diff = order.startTime - now;
  let refundAmount = 0;
  let creditPenalty = 0;
  let ruleText = '';

  if (order.status === 'matching') {
    refundAmount = order.amount;
    ruleText = '组队中取消，报名费全额退还';
  } else if (diff > 24 * HOUR_MS) {
    refundAmount = order.amount;
    ruleText = '开场 24 小时前取消，全额退还';
  } else if (diff > UNLOCK_LEAD_MS) {
    refundAmount = Math.round(order.amount * 0.5);
    creditPenalty = 10;
    ruleText = '开场前 24~2 小时取消，退还 50%，扣信誉 10 分';
  } else {
    refundAmount = 0;
    creditPenalty = 10;
    ruleText = '开场前 2 小时内取消，费用不退，扣信誉 10 分';
  }

  // 联动退出活动报名
  if (order.kind === 'activity' && order.activityId) {
    try {
      activitiesMock.cancelSelf(order.activityId, me.id);
    } catch (e) {}
  }

  if (creditPenalty > 0) {
    usersMock.adjustCredit(me.id, -creditPenalty);
  }

  order.status = 'cancelled';
  order.cancelledAt = now;
  order.refundAmount = refundAmount;
  order.creditPenalty = creditPenalty;
  order.cancelRuleText = ruleText;
  persist();

  messagesMock.pushMessage({
    userId: me.id,
    type: 'system',
    title: '订单已取消',
    desc: ruleText + (refundAmount > 0 ? '，退款 ¥' + refundAmount + ' 已原路返回。' : '。')
  });

  return decorate(order);
}

/**
 * Haversine 距离（米）
 */
function _haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/**
 * 活动签到（业务：组队成功的用户，开场前 1 小时 ~ 开场后 30 分钟可签到）
 * 签到时记录用户经纬度，供管理员在活动管理后台查看
 * 距离校验：小队已配经纬度时，>500m 且非 force 则拒绝；force=true 时记录 forced 标记
 */
function checkinOrder(id, latitude, longitude, force) {
  const me = usersMock.me();
  if (!me) {
    throw bizError(401, '请先登录');
  }
  const order = loadDb().find((o) => o.id === id);
  if (!order) {
    throw bizError(404, '订单不存在');
  }
  if (order.userId !== me.id) {
    throw bizError(403, '无权操作该订单');
  }
  syncStatus(order);

  if (['grouped', 'ongoing'].indexOf(order.status) === -1) {
    throw bizError(1620, '组队成功后才能签到');
  }
  const now = Date.now();
  const start = order.startTime;
  if (now < start - CHECKIN_EARLY_MS) {
    throw bizError(1621, '签到尚未开始，开场前 1 小时可签到');
  }
  if (now > start + CHECKIN_LATE_MS) {
    throw bizError(1621, '签到已截止（开场后 30 分钟内有效）');
  }
  if (order.checkin && order.checkin.time) {
    throw bizError(1622, '已完成签到，请勿重复操作');
  }

  // 距离校验
  let forced = false;
  if (order.activityId) {
    let activity = null;
    try { activity = activitiesMock.findById(order.activityId); } catch (e) { activity = null; }
    if (activity) {
      let targetLat = 0, targetLng = 0;
      const teamMember = order.members && order.members.find((m) => m.id === me.id);
      const teamId = teamMember && teamMember.teamId;
      if (teamId && Array.isArray(activity.teams)) {
        const team = activity.teams.find((t) => t.id === teamId);
        if (team && team.latitude && team.longitude) {
          targetLat = Number(team.latitude);
          targetLng = Number(team.longitude);
        }
      }
      if (!targetLat && activity.locationGeo && activity.locationGeo.latitude) {
        targetLat = Number(activity.locationGeo.latitude);
        targetLng = Number(activity.locationGeo.longitude);
      }
      if (targetLat && targetLng) {
        const dist = _haversine(Number(latitude), Number(longitude), targetLat, targetLng);
        if (dist > 500) {
          if (!force) {
            throw bizError(1630, '距离活动地点过远（约 ' + Math.round(dist) + ' 米），请确认位置后重试。若确为特殊情况可联系管理员发起强制签到。');
          }
          forced = true;
        }
      }
    }
  }

  order.checkin = {
    time: now,
    latitude: Math.round(Number(latitude) * 1e6) / 1e6,
    longitude: Math.round(Number(longitude) * 1e6) / 1e6
  };
  if (forced) order.checkin.forced = true;
  persist();

  return decorate(order);
}

/**
 * 按活动汇总签到信息：{ userId: { time, latitude, longitude } }
 * 供管理员活动成员列表展示签到时间与经纬度
 */
function checkinMapForActivity(activityId) {
  const map = {};
  loadDb().forEach((o) => {
    if (o.activityId !== activityId) return;
    // 防御性校验：checkin 必须是对象，有 time 且是合理的毫秒时间戳（2000-2100）
    const c = o.checkin;
    if (!c || typeof c !== 'object') return;
    const t = Number(c.time);
    if (!t || t < 946684800000 || t > 4102444800000) return;
    map[o.userId] = {
      time: t,
      latitude: c.latitude,
      longitude: c.longitude,
      forced: !!c.forced
    };
  });
  return map;
}

/**
 * 管理员「重置为待组队」联动：把已失败的订单恢复为组队中，
 * 否则订单停留在 failed，syncStatus 对 failed 直接返回，用户端永远显示组队失败。
 * @returns {Number} 被重置的订单数
 */
function resetFailedMember(userId, activityId) {
  const orders = loadDb().filter((o) =>
    o.userId === userId &&
    o.kind === 'activity' &&
    o.activityId === activityId &&
    o.status === 'failed');
  orders.forEach((order) => {
    order.status = 'matching';
    order.refundAmount = 0;
    order.refunded = false;
    delete order.failedAt;
    delete order.cancelRuleText;
  });
  if (orders.length) persist();
  return orders.length;
}

/**
 * 管理员标记用户匹配失败时，自动为单次付费订单退款
 * 查找该用户对应活动的进行中订单，若金额 > 0 则全额退款并标记为匹配失败
 * @returns {Boolean} 是否发生了退款
 */
function refundFailedMember(userId, activityId) {
  const orders = loadDb().filter((o) =>
    o.userId === userId &&
    o.kind === 'activity' &&
    o.activityId === activityId &&
    ['matching', 'grouped', 'ongoing'].indexOf(o.status) > -1);
  let refunded = false;
  orders.forEach((order) => {
    if (order.amount > 0) {
      order.status = 'failed';
      order.failedAt = Date.now();
      order.refundAmount = order.amount;
      order.cancelRuleText = '组队失败，报名费全额退还';
      refunded = true;
      messagesMock.pushMessage({
        userId: userId,
        type: 'system',
        title: '报名费已退还',
        desc: '由于匹配未成功，¥' + order.amount + ' 报名费已原路退回～'
      });
    } else {
      // 免费/月卡订单仅标记失败
      order.status = 'failed';
      order.failedAt = Date.now();
      order.refundAmount = 0;
    }
  });
  persist();
  return refunded;
}

/* ===================== 智能推荐（匹配页） ===================== */

// 虚拟同频饭友池
const BUDDY_POOL = [
  { id: 'buddy_01', nickname: '考拉仔', avatar: '🐨', gender: 'male', tags: ['日料', '安静', '咖啡'] },
  { id: 'buddy_02', nickname: '柠檬', avatar: '🐱', gender: 'female', tags: ['奶茶', '探店', '拍照'] },
  { id: 'buddy_03', nickname: '阿柴', avatar: '🐶', gender: 'male', tags: ['烧烤', '运动', '桌游'] },
  { id: 'buddy_04', nickname: '小鱼', avatar: '🐟', gender: 'female', tags: ['火锅', '猫咪', '电影'] },
  { id: 'buddy_05', nickname: '糊糊', avatar: '🦊', gender: 'male', tags: ['桌游', '音乐', '推理'] },
  { id: 'buddy_06', nickname: '白白', avatar: '🐰', gender: 'female', tags: ['甜品', '下午茶', '拍照'] },
  { id: 'buddy_07', nickname: '嘎嘎鸭', avatar: '🦆', gender: 'female', tags: ['音乐', '电影', 'K歌'] },
  { id: 'buddy_08', nickname: '独角兽', avatar: '🦄', gender: 'female', tags: ['艺术', '咖啡', '旅行'] }
];

/**
 * Mock 版订单支付确认：直接 flip payStatus → 'paid' 并推送成功消息
 */
function confirmOrderPayment(id) {
  const me = usersMock.me();
  if (!me) throw bizError(401, '请先登录');
  const order = loadDb().find((o) => o.id === id);
  if (!order) throw bizError(404, '订单不存在');
  if (order.userId !== me.id) throw bizError(403, '无权操作该订单');

  // 幂等
  if (order.payStatus === 'paid' || order.payStatus === 'free') {
    return decorate(order);
  }
  if (order.payStatus !== 'unpaid') {
    throw bizError(5003, '订单当前状态不可确认支付');
  }

  order.payStatus = 'paid';
  order.payAt = Date.now();
  order.payTransactionId = 'mock_txn_' + Date.now();
  persist();

  // 推送报名成功消息（unpaid 时被 createBlindOrder/createActivityOrder 抑制了）
  messagesMock.pushMessage({
    userId: order.userId,
    type: 'activity',
    title: '🎉 报名成功',
    desc: '「' + order.title + '」已支付 ¥' + order.amount + '，组队结果将第一时间通知你～'
  });

  return decorate(order);
}

/* ===================== 管理员：支付管理（Mock） ===================== */

function adminListPayments(filters) {
  filters = filters || {};
  const db = loadDb();
  let list = db.filter((o) => o.payStatus != null || o.kind === 'monthcard');

  if (filters.payStatus) list = list.filter((o) => (o.payStatus || 'free') === filters.payStatus);
  if (filters.kind) list = list.filter((o) => o.kind === filters.kind);
  if (filters.userId) list = list.filter((o) => o.userId === filters.userId);

  const total = list.length;
  const page = Number(filters.page) || 1;
  const size = Math.min(Number(filters.size) || 20, 50);
  const skip = (page - 1) * size;
  list = list.slice(skip, skip + size);

  return {
    list: list,
    total: total,
    page: page,
    size: size
  };
}

function adminRefundOrder(id, refundAmountYuan, remark) {
  const me = usersMock.currentAdmin();
  if (!me) throw bizError(403, '无管理员权限');
  const db = loadDb();
  const idx = db.findIndex((o) => o.id === id);
  if (idx < 0) throw bizError(404, '订单不存在');
  const order = db[idx];

  if (order.payStatus === 'refunded') {
    return { alreadyRefunded: true, order: order };
  }
  if (order.payStatus !== 'paid') {
    throw bizError(5003, '仅已支付订单可退款（当前状态=' + order.payStatus + '）');
  }

  const maxAmount = Number(order.amount || 0);
  let amount = refundAmountYuan != null ? Number(refundAmountYuan) : maxAmount;
  if (!amount || amount <= 0) amount = maxAmount;

  order.payStatus = 'refunded';
  order.refundAt = Date.now();
  order.refundAmount = amount;
  order.refundNo = order.orderNo + '_R' + Date.now();
  order.refundRemark = remark || '';
  persist();

  return {
    refundNo: order.refundNo,
    refundStatus: 'SUCCESS',
    refundAmount: amount,
    orderId: order.id
  };
}

/**
 * 同频推荐：标签重合度匹配搭子 + 活动
 * @param {Number} seed 换一批的位移种子
 */
function recommendations(seed) {
  const user = usersMock.me();
  if (!user) {
    throw bizError(401, '请先登录');
  }
  const myTags = user.tags || [];
  const shift = parseInt(seed, 10) || 0;

  // 搭子评分：共同标签数 → 匹配度
  let buddies = BUDDY_POOL.map((b) => {
    const sharedTags = b.tags.filter((t) => myTags.indexOf(t) > -1);
    let matchPercent;
    if (myTags.length === 0) {
      // 无标签时给随机基础匹配度
      matchPercent = 62 + ((b.id.charCodeAt(b.id.length - 1) + shift * 7) % 28);
    } else {
      matchPercent = 40 + sharedTags.length * 20;
      matchPercent = Math.min(95, matchPercent);
    }
    return {
      id: b.id,
      nickname: b.nickname,
      avatar: b.avatar,
      gender: b.gender || '',
      tags: b.tags,
      sharedTags: sharedTags,
      matchPercent: matchPercent
    };
  });
  buddies.sort((a, b) => b.matchPercent - a.matchPercent);
  // 换一批：整体旋转 + 小幅扰动
  if (shift > 0) {
    const rotated = buddies.slice(shift % buddies.length).concat(buddies.slice(0, shift % buddies.length));
    buddies = rotated.map((b) => Object.assign({}, b, {
      matchPercent: Math.max(45, Math.min(96, b.matchPercent - (shift % 3) * 3))
    }));
  }
  buddies = buddies.slice(0, 4);

  // 活动推荐：报名中活动按标签重合度排序
  const res = activitiesMock.query({ status: 'open', page: 1, size: 30 });
  let activities = res.list.map((a) => {
    const actTags = (a.themeTags || []).concat([a.category]);
    const overlap = myTags.filter((t) => actTags.indexOf(t) > -1).length;
    return { activity: a, overlap: overlap };
  });
  activities.sort((a, b) => b.overlap - a.overlap || a.activity.startTime - b.activity.startTime);
  if (shift > 0 && activities.length > 1) {
    const s2 = shift % activities.length;
    activities = activities.slice(s2).concat(activities.slice(0, s2));
  }
  activities = activities.slice(0, 5).map((item) => item.activity);

  return { buddies: buddies, activities: activities };
}

/**
 * 管理员手动修改用户签到状态
 * @param {'checkin'|'uncheckin'} op
 */
function adminMemberCheckin(activityId, userId, op) {
  const orders = loadDb().filter((o) =>
    o.userId === userId &&
    o.kind === 'activity' &&
    o.activityId === activityId);
  if (orders.length === 0) throw bizError(1404, '该用户未报名此活动');

  const now = Date.now();
  const modified = [];
  orders.forEach((order) => {
    if (op === 'checkin') {
      order.checkin = {
        time: now,
        latitude: null,
        longitude: null,
        forced: true,
        byAdmin: true
      };
      modified.push({ orderId: order.id, action: 'checkin' });
    } else if (op === 'uncheckin') {
      if (order.checkin) {
        order.checkin = null;
        modified.push({ orderId: order.id, action: 'uncheckin' });
      }
    }
  });
  if (modified.length) persist();
  return { success: true, modifiedCount: modified.length };
}

module.exports = {
  blindPool,
  createBlindOrder,
  createActivityOrder,
  confirmOrderPayment,
  adminListPayments,
  adminRefundOrder,
  list,
  findOrderById,
  cancelOrder,
  checkinOrder,
  checkinMapForActivity,
  refundFailedMember,
  resetFailedMember,
  adminMemberCheckin,
  recommendations
};
