// lib/orders.js —— 云数据库版订单 / 盲盒匹配 / 推荐
const { db, ORDERS } = require('./db');
const { bizError } = require('./util');
const usersMod = require('./users');
const activitiesMod = require('./activities');
const messagesMod = require('./messages');
const sensitive = require('./sensitive');
const avatarUrl = require('./avatar-url');
const payMod = require('./pay');
const configMod = require('./config');

const col = db.collection(ORDERS);

/* ---------- 业务常量 ---------- */
const BLIND_MIN = 4;
const BLIND_MAX = 6;
const HOUR_MS = 3600 * 1000;
const UNLOCK_LEAD_MS = 24 * HOUR_MS;   // 开场前 24 小时解锁地点（原 2 小时）
const FINISH_AFTER_MS = 3 * HOUR_MS;
const CHECKIN_EARLY_MS = 1 * HOUR_MS;   // 开场前 1 小时开放签到
const CHECKIN_LATE_MS = 30 * 60000;     // 开场后 30 分钟签到截止
const CREDIT_LIMIT = 60;

/* ---------- 盲盒等待池虚拟饭友 ---------- */
const BLIND_WAITING = [
  { id: 'b_01', nickname: '考拉仔', avatar: '🐨', tags: ['日料', '安静'] },
  { id: 'b_02', nickname: '柠檬', avatar: '🐱', tags: ['奶茶', '探店'] },
  { id: 'b_03', nickname: '阿柴', avatar: '🐶', tags: ['烧烤', '桌游'] }
];

const BLIND_LOCATION = '海珠区 · 惊喜小馆（江南西青凤大街 12 号）';
// 盲盒局预设集合地点的经纬度（真实地理坐标，江南西青凤大街附近）
const BLIND_LOCATION_GEO = { latitude: 23.108929, longitude: 113.314869 };
const BLIND_GUIDE = '接头暗号：「今天你带饭盒了吗？」，寻找举黄色饭盒标识的局长～';

const DEFAULT_BLIND_TOPICS = [
  '如果用一道菜形容你自己，你是什么菜？',
  '最近最想安利的一家小店是哪家？',
  '先猜一猜：同桌的 TA 是 E 人还是 I 人？',
  '这学期在学校最期待完成的一件小事？'
];

const BLIND_SCHEDULE = [
  '开场前 10 分钟 · 到店凭暗号找到饭盒小队',
  '准点开饭 · 30 秒盲盒自我介绍一轮',
  '用餐中 · 话题卡引导，轻松不尴尬',
  '饭后自由 · 自愿转场，平安返校'
];

const ACTIVITY_SCHEDULE = [
  '开场前 10 分钟 · 认准黄色饭盒标识签到',
  '全员到齐 · 一句话自我介绍 + 话题卡引导',
  '活动进行 · 跟随局长节奏，轻松参与',
  '结束后 · 自愿转场，群里互道平安'
];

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

/* ---------- 工具函数 ---------- */

function blindSessionStart() {
  const d = new Date();
  d.setHours(19, 0, 0, 0);
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function formatDateTime(ts) {
  // 云函数运行在 UTC 时区，显式加 8 小时再用 getUTC* 方法，得到北京时间（UTC+8）
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  const d = new Date((ts || 0) + 8 * 3600 * 1000);
  return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) +
    ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}

function userSnapshot(user) {
  return {
    id: user.id,
    nickname: user.nickname,
    avatar: usersMod.normalizeAvatar(user.avatar, '🐹'),
    gender: user.gender || '',
    tags: user.tags || [],
    status: 'selected'
  };
}

function hasMonthCard(user) {
  if (!user) return false;
  if (user.vipPermanent) return true;
  const expire = user.monthCardExpireAt || 0;
  return expire > Date.now();
}

/* ---------- 前置校验 ---------- */

function precheck(ctx) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  if (user.banned) throw bizError(1004, '你已被禁止报名活动，如有疑问请联系管理员');
  if (!usersMod.isProfileComplete(user)) {
    throw bizError(1005, '请先完善手机号与性别后再报名');
  }
  if (!user.conventionAgreedAt) {
    throw bizError(1601, '报名前请先阅读并同意《组局新手公约》');
  }
  // 自画像问卷改为自愿填写：仅报名同频限定局（theme）时强制校验（见 createActivityOrder）
  const score = typeof user.creditScore === 'number' ? user.creditScore : 100;
  if (score < CREDIT_LIMIT) {
    throw bizError(1606, '信誉分过低（' + score + ' 分），暂无法报名，请守信履约恢复信誉');
  }
  return user;
}

/* ---------- 订单 CRUD 辅助 ---------- */

async function listAllOrders() {
  const res = await col.limit(1000).get();
  return res.data || [];
}

async function findOrderDoc(id) {
  try {
    const res = await col.doc(id).get();
    return res.data;
  } catch (e) {
    return null;
  }
}

async function saveOrder(order) {
  // update 不允许修改 _id / _openid，剔除后再写入
  const data = Object.assign({}, order);
  delete data._id;
  delete data._openid;
  await col.doc(order._id).update({ data: data });
}

/* ===================== 随遇盲盒局 ===================== */

async function blindPool(ctx) {
  const me = ctx.user;
  let joined = false;
  if (me) {
    const orders = await listAllOrders();
    joined = orders.some((o) =>
      o.userId === me.id && o.kind === 'blind' &&
      ['matching', 'grouped', 'ongoing'].indexOf(o.status) > -1);
  }
  const start = blindSessionStart();
  return {
    startTime: start,
    timeText: formatDateTime(start),
    waitingCount: BLIND_WAITING.length,
    waiting: BLIND_WAITING,
    min: BLIND_MIN,
    max: BLIND_MAX,
    joined: joined
  };
}

