// lib/activities.js —— 云数据库版活动与报名
// type：classic 经典局 / theme 主题活动局
// status：open 报名中 / full 满员 / closed 已截止
// 报名记录 member.status：pending 待筛选 / selected 已入选 / rejected 未入选
const { db, ACTIVITIES } = require('./db');
const { bizError } = require('./util');
const usersMod = require('./users');
const messagesMod = require('./messages');
const sensitive = require('./sensitive');
const avatarUrl = require('./avatar-url');

const col = db.collection(ACTIVITIES);

/* ---------------- 基础工具 ---------------- */

async function getActivity(id) {
  try {
    const res = await col.doc(id).get();
    return res.data;
  } catch (e) {
    return null;
  }
}

async function requireActivity(id) {
  const activity = await getActivity(id);
  if (!activity) throw bizError(404, '活动不存在或已下线');
  return activity;
}

async function listAllActivities() {
  const res = await col.limit(1000).get();
  return res.data || [];
}

// 保存活动的成员与派生状态（成员内嵌为数组，整体替换）
async function saveMembersState(activity) {
  await col.doc(activity._id).update({
    data: {
      members: activity.members,
      joinedCount: activity.joinedCount,
      status: activity.status
    }
  });
}

/**
 * 批量解析活动列表中 host / members 的 cloud:// 头像为临时 HTTPS 链接，
 * 保证云存储为「仅创建者可读写」时头像仍对所有用户可见。
 */
async function resolveAvatarsForList(list) {
  const ids = [];
  list.forEach((activity) => {
    if (activity.host && activity.host.avatar) ids.push(activity.host.avatar);
    (activity.members || []).forEach((m) => {
      if (m.avatar) ids.push(m.avatar);
    });
  });
  const map = await avatarUrl.resolveFileIds(ids);
  list.forEach((activity) => {
    if (activity.host && map[activity.host.avatar]) {
      activity.host.avatar = map[activity.host.avatar];
    }
    (activity.members || []).forEach((m) => {
      if (map[m.avatar]) m.avatar = map[m.avatar];
    });
  });
}

function recomputeStatus(activity) {
  // failed / rejected 状态视为不占名额
  const activeCount = activity.members.filter((m) => m.status !== 'rejected' && m.status !== 'failed').length;
  activity.joinedCount = activeCount;
  // 已过开场时间：一律截止，不再按人数回到报名中/满员
  if (activity.startTime && Date.now() >= activity.startTime) {
    activity.status = 'closed';
    // 同步 settle 未确定的成员（pending → 组队制变 failed，普通主题局变 rejected），
    // 与 syncStatusByTime / settleMembersOnClose 语义一致，保证成员状态不会卡在 pending。
    settleMembersOnClose(activity);
    return;
  }
  if (activeCount >= activity.maxCount) {
    activity.status = 'full';
  } else {
    // 未满员 + 活动时间未到 = 开放报名（不受之前状态影响，管理员延期后可从 closed 重开）
    activity.status = 'open';
  }
}

/**
 * 活动开场（截止）时，仍未确定组队的成员同步为失败：
 * 组队制活动（随遇盲盒局 / 同频限定局）pending → failed（移出小队）；
 * 普通主题局 pending → rejected（未入选）。
 * 与订单时间轴"开场未成团即失败"的语义一致，避免成员仍显示组队中。
 */
function settleMembersOnClose(activity) {
  const now = Date.now();
  // 组队制活动（经典盲盒局 classic + 主题盲盒局 theme）pending 变 failed，
  // 非组队制（固定 fee 活动）pending 变 rejected
  // 注：theme 活动 vip 已在 create/update 时强制为 true，这里显式加上 type 判定
  // 以避免未来管理员手动关 vip（违反规则）时导致判定错乱
  const teamBased = activity.type === 'classic' || activity.type === 'theme';
  (activity.members || []).forEach((m) => {
    if (m.status !== 'pending') return;
    m.status = teamBased ? 'failed' : 'rejected';
    m.failedAt = now;
    if (teamBased && m.teamId) {
      const team = (activity.teams || []).find((t) => t.id === m.teamId);
      if (team) team.memberIds = (team.memberIds || []).filter((id) => id !== m);
      m.teamId = '';
    }
  });
  if (teamBased) {
    activity.teams = (activity.teams || []).filter((t) => (t.memberIds || []).length > 0);
  }
  activity.joinedCount = (activity.members || [])
    .filter((m) => m.status !== 'rejected' && m.status !== 'failed').length;
}

/**
 * 按时间刷新单个活动状态：开场时间已过且尚未关闭时，置为已截止，
 * 并同步未确定组队的成员状态。
 * @returns {Boolean} 是否发生状态变更
 */
function syncStatusByTime(activity) {
  if (!activity || activity.status === 'closed') return false;
  if (activity.startTime && Date.now() >= activity.startTime) {
    activity.status = 'closed';
    settleMembersOnClose(activity);
    return true;
  }
  return false;
}

function countByStatus(activity) {
  const summary = { pending: 0, selected: 0, rejected: 0, matched: 0, failed: 0 };
  activity.members.forEach((m) => {
    const key = summary[m.status] !== undefined ? m.status : 'pending';
    summary[key] += 1;
  });
  return summary;
}

function normalizeFee(feeType, amount, customText) {
  const num = Math.max(0, Number(amount) || 0);
  if (feeType === 'free') {
    return { type: 'free', amount: 0, text: '免费' };
  }
  if (feeType === 'aa') {
    return { type: 'aa', amount: num, text: num ? 'AA 人均约 ¥' + num : '费用 AA' };
  }
  if (feeType === 'custom') {
    // 自定义费用说明：管理员手动输入的文字原样展示（如「现场 AA，多退少补」）
    const text = String(customText || '').trim().slice(0, 20) || '费用面议';
    return { type: 'custom', amount: 0, text: text };
  }
  return { type: 'fixed', amount: num, text: '人均 ¥' + num };
}

// 清洗随遇盲盒局的报名信息设置
function cleanStrList(list, limit) {
  const seen = {};
  return (Array.isArray(list) ? list : [])
    .map((s) => String(s || '').trim())
    .filter((s) => s && !seen[s] && (seen[s] = true))
    .slice(0, limit || 5);
}

// 清洗活动介绍配图：仅接受字符串（cloud:// fileID / https 链接 / 本地路径），最多 6 张
function cleanImageList(list) {
  return (Array.isArray(list) ? list : [])
    .map((s) => String(s || '').trim())
    .filter((s) => s)
    .slice(0, 6);
}

function normalizeSignupConfig(raw) {
  raw = raw && typeof raw === 'object' ? raw : {};
  const locations = cleanStrList(raw.locations, 5);
  const prices = cleanStrList(raw.prices, 5);
  const dietaryOptions = cleanStrList(raw.dietaryOptions, 8);
  let minSelect = parseInt(raw.minSelect, 10);
  if (!minSelect || minSelect < 1) minSelect = 1;
  if (locations.length) minSelect = Math.min(minSelect, locations.length);
  return {
    locations: locations,
    minSelect: minSelect,
    prices: prices,
    dietaryEnabled: raw.dietaryEnabled !== false,
    dietaryOptions: dietaryOptions
  };
}

async function genActivityId(type) {
  const prefix = type === 'theme' ? 'a_t_' : 'a_c_';
  const list = await listAllActivities();
  let max = 0;
  list.forEach((item) => {
    if (item.id.indexOf(prefix) === 0) {
      const num = parseInt(item.id.slice(prefix.length), 10);
      if (num > max) max = num;
    }
  });
  const next = max + 1;
  return prefix + (next < 10 ? '0' + next : '' + next);
}

function validatePayload(payload, membersLength, isUpdate) {
  membersLength = membersLength || 0;
  if (!payload || !payload.title || !String(payload.title).trim()) {
    return '请填写活动标题';
  }
  // location 不再强制必填：classic / theme 活动由管理员组队时为每个小队单独配置地址和暗号；
  // 仅非小队制活动（固定 fee 等）仍要求 location。
  const isTeamBased = payload.type === 'classic' || payload.type === 'theme';
  if (!isTeamBased && (!payload.location || !String(payload.location).trim())) {
    return '请填写活动地点';
  }
  // 编辑时跳过时间校验，避免过期活动保存失败
  if (!isUpdate && (!payload.startTime || isNaN(Number(payload.startTime)))) {
    return '请选择活动时间';
  }
  const maxCount = parseInt(payload.maxCount, 10);
  if (!maxCount || maxCount < 2) {
    return '人数上限至少为 2 人';
  }
  if (maxCount > 100) {
    return '人数上限最多 100 人';
  }
  if (maxCount < membersLength) {
    return '人数上限不能少于已报名人数（' + membersLength + ' 人）';
  }
  if (payload.feeType === 'custom') {
    if (!payload.feeText || !String(payload.feeText).trim()) {
      return '请填写自定义费用说明';
    }
  } else if ((payload.feeType === 'aa' || payload.feeType === 'fixed') &&
      (!payload.feeAmount || Number(payload.feeAmount) <= 0)) {
    return '请填写正确的费用金额';
  }
  return '';
}

/* ---------------- 查询 ---------------- */

async function query(params) {
  params = params || {};
  // 读取时先按时间刷新状态（必须在 status 筛选之前），变更则持久化
  const all = await listAllActivities();
  for (const item of all) {
    const stateChanged = syncStatusByTime(item);
    if (stateChanged) await saveMembersState(item);
    // 自愈：设置过虚拟人数但缺基数（旧版本数据）→ 补记当前实际为基数，
    // 此后展示数 = 虚拟基数 +（实际 - 基数），随报名/取消联动
    if ((item.displayJoinedCount || 0) > 0 && typeof item.displayBaseCount !== 'number') {
      item.displayBaseCount = item.joinedCount || 0;
      await col.doc(item._id).update({ data: { displayBaseCount: item.displayBaseCount } });
    }
  }

  let list = all;

  if (params.type) list = list.filter((item) => item.type === params.type);
  if (params.status) list = list.filter((item) => item.status === params.status);
  // 月卡专属筛选（主题专区使用），vip=true 时仅保留主题月卡活动，随遇盲盒局 vip=false 被排除
  if (params.vip === 'true' || params.vip === true) {
    list = list.filter((item) => item.vip === true);
  }
  if (params.relation === 'joined' && params.userId) {
    list = list.filter((item) => item.members.some((m) => m.id === params.userId));
  }
  if (params.relation === 'created' && params.userId) {
    list = list.filter((item) => item.host.id === params.userId);
  }

  list.sort((a, b) => a.startTime - b.startTime);

  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const size = parseInt(params.size, 10) || 5;
  const start = (page - 1) * size;

  const pageList = list.slice(start, start + size);
  // 头像统一换成跨用户可访问的临时链接
  await resolveAvatarsForList(pageList);
  // 活动介绍配图同样批量换取临时链接（自动去重）
  const allDescIds = [];
  pageList.forEach((a) => { if (Array.isArray(a.descImages)) allDescIds.push.apply(allDescIds, a.descImages); });
  if (allDescIds.length) {
    const allDescMap = await avatarUrl.resolveFileIds(allDescIds);
    if (Object.keys(allDescMap).length) {
      pageList.forEach((a) => {
        if (Array.isArray(a.descImages)) {
          a.descImages = a.descImages.map((u) => allDescMap[u] || u);
        }
      });
    }
  }
  return {
    list: pageList,
    total: list.length,
    page: page,
    size: size,
    hasMore: start + size < list.length
  };
}