async function createBlindOrder(ctx) {
  const user = precheck(ctx);

  const orders = await listAllOrders();
  const duplicated = orders.find((o) =>
    o.userId === user.id && o.kind === 'blind' &&
    ['matching', 'grouped', 'ongoing'].indexOf(o.status) > -1);
  if (duplicated) {
    const err = bizError(1602, '你已有进行中的盲盒局，请先查看订单');
    err.orderId = duplicated.id;
    throw err;
  }

  let priceType, payStatus, amount;
  const blindPrice = await configMod.getBlindPrice();
  const payMode = (await configMod.load()).payMode || 'on';
  const payEnabled = payMode === 'on';
  if (!user.freeUsed) {
    priceType = 'free';
    payStatus = 'free';
    amount = 0;
  } else if (hasMonthCard(user)) {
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
    amount = blindPrice;
  }

  if (priceType === 'free') {
    await usersMod.markFreeUsed(user.id);
  }

  const start = blindSessionStart();
  const members = BLIND_WAITING.map((m) => Object.assign({}, m, { status: 'selected' }))
    .concat([Object.assign(userSnapshot(user), { status: 'selected' })]);

  const id = 'o_' + Date.now();
  const orderNo = 'FB' + Date.now() + String(Math.floor(Math.random() * 90) + 10);
  const order = {
    _id: id,
    id: id,
    orderNo: orderNo,
    userId: user.id,
    kind: 'blind',
    activityId: '',
    title: '随遇盲盒局 · 惊喜用餐夜',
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

  // 单次付费：先落库生成订单，再下单微信支付；payment 包不存数据库（paySign 有时效）
  let payment = null;
  if (payStatus === 'unpaid') {
    const payResult = await payMod.createPayment(ctx, {
      body: '蹭蹭 · 经典盲盒局',
      outTradeNo: orderNo,
      amountYuan: amount
    });
    payment = payResult.payment;
  }

  await col.add({ data: order });

  // 免费/月卡：直接推送组队成功消息；单次付费等支付确认后再由 confirmOrderPayment 推送
  if (payStatus !== 'unpaid') {
    await messagesMod.pushMessage({
      userId: user.id,
      type: 'activity',
      title: '🎉 盲盒组队成功！',
      desc: '你的随遇盲盒局已组队成功，开场前 24 小时将解锁具体地点与话题卡，记得准时赴约～'
    });
  }

  const decorated = await decorate(order, user);
  // 单次付费订单额外返回 payment 包给前端调起 wx.requestPayment
  if (payment) decorated.payment = payment;
  return decorated;
}

/* ===================== 活动订单 ===================== */

function normalizeAnswers(questions, answerMap) {
  answerMap = answerMap || {};
  const records = [];
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const answer = String(answerMap[q.id] || '').trim();
    if (!answer) throw bizError(1604, '请完成全部专项问卷后再报名');
    // 问卷答案敏感词拦截（含填空题）
    sensitive.assertClean(answer, '问卷内容');
    records.push({ questionId: q.id, question: q.label, answer: answer });
  }
  return records;
}