async function findById(id) {
  const activity = await requireActivity(id);
  // 读取单条活动时先按时间刷新——避免 DB 里 status 还是 'open' 但 startTime 已过的情况，
  // 否则 createActivityOrder / signup 等调用方的 status 检查会被绕过。
  if (syncStatusByTime(activity)) {
    try {
      await saveMembersState(activity);
    } catch (e) {
      // 读路径上写失败不应该打断读取，静默记录即可
      console.error('[activities.findById] saveMembersState failed:', e && e.message);
    }
  }
  return activity;
}

/**
 * 详情展示装饰：用账号库最新资料（昵称/头像/性别等）合并进 host 与成员快照，
 * 避免历史报名快照缺性别等新增字段导致头像性别圆圈不生效。
 * 仅用于 GET /activities/:id 展示，不回写数据库。
 */
async function decorateForDetail(id, ctx) {
  const activity = await requireActivity(id);
  // 读取详情时按时间刷新：过了开场时间即显示已截止，并同步成员状态
  const stateChanged = syncStatusByTime(activity);
  // 虚拟人数基数自愈（同 query 口径）
  let baseFixed = false;
  if ((activity.displayJoinedCount || 0) > 0 && typeof activity.displayBaseCount !== 'number') {
    activity.displayBaseCount = activity.joinedCount || 0;
    baseFixed = true;
  }
  if (stateChanged) await saveMembersState(activity);
  if (baseFixed) {
    await col.doc(activity._id).update({ data: { displayBaseCount: activity.displayBaseCount } });
  }
  try {
    const accounts = await usersMod.listAll();
    const accountMap = {};
    accounts.forEach((account) => { accountMap[account.id] = account; });
    const mergeOne = (m) => {
      const account = accountMap[m.id];
      if (!account) return m;
      return Object.assign({}, m, {
        nickname: account.nickname,
        avatar: usersMod.normalizeAvatar(account.avatar, '🐹'),
        gender: account.gender || m.gender || '',
        bio: account.bio || m.bio || '',
        tags: account.tags || m.tags || []
      });
    };
    if (activity.host && activity.host.id) activity.host = mergeOne(activity.host);
    activity.members = (activity.members || []).map(mergeOne);
  } catch (e) {
    // 账号库合并失败时退回原始快照，不影响详情展示
  }
  // host / members 头像换成跨用户可访问的临时链接
  await resolveAvatarsForList([activity]);

  // 活动介绍配图同样批量换取临时链接（复用头像工具）
  const descAll = (activity.descImages || []).slice();
  const descCloudIds = descAll.filter((u) => typeof u === 'string' && /^cloud:\/\//i.test(u));
  console.log('[ACTIVITY-DESC] 原始=', descAll.slice(0, 2), 'cloud//数=', descCloudIds.length);
  if (descCloudIds.length) {
    const descMap = await avatarUrl.resolveFileIds(descCloudIds);
    activity.descImages = descAll.map((u) => descMap[u] || u);
    console.log('[ACTIVITY-DESC] 换后=', activity.descImages.slice(0, 2));
  } else {
    console.log('[ACTIVITY-DESC] 跳过：没有 cloud:// 的 descImages');
  }

  // 小队群二维码同样批量换取临时链接（team.groupQr 存的是 cloud:// fileID）
  const teamsWithQr = Array.isArray(activity.teams) ? activity.teams.filter((t) => t && t.groupQr) : [];
  if (teamsWithQr.length) {
    const qrIds = teamsWithQr
      .map((t) => t.groupQr)
      .filter((u) => typeof u === 'string' && /^cloud:\/\//i.test(u));
    if (qrIds.length) {
      const qrMap = await avatarUrl.resolveFileIds(qrIds);
      activity.teams = (activity.teams || []).map((t) => {
        if (t && t.groupQr && qrMap[t.groupQr]) {
          return Object.assign({}, t, { groupQr: qrMap[t.groupQr] });
        }
        return t;
      });
      console.log('[ACTIVITY-TEAMS] groupQr resolve 完成，共 ' + qrIds.length + ' 个 cloud:// 被替换');
    }
  }

  // 附带当前登录用户的云端真实 id，前端用它比对 members（避免本地 mock id ≠ 云端 id 的不一致）
  activity._meUserId = (ctx && ctx.user && ctx.user.id) || '';
  return activity;
}

/* ---------------- 报名 ---------------- */

async function signup(ctx, activityId, signupAnswers) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  if (await usersMod.isBanned(user.id)) {
    throw bizError(1004, '你已被禁止报名活动，如有疑问请联系管理员');
  }
  if (!usersMod.isProfileComplete(user)) {
    throw bizError(1005, '请先完善手机号与性别后再报名');
  }

  const activity = await requireActivity(activityId);
  // 重要：报名前先按时间刷新活动状态——如果 startTime 已过，必须先置为 closed + settle 成员，
  // 否则后面的 status !== 'closed' 检查会被绕过，用户得以报名一个已开场的活动，
  // 随后 syncStatus 检测到 now >= start → markFailed，订单直接变成「组队失败」。
  syncStatusByTime(activity);
  // 报名信息（如特殊忌口「其他」自由文本）敏感词拦截
  sensitive.assertDeepClean(signupAnswers, '报名信息');
  const exist = activity.members.find((m) => m.id === user.id);
  if (exist) {
    // 已有报名记录，按当前状态给出准确提示（盲盒局/同频局为组队制，主题局为筛选制）
    if (exist.status === 'selected' || exist.status === 'matched') {
      throw bizError(1001, '您已组队成功，请准时参加');
    }
    if (exist.status === 'rejected' || exist.status === 'failed') {
      throw bizError(1001, '很遗憾，本次组队失败');
    }
    throw bizError(1001, '您已报名，组队中');
  }
  if (activity.status === 'full') throw bizError(1002, '名额已满');
  if (activity.status === 'closed') throw bizError(1003, '活动已截止报名');

  activity.members.push({
    id: user.id,
    nickname: user.nickname,
    avatar: usersMod.normalizeAvatar(user.avatar, '🐹'),
    gender: user.gender || '',
    tags: user.tags || [],
    status: 'pending',
    applyTime: Date.now(),
    signupAnswers: signupAnswers || null
  });
  recomputeStatus(activity);
  await saveMembersState(activity);
  return activity;
}

/**
 * 把某用户的最新资料同步到所有活动的成员 / 发起人快照
 */
async function syncUserById(userId) {
  if (!userId) return;
  const account = await usersMod.findById(userId);
  if (!account) return;
  const pub = usersMod.toPublic(account);
  const list = await listAllActivities();
  for (const activity of list) {
    let changed = false;
    activity.members.forEach((m) => {
      if (m.id === userId) {
        m.nickname = pub.nickname;
        m.avatar = pub.avatar;
        m.gender = pub.gender || '';
        m.tags = pub.tags || [];
        changed = true;
      }
    });
    if (activity.host.id === userId) {
      activity.host.nickname = pub.nickname;
      activity.host.avatar = pub.avatar;
      activity.host.gender = pub.gender || '';
      activity.host.tags = pub.tags || [];
      changed = true;
    }
    if (changed) {
      await col.doc(activity._id).update({
        data: { members: activity.members, host: activity.host }
      });
    }
  }
}

async function syncMember(user) {
  if (user) await syncUserById(user.id);
}

/* ---------------- 管理员：报名成员 ---------------- */

async function listMembers(ctx, activityId) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);

  const accounts = await usersMod.listAll();
  const accountMap = {};
  accounts.forEach((account) => { accountMap[account.id] = account; });

  const summary = countByStatus(activity);
  const teamSummaryResult = teamSummary(activity);
  // 签到信息：{ userId: { time, latitude, longitude } }（懒加载避免循环依赖）
  const checkinMap = await require('./orders').checkinMapForActivity(activityId);
  const teamIdToName = {};
  teamSummaryResult.teams.forEach((t) => { teamIdToName[t.id] = t.name; });

  const members = activity.members.map((member, index) => {
    const account = accountMap[member.id];
    // Object.assign 里不能让 activity.members[i] 的脏 checkin 污染 merged
    // 必须用显式字段白名单，checkin 从 checkinMap 统一注入
    const baseSrc = account
      ? {
        nickname: account.nickname,
        avatar: usersMod.normalizeAvatar(account.avatar, '🐹'),
        gender: account.gender || '',
        tags: account.tags || [],
        bio: account.bio || '',
        phone: account.phone || '',
        role: account.role || 'user',
        banned: !!account.banned
      }
      : {
        gender: member.gender || '',
        bio: member.bio || '',
        phone: '',
        role: 'user',
        banned: false
      };
    const merged = Object.assign({}, member, baseSrc);
    // 从 checkinMap 统一注入签到信息，覆盖任何可能从 activity.members 快照带过来的脏 checkin
    merged.checkin = checkinMap[member.id] || null;
    merged.order = index + 1;
    merged.signupStatus = member.status || 'pending';
    merged.teamName = member.teamId ? (teamIdToName[member.teamId] || '') : '';
    return merged;
  });

  // 成员头像换成跨用户可访问的临时链接
  const avatarMap = await avatarUrl.resolveFileIds(members.map((m) => m.avatar));
  members.forEach((m) => {
    if (avatarMap[m.avatar]) m.avatar = avatarMap[m.avatar];
  });

  return {
    activity: {
      id: activity.id,
      title: activity.title,
      type: activity.type,
      vip: !!activity.vip,
      category: activity.category || '',
      cover: activity.cover,
      status: activity.status,
      joinedCount: activity.joinedCount,
      maxCount: activity.maxCount,
      minCount: activity.minCount || 2,
      pendingCount: summary.pending,
      selectedCount: summary.selected,
      rejectedCount: summary.rejected,
      matchedCount: summary.matched,
      failedCount: summary.failed,
      teams: teamSummaryResult.teams
    },
    teams: teamSummaryResult.teams,
    members: members
  };
}

async function setMemberStatus(ctx, activityId, userId, status) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  if (['pending', 'selected', 'rejected'].indexOf(status) === -1) {
    throw bizError(1401, '筛选状态不合法');
  }

  const activity = await requireActivity(activityId);
  const member = activity.members.find((item) => item.id === userId);
  if (!member) throw bizError(1404, '该用户未报名此活动');

  if (member.status === status) {
    return {
      activity: { id: activity.id, status: activity.status, joinedCount: activity.joinedCount },
      member: { id: userId, signupStatus: status }
    };
  }

  const willOccupy = status !== 'rejected';
  if (willOccupy && member.status === 'rejected') {
    const currentActive = activity.members
      .filter((m) => m.id !== userId && m.status !== 'rejected').length;
    if (currentActive + 1 > activity.maxCount) {
      throw bizError(1405, '入选名额已满（上限 ' + activity.maxCount + ' 人），无法恢复');
    }
  }

  member.status = status;
  recomputeStatus(activity);
  await saveMembersState(activity);

  // 筛选结果站内通知（普通主题局筛选制；组队制活动走小队接口，不经此通知）
  const account = await usersMod.findById(userId);
  if (account) {
    const noticeMap = {
      selected: {
        title: '恭喜你组队成功 🎉',
        desc: '你报名的「' + activity.title + '」已组队成功，请准时到场，开饭时间记得查看活动详情哦～'
      },
      rejected: {
        title: '本次组队失败',
        desc: '很遗憾，「' + activity.title + '」本次组队未成功，期待与你在下一场饭局相遇～'
      },
      pending: {
        title: '报名状态已更新为组队中',
        desc: '你在「' + activity.title + '」的报名已重新进入组队流程，请耐心等待组队结果。'
      }
    };
    await messagesMod.pushMessage({
      userId: userId,
      type: 'activity',
      title: noticeMap[status].title,
      desc: noticeMap[status].desc
    });
  }

  return {
    activity: { id: activity.id, status: activity.status, joinedCount: activity.joinedCount },
    member: { id: userId, signupStatus: status }
  };
}