async function createActivityOrder(ctx, activityId, answerMap, signupAnswers) {
  const user = precheck(ctx);
  const activity = await activitiesMod.findById(activityId);

  // 自画像问卷门禁：仅报名同频限定局（theme）时强制完成，随遇盲盒局自愿填写
  if (activity.type === 'theme' && !user.portraitDone) {
    throw bizError(1607, '报名同频限定局前请先完成「自画像问卷」');
  }

  if ((activity.members || []).some((m) => m.id === user.id)) {
    throw bizError(1605, '你已报名该活动，可在订单列表查看');
  }
  if (activity.status === 'full') throw bizError(1002, '名额已满');
  if (activity.status === 'closed') throw bizError(1003, '活动已截止报名');
  // 防御性兜底：即使 findById 漏刷了时间，直接比 startTime 也能挡住已开场活动。
  // 场景 C（unpaid）跳过 signup，signup 里的 syncStatusByTime 对它无效，这里是唯一兜底。
  if (activity.startTime && Date.now() >= activity.startTime) {
    throw bizError(1003, '活动已截止报名');
  }

  // 主题盲盒局（vip=true）：月卡门禁
  // - payMode !== 'on'（关闭付费）：跳过，所有用户都可以免费报名
  // - 有首次免费权益（freeUsed=false）的新用户也豁免
  const payMode = (await configMod.load()).payMode || 'on';
  const monthCardPrice = await configMod.getMonthCardPrice();
  if (payMode === 'on' && activity.vip && !hasMonthCard(user) && user.freeUsed) {
    throw bizError(1603, '主题盲盒局为月卡专属，开通 ¥' + monthCardPrice + ' 月卡即可报名');
  }

  // 经典盲盒局（type=classic）：已参与过的用户（freeUsed=true）需支付单次 19 元或办理月卡
  // （此处不阻断，在价格决策处给出 priceType 为 single，由前端展示「月卡或 19 元次卡」）

  // 学生专属活动：仅已认证（approved）或已提交待审核（pending）的用户允许报名
  if (activity.studentOnly) {
    const status = user.studentCertStatus || '';
    if (status !== 'approved' && status !== 'pending') {
      throw bizError(1608, '该活动为「学生专属」，请先在「我的 → 学生认证」上传学信网截图，提交后即可继续报名');
    }
  }

  let answerRecords = [];
  if (activity.questions && activity.questions.length) {
    answerRecords = normalizeAnswers(activity.questions, answerMap);
  }

  // 先不调 signup：报名加人进 members 列表的时机不能晚于付费决策，
  // 否则取消支付的用户会"免费占位"活动名额。
  // 策略：payStatus === 'unpaid'（需要用户先付 19 元次卡）时，此处跳过 signup；
  //       等前端确认支付 → confirmOrderPayment 成功后，再在 confirm 里补调 signup。
  const isEligibleForFirstFree = activity.type === 'classic' || !!activity.vip;
  let updated = activity;
  let membersSnapshot = [];
  // payMode !== 'on'：所有活动一律免费报名，不区分首次/月卡/次卡
  const payEnabled = payMode === 'on';
  if (!payEnabled && isEligibleForFirstFree) {
    updated = await activitiesMod.signup(ctx, activityId, signupAnswers);
  } else if (isEligibleForFirstFree && !user.freeUsed) {
    // 场景 A：首次免费 → 直接 signup 加人
    updated = await activitiesMod.signup(ctx, activityId, signupAnswers);
    await usersMod.markFreeUsed(user.id);
  } else if (isEligibleForFirstFree && hasMonthCard(user)) {
    // 场景 B：月卡用户 → 权益免费，直接 signup
    updated = await activitiesMod.signup(ctx, activityId, signupAnswers);
  } else if (isEligibleForFirstFree && payEnabled) {
    // 场景 C：非月卡 + 非首次 + payMode=on → 走 19 元次卡，暂不 signup；
    // 先把当前 activity.members 快照下来，订单 members 字段用这个快照；
    // 真正加人进活动 members 列表 → 等 confirmOrderPayment 成功后补调 signup
    membersSnapshot = (activity.members || []).slice();
  } else if (activity.fee && activity.fee.type === 'fixed') {
    // 场景 D：非经典/非 vip 活动 + fixed 费用 → 原有 fixed 费用逻辑，直接 signup
    updated = await activitiesMod.signup(ctx, activityId, signupAnswers);
  } else {
    // 场景 E：其它（活动 fee=free/custom 等）→ 免费，直接 signup
    updated = await activitiesMod.signup(ctx, activityId, signupAnswers);
  }

  let amount = 0;
  if (updated.fee && updated.fee.type === 'fixed') amount = updated.fee.amount;

  // 经典/主题盲盒局的报名付费逻辑统一：fee 字段只决定餐费展示方式，不决定报名付费决策
  const blindPrice = await configMod.getBlindPrice();
  let priceType = 'normal';
  let payStatus = 'free';
  if (isEligibleForFirstFree && !user.freeUsed) {
    priceType = 'free';
    amount = 0;
    payStatus = 'free';
  } else if (isEligibleForFirstFree && hasMonthCard(user)) {
    priceType = 'monthcard';
    amount = 0;
    payStatus = 'free';
  } else if (isEligibleForFirstFree) {
    priceType = 'single';
    amount = blindPrice;
    payStatus = 'unpaid';
  } else if (updated.fee && updated.fee.type === 'fixed') {
    priceType = 'normal';
    payStatus = 'paid';
  } else {
    priceType = 'normal';
    payStatus = 'free';
  }

  // signup 快照：如果场景 C（unpaid）没调 signup，用 activity 当前 members 快照；
  // 如果场景 A/B/D/E 调了 signup，用 updated.members（已含当前用户 pending 状态）
  const finalMembersSnapshot = payStatus === 'unpaid'
    ? membersSnapshot
    : updated.members;

  // 报名当下本人在活动中为 pending（待筛选），是否组队成功只能由管理员筛选/组队操作触发，
  // 因此新订单固定为 matching，绝不在此处判定 grouped、不发组队成功消息。
  const id = 'o_' + Date.now();
  const orderNo = 'FB' + Date.now() + String(Math.floor(Math.random() * 90) + 10);
  const order = {
    _id: id,
    id: id,
    orderNo: orderNo,
    userId: user.id,
    kind: 'activity',
    activityId: activityId,
    activityType: updated.type || 'classic',
    // 同频限定局（月卡专属）快照：与盲盒局同为组队制（管理员匹配小队）
    vip: !!updated.vip,
    title: updated.title,
    cover: updated.cover,
    category: updated.category || '',
    startTime: updated.startTime,
    location: updated.location || '',
    topicCards: updated.topicCards || [],
    amount: amount,
    priceType: priceType,
    payStatus: payStatus,
    payAt: 0,
    payTransactionId: '',
    status: 'matching',
    answers: answerRecords,
    signupAnswers: signupAnswers || null,
    // signup 快照：场景 C（unpaid）用活动当前 members；场景 A/B/D/E（免费/月卡/fixed）用 signup 后的 members
    members: finalMembersSnapshot
      .filter((m) => m.status !== 'rejected')
      .map((m) => Object.assign(userSnapshot(m), {
        status: m.status || 'pending',
        signupAnswers: m.signupAnswers || null
      })),
    createdAt: Date.now(),
    groupedAt: 0
  };

  // 单次付费：先下单微信支付再落库订单（payment 包不存数据库，paySign 有时效）
  let payment = null;
  if (payStatus === 'unpaid') {
    const payResult = await payMod.createPayment(ctx, {
      body: '蹭蹭 · ' + (updated.title || '活动').slice(0, 20),
      outTradeNo: orderNo,
      amountYuan: amount
    });
    payment = payResult.payment;
  }

  await col.add({ data: order });

  // 同频限定局（vip）与盲盒局同为组队匹配制，统一通知文案
  // 单次付费等支付确认后再由 confirmOrderPayment 推送，避免未支付用户收到"报名成功"
  if (payStatus !== 'unpaid') {
    await messagesMod.pushMessage({
      userId: user.id,
      type: 'activity',
      title: '报名成功，组队中',
      desc: '「' + updated.title + '」报名成功！组队结果将第一时间通知你，开场前 24 小时解锁地点详情与话题卡～'
    });
  }

  const decorated = await decorate(order, user);
  if (payment) decorated.payment = payment;
  return decorated;
}

/* ===================== 状态同步 / 解锁 ===================== */