async function removeMember(ctx, activityId, userId, opts) {
  opts = opts || {};
  // 内部调用（如 selfRefundOrder 退款自动移除）允许跳过 admin 检查
  if (!opts.isInternal && !ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);
  const idx = activity.members.findIndex((member) => member.id === userId);
  if (idx === -1 && !opts.isInternal) throw bizError(1404, '该用户未报名此活动');
  if (idx === -1 && opts.isInternal) return { success: true, alreadyNotMember: true };

  activity.members.splice(idx, 1);
  recomputeStatus(activity);
  await saveMembersState(activity);

  return {
    success: true,
    removedId: userId,
    joinedCount: activity.joinedCount,
    status: activity.status
  };
}

/* ---------------- 管理员：增删改 ---------------- */

async function create(ctx, payload) {
  const admin = ctx.admin;
  if (!admin) throw bizError(403, '无管理员权限');

  const error = validatePayload(payload, 0);
  if (error) throw bizError(1201, error);

  const type = payload.type === 'theme' ? 'theme' : 'classic';
  // type=theme 活动强制 vip=true（主题盲盒局为月卡专属）
  const vip = type === 'theme' ? true : !!payload.vip;
  let themeTags = [];
  if (type === 'theme' && Array.isArray(payload.themeTags)) {
    const seen = {};
    themeTags = payload.themeTags
      .map((tag) => String(tag || '').trim())
      .filter((tag) => tag && !seen[tag] && (seen[tag] = true))
      .slice(0, 5);
  }

  const id = await genActivityId(type);
  const activity = {
    _id: id,
    id: id,
    type: type,
    status: payload.status === 'closed' ? 'closed' : 'open',
    cover: String(payload.cover || (type === 'theme' ? '🎉' : '🐹')).trim() || '🐹',
    title: String(payload.title).trim(),
    themeTags: themeTags,
    host: {
      id: admin.id,
      nickname: admin.nickname,
      avatar: admin.avatar,
      gender: admin.gender || '',
      tags: admin.tags || [],
      bio: admin.bio || ''
    },
    startTime: Number(payload.startTime),
    location: String(payload.location).trim(),
    fee: normalizeFee(payload.feeType, payload.feeAmount, payload.feeText),
    maxCount: parseInt(payload.maxCount, 10),
    minCount: parseInt(payload.minCount, 10) || 2,
    vip: vip,
    // 学生专属标签：classic 或 theme（此时 vip 必为 true）可设置
    studentOnly: (type === 'classic' || type === 'theme') ? !!payload.studentOnly : false,
    category: String(payload.category || '').trim(),
    questions: Array.isArray(payload.questions) ? payload.questions : [],
    topicCards: Array.isArray(payload.topicCards) ? payload.topicCards : [],
    signupConfig: normalizeSignupConfig(payload.signupConfig || {}),
    teams: [],
    members: [],
    joinedCount: 0,
    displayJoinedCount: 0,
    desc: String(payload.desc || '').trim() || '暂无更多介绍，到现场见！',
    descImages: cleanImageList(payload.descImages),
    createTime: Date.now()
  };

  await col.add({ data: activity });
  return activity;
}

async function update(ctx, id, patch) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(id);
  patch = patch || {};

  const candidate = {
    type: patch.type !== undefined ? patch.type : activity.type,
    title: patch.title !== undefined ? patch.title : activity.title,
    location: patch.location !== undefined ? patch.location : activity.location,
    startTime: patch.startTime !== undefined ? patch.startTime : activity.startTime,
    maxCount: patch.maxCount !== undefined ? patch.maxCount : activity.maxCount,
    feeType: patch.feeType !== undefined ? patch.feeType : activity.fee.type,
    feeAmount: patch.feeAmount !== undefined ? patch.feeAmount : activity.fee.amount,
    feeText: patch.feeText !== undefined ? patch.feeText : activity.fee.text
  };
  const error = validatePayload(candidate, activity.members.length, true);
  if (error) throw bizError(1201, error);

  const updateData = {};
  if (patch.type === 'theme' || patch.type === 'classic') {
    activity.type = patch.type;
    updateData.type = patch.type;
  }
  if (patch.cover !== undefined && String(patch.cover).trim()) {
    updateData.cover = String(patch.cover).trim();
  }
  if (patch.title !== undefined) updateData.title = String(patch.title).trim();
  if (patch.location !== undefined) updateData.location = String(patch.location).trim();
  if (patch.startTime !== undefined) {
    updateData.startTime = Number(patch.startTime);
    activity.startTime = Number(patch.startTime);  // 同步更新 activity 对象，保证后续 recomputeStatus 用新时间重算状态
  }
  if (patch.desc !== undefined) {
    updateData.desc = String(patch.desc).trim() || activity.desc;
  }
  if (Array.isArray(patch.descImages)) {
    updateData.descImages = cleanImageList(patch.descImages);
  }
  if (patch.minCount !== undefined) {
    updateData.minCount = parseInt(patch.minCount, 10) || 2;
  }
  if (patch.vip !== undefined) {
    // type=theme 活动强制 vip=true，禁止 patch 关闭
    updateData.vip = activity.type === 'theme' ? true : !!patch.vip;
  }
  if (patch.studentOnly !== undefined) {
    updateData.studentOnly = !!patch.studentOnly;
  }
  if (patch.category !== undefined) {
    updateData.category = String(patch.category || '').trim();
  }
  if (Array.isArray(patch.questions)) {
    updateData.questions = patch.questions;
  }
  if (Array.isArray(patch.topicCards)) {
    updateData.topicCards = patch.topicCards;
  }
  if (patch.signupConfig !== undefined && patch.signupConfig && typeof patch.signupConfig === 'object') {
    updateData.signupConfig = normalizeSignupConfig(patch.signupConfig);
  }
  if (patch.feeType !== undefined) {
    activity.fee = normalizeFee(
      patch.feeType,
      patch.feeAmount !== undefined ? patch.feeAmount : activity.fee.amount,
      patch.feeText !== undefined ? patch.feeText : activity.fee.text
    );
    updateData.fee = activity.fee;
  } else if (patch.feeAmount !== undefined) {
    activity.fee = normalizeFee(activity.fee.type, patch.feeAmount);
    updateData.fee = activity.fee;
  }
  if (patch.maxCount !== undefined) {
    updateData.maxCount = parseInt(patch.maxCount, 10);
    activity.maxCount = updateData.maxCount;
  }

  if (activity.type === 'theme' && Array.isArray(patch.themeTags)) {
    const seen = {};
    updateData.themeTags = patch.themeTags
      .map((tag) => String(tag || '').trim())
      .filter((tag) => tag && !seen[tag] && (seen[tag] = true))
      .slice(0, 5);
  } else if (activity.type === 'classic') {
    updateData.themeTags = [];
  }

  if (patch.status === 'open' || patch.status === 'closed') {
    activity.status = patch.status;
  }
  // 用最新字段重算人数/状态
  if (updateData.maxCount) activity.maxCount = updateData.maxCount;
  recomputeStatus(activity);
  updateData.status = activity.status;
  updateData.joinedCount = activity.joinedCount;

  await col.doc(activity._id).update({ data: updateData });
  return requireActivity(id);
}

/**
 * 设置活动展示报名人数（仅管理员）
 * count 为 0 时表示清除人为设置，回退到实际报名人数。
 * 设置时同步记录当前实际报名人数为基数（displayBaseCount），
 * 用户侧展示数 = 虚拟基数 +（当前实际 - 基数），随报名/取消同步增减。
 */
async function setDisplayJoinedCount(ctx, id, count) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await getActivity(id);
  if (!activity) throw bizError(404, '活动不存在或已下线');
  const next = Math.max(0, Math.min(9999, parseInt(count, 10) || 0));
  const updateData = { displayJoinedCount: next };
  if (next > 0) {
    updateData.displayBaseCount = activity.joinedCount || 0;
  } else {
    updateData.displayBaseCount = 0;
  }
  await col.doc(activity._id).update({ data: updateData });
  return { id: activity.id, displayJoinedCount: next, joinedCount: activity.joinedCount };
}

async function remove(ctx, id) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await getActivity(id);
  if (!activity) throw bizError(404, '活动不存在或已下线');
  await col.doc(activity._id).remove();
  return { success: true, id: id };
}

/* ---------------- 小队匹配（随遇盲盒局） ---------------- */

function teamSummary(activity) {
  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  const memberTeamMap = {};
  const memberMap = {};
  (activity.members || []).forEach((m) => { memberMap[m.id] = m; });
  const teamsWithMembers = teams.map((t) => {
    (t.memberIds || []).forEach((mid) => { memberTeamMap[mid] = t.id; });
    const memberDetails = (t.memberIds || [])
      .map((mid) => memberMap[mid])
      .filter(Boolean)
      .map((m) => ({
        id: m.id,
        nickname: m.nickname,
        avatar: usersMod.normalizeAvatar(m.avatar, '🐹'),
        gender: m.gender || '',
        status: m.status || 'pending',
        phone: m.phone || ''
      }));
    return {
      id: t.id,
      name: t.name,
      // 每个小队独立配置的活动地址 + 暗号（可空，管理员组队后补填）
      address: t.address || '',
      code: t.code || '',
      // 地理定位
      latitude: t.latitude || 0,
      longitude: t.longitude || 0,
      groupQr: t.groupQr || '',
      memberIds: (t.memberIds || []).slice(),
      count: (t.memberIds || []).length,
      members: memberDetails
    };
  });
  return {
    activity: {
      id: activity.id,
      status: activity.status,
      joinedCount: activity.joinedCount
    },
    teams: teamsWithMembers,
    memberTeamMap: memberTeamMap
  };
}