async function syncStatus(order) {
  const now = Date.now();
  const start = order.startTime;
  if (order.status === 'cancelled' || order.status === 'failed') return;

  if (order.kind === 'activity') {
    let activity = null;
    try {
      activity = await activitiesMod.findById(order.activityId);
    } catch (e) {
      activity = null;
    }
    if (activity) {
      const members = activity.members || [];
      const activeMembers = members.filter((m) => m.status !== 'rejected' && m.status !== 'failed');
      order.currentCount = activeMembers.length;
      order.activityType = activity.type || 'classic';
      order.minCount = activity.minCount;
      order.maxCount = activity.maxCount;
      // 构建 teamId → teamName 映射
      const teamNameMap = {};
      (activity.teams || []).forEach((t) => { teamNameMap[t.id] = t.name; });
      order.members = members
        .filter((m) => m.status !== 'rejected')
        .map((m) => Object.assign(userSnapshot(m), {
          status: m.status || 'pending',
          teamId: m.teamId || '',
          teamName: m.teamId ? (teamNameMap[m.teamId] || '') : ''
        }));

      // 订单状态跟随本人在活动中的报名状态（classic / theme 统一口径）：
      // selected/matched → 组队成功；rejected/failed → 组队失败；pending 且未开场 → 组队中。
      // 不能用活动总人数判定：pending 成员尚未入选，否则报名当下会被误判为组队成功。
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

  if (order.status === 'cancelled' || order.status === 'failed') return;
  if (now >= start) {
    if (order.kind === 'activity' && order.status === 'matching') {
      await markFailed(order);
    } else if (now > start + FINISH_AFTER_MS) {
      order.status = 'finished';
    } else {
      order.status = 'ongoing';
    }
  }
}

async function markFailed(order) {
  order.status = 'failed';
  order.refundAmount = order.amount;
  order.refunded = true;
  order.failedAt = Date.now();
  // 开场仍未入选：同步活动成员的个人状态为失败，避免成员仍停留在"组队中"
  let linkedAct = null;
  if (order.kind === 'activity' && order.activityId) {
    try {
      const activitiesMod = require('./activities');
      linkedAct = await activitiesMod.findById(order.activityId);
      if (linkedAct) {
        await activitiesMod.settleMemberFailed(order.activityId, order.userId);
      }
    } catch (e) {}
  }
  // 失败消息提醒：组队制活动（盲盒局 / 同频限定局）口径统一为"组队失败"
  await messagesMod.pushMessage({
    userId: order.userId,
    type: 'activity',
    title: '组队失败通知',
    desc: '「' + order.title + '」报名截止时未达到组队人数，报名费 ¥' + order.amount +
      ' 已原路退还，期待下一场与你相遇～'
  });
}

/* ---------- 订单装饰 ---------- */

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

async function decorate(order, me) {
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

  const blindPrice = await configMod.getBlindPrice();
  const PRICE_TYPE_TEXT = {
    free: '首次免费',
    single: '单次付费 ¥' + blindPrice,
    monthcard: '月卡权益',
    normal: order.amount > 0 ? '已支付 ¥' + order.amount : '费用现场结算'
  };

  const groupedLike = ['grouped', 'ongoing', 'finished'].indexOf(order.status) > -1;
  const unlockAt = start - UNLOCK_LEAD_MS;
  const timeUnlocked = groupedLike && now >= unlockAt;

  // 关联活动（虚拟人数判断 / 历史订单 vip 兜底）
  let linkedActivity = null;
  if (order.activityId) {
    try {
      linkedActivity = await activitiesMod.findById(order.activityId);
    } catch (e) {
      linkedActivity = null;
    }
  }
  // 组队制活动判定：
  // - classic（随遇盲盒局）：一直是小队匹配制
  // - theme（主题盲盒局）：强制 vip=true（create/update 时锁死），也必须是小队匹配制
  // - activityType 字段从 createActivityOrder 写入：classic / theme / 其它（固定 fee 活动）
  // 注意：isVipActivity 只是"月卡专属"的标签，不是小队制的唯一判断维度；
  // 真正决定"是不是小队制"的是 isTeamBasedActivity 这个新变量，它专门覆盖 theme 类型。
  const isClassicBlind = order.kind === 'activity' && (
    order.activityType === 'classic' ||
    order.category === '盲盒' || /盲盒|随遇/.test(order.title || '')
  );
  const isThemeBlind = order.kind === 'activity' && (
    order.activityType === 'theme' ||
    order.category === '主题'
  );
  const isTeamBasedActivity = isClassicBlind || isThemeBlind;
  // 同频限定局（月卡专属）标签：展示用，和组队制解耦
  const isVipActivity = order.kind === 'activity' &&
    (order.vip === true || (order.vip === undefined && !!(linkedActivity && linkedActivity.vip)));

  let myStatus = '';
  let isSelected = true;
  let myTeamName = '';
  let myTeamMembers = [];
  let myMember = null;
  // 预先拉取整活动所有成员的签到状态（checkinMapForActivity 已经在 orders.js 内部实现）
  let activityCheckinMap = {};
  if (linkedActivity && linkedActivity._id) {
    try {
      activityCheckinMap = await checkinMapForActivity(linkedActivity._id);
    } catch (e) { activityCheckinMap = {}; }
  }
  if (isTeamBasedActivity && me) {
    myMember = (order.members || []).find((m) => m.id === me.id);
    myStatus = myMember ? (myMember.status || 'pending') : '';
    isSelected = myStatus === 'matched' || myStatus === 'selected';
    if (myMember && myMember.teamId) {
      myTeamName = myMember.teamName || '我的小队';
      // 从订单成员中找出同一小队的成员，并附带各自的签到状态
      myTeamMembers = (order.members || [])
        .filter((m) => m.teamId === myMember.teamId)
        .map((m) => ({
          id: m.id,
          nickname: m.nickname,
          avatar: m.avatar,
          gender: m.gender || '',
          isMe: m.id === me.id,
          // 每个成员的签到记录（含时间/经纬度），供前端判断是否显示绿色角标
          checkin: activityCheckinMap[m.id] || null
        }));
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

  let countdownText = '';
  if (!unlocked && groupedLike) {
    if (isTeamBasedActivity && !isSelected) {
      countdownText = '组队成功的成员可查看地点，请等待组队结果';
    } else {
      countdownText = '开场前 24 小时解锁（' + formatDateTime(unlockAt) + '）';
    }
  } else if (order.status === 'matching') {
    countdownText = '组队成功后，开场前 24 小时解锁详细信息';
  }

  let location = '';
  let locationGeo = null;  // { latitude, longitude, name, address }
  let teamCode = '';       // 小队暗号（盲盒局专属，普通活动为空）
  let schedule = [];
  let guide = '';
  if (unlocked) {
    if (order.kind === 'blind') {
      location = BLIND_LOCATION;
      locationGeo = {
        latitude: BLIND_LOCATION_GEO.latitude,
        longitude: BLIND_LOCATION_GEO.longitude,
        name: '惊喜小馆（江南西青凤大街 12 号）',
        address: BLIND_LOCATION
      };
      schedule = BLIND_SCHEDULE;
      guide = BLIND_GUIDE;
    } else {
      // 小队制活动（classic / theme）：优先用本人所属小队的独立 address / code / 经纬度；
      // 找不到时降级回活动级 location（向后兼容历史未配置小队地址的数据）
      if (isTeamBasedActivity && linkedActivity && myMember && myMember.teamId) {
        const team = (linkedActivity.teams || []).find((t) => t.id === myMember.teamId);
        if (team) {
          if (team.address) location = team.address;
          if (team.code) teamCode = team.code;
          // 小队地理定位（管理员通过 wx.chooseLocation 选点）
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
      if (!location) {
        location = order.location || (linkedActivity ? linkedActivity.location : '') || '地点详情已解锁';
      }
      // 普通固定 fee 活动的经纬度（如管理员在活动编辑页配置）
      if (!locationGeo) {
        const src = order.locationGeo || (linkedActivity && linkedActivity.locationGeo) || null;
        locationGeo = src ? Object.assign({ name: location, address: location }, src) : null;
      }
      schedule = ACTIVITY_SCHEDULE;
      guide = '现场认准黄色饭盒标识，局长会在门口等大家，有事可随时联系～';
    }
  }

  let topics = [];
  // 话题卡：成团（含进行中/已结束）后可见
  if (groupedLike) {
    if (order.kind === 'blind') {
      topics = DEFAULT_BLIND_TOPICS;
    } else {
      topics = order.topicCards || (linkedActivity && linkedActivity.topicCards) || [];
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
    Object.assign({}, m, { avatar: usersMod.normalizeAvatar(m.avatar, '🐹') }));
  const myTeamMembersNormalized = (myTeamMembers || []).map((m) =>
    Object.assign({}, m, { avatar: usersMod.normalizeAvatar(m.avatar, '🐹') }));

  // 成员头像换成跨用户可访问的临时链接
  const avatarIdList = members.map((m) => m.avatar)
    .concat(myTeamMembersNormalized.map((m) => m.avatar));
  const avatarMap = await avatarUrl.resolveFileIds(avatarIdList);
  members.forEach((m) => {
    if (avatarMap[m.avatar]) m.avatar = avatarMap[m.avatar];
  });
  myTeamMembersNormalized.forEach((m) => {
    if (avatarMap[m.avatar]) m.avatar = avatarMap[m.avatar];
  });

  // 开场前 2 小时以外：小队成员头像毛玻璃模糊、昵称掩码（盲盒局 / 主题盲盒局）
  const teamMasked = isTeamBasedActivity && groupedLike && !unlocked;
  const myTeamMembersView = myTeamMembersNormalized.map((m) => teamMasked
    ? Object.assign({}, m, { displayName: maskNickname(m.nickname) })
    : m);

  // ============ 月卡订单（kind === 'monthcard'）专用展示覆盖 ============
  // 它和活动订单字段语义完全不同，独立覆盖避免 time=0 显示 1970 / status=active 原样显示等问题
  let statusTextVal = STATUS_TEXT[order.status] || order.status;
  let kindTextVal = order.kind === 'blind' ? '经典盲盒局' : (order.category || '活动') + '局';
  let timeTextVal = formatDateTime(start);
  let priceTypeTextVal = PRICE_TYPE_TEXT[order.priceType] || '';

  if (order.kind === 'monthcard') {
    // 状态：统一用 payStatus 映射（月卡订单 status 字段不再参与展示）
    statusTextVal = order.payStatus === 'paid'
      ? '已开通'
      : order.payStatus === 'unpaid' ? '待支付'
      : '已取消';
    kindTextVal = 'VIP月卡 30 天';
    // 时间：优先用 order.startTime（confirmBuyMonthCard 确权时会写回到期时间），
    // 如果还是 0（历史旧订单或尚未确权）就用 0 占位显示"—"
    timeTextVal = (order.startTime && order.startTime > 0)
      ? formatDateTime(order.startTime)
      : '—';
    // 价格：显示实际支付金额；未支付就显示订单金额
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
      locationGeo: locationGeo,
      schedule: schedule,
      guide: guide
    },
    topics: topics,
    memberCountVal: memberCount,
    needCountVal: needCount,
    targetCountVal: targetCount,
    percentVal: percentVal,
    hideCountVal: hideCountVal,
    checkinTextVal: order.checkin && order.checkin.time ? formatDateTime(order.checkin.time) : '',
    canCancelVal: (order.status === 'matching' || order.status === 'grouped') && now < start
  });
}

/* ===================== 查询 / 详情 / 取消 ===================== */

async function list(ctx, group) {
  const me = ctx.user;
  if (!me) throw bizError(401, '请先登录');

  const GROUP_MAP = {
    all: null,
    matching: ['matching'],
    grouped: ['grouped', 'ongoing'],
    finished: ['finished', 'failed', 'cancelled']
  };
  const allow = GROUP_MAP[group] || GROUP_MAP.all;

  const all = await listAllOrders();
  let changed = false;
  const orders = all
    .filter((o) => o.userId === me.id)
    .filter((o) => !allow || allow.indexOf(o.status) > -1);

  // 同步状态（需要异步查询活动，逐个处理）
  for (const o of orders) {
    const before = o.status;
    await syncStatus(o);
    if (before !== o.status) {
      changed = true;
      await saveOrder(o);
    }
  }

  const decorated = await Promise.all(orders.map((o) => decorate(o, me)));
  decorated.sort((a, b) => b.createdAt - a.createdAt);

  return { list: decorated };
}

async function findOrderById(ctx, id) {
  const me = ctx.user;
  if (!me) throw bizError(401, '请先登录');
  const order = await findOrderDoc(id);
  if (!order) throw bizError(404, '订单不存在');
  if (order.userId !== me.id) throw bizError(403, '无权查看该订单');

  const before = order.status;
  await syncStatus(order);
  if (before !== order.status) {
    await saveOrder(order);
  }
  return await decorate(order, me);
}

async function cancelOrder(ctx, id) {
  const me = ctx.user;
  if (!me) throw bizError(401, '请先登录');
  const order = await findOrderDoc(id);
  if (!order) throw bizError(404, '订单不存在');
  if (order.userId !== me.id) throw bizError(403, '无权操作该订单');

  await syncStatus(order);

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
    refundAmount = Math.round(order.amount * 0.2 * 100) / 100;  // 20% 退款
    creditPenalty = 10;
    ruleText = '开场前 24~2 小时取消，退还 20%，扣信誉 10 分';
  } else {
    refundAmount = 0;
    creditPenalty = 10;
    ruleText = '开场前 2 小时内取消，不予退款，扣信誉 10 分';
  }

  if (order.kind === 'activity' && order.activityId) {
    try {
      await activitiesMod.cancelSelf(order.activityId, me.id);
    } catch (e) {}
  }

  if (creditPenalty > 0) {
    await usersMod.adjustCredit(me.id, -creditPenalty);
  }

  order.status = 'cancelled';
  order.cancelledAt = now;
  order.refundAmount = refundAmount;
  order.creditPenalty = creditPenalty;
  order.cancelRuleText = ruleText;
  await saveOrder(order);

  await messagesMod.pushMessage({
    userId: me.id,
    type: 'system',
    title: '订单已取消',
    desc: ruleText + (refundAmount > 0 ? '，退款 ¥' + refundAmount + ' 已原路返回。' : '。')
  });

  return await decorate(order, me);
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
async function checkinOrder(ctx, id, latitude, longitude, force) {
  const me = ctx.user;
  if (!me) throw bizError(401, '请先登录');
  const order = await findOrderDoc(id);
  if (!order) throw bizError(404, '订单不存在');
  if (order.userId !== me.id) throw bizError(403, '无权操作该订单');

  await syncStatus(order);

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

  // 距离校验：仅对 activityId 存在的活动（classic/theme 小队制 + 普通活动）做
  let forced = false;
  if (order.activityId) {
    let activity = null;
    try { activity = await activitiesMod.findById(order.activityId); } catch (e) { activity = null; }
    if (activity) {
      // 小队制：按用户 teamId 找小队经纬度；普通活动直接用 activity.locationGeo
      let targetLat = 0, targetLng = 0;
      const teamId = order.members && order.members.find((m) => m.id === me.id) && order.members.find((m) => m.id === me.id).teamId;
      if (teamId && Array.isArray(activity.teams)) {
        const team = activity.teams.find((t) => t.id === teamId);
        if (team && team.latitude && team.longitude) {
          targetLat = Number(team.latitude);
          targetLng = Number(team.longitude);
        }
      }
      // 非小队制但有 activity.locationGeo（普通活动 wx.chooseLocation 直接存活动级）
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
  await saveOrder(order);

  return await decorate(order, me);
}

/**
 * 按活动汇总签到信息：{ userId: { time, latitude, longitude } }
 * 供管理员活动成员列表展示签到时间与经纬度
 */
async function checkinMapForActivity(activityId) {
  try {
    const res = await col.where({ activityId: activityId }).limit(1000).get();
    const map = {};
    (res.data || []).forEach((o) => {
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
  } catch (e) {
    return {};
  }
}

/* ---------- 匹配失败退款 ---------- */

/**
 * 管理员「重置为待组队」联动：把已失败的订单恢复为组队中，
 * 否则订单文档停留在 failed，syncStatus 对 failed 直接返回，用户端永远显示组队失败。
 * @returns {Number} 被重置的订单数
 */
async function resetFailedMember(userId, activityId) {
  const all = await listAllOrders();
  const orders = all.filter((o) =>
    o.userId === userId &&
    o.kind === 'activity' &&
    o.activityId === activityId &&
    o.status === 'failed');

  let count = 0;
  for (const order of orders) {
    order.status = 'matching';
    order.refundAmount = 0;
    order.refunded = false;
    delete order.failedAt;
    delete order.cancelRuleText;
    await saveOrder(order);
    count += 1;
  }
  return count;
}

async function refundFailedMember(userId, activityId) {
  const all = await listAllOrders();
  const orders = all.filter((o) =>
    o.userId === userId &&
    o.kind === 'activity' &&
    o.activityId === activityId &&
    ['matching', 'grouped', 'ongoing'].indexOf(o.status) > -1);

  let refunded = false;
  for (const order of orders) {
    if (order.amount > 0) {
      order.status = 'failed';
      order.failedAt = Date.now();
      order.refundAmount = order.amount;
      order.cancelRuleText = '组队失败，报名费全额退还';
      refunded = true;
      await saveOrder(order);
      await messagesMod.pushMessage({
        userId: userId,
        type: 'system',
        title: '报名费已退还',
        desc: '由于匹配未成功，¥' + order.amount + ' 报名费已原路退回～'
      });
    } else {
      order.status = 'failed';
      order.failedAt = Date.now();
      order.refundAmount = 0;
      await saveOrder(order);
    }
  }
  return refunded;
}

/* ===================== 智能推荐 ===================== */

async function recommendations(ctx, seed) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  const myTags = user.tags || [];
  const shift = parseInt(seed, 10) || 0;

  let buddies = BUDDY_POOL.map((b) => {
    const sharedTags = b.tags.filter((t) => myTags.indexOf(t) > -1);
    let matchPercent;
    if (myTags.length === 0) {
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
  if (shift > 0) {
    const rotated = buddies.slice(shift % buddies.length).concat(buddies.slice(0, shift % buddies.length));
    buddies = rotated.map((b) => Object.assign({}, b, {
      matchPercent: Math.max(45, Math.min(96, b.matchPercent - (shift % 3) * 3))
    }));
  }
  buddies = buddies.slice(0, 4);

  const res = await activitiesMod.query({ status: 'open', page: 1, size: 30 });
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

/* ===================== 支付确权 ===================== */

/**
 * 确认订单支付：服务端主动查询微信支付状态，确权后 flip payStatus
 * - 纯服务端确权：不信任前端传任何"已支付"参数
 * - 幂等：已 paid 的订单直接返回成功
 * - 校验金额：微信侧 totalFee（分）必须等于订单 amount * 100
 */
async function confirmOrderPayment(ctx, id) {
  const me = ctx.user;
  if (!me) throw bizError(401, '请先登录');
  const order = await findOrderDoc(id);
  if (!order) throw bizError(404, '订单不存在');
  if (order.userId !== me.id) throw bizError(403, '无权操作该订单');

  // 幂等：已完成/免费订单直接返回
  if (order.payStatus === 'paid' || order.payStatus === 'free') {
    return await decorate(order, me);
  }

  if (order.payStatus !== 'unpaid') {
    throw bizError(5003, '订单当前状态不可确认支付（payStatus=' + order.payStatus + '）');
  }

  // 服务端查单
  const query = await payMod.queryPayment(order.orderNo);
  if (query.tradeState !== 'SUCCESS') {
    throw bizError(5004, '支付尚未完成（状态：' + query.tradeStateDesc + '）');
  }

  // 金额校验：微信返回 totalFee 单位为分
  const expectedFen = Math.round(Number(order.amount || 0) * 100);
  const actualFen = Number(query.totalFee || 0);
  if (expectedFen > 0 && actualFen !== expectedFen) {
    throw bizError(5005, '支付金额与订单不符');
  }

  // flip 状态
  order.payStatus = 'paid';
  order.payAt = Date.now();
  order.payTransactionId = (query.raw && query.raw.transactionId) || '';
  await saveOrder(order);

  // 对于活动订单，补调 signup 把用户加进活动 members 列表
  // （createActivityOrder 在 payStatus='unpaid' 时跳过了 signup，避免取消支付的用户占坑）
  console.log('[confirmOrderPayment] 订单 flip 后 kind=', order.kind, 'activityId=', order.activityId);
  if (order.kind === 'activity' && order.activityId) {
    try {
      const signupResult = await activitiesMod.signup(ctx, order.activityId, order.signupAnswers || null);
      const memberCount = signupResult && signupResult.members ? signupResult.members.length : '?';
      console.log('[confirmOrderPayment] ✅ signup 补调成功 activityId=', order.activityId, '活动成员数=', memberCount);
    } catch (signupErr) {
      console.error('[confirmOrderPayment] ❌ signup 补调失败 activityId=', order.activityId, 'err=', signupErr && signupErr.message);
    }
  } else {
    console.log('[confirmOrderPayment] 无需补调 signup（盲盒订单 / activityId 空）');
  }

  // 推送报名成功消息（unpaid 时被抑制了）
  await messagesMod.pushMessage({
    userId: order.userId,
    type: 'activity',
    title: '🎉 报名成功，组队中',
    desc: '「' + order.title + '」已支付 ¥' + order.amount + '，组队结果将第一时间通知你，开场前 24 小时解锁地点详情～'
  });

  return await decorate(order, me);
}

/* ===================== 管理员：支付管理 ===================== */

/**
 * 列出所有含 payStatus 的订单（含月卡订单），供管理员后台查看
 * 支持按 payStatus / kind / userId 过滤
 */
async function adminListPayments(ctx, filters) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  filters = filters || {};
  const page = Number(filters.page) || 1;
  const size = Math.min(Number(filters.size) || 20, 50);
  const skip = (page - 1) * size;

  const cond = {};
  // 只看有支付行为的订单（排除纯 free）
  if (filters.payStatus) cond.payStatus = filters.payStatus;
  else cond.payStatus = db.command.neq(null); // 有 payStatus 字段的订单

  if (filters.kind) cond.kind = filters.kind;
  if (filters.userId) cond.userId = filters.userId;

  // 同时包含月卡订单（kind=monthcard 也可能没有 payStatus，补上）
  // 简化：直接按 payStatus 非空 或 kind=monthcard 来筛
  const res = await col.where(db.command.or([
    cond.payStatus ? { payStatus: cond.payStatus } : { payStatus: db.command.neq(null) },
    { kind: 'monthcard' }
  ])).orderBy('createdAt', 'desc').skip(skip).limit(size).get();

  // 总条数
  const countRes = await col.where(db.command.or([
    { payStatus: db.command.neq(null) },
    { kind: 'monthcard' }
  ])).count();

  const list = (res.data || []).map((o) => ({
    id: o.id || o._id,
    orderNo: o.orderNo,
    userId: o.userId,
    kind: o.kind,
    title: o.title,
    amount: o.amount || 0,
    priceType: o.priceType,
    payStatus: o.payStatus || 'free',
    payAt: o.payAt || 0,
    payTransactionId: o.payTransactionId || '',
    status: o.status,
    createdAt: o.createdAt || 0
  }));

  return {
    list: list,
    total: countRes.total,
    page: page,
    size: size
  };
}

/**
 * 管理员手动退款：调用微信退款接口 + flip 订单 payStatus → 'refunded'
 * 幂等：已 refunded 的订单直接返回
 */
async function adminRefundOrder(ctx, id, refundAmountYuan, remark) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const order = await findOrderDoc(id);
  if (!order) throw bizError(404, '订单不存在');

  if (order.payStatus === 'refunded') {
    return { alreadyRefunded: true, order };
  }
  if (order.payStatus !== 'paid') {
    throw bizError(5003, '仅已支付订单可退款（当前状态=' + order.payStatus + '）');
  }

  // 退款金额默认为订单金额，可覆盖但不得超过订单金额
  const maxAmount = Number(order.amount || 0);
  let amount = refundAmountYuan != null ? Number(refundAmountYuan) : maxAmount;
  if (!amount || amount <= 0) amount = maxAmount;
  if (amount > maxAmount + 0.001) throw bizError(5005, '退款金额超过订单金额（¥' + maxAmount + '）');

  // 调微信退款（totalFee 必须传原订单金额，refundFee 是本次退的金额）
  const refundNo = order.orderNo + '_R' + Date.now();
  const refundRes = await payMod.refundPayment(
    order.orderNo,
    amount,        // 本次退款金额（元）
    refundNo,
    { totalFeeYuan: maxAmount }  // 原订单总金额（元）
  );
  if (refundRes.refundStatus !== 'SUCCESS') {
    throw bizError(5006, '微信退款接口调用失败：' + (refundRes.rawReturnMsg || refundRes.rawErrCodeDes || refundRes.error || '未知错误'));
  }

  // 只有微信侧受理成功才 flip 本地状态
  order.payStatus = 'refunded';
  order.refundAt = Date.now();
  order.refundAmount = amount;
  order.refundNo = refundNo;
  order.refundRemark = remark || '';
  order.refundStatus = refundRes.refundStatus || 'SUCCESS';
  await saveOrder(order);

  return {
    refundNo: refundNo,
    refundStatus: refundRes.refundStatus,
    refundAmount: amount,
    orderId: order.id
  };
}

/**
 * 用户自助退款（活动订单）
 * 退款规则（与前端 activity-detail.wxml 退改规则文案完全对齐）：
 *   - 组队中取消                → 全额退还（在 cancel 接口里按 status=matching 分支处理）
 *   - 活动开始前 24 小时以上     → 全额退还
 *   - 活动开始前 24 ~ 2 小时之间 → 退款 20% + 扣信誉 10 分
 *   - 活动开始前 2 小时以内 / 已开始 → 不可自助退款（由 cancel 接口走「不退 + 扣 10 分」分支）
 *   - 组队失败                   → 费用原路退还（由系统自动处理）
 *
 * 调用方：activity-detail 页「取消报名」按钮
 * POST /orders/:id/refund  { amount?: number } 可选，不传按规则自动计算
 */
async function selfRefundOrder(ctx, id, payload) {
  const me = ctx.user;
  payload = payload || {};
  if (!me) throw bizError(401, '请先登录');
  const order = await findOrderDoc(id);
  if (!order) throw bizError(404, '订单不存在');
  if (order.userId !== me.id) throw bizError(403, '无权操作该订单');

  // 退款前置状态检查
  if (order.payStatus === 'refunded') {
    return { alreadyRefunded: true, order };
  }
  if (order.payStatus !== 'paid') {
    throw bizError(5003, '仅已支付订单可退款（当前状态=' + order.payStatus + '）');
  }
  if (order.kind !== 'activity') {
    throw bizError(5003, '盲盒订单暂不支持自助退款，请联系管理员');
  }

  // 时间窗分段 → 自动决定退款金额 + 信誉扣减
  const startAt = order.startTime || 0;
  const hoursToStart = (startAt - Date.now()) / 3600000;
  const fullAmount = Number(order.amount || 0);
  let refundAmountYuan = fullAmount;
  let refundTier = 'full';
  let creditPenalty = 0;   // 信誉扣减分数

  if (hoursToStart >= 24) {
    // 段 A：开场前 24 小时以上 → 全额退（用户也可改期，但前端暂未做改期 UI）
    refundAmountYuan = fullAmount;
    refundTier = 'full';
    creditPenalty = 0;
  } else if (hoursToStart >= 2) {
    // 段 B：开场前 24 ~ 2 小时 → 退 20% + 扣信誉 10 分
    refundAmountYuan = Math.round(fullAmount * 0.2 * 100) / 100;
    refundTier = 'twenty_percent';
    creditPenalty = 10;
  } else {
    // 段 C：开场前 2 小时以内 / 已开始 → 不可自助退款，由 cancel 接口处理「不退 + 扣 10 分」
    const reason = hoursToStart < 0 ? '活动已开始' : '活动开始前 2 小时以内';
    throw bizError(5003, reason + '不可自助退款，请走取消报名流程');
  }

  // 允许前端显式传入金额，但不能超过规则上限（一般不使用，服务端自动算）
  if (payload.amount != null && payload.amount !== undefined) {
    const requested = Number(payload.amount);
    if (requested <= 0) throw bizError(5005, '退款金额必须大于 0');
    if (requested > refundAmountYuan + 0.001) {
      throw bizError(5005, '当前时间窗最高可退 ¥' + refundAmountYuan.toFixed(2));
    }
    refundAmountYuan = requested;
  }

  // 微信退款金额校验 + 沙箱测试订单兜底
  const totalFeeFen = Math.round(fullAmount * 100);
  const refundFeeFen = Math.round(refundAmountYuan * 100);
  if (refundFeeFen <= 0) {
    throw bizError(5005, '退款金额无效（¥' + refundAmountYuan + '）');
  }
  if (refundFeeFen > totalFeeFen) {
    throw bizError(5005, '退款金额 ¥' + refundAmountYuan + ' 不能超过原订单金额 ¥' + fullAmount);
  }

  // 预生成退款单号（skip 微信的沙箱订单也要用）
  const refundNo = order.orderNo + '_R' + Date.now();

  // 沙箱测试订单兜底（金额 ≤¥1 或 全额退）：跳过真实微信退款，直接本地 flip 状态
  // 正式环境里次卡 ¥19 / 月卡 ¥29 远大于 ¥1，不会命中这个兜底
  const SKIP_WECHAT_REFUND = fullAmount <= 1 || refundTier === 'full';
  let refundStatus = '';
  if (SKIP_WECHAT_REFUND) {
    console.log('[selfRefundOrder] 🛑 沙箱测试订单 ¥' + fullAmount + '（' + refundTier + '），跳过真实微信退款，直接 flip payStatus');
    refundStatus = 'SKIPPED';
  } else {
    // 正式链路：调微信退款。totalFee 必须是原订单总金额（元），微信 V2 硬性要求
    const refundRes = await payMod.refundPayment(
      order.orderNo,
      refundAmountYuan,
      refundNo,
      { totalFeeYuan: fullAmount }
    );
    console.log('[selfRefundOrder] 时间窗 hoursToStart=', hoursToStart.toFixed(1),
      'tier=', refundTier, 'refund=', refundAmountYuan, '微信返回:', JSON.stringify(refundRes));
    if (refundRes.refundStatus !== 'SUCCESS') {
      throw bizError(5006, '微信退款接口调用失败：' + (refundRes.rawReturnMsg || refundRes.rawErrCodeDes || refundRes.error || '未知错误'));
    }
    refundStatus = refundRes.refundStatus || 'SUCCESS';
  }

  // flip 状态（无论是否调了微信）
  order.payStatus = 'refunded';
  order.refundAt = Date.now();
  order.refundAmount = refundAmountYuan;
  order.refundNo = refundNo;
  order.refundStatus = refundStatus;
  order.refundTier = refundTier;
  await saveOrder(order);

  // 同时把用户从活动 members 列表里移除（signup 的反操作）
  if (order.activityId) {
    try {
      await activitiesMod.removeMember(ctx, order.activityId, me.id, { isInternal: true });
      console.log('[selfRefundOrder] 用户从活动移除 activityId=', order.activityId);
    } catch (e) {
      console.error('[selfRefundOrder] removeMember 失败:', e.message);
    }
  }

  // 信誉扣减（段 B 退 20% → 扣 10 分；段 A 全额退 → 不扣）
  if (creditPenalty > 0) {
    try {
      await usersMod.adjustCredit(ctx.user.id, -creditPenalty, '取消报名扣减信誉');
      order.creditPenalty = creditPenalty;
      await saveOrder(order);
      console.log('[selfRefundOrder] 信誉扣减 -', creditPenalty);
    } catch (e) {
      console.error('[selfRefundOrder] 信誉扣减失败:', e.message);
    }
  }

  return {
    refundNo: refundNo,
    refundStatus: refundStatus,    // ← 用外面统一的 refundStatus（skip 时是 'SKIPPED'，不 skip 时是微信返回值）
    refundAmount: refundAmountYuan,
    refundTier: refundTier,
    tierLabel: refundTier === 'full' ? '全额退款' : (refundTier === 'twenty_percent' ? '20% 退款' : '退款'),
    creditPenalty: creditPenalty,
    orderId: order.id
  };
}

/**
 * 管理员手动修改用户签到状态
 * @param {'checkin'|'uncheckin'} op
 */
async function adminMemberCheckin(ctx, activityId, userId, op) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const all = await listAllOrders();
  const orders = all.filter((o) =>
    o.userId === userId &&
    o.kind === 'activity' &&
    o.activityId === activityId);
  if (orders.length === 0) throw bizError(1404, '该用户未报名此活动');

  const now = Date.now();
  const modified = [];
  for (const order of orders) {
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
    await saveOrder(order);
  }

  return { success: true, modifiedCount: modified.length };
}

module.exports = {
  createBlindOrder,
  createActivityOrder,
  confirmOrderPayment,
  adminListPayments,
  adminRefundOrder,
  selfRefundOrder,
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