async function saveTeams(activity) {
  await col.doc(activity._id).update({ data: { teams: activity.teams, members: activity.members } });
}

async function createTeam(ctx, activityId, memberIds, name, address, code, latitude, longitude) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);
  memberIds = Array.isArray(memberIds) ? memberIds : [];
  if (memberIds.length < 2) throw bizError(1601, '小队至少需要 2 人');

  // 校验成员都存在且未被分配
  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  const assignedIds = {};
  teams.forEach((t) => (t.memberIds || []).forEach((mid) => { assignedIds[mid] = true; }));

  for (const mid of memberIds) {
    const member = activity.members.find((m) => m.id === mid);
    if (!member) throw bizError(1602, '成员 ' + mid + ' 未报名此活动');
    if (assignedIds[mid]) throw bizError(1603, '成员 ' + member.nickname + ' 已在其他小队中');
  }

  const teamId = 'team_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  const team = {
    id: teamId,
    name: name || ('小队 ' + (teams.length + 1)),
    // 小队级活动展示文本 + 暗号（可空，管理员随后补填）
    address: String(address || '').trim(),
    code: String(code || '').trim(),
    // 小队地理定位（由管理员地图选择器 wx.chooseLocation 写入）
    latitude: latitude ? Number(latitude) : 0,
    longitude: longitude ? Number(longitude) : 0,
    memberIds: memberIds.slice(),
    createdAt: Date.now()
  };
  teams.push(team);
  activity.teams = teams;

  // 更新成员状态为 matched
  memberIds.forEach((mid) => {
    const m = activity.members.find((mm) => mm.id === mid);
    if (m) { m.status = 'matched'; m.teamId = teamId; }
  });
  recomputeStatus(activity);
  await saveTeams(activity);

  // 组队成功站内消息：通知小队每位成员
  for (const mid of memberIds) {
    await messagesMod.pushMessage({
      userId: mid,
      type: 'activity',
      title: '🎉 组队成功！',
      desc: '你已成功加入「' + activity.title + '」的' + team.name +
        '，开场前 24 小时将解锁具体地点，记得准时赴约～'
    });
  }

  return teamSummary(activity);
}

async function failMember(ctx, activityId, userId) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);
  const member = activity.members.find((m) => m.id === userId);
  if (!member) throw bizError(1404, '该用户未报名此活动');

  // 从所属小队中移除
  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  teams.forEach((t) => {
    t.memberIds = (t.memberIds || []).filter((mid) => mid !== userId);
  });
  activity.teams = teams.filter((t) => (t.memberIds || []).length > 0);

  member.status = 'failed';
  delete member.teamId;
  recomputeStatus(activity);
  await saveTeams(activity);

  // 联动订单退款（懒加载避免循环依赖）
  let refunded = false;
  try {
    const ordersMod = require('./orders');
    if (ordersMod.refundFailedMember) {
      refunded = await ordersMod.refundFailedMember(userId, activityId);
    }
  } catch (e) {
    // orders 模块不存在时不阻塞
  }

  // 组队失败消息提醒（免费订单此前无任何通知，此处对全部用户统一发送）
  await messagesMod.pushMessage({
    userId: userId,
    type: 'activity',
    title: '本次组队未成功',
    desc: '很遗憾，「' + activity.title + '」本次未能为你安排到合适的小队' +
      (refunded ? '，报名费已原路退还' : '') + '，期待下次与你相遇～'
  });

  return teamSummary(activity);
}

/**
 * 订单时间轴结算内部调用（非管理员操作）：
 * 随遇盲盒局开场时仍未成团，将本人成员匹配状态同步为 failed，
 * 避免订单已失败而成员状态仍停留在 pending（组队中）。
 * @returns {Boolean} 是否发生状态变更
 */
async function settleMemberFailed(activityId, userId) {
  const activity = await requireActivity(activityId);
  const member = activity.members.find((m) => m.id === userId);
  if (!member) return false;
  if (member.status !== 'pending') return false;

  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  teams.forEach((t) => {
    t.memberIds = (t.memberIds || []).filter((mid) => mid !== userId);
  });
  activity.teams = teams.filter((t) => (t.memberIds || []).length > 0);
  member.status = 'failed';
  member.failedAt = Date.now();
  delete member.teamId;
  recomputeStatus(activity);
  await saveTeams(activity);
  return true;
}

async function resetMember(ctx, activityId, userId) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);
  const member = activity.members.find((m) => m.id === userId);
  if (!member) throw bizError(1404, '该用户未报名此活动');

  // 从所属小队中移除
  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  teams.forEach((t) => {
    t.memberIds = (t.memberIds || []).filter((mid) => mid !== userId);
  });
  activity.teams = teams.filter((t) => (t.memberIds || []).length > 0);

  member.status = 'pending';
  delete member.teamId;
  recomputeStatus(activity);
  await saveTeams(activity);

  // 联动订单：把已失败的订单恢复为组队中，保证用户端状态同步
  try {
    const ordersMod = require('./orders');
    if (ordersMod.resetFailedMember) {
      await ordersMod.resetFailedMember(userId, activityId);
    }
  } catch (e) {
    // orders 模块异常时不阻塞重置
  }

  return teamSummary(activity);
}

async function disbandTeam(ctx, activityId, teamId) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);
  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  const team = teams.find((t) => t.id === teamId);
  if (!team) throw bizError(1604, '小队不存在');

  // 释放成员为 pending
  (team.memberIds || []).forEach((mid) => {
    const m = activity.members.find((mm) => mm.id === mid);
    if (m) { m.status = 'pending'; delete m.teamId; }
  });
  activity.teams = teams.filter((t) => t.id !== teamId);
  recomputeStatus(activity);
  await saveTeams(activity);

  return teamSummary(activity);
}

async function addTeamMember(ctx, activityId, teamId, userId) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);
  // 组队制活动：classic（经典盲盒局）+ theme（主题盲盒局）；
  // 普通固定 fee 活动不支持小队匹配
  if (activity.type !== 'classic' && activity.type !== 'theme') {
    throw bizError(1410, '仅经典盲盒局与主题盲盒局支持小队匹配');
  }

  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  const team = teams.find((t) => t.id === teamId);
  if (!team) throw bizError(1604, '小队不存在');

  const member = activity.members.find((m) => m.id === userId);
  if (!member) throw bizError(1404, '该用户未报名此活动');
  if (member.status === 'failed') throw bizError(1406, '该用户已标记组队失败，请先重置');
  if (member.teamId && member.teamId !== teamId) throw bizError(1603, '该用户已在其他小队中');
  if (member.teamId === teamId) return teamSummary(activity);

  member.teamId = teamId;
  member.status = 'matched';
  member.matchedAt = Date.now();
  team.memberIds = team.memberIds || [];
  team.memberIds.push(userId);
  activity.teams = teams;

  recomputeStatus(activity);
  await saveTeams(activity);

  // 组队成功站内消息
  await messagesMod.pushMessage({
    userId: userId,
    type: 'activity',
    title: '🎉 组队成功！',
    desc: '你已成功加入「' + activity.title + '」的' + team.name +
      '，开场前 24 小时将解锁具体地点，记得准时赴约～'
  });

  return teamSummary(activity);
}

async function removeTeamMember(ctx, activityId, teamId, userId) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);
  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  const team = teams.find((t) => t.id === teamId);
  if (!team) throw bizError(1604, '小队不存在');

  team.memberIds = (team.memberIds || []).filter((mid) => mid !== userId);
  const member = activity.members.find((m) => m.id === userId);
  if (member) {
    member.status = 'pending';
    delete member.teamId;
  }
  activity.teams = teams.filter((t) => (t.memberIds || []).length > 0);

  recomputeStatus(activity);
  await saveTeams(activity);
  return teamSummary(activity);
}

async function updateTeam(ctx, activityId, teamId, patch) {
  if (!ctx.admin) throw bizError(403, '无管理员权限');
  const activity = await requireActivity(activityId);
  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  const team = teams.find((t) => t.id === teamId);
  if (!team) throw bizError(1604, '小队不存在');

  patch = patch || {};
  if (patch.name !== undefined) {
    const newName = String(patch.name || '').trim();
    if (!newName) throw bizError(1605, '小队名称不能为空');
    team.name = newName;
  }
  if (patch.address !== undefined) {
    team.address = String(patch.address || '').trim();
  }
  if (patch.code !== undefined) {
    team.code = String(patch.code || '').trim();
  }
  if (patch.latitude !== undefined) {
    team.latitude = Number(patch.latitude) || 0;
  }
  if (patch.longitude !== undefined) {
    team.longitude = Number(patch.longitude) || 0;
  }
  if (patch.groupQr !== undefined) {
    team.groupQr = String(patch.groupQr || '').trim();
  }
  activity.teams = teams;

  await col.doc(activity._id).update({ data: { teams: activity.teams } });
  return teamSummary(activity);
}

/* ---------------- 用户取消报名 / 普通用户发布 ---------------- */

async function cancelSelf(activityId, userId) {
  const activity = await requireActivity(activityId);
  const idx = activity.members.findIndex((m) => m.id === userId);
  if (idx === -1) throw bizError(1404, '您未报名此活动');

  // 从小队中移除
  const teams = Array.isArray(activity.teams) ? activity.teams : [];
  teams.forEach((t) => {
    t.memberIds = (t.memberIds || []).filter((mid) => mid !== userId);
  });
  activity.teams = teams.filter((t) => (t.memberIds || []).length > 0);

  activity.members.splice(idx, 1);
  recomputeStatus(activity);
  await col.doc(activity._id).update({
    data: { members: activity.members, teams: activity.teams, joinedCount: activity.joinedCount, status: activity.status }
  });
  return { success: true };
}

async function publishByUser(ctx, payload) {
  const user = ctx.user;
  if (!user) throw bizError(401, '请先登录');
  // 仅管理员可创建组局
  throw bizError(403, '仅管理员可创建组局，如有需要请联系蹭蹭官方');
}

module.exports = {
  query,
  findById,
  signup,
  syncMember,
  syncUserById,
  listMembers,
  decorateForDetail,
  setMemberStatus,
  removeMember,
  create,
  update,
  setDisplayJoinedCount,
  remove,
  teamSummary,
  createTeam,
  failMember,
  settleMemberFailed,
  resetMember,
  disbandTeam,
  addTeamMember,
  removeTeamMember,
  updateTeam,
  cancelSelf,
  publishByUser
};
