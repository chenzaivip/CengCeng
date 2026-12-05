// utils/mock/users.js —— 用户 Mock 数据与账号体系（模拟服务端）
// 说明：密码在真实项目中绝不能明文存储/比对，此处仅为本地演示。

const portraitQ = require('../portrait-questions');
const portraitMatch = require('../portrait-match');
const sensitive = require('../sensitive');
const auditMod = require('./audit');

const CURRENT_USER_KEY = 'fb_current_user_v1';
const ACCOUNTS_KEY = 'fb_accounts_v1';
const VIP_CARDS_KEY = 'fb_vip_cards_v1';
const SOURCE_CODES_KEY = 'fb_source_codes_v1';

// 默认来源码种子（Mock 环境下确保任何 sourceCode 都能 resolve 到 label）
const DEFAULT_SOURCE_CODES = [
  { id: 'src_default', code: 'default', label: '自然流量', desc: '未通过特殊渠道进入', createTime: Date.now(), count: 0 },
  { id: 'src_friend', code: 'friend', label: '好友推荐', desc: '用户分享的邀请链接', createTime: Date.now(), count: 0 },
  { id: 'src_campus', code: 'campus_2026', label: '2026校园推广', desc: '高校线下推广活动', createTime: Date.now(), count: 0 }
];

/**
 * 读取来源码字典（首次使用写入种子数据）
 */
function loadSourceCodes() {
  let codes = wx.getStorageSync(SOURCE_CODES_KEY);
  if (!codes || !codes.length) {
    codes = DEFAULT_SOURCE_CODES.slice();
    wx.setStorageSync(SOURCE_CODES_KEY, codes);
    return codes;
  }
  // 幂等补齐新种子（防止老缓存没有新码）
  let changed = false;
  DEFAULT_SOURCE_CODES.forEach((seed) => {
    if (!codes.some((c) => c.code === seed.code)) {
      codes.push(Object.assign({}, seed));
      changed = true;
    }
  });
  if (changed) {
    wx.setStorageSync(SOURCE_CODES_KEY, codes);
  }
  return codes;
}

/**
 * 按 code 查来源码文档（Mock 本地版本）
 */
function resolveSourceCodeLocal(code) {
  if (!code) return null;
  const codes = loadSourceCodes();
  let doc = codes.find((c) => c.code === code);
  // 如果是未知 code，自动创建一个匿名来源码，保证追踪不丢失
  if (!doc) {
    doc = {
      id: 'src_auto_' + Date.now(),
      code: code,
      label: '渠道: ' + code,
      desc: '自动创建的来源码',
      createTime: Date.now(),
      count: 0
    };
    codes.push(doc);
    wx.setStorageSync(SOURCE_CODES_KEY, codes);
  }
  return doc;
}

/**
 * 来源码注册计数 +1（Mock 本地版本）
 */
function bumpSourceCountLocal(code) {
  if (!code) return;
  const codes = loadSourceCodes();
  const doc = codes.find((c) => c.code === code);
  if (doc) {
    doc.count = (doc.count || 0) + 1;
    wx.setStorageSync(SOURCE_CODES_KEY, codes);
  }
}

/**
 * 列出所有来源码（Mock 本地版本，含注册统计）
 */
function listSourceCodesLocal() {
  const codes = loadSourceCodes();
  // 遍历账号统计每个来源码的实际注册人数（以 account.source.code 为准）
  const accounts = loadAccounts();
  codes.forEach((c) => {
    c.count = accounts.filter((a) => a.source && a.source.code === c.code).length;
  });
  // 按注册数倒序
  codes.sort((a, b) => (b.count || 0) - (a.count || 0));
  return codes;
}

/**
 * 创建新来源码（Mock 本地版本）
 */
function createSourceCodeLocal(label, desc, code) {
  label = String(label || '').trim();
  desc = String(desc || '').trim();
  if (!label) throw bizError(1401, '请填写来源码名称');
  const codes = loadSourceCodes();
  // code 自动生成或校验唯一性
  let finalCode = (code || '').trim() || ('src_' + Date.now().toString(36));
  if (!/^[a-zA-Z0-9_\-]{2,32}$/.test(finalCode)) {
    throw bizError(1402, '来源码仅允许字母、数字、下划线、短横线，2-32位');
  }
  if (codes.some((c) => c.code === finalCode)) {
    throw bizError(1403, '来源码已存在');
  }
  const doc = {
    id: 'src_' + finalCode,
    code: finalCode,
    label: label,
    desc: desc,
    createTime: Date.now(),
    count: 0
  };
  codes.push(doc);
  wx.setStorageSync(SOURCE_CODES_KEY, codes);
  return doc;
}

/**
 * 更新来源码（Mock 本地版本）
 */
function updateSourceCodeLocal(id, patch) {
  patch = patch || {};
  const codes = loadSourceCodes();
  const doc = codes.find((c) => c.id === id);
  if (!doc) throw bizError(1404, '来源码不存在');
  if (patch.label) doc.label = String(patch.label).trim();
  if (patch.desc !== undefined) doc.desc = String(patch.desc).trim();
  wx.setStorageSync(SOURCE_CODES_KEY, codes);
  return doc;
}

/**
 * 删除来源码（Mock 本地版本）——已注册的用户 source 字段保留不动
 */
function deleteSourceCodeLocal(id) {
  const codes = loadSourceCodes();
  const idx = codes.findIndex((c) => c.id === id);
  if (idx < 0) throw bizError(1404, '来源码不存在');
  const removed = codes.splice(idx, 1)[0];
  wx.setStorageSync(SOURCE_CODES_KEY, codes);
  return { ok: true, removed: removed };
}

/**
 * 列出指定来源码下的注册用户（Mock 本地版本）
 */
function listSourceCodeUsersLocal(code) {
  const codeStr = String(code || '').trim();
  if (!codeStr) throw bizError(1401, '来源码不能为空');
  const accounts = loadAccounts();
  return accounts
    .filter((a) => a.source && a.source.code === codeStr)
    .sort((a, b) => (b.registerTime || 0) - (a.registerTime || 0))
    .slice(0, 500)
    .map((u) => ({
      _id: u._id || u.id,
      nickname: u.nickname || '',
      avatar: u.avatar || '',
      phone: u.phone || '',
      registerTime: u.registerTime || u.createTime || 0,
      label: (u.source && u.source.label) || ''
    }));
}

// 会员时长类型：day 日卡 / month 月卡 / year 年卡 / permanent 永久卡
const VIP_CARD_DAYS = { day: 1, month: 30, year: 365, permanent: -1 };
const VIP_CARD_TEXT = { day: '日卡', month: '月卡', year: '年卡', permanent: '永久卡' };

// 超级管理员锚点手机号：读到即自愈为 super（兼容用户自注册的自生成 id 文档）
const SUPER_ANCHOR_PHONES = ['13900000000', auditMod.AUDITOR_PHONE];

// 普通演示账号：13800138000 / 123456（资料完整、已参与多个活动）
// 管理员账号：13999999999 / 999999、13666666666 / 666666（可进入管理后台）
// 超级管理员账号：13900000000 / admin123、13941348898 / qq111111（管理员全部权限 + 管理员任命/账号增删改）
const SEED_ACCOUNTS = [
  {
    id: 'u_1001',
    phone: '13800138000',
    password: '123456',
    role: 'user',        // user 普通用户 / admin 管理员 / super 超级管理员
    banned: false,       // 是否被禁止报名活动
    nickname: '阿橘',
    avatar: '🍊',
    gender: 'male',      // gender：male 男 / female 女 / '' 未填写
    bio: '人生苦短，再来一碗！',
    tags: ['美食', '火锅', '探店'],
    creditScore: 100,        // 信誉分：初始 100，违规扣减，过低限制报名
    freeUsed: true,          // 首次随遇盲盒局免费权益是否已使用（种子订单已消耗）
    monthCardExpireAt: 0,    // 会员到期时间戳，0=未开通（字段名沿用历史，实际为 VIP 到期）
    vipPermanent: false,     // 是否永久会员
    conventionAgreedAt: 0,   // 新手公约同意时间戳，0=未同意
    portraitDone: Date.now(), // 自画像问卷完成时间戳，0=未完成
    // 自画像问卷答案（17 题，key 与 utils/portrait-questions.js 一致）
    portrait: {
      mbti: 'ENFP', role: '均衡百搭',
      dislikeBehavior: ['查户口', '强行劝酒'],
      purpose: ['探店干饭', '认识新朋友'],
      partnerTrait: ['情绪稳定', '开朗好聊'],
      hobbies: ['探店美食', '影视'],
      topics: ['美食旅行', '生活趣事'],
      restMode: '小聚放松', chatStyle: '轻松闲聊',
      deepTopic: '火锅流派与城市美食地图',
      avoidTopic: ['攀比家境、收入'],
      dietAvoid: '不吃香菜',
      budget: '50-100常规',
      cuisine: ['火锅', '烧烤'],
      time: ['周末晚间'],
      drink: '少量微醺',
      special: ''
    },
    portraitResult: null
  },
  {
    id: 'u_admin',
    phone: '13900000000',
    password: 'admin123',
    role: 'super',
    banned: false,
    nickname: '蹭蹭管理员',
    avatar: '🛡️',
    gender: 'male',
    bio: '蹭蹭 官方管理员，专治各种鸽局。',
    tags: ['官方'],
    creditScore: 100,
    freeUsed: false,
    monthCardExpireAt: 0,
    vipPermanent: false,
    conventionAgreedAt: 0,
    portraitDone: 0,
    portrait: null,
    portraitResult: null,
    adminNote: ''
  },
  {
    id: 'u_admin2',
    phone: '13999999999',
    password: '999999',
    role: 'admin',
    banned: false,
    nickname: '蹭蹭管理员二号',
    avatar: '🛡️',
    gender: '',
    bio: '蹭蹭 管理员',
    tags: ['官方'],
    creditScore: 100,
    freeUsed: false,
    monthCardExpireAt: 0,
    vipPermanent: false,
    conventionAgreedAt: 0,
    portraitDone: 0,
    portrait: null,
    portraitResult: null,
    adminNote: ''
  },
  {
    id: 'u_admin3',
    phone: '13666666666',
    password: '666666',
    role: 'admin',
    banned: false,
    nickname: '蹭蹭管理员三号',
    avatar: '🛡️',
    gender: '',
    bio: '蹭蹭 管理员',
    tags: ['官方'],
    creditScore: 100,
    freeUsed: false,
    monthCardExpireAt: 0,
    vipPermanent: false,
    conventionAgreedAt: 0,
    portraitDone: 0,
    adminNote: ''
  },
  {
    id: 'u_super',
    phone: '13941348898',
    password: 'qq111111',
    role: 'super',
    banned: false,
    nickname: '蹭蹭超级管理员',
    avatar: '👑',
    gender: '',
    bio: '蹭蹭 超级管理员，负责管理员账号管理。',
    tags: ['官方'],
    creditScore: 100,
    freeUsed: false,
    monthCardExpireAt: 0,
    vipPermanent: false,
    conventionAgreedAt: 0,
    portraitDone: 0,
    portrait: null,
    portraitResult: null,
    adminNote: ''
  }
];

// 种子普通用户的一句话画像由其问卷答案确定性生成
SEED_ACCOUNTS[0].portraitResult =
  portraitMatch.generatePortrait(SEED_ACCOUNTS[0].portrait);

/**
 * 读取账号库（首次使用写入种子数据）
 * 同时负责旧缓存的数据迁移：补齐 role/banned 字段、确保管理员账号存在
 */
function loadAccounts() {
  let accounts = wx.getStorageSync(ACCOUNTS_KEY);
  if (!accounts || !accounts.length) {
    accounts = SEED_ACCOUNTS.slice();
    wx.setStorageSync(ACCOUNTS_KEY, accounts);
    return accounts;
  }

  let changed = false;

  // 旧版数据补默认角色与封禁字段
  accounts.forEach((account) => {
    if (!account.role) {
      account.role = 'user';
      changed = true;
    }
    if (typeof account.banned !== 'boolean') {
      account.banned = false;
      changed = true;
    }
    // 性别字段迁移：历史账号缺省视为未填写，登录后会被引导补充
    if (account.gender === undefined) {
      account.gender = '';
      changed = true;
    }
    // 信誉分 / 免费权益 / 月卡 / 新手公约字段迁移
    if (typeof account.creditScore !== 'number') {
      account.creditScore = 100;
      changed = true;
    }
    if (typeof account.freeUsed !== 'boolean') {
      account.freeUsed = false;
      changed = true;
    }
    if (typeof account.monthCardExpireAt !== 'number') {
      account.monthCardExpireAt = 0;
      changed = true;
    }
    if (typeof account.vipPermanent !== 'boolean') {
      account.vipPermanent = false;
      changed = true;
    }
    if (typeof account.conventionAgreedAt !== 'number') {
      account.conventionAgreedAt = 0;
      changed = true;
    }
    // 兴趣标签 / 简介字段迁移（旧版缓存可能缺失）
    if (!Array.isArray(account.tags)) {
      account.tags = [];
      changed = true;
    }
    if (typeof account.bio !== 'string') {
      account.bio = account.bio || '';
      changed = true;
    }
    // 自画像问卷完成时间戳迁移（旧版缓存缺失视为未完成）
    if (typeof account.portraitDone !== 'number') {
      account.portraitDone = 0;
      changed = true;
    }
    // 自画像问卷答案迁移（旧版缓存无答案置 null）
    if (account.portrait === undefined) {
      account.portrait = null;
      changed = true;
    }
    // 一句话自画像结果迁移
    // - undefined 补 null（新字段）
    // - 有问卷数据（portraitDone>0 或 portrait 有内容）但缺 portraitResult.key 时，
    //   调用 portraitMatch 自动生成，保证首页人设卡能拿到 imgUrl
    if (account.portraitResult === undefined) {
      account.portraitResult = null;
      changed = true;
    }
    const hasAnswers = !!(
      account.portraitDone > 0 ||
      (account.portrait && typeof account.portrait === 'object' && Object.keys(account.portrait).length > 0)
    );
    const resultReady = !!(account.portraitResult && account.portraitResult.key && account.portraitResult.name);
    if (hasAnswers && !resultReady) {
      try {
        account.portraitResult = portraitMatch.generatePortrait(account.portrait || {});
        changed = true;
      } catch (_e) {
        // 保护：portraitMatch 未来签名变更或答案非法时兜底 chill
        account.portraitResult = portraitMatch.generatePortrait({});
        changed = true;
      }
    }
    // 人设图标迁移：黄色系 emoji 统一替换为蓝调 emoji（与新配色一致）
    if (account.portraitResult && typeof account.portraitResult.icon === 'string') {
      const before = account.portraitResult.icon;
      const after = before.replace('💡', '💭').replace('💛', '💙');
      if (after !== before) {
        account.portraitResult.icon = after;
        changed = true;
      }
    }
    // 管理员备注字段迁移（仅管理员可见）
    if (typeof account.adminNote !== 'string') {
      account.adminNote = '';
      changed = true;
    }
    // 社交心愿字段迁移（旧版缓存缺失视为未填写，登录后会被强制引导填写）
    if (typeof account.wishDone !== 'number') {
      account.wishDone = 0;
      changed = true;
    }
    if (account.socialWish === undefined) {
      account.socialWish = null;
      changed = true;
    }
    // 权限升级迁移：超级管理员锚点手机号固定为 super（可任命/取消其他管理员）
    if (SUPER_ANCHOR_PHONES.indexOf(account.phone) > -1 && account.role !== 'super') {
      account.role = 'super';
      changed = true;
    }
  });

  // 锚点手机号当前若处于登录态，同步其登录快照中的角色，权限立即生效
  const loginSnapshot = wx.getStorageSync(CURRENT_USER_KEY);
  if (loginSnapshot &&
      SUPER_ANCHOR_PHONES.indexOf(loginSnapshot.phone) > -1 &&
      loginSnapshot.role !== 'super') {
    loginSnapshot.role = 'super';
    wx.setStorageSync(CURRENT_USER_KEY, loginSnapshot);
  }

  // 确保种子管理员始终存在（防止旧缓存中缺失）
  // 注意：同手机号账号已存在时（用户自行注册的自生成 id，如 u_1791720997935_53269），
  // 不再插入固定 id 种子，避免一号双文档；仅在种子角色更高时幂等升级已有账号。
  const ROLE_RANK = { user: 0, admin: 1, super: 2 };
  SEED_ACCOUNTS.forEach((seed) => {
    if (!accounts.some((account) => account.id === seed.id)) {
      const phoneOwner = accounts.find((account) => account.phone === seed.phone);
      if (phoneOwner) {
        if ((ROLE_RANK[phoneOwner.role] || 0) < (ROLE_RANK[seed.role] || 0)) {
          phoneOwner.role = seed.role;
          changed = true;
        }
        return;
      }
      accounts.push(seed);
      changed = true;
    }
  });

  if (changed) {
    wx.setStorageSync(ACCOUNTS_KEY, accounts);
    // 当前登录快照也同步最新字段（特别是自动补全的 portraitResult）
    const loginSnapshot = wx.getStorageSync(CURRENT_USER_KEY);
    if (loginSnapshot) {
      const fresh = accounts.find((a) => a.id === loginSnapshot.id);
      if (fresh && fresh.portraitResult &&
          (!loginSnapshot.portraitResult || !loginSnapshot.portraitResult.key)) {
        loginSnapshot.portraitResult = fresh.portraitResult;
        wx.setStorageSync(CURRENT_USER_KEY, loginSnapshot);
      }
    }
  }
  return accounts;
}

function saveAccounts(accounts) {
  wx.setStorageSync(ACCOUNTS_KEY, accounts);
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
 * 获取当前登录用户，未登录返回 null
 */
function me() {
  return wx.getStorageSync(CURRENT_USER_KEY) || null;
}

/**
 * 持久化登录态（不保存密码到登录态）
 */
function setLogin(user) {
  const info = Object.assign({}, user);
  delete info.password;
  wx.setStorageSync(CURRENT_USER_KEY, info);
  return info;
}

/**
 * 规范化头像值：
 * - 云存储 fileID（cloud://）与本地持久化文件（wxfile://）直接放行，
 *   <image> 组件原生支持
 * - 其余网络 URL / base64 一律替换为 emoji 兜底，避免长 URL 当作文本渲染造成乱码
 */
function normalizeAvatar(avatarUrl, fallback) {
  if (!avatarUrl || typeof avatarUrl !== 'string') return fallback || '🐹';
  const trimmed = avatarUrl.trim();
  // 云存储 fileID / 本地持久化文件路径：合法头像，直接放行
  if (/^cloud:\/\//i.test(trimmed)) return trimmed;
  if (/^wxfile:\/\//i.test(trimmed)) return trimmed;
  // 过滤其余 URL 形式：含 :// 或以 http/https/cloud/wxfile 开头
  if (trimmed.indexOf('://') > -1) return fallback || '🐹';
  if (/^(https?|cloud|wxfile|file):/i.test(trimmed)) return fallback || '🐹';
  // 过滤明显的 base64 data URI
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
 * 微信一键登录（Mock）：真实项目应把 code 发给服务端换 openid + token
 */
function loginByWechat(payload) {
  payload = payload || {};
  const accounts = loadAccounts();
  const WX_ID = 'u_wx_demo';
  let account = accounts.find((item) => item.id === WX_ID);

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
    // 已存在：保留用户已设置的昵称。
    // 新版微信 getUserProfile 恒返回匿名「微信用户」，用其覆盖会冲掉用户昵称；
    // 仅当昵称字段为空（历史脏数据）时补默认昵称。
    account.openid = 'mock_openid_oFunBox';
    if (!account.nickname) {
      account.nickname = nick;
    }
    // 仅在本地头像为空或仍是微信默认头像时才覆盖，避免用户手动设置的emoji被覆盖
    if (!account.avatar || account.avatar.indexOf('qlogo.cn') > -1) {
      account.avatar = avatar;
    }
  } else {
    isNewAccount = true;
    // 首次微信登录：写入账号库，便于管理员查看与封禁
    // 手机号与性别留空，登录后强制进入资料完善流程补齐
    // 来源追踪（仅新账号写入）
    const sourceCode = payload.sourceCode ? String(payload.sourceCode).trim() : '';
    const sourceDoc = sourceCode ? resolveSourceCodeLocal(sourceCode) : null;
    const source = sourceDoc ? {
      code: sourceDoc.code,
      label: sourceDoc.label,
      registeredAt: Date.now()
    } : null;

    account = {
      id: WX_ID,
      openid: 'mock_openid_oFunBox',
      phone: '',
      password: '',
      role: 'user',
      banned: false,
      nickname: nick,
      avatar: avatar,
      gender: '',
      bio: '这个人很神秘，什么都没有留下～',
      tags: []
    };
    if (source) account.source = source;
    accounts.push(account);
    // 来源码计数 +1（Mock 本地 storage）
    if (sourceCode) bumpSourceCountLocal(sourceCode);
  }
  saveAccounts(accounts);
  // 首次微信登录：仅投递一条「注册成功」消息
  if (isNewAccount) {
    require('./messages').pushMessage({
      userId: account.id,
      type: 'system',
      title: '欢迎来到蹭蹭',
      desc: '完善资料后，去发现一场同频饭局吧～'
    });
  }
  return setLogin(account);
}

/**
 * 手机号 + 密码登录
 */
function loginByPassword(phone, password) {
  const trimmedPhone = String(phone || '').trim();
  const accounts = loadAccounts();
  let account = accounts.find((item) => item.phone === trimmedPhone);

  // 超管自愈：账号被删了或不在 mock 列表里 → 自动补建
  if (!account && trimmedPhone === '13900000000') {
    account = {
      id: 'u_admin',
      phone: trimmedPhone,
      password: 'admin123',
      role: 'super',
      banned: false,
      nickname: '蹭蹭管理员',
      avatar: '🛡️',
      gender: 'male',
      bio: '蹭蹭 官方管理员，专治各种鸽局。',
      tags: [],
      creditScore: 100,
      freeUsed: false,
      monthCardExpireAt: 0,
      vipPermanent: true,
      conventionAgreedAt: 0,
      portraitDone: 0,
      portrait: null,
      portraitResult: null,
      adminNote: '',
      createTime: Date.now()
    };
    saveAccounts([account, ...accounts]);
    console.log('[mock.users] recreated super admin account for ' + trimmedPhone);
  }

  if (!account) {
    throw bizError(1101, '该手机号未注册，请先注册');
  }
  if (account.password !== password) {
    throw bizError(1102, '手机号或密码错误');
  }
  // 封禁账号禁止登录
  if (account.banned) {
    throw bizError(1004, '账号已被封禁，如有疑问请联系管理员');
  }
  return setLogin(account);
}

/**
 * 手机号快速验证组件（Mock 版）：本地无法调用微信开放接口，
 * 用动态令牌稳定派生虚拟手机号（同一令牌结果一致，便于注册后再登录）；
 * 联调可传 "MOCK:13800138000" 形式显式指定号码。
 */
function exchangePhoneCode(code) {
  code = String(code || '').trim();
  if (!code) {
    throw bizError(1501, '未获取到手机号授权，请重新点击授权按钮');
  }
  const direct = code.match(/^MOCK:(\d{11})$/);
  if (direct) {
    if (!/^1[3-9]\d{9}$/.test(direct[1])) {
      throw bizError(1503, '未获取到有效的手机号，请重新授权');
    }
    return { phone: direct[1], countryCode: '86' };
  }
  let hash = 0;
  for (let i = 0; i < code.length; i++) {
    hash = (hash * 31 + code.charCodeAt(i)) >>> 0;
  }
  // 139 + 8 位哈希补零 = 11 位合法手机号
  const tail = String(hash % 100000000).padStart(8, '0');
  return { phone: '139' + tail, countryCode: '86' };
}

/**
 * 注册新账号（手机号 + 密码 + 性别，性别为必填项）
 */
function register(phone, password, nickname, gender, sourceCode) {
  const accounts = loadAccounts();
  if (accounts.some((item) => item.phone === phone)) {
    throw bizError(1103, '该手机号已注册，请直接登录');
  }
  if (gender !== 'male' && gender !== 'female') {
    throw bizError(1104, '请选择性别');
  }
  const regNickname = nickname ? String(nickname).trim() : '';
  if (regNickname) sensitive.assertClean(regNickname, '昵称');

  // 来源追踪
  const sourceDoc = sourceCode ? resolveSourceCodeLocal(sourceCode) : null;
  const source = sourceDoc ? {
    code: sourceDoc.code,
    label: sourceDoc.label,
    registeredAt: Date.now()
  } : null;

  const user = {
    id: 'u_' + Date.now(),
    phone: phone,
    password: password,
    role: 'user',
    banned: false,
    nickname: regNickname || genDefaultNickname('用户'),
    avatar: '🐹',
    gender: gender,
    bio: '',
    tags: []
  };
  if (source) user.source = source;
  accounts.push(user);
  saveAccounts(accounts);
  // 来源码计数 +1（Mock 本地 storage）
  if (sourceCode) bumpSourceCountLocal(sourceCode);
  // 新用户仅收到一条「注册成功」定向消息（懒加载避免模块循环依赖）
  require('./messages').pushMessage({
    userId: user.id,
    type: 'system',
    title: '欢迎来到蹭蹭',
    desc: '完善资料后，去发现一场同频饭局吧～'
  });
  return setLogin(user);
}

/**
 * 更新当前用户资料，并同步到账号库
 * 可更新：昵称 / 头像 / 简介 / 兴趣标签 / 手机号（微信用户绑定）/ 性别
 */
function updateProfile(patch) {
  const current = me();
  if (!current) {
    throw bizError(401, '请先登录');
  }
  patch = patch || {};
  const accounts = loadAccounts();

  // 手机号：仅在显式传入时更新（微信用户完善资料绑定手机号）
  let nextPhone = current.phone || '';
  if (patch.phone !== undefined) {
    nextPhone = String(patch.phone).trim();
    if (!/^1[3-9]\d{9}$/.test(nextPhone)) {
      throw bizError(1201, '请输入正确的手机号');
    }
    const duplicated = accounts.find((item) => item.phone === nextPhone && item.id !== current.id);
    if (duplicated) {
      throw bizError(1202, '该手机号已被其他账号绑定');
    }
  }

  // 性别：显式传入时校验枚举；已有性别后仅允许修改一次
  // （首次从空补填属于初始资料完善，不计入修改次数）
  let nextGender = current.gender || '';
  let nextGenderModified = !!current.genderModified;
  if (patch.gender !== undefined) {
    if (patch.gender !== 'male' && patch.gender !== 'female') {
      throw bizError(1203, '请选择性别');
    }
    if (patch.gender !== nextGender) {
      if (nextGender && nextGenderModified) {
        throw bizError(1204, '性别仅可修改一次，如需修改请联系客服');
      }
      if (nextGender) nextGenderModified = true;
      nextGender = patch.gender;
    }
  }

  const next = Object.assign({}, current, {
    phone: nextPhone,
    gender: nextGender,
    genderModified: nextGenderModified,
    nickname: patch.nickname !== undefined ? (function () {
      const nick = String(patch.nickname || '').trim();
      if (!nick) throw bizError(1209, '昵称不能为空');
      sensitive.assertClean(nick, '昵称');
      return nick;
    })() : current.nickname,
    avatar: patch.avatar !== undefined ? patch.avatar : current.avatar,
    bio: patch.bio !== undefined ? (function () {
      const bio = String(patch.bio || '');
      sensitive.assertClean(bio, '简介');
      return bio;
    })() : current.bio,
    tags: Array.isArray(patch.tags) ? (patch.tags.forEach((t) => sensitive.assertClean(t, '兴趣标签')), patch.tags) : current.tags
  });
  setLogin(next);

  // 同步更新账号库（密码注册用户再次登录时资料保持最新）
  const idx = accounts.findIndex((item) => item.id === next.id);
  if (idx > -1) {
    accounts[idx] = Object.assign({}, accounts[idx], next);
    saveAccounts(accounts);
  }
  return next;
}

/**
 * 判断用户资料是否已完善：手机号合法且已选择性别
 * （微信登录用户首次登录后必须补齐这两项才能继续使用）
 */
function isProfileComplete(user) {
  const target = user || me();
  if (!target) return false;
  return /^1[3-9]\d{9}$/.test(target.phone || '') &&
    (target.gender === 'male' || target.gender === 'female');
}

/**
 * 退出登录（仅清除登录态，保留账号注册数据，便于演示切换）
 */
function logout() {
  wx.removeStorageSync(CURRENT_USER_KEY);
}

/* ===================== 管理员能力 ===================== */

/**
 * 获取当前登录的管理员（实时鉴权用），非管理员/未登录返回 null
 * admin 管理员与 super 超级管理员均可进入后台
 */
function isAdminRole(role) {
  return role === 'admin' || role === 'super';
}

function isSuperRole(role) {
  return role === 'super';
}

function currentAdmin() {
  const current = me();
  return current && isAdminRole(current.role) ? current : null;
}

/**
 * 以账号库为准实时判断用户是否被封禁（不依赖登录快照，封禁即时生效）
 */
function isBanned(userId) {
  if (!userId) return false;
  const account = loadAccounts().find((item) => item.id === userId);
  return !!(account && account.banned);
}

/**
 * 脱敏输出用户公开资料（去除密码）
 */
function toPublic(account) {
  return {
    id: account.id,
    phone: account.phone || '',
    openid: account.openid || '',
    role: account.role || 'user',
    banned: !!account.banned,
    nickname: account.nickname || '未命名食客',
    avatar: account.avatar || '🐹',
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
  };
}

// 管理员可见的附加字段（备注与自画像答案仅管理员可见，不进入 toPublic 通用输出）
function withAdminFields(account, detail) {
  detail.adminNote = account.adminNote || '';
  detail.portrait = account.portrait || null;
  return detail;
}

/**
 * 内部使用：读取全部账号的脱敏资料（不做管理员校验，仅供数据合并）
 */
function internalListAll() {
  return loadAccounts().map(toPublic);
}

/**
 * 查询全部注册用户（管理员接口，去除密码等敏感字段，附管理员可见备注）
 */
function listAllUsers() {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  return loadAccounts().map((account) => withAdminFields(account, toPublic(account)));
}

/**
 * 管理员创建普通用户（手机号 + 密码 + 性别）
 */
function adminCreateUser(_ctx, payload) {
  payload = payload || {};
  const phone = String(payload.phone || '').trim();
  const password = String(payload.password || '');
  const nickname = String(payload.nickname || '').trim();
  const gender = String(payload.gender || '');

  if (!phone) throw bizError(1101, '请输入手机号');
  if (!/^1\d{10}$/.test(phone)) throw bizError(1101, '手机号格式不正确');
  if (!password || password.length < 6) throw bizError(1306, '密码长度至少 6 位');
  if (gender !== 'male' && gender !== 'female') throw bizError(1104, '请选择性别');
  if (findByPhone(phone)) throw bizError(1103, '该手机号已注册');

  const id = 'u_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
  const account = {
    _id: id,
    id: id,
    phone: phone,
    password: password,
    openid: '',
    role: 'user',
    banned: false,
    nickname: nickname || ('用户' + Math.floor(Math.random() * 9000 + 1000)),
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
  accounts.push(account);
  save();
  return toPublic(account);
}

/**
 * 管理员查看单个注册用户的完整资料（不返回密码，仅返回是否已设置密码）
 */
function adminGetUser(id) {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const account = loadAccounts().find((item) => item.id === id);
  if (!account) {
    throw bizError(1302, '用户不存在');
  }
  const detail = withAdminFields(account, toPublic(account));
  detail.hasPassword = !!account.password;
  detail.registerType = account.openid ? (account.phone ? '微信+手机' : '微信') : '手机号';
  return detail;
}

/**
 * 管理员修改任意注册用户的资料
 * 可改：昵称 / 头像 / 简介 / 兴趣标签 / 手机号 / 密码（留空不改）
 */
function adminUpdateUser(id, patch) {
  const admin = currentAdmin();
  if (!admin) {
    throw bizError(403, '无管理员权限');
  }
  patch = patch || {};

  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === id);
  if (!target) {
    throw bizError(1302, '用户不存在');
  }

  // 管理员账号（含超级管理员）的资料仅超级管理员可修改
  if (isAdminRole(target.role) && !isSuperRole(admin.role)) {
    throw bizError(403, '管理员账号仅超级管理员可修改');
  }

  // 昵称必填
  const nickname = String(patch.nickname === undefined ? target.nickname : patch.nickname).trim();
  if (!nickname) {
    throw bizError(1303, '请填写昵称');
  }
  if (nickname.length > 16) {
    throw bizError(1303, '昵称最多 16 个字');
  }
  sensitive.assertClean(nickname, '昵称');

  // 手机号：可清空微信用户的绑定；填写时校验格式且不能与其他账号重复
  if (patch.phone !== undefined) {
    const phone = String(patch.phone).trim();
    if (phone) {
      if (!/^1\d{10}$/.test(phone)) {
        throw bizError(1304, '手机号格式不正确');
      }
      const duplicated = accounts.find((item) => item.phone === phone && item.id !== id);
      if (duplicated) {
        throw bizError(1305, '该手机号已被其他账号绑定');
      }
    }
    // 纯手机号账号不允许清空手机号（否则无法再登录）
    if (!phone && !target.openid) {
      throw bizError(1304, '手机号注册的账号必须保留手机号');
    }
    target.phone = phone;
  }

  // 密码：留空表示不修改；填写时至少 6 位
  if (patch.password !== undefined && String(patch.password) !== '') {
    const password = String(patch.password);
    if (password.length < 6) {
      throw bizError(1306, '密码长度至少 6 位');
    }
    target.password = password;
  }

  target.nickname = nickname;
  if (patch.avatar !== undefined && String(patch.avatar)) {
    target.avatar = String(patch.avatar);
  }
  if (patch.bio !== undefined) {
    const bio = String(patch.bio).trim().slice(0, 60);
    sensitive.assertClean(bio, '简介');
    target.bio = bio;
  }
  if (Array.isArray(patch.tags)) {
    // 去空白、去重，最多 8 个
    const seen = {};
    target.tags = patch.tags
      .map((tag) => String(tag || '').trim())
      .filter((tag) => tag && !seen[tag] && (seen[tag] = true))
      .slice(0, 8);
    target.tags.forEach((tag) => sensitive.assertClean(tag, '兴趣标签'));
  }

  // 用户备注（仅管理员可见）
  if (patch.adminNote !== undefined) {
    target.adminNote = String(patch.adminNote).trim().slice(0, 100);
  }

  saveAccounts(accounts);

  // 若修改的是当前登录的管理员自己，同步登录快照
  const current = me();
  if (current && current.id === id) {
    setLogin(target);
  }

  return adminGetUser(id);
}

/**
 * 禁止 / 恢复指定用户报名活动
 */
function setBanned(userId, banned) {
  const admin = currentAdmin();
  if (!admin) {
    throw bizError(403, '无管理员权限');
  }
  if (userId === admin.id) {
    throw bizError(1301, '不能对管理员自己执行该操作');
  }

  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === userId);
  if (!target) {
    throw bizError(1302, '用户不存在');
  }
  // 管理员账号不可被封禁
  if (isAdminRole(target.role)) {
    throw bizError(1301, '管理员账号不可执行该操作');
  }
  target.banned = !!banned;
  saveAccounts(accounts);

  return {
    id: target.id,
    banned: target.banned
  };
}

/* ===================== 社交心愿 ===================== */

// 社交心愿选项白名单（与 pages/wish/wish.js 保持一致）
const WISH_ENERGY_VALUES = ['E', 'I'];
const WISH_PURPOSE_VALUES = ['认识新朋友', '交换想法', '探店干饭', '打发时间', '拓展人脉'];

/**
 * 完成社交心愿：保存两题答案并记录完成时间，
 * 作为首次登录后正常使用服务的前置条件（强制填写）。
 */
function completeSocialWish(payload) {
  const current = me();
  if (!current) {
    throw bizError(401, '请先登录');
  }
  payload = payload || {};
  const energy = String(payload.energy || '').trim();
  if (WISH_ENERGY_VALUES.indexOf(energy) === -1) {
    throw bizError(1205, '请选择你的社交能量倾向');
  }
  // Q2 目的多选：数组每项白名单校验、去重、至少 1 项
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

  const accounts = loadAccounts();
  const target = resolveTargetAccount(accounts);
  target.socialWish = { energy: energy, purposes: validPurposes };
  target.wishDone = Date.now();
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return { wishDone: target.wishDone, socialWish: target.socialWish };
}

/**
 * 提交学生认证：上传学信网截图后调用，状态置为「审核中」，
 * 由管理员在后台审核，审核通过后才点亮认证标识。
 * Mock 模式下截图为本地持久路径；云模式下为 cloud fileID。
 */
function submitStudentVerify(payload) {
  const current = me();
  if (!current) {
    throw bizError(401, '请先登录');
  }
  const image = String((payload && payload.image) || '').trim();
  if (!image) {
    throw bizError(1208, '请先上传学信网截图');
  }
  const accounts = loadAccounts();
  const target = resolveTargetAccount(accounts);
  // 审核中 / 已通过时不允许重复提交（拒绝后可重新提交）
  if (target.studentCertStatus === 'pending') {
    throw bizError(1210, '认证申请正在审核中，请勿重复提交');
  }
  if (target.studentCertStatus === 'approved') {
    throw bizError(1211, '你已通过学生认证，无需重复提交');
  }
  target.studentCertStatus = 'pending';
  target.studentCertImage = image;
  target.studentCertSubmitAt = Date.now();
  target.studentCertReviewAt = 0;
  target.studentCertRejectReason = '';
  target.studentVerified = 0;
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return {
    studentCertStatus: 'pending',
    studentCertSubmitAt: target.studentCertSubmitAt
  };
}

/* ===================== 学生认证（管理员审核） ===================== */
/**
 * 查询学生认证申请列表（管理员）
 * @param {String} status 筛选：pending 审核中（默认）/ approved / rejected / all
 */
function adminListStudentCerts(status) {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const filter = status || 'pending';
  return loadAccounts()
    .filter((account) => account.studentCertStatus &&
      (filter === 'all' || account.studentCertStatus === filter))
    .map((account) => {
      const detail = toPublic(account);
      detail.adminNote = account.adminNote || '';
      return detail;
    })
    .sort((a, b) => b.studentCertSubmitAt - a.studentCertSubmitAt);
}

/**
 * 审核学生认证（管理员）
 * @param {String} userId 被审核用户 ID
 * @param {Boolean} approved 是否通过
 * @param {String} reason 拒绝原因（拒绝时必填）
 */
function adminReviewStudentCert(userId, approved, reason) {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === userId);
  if (!target) {
    throw bizError(1302, '用户不存在');
  }
  if (target.studentCertStatus !== 'pending') {
    throw bizError(1310, '该申请已审核，请勿重复操作');
  }
  const reviewAt = Date.now();
  if (approved) {
    target.studentCertStatus = 'approved';
    target.studentCertRejectReason = '';
    target.studentVerified = reviewAt;
  } else {
    const rejectReason = String(reason || '').trim();
    if (!rejectReason) {
      throw bizError(1311, '请填写拒绝原因');
    }
    target.studentCertStatus = 'rejected';
    target.studentCertRejectReason = rejectReason.slice(0, 60);
    target.studentVerified = 0;
  }
  target.studentCertReviewAt = reviewAt;
  saveAccounts(accounts);
  // 若被审核用户当前在本机登录，同步登录快照
  const login = me();
  if (login && login.id === userId) {
    syncLoginFromAccount(target);
  }
  return {
    id: userId,
    studentCertStatus: target.studentCertStatus,
    studentCertReviewAt: reviewAt
  };
}

/**
 * 管理员直接设置学生认证状态（随时可改，不要求用户提交过申请）
 * @param {String} userId 目标用户
 * @param {String} status 'approved' 直接通过 / 再次激活；'' 取消认证
 */
function adminSetStudentCertStatus(userId, status) {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === userId);
  if (!target) {
    throw bizError(1302, '用户不存在');
  }
  const now = Date.now();
  if (status === 'approved') {
    target.studentCertStatus = 'approved';
    target.studentCertRejectReason = '';
    target.studentVerified = now;
    if (!target.studentCertSubmitAt) target.studentCertSubmitAt = now;
  } else if (status === '' || status === 'none') {
    target.studentCertStatus = '';
    target.studentCertRejectReason = '';
    target.studentVerified = 0;
  } else {
    throw bizError(1312, '不支持的认证状态');
  }
  target.studentCertReviewAt = now;
  saveAccounts(accounts);
  // 若目标用户当前在本机登录，同步登录快照
  const login = me();
  if (login && login.id === userId) {
    syncLoginFromAccount(target);
  }
  return {
    id: userId,
    studentCertStatus: target.studentCertStatus,
    studentCertReviewAt: now
  };
}

/* ===================== 自画像问卷 ===================== */
/**
 * 完成自画像问卷：保存 17 题答案，按选择题答案确定性生成一句话画像结果，
 * 并记录完成时间，作为首次报名组局的前置条件。
 */
function completePortrait(answers) {
  const current = me();
  if (!current) {
    throw bizError(401, '请先登录');
  }
  const accounts = loadAccounts();
  const target = resolveTargetAccount(accounts);
  target.portrait = portraitQ.sanitizeAnswers(answers);
  // 问卷内容（含文本填空）敏感词拦截
  sensitive.assertDeepClean(target.portrait, '问卷内容');
  target.portraitResult = portraitMatch.generatePortrait(target.portrait);
  target.portraitDone = Date.now();
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return {
    portraitDone: target.portraitDone,
    portrait: target.portrait,
    portraitResult: target.portraitResult
  };
}

/* ===================== 管理员账号管理（仅超级管理员） ===================== */

function requireSuperAdmin() {
  const admin = currentAdmin();
  if (!admin || !isSuperRole(admin.role)) {
    throw bizError(403, '仅超级管理员可管理管理员账号');
  }
  return admin;
}

// 查看全部管理员账号（超级管理员）
function listAdminAccounts() {
  const admin = requireSuperAdmin();
  return {
    list: loadAccounts()
      .filter((account) => isAdminRole(account.role))
      .map((account) => {
        const item = toPublic(account);
        item.roleText = isSuperRole(account.role) ? '超级管理员' : '管理员';
        item.createTime = account.createTime || 0;
        item.isSelf = account.id === admin.id;
        // 是否由超管从注册用户中任命（此类账号只能"取消管理员"，不能按登录账号编辑/删除）
        item.promoted = !!account.promotedBy;
        // 受保护特殊账号：不允许超级管理员删除/降权
        item.protected = auditMod.isProtectedPhone(account.phone);
        return item;
      })
  };
}

// 新增管理员账号（超级管理员）
function createAdminAccount(payload) {
  const admin = requireSuperAdmin();
  payload = payload || {};
  const phone = String(payload.phone || '').trim();
  const password = String(payload.password || '');
  const nickname = String(payload.nickname || '').trim();

  if (!/^1[3-9]\d{9}$/.test(phone)) throw bizError(1304, '请输入正确的手机号');
  if (password.length < 6) throw bizError(1306, '密码长度至少 6 位');
  if (!nickname) throw bizError(1303, '请填写管理员昵称');
  if (nickname.length > 16) throw bizError(1303, '昵称最多 16 个字');
  sensitive.assertClean(nickname, '昵称');

  const accounts = loadAccounts();
  if (accounts.some((item) => item.phone === phone)) {
    throw bizError(1305, '该手机号已被其他账号绑定');
  }

  const account = {
    id: 'u_' + Date.now(),
    phone: phone,
    password: password,
    openid: '',
    role: 'admin',
    banned: false,
    nickname: nickname,
    avatar: '🛡️',
    gender: '',
    bio: '蹭蹭 管理员',
    tags: ['官方'],
    creditScore: 100,
    freeUsed: false,
    monthCardExpireAt: 0,
    vipPermanent: false,
    conventionAgreedAt: 0,
    portraitDone: 0,
    adminNote: '',
    createTime: Date.now(),
    createdBy: admin.id
  };
  accounts.push(account);
  saveAccounts(accounts);
  return { id: account.id };
}

// 修改管理员账号：昵称 / 手机号 / 密码（超级管理员）
function updateAdminAccount(id, payload) {
  requireSuperAdmin();
  payload = payload || {};
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === id && isAdminRole(item.role));
  if (!target) throw bizError(1302, '管理员账号不存在');
  if (target.promotedBy) throw bizError(1301, '任命的管理员请使用"取消管理员"');

  if (payload.nickname !== undefined) {
    const nickname = String(payload.nickname).trim();
    if (!nickname) throw bizError(1303, '请填写管理员昵称');
    if (nickname.length > 16) throw bizError(1303, '昵称最多 16 个字');
    sensitive.assertClean(nickname, '昵称');
    target.nickname = nickname;
  }
  if (payload.phone !== undefined) {
    const phone = String(payload.phone).trim();
    if (!/^1[3-9]\d{9}$/.test(phone)) throw bizError(1304, '请输入正确的手机号');
    if (accounts.some((item) => item.phone === phone && item.id !== id)) {
      throw bizError(1305, '该手机号已被其他账号绑定');
    }
    target.phone = phone;
  }
  if (payload.password !== undefined && String(payload.password) !== '') {
    const password = String(payload.password);
    if (password.length < 6) throw bizError(1306, '密码长度至少 6 位');
    target.password = password;
  }

  saveAccounts(accounts);

  // 若修改的是当前登录账号自己，同步登录快照
  syncLoginFromAccount(target);
  return { id: id };
}

// 删除管理员账号（超级管理员；不可删除自己与其他超级管理员）
function removeAdminAccount(id) {
  const admin = requireSuperAdmin();
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === id && isAdminRole(item.role));
  if (!target) throw bizError(1302, '管理员账号不存在');
  if (auditMod.isProtectedPhone(target.phone)) {
    throw bizError(1301, '该账号为受保护的特殊账号，不允许删除');
  }
  if (target.promotedBy) throw bizError(1301, '任命的管理员请使用"取消管理员"，不可直接删除');
  if (target.id === admin.id) throw bizError(1301, '不能删除当前登录的账号');
  if (isSuperRole(target.role)) throw bizError(1301, '超级管理员账号不可删除');

  const next = accounts.filter((item) => item.id !== id);
  saveAccounts(next);
  return { id: id };
}

/**
 * 任命/取消注册用户的管理员角色（仅超级管理员）
 * @param {String} userId 注册用户 ID
 * @param {String} role 'admin' 任命 / 'user' 取消管理员
 * 被任命者拥有与现有管理员相同的后台权限，但角色仍为 admin，不能再任命他人。
 */
function adminSetUserRole(userId, role) {
  const admin = requireSuperAdmin();
  if (role !== 'admin' && role !== 'user') throw bizError(1307, '角色参数不合法');
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === userId);
  if (!target) throw bizError(1302, '用户不存在');
  if (auditMod.isProtectedPhone(target.phone)) {
    throw bizError(1301, '该账号为受保护的特殊账号，不允许变更角色');
  }
  if (isSuperRole(target.role)) throw bizError(1301, '不能修改超级管理员');
  if (target.id === admin.id) throw bizError(1301, '不能修改自己的角色');

  if (role === 'admin') {
    target.role = 'admin';
    target.promotedBy = admin.id;
    target.promotedAt = Date.now();
  } else {
    target.role = 'user';
    target.promotedBy = '';
    target.promotedAt = 0;
  }
  saveAccounts(accounts);
  // 目标用户若在线，即时刷新其登录快照
  syncLoginFromAccount(target);
  return { id: userId, role: role };
}

/* ===================== 信誉 / 权益 / 月卡 / 公约 ===================== */

/**
 * 把账号变更同步到当前登录快照（当前在线时即时生效）
 */
function syncLoginFromAccount(account) {
  const current = me();
  if (current && current.id === account.id) {
    setLogin(account);
  }
}

/**
 * 以当前登录快照为准定位账号库中的账号。
 * 历史版本缓存可能出现「登录态仍在、账号库已被重置/缺失该账号」的脱节情况，
 * 此时以系统签发的登录快照为准补录账号（保留封禁/信誉/权益字段），避免误报用户不存在。
 */
function resolveTargetAccount(accounts) {
  const current = me();
  let target = accounts.find((item) => item.id === current.id);
  if (target) return target;

  target = Object.assign({
    phone: current.phone || '',
    password: '',
    role: 'user',
    banned: false,
    nickname: '食客',
    avatar: '🐹',
    gender: '',
    bio: '',
    tags: [],
    creditScore: 100,
    freeUsed: false,
    monthCardExpireAt: 0,
    vipPermanent: false,
    conventionAgreedAt: 0,
    portraitDone: 0,
    adminNote: ''
  }, current, { id: current.id });
  accounts.push(target);
  return target;
}

/**
 * 同意《组局新手公约》：记录同意时间，作为报名前置条件
 */
function agreeConvention() {
  const current = me();
  if (!current) {
    throw bizError(401, '请先登录');
  }
  const accounts = loadAccounts();
  const target = resolveTargetAccount(accounts);
  target.conventionAgreedAt = Date.now();
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return { conventionAgreedAt: target.conventionAgreedAt };
}

/**
 * 判断用户是否持有有效会员（月卡/年卡/日卡/永久卡）
 * 永久会员直接返回 true；否则判断到期时间
 */
function hasVip(user) {
  const target = user || me();
  if (!target) return false;
  if (target.vipPermanent) return true;
  return (target.monthCardExpireAt || 0) > Date.now();
}
// 兼容旧调用（hasMonthCard 历史命名，实际为 VIP 判断）
function hasMonthCard(user) {
  return hasVip(user);
}

/**
 * 开通 / 续费月卡——普通用户自助购买入口
 * payMode !== 'on' 时：跳过真实支付，payment 返回 null，confirm 会直接开通
 */
function buyMonthCard() {
  const current = me();
  if (!current) {
    throw bizError(401, '请先登录');
  }
  const prev = global._FUNBOX_PRICE_CONFIG_ || { payMode: 'on', monthCardPrice: 29 };
  const payMode = prev.payMode || 'on';
  const monthCardPrice = Number(prev.monthCardPrice) || 29;

  const orderId = 'mc_' + Date.now();
  const orderNo = 'MC' + Date.now() + String(Math.floor(Math.random() * 90) + 10);

  // payMode !== 'on' 时跳过支付准备
  if (payMode !== 'on') {
    return { orderId: orderId, orderNo: orderNo, amount: monthCardPrice, payment: null };
  }

  return {
    orderId: orderId,
    orderNo: orderNo,
    amount: monthCardPrice,
    payment: {
      timeStamp: String(Math.floor(Date.now() / 1000)),
      nonceStr: 'mock_' + Math.random().toString(36).slice(2, 10),
      package: 'prepay_id=mock_prepay_id_' + Date.now(),
      signType: 'RSA',
      paySign: 'MOCK_PAY_SIGN'
    }
  };
}

/**
 * 月卡支付确认（Mock 版）—— 直接完成开通
 */
function confirmBuyMonthCard(orderId) {
  const current = me();
  if (!current) {
    throw bizError(401, '请先登录');
  }
  const accounts = loadAccounts();
  const target = resolveTargetAccount(accounts);
  target.vipPermanent = false;
  const base = Math.max(Date.now(), target.monthCardExpireAt || 0);
  const expireAt = base + 30 * 24 * 3600 * 1000;
  target.monthCardExpireAt = expireAt;
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return {
    orderId: orderId,
    monthCardExpireAt: expireAt,
    vipPermanent: false
  };
}

/**
 * 管理员：精确设置用户信誉分
 */
function adminSetCredit(userId, score) {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === userId);
  if (!target) {
    throw bizError(1302, '用户不存在');
  }
  const next = Math.max(0, Math.min(200, parseInt(score, 10)));
  target.creditScore = isNaN(next) ? target.creditScore : next;
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return { creditScore: target.creditScore };
}

/**
 * 管理员：调整用户信誉分（delta 正加负减），最低 0
 */
function adminAdjustCredit(userId, delta) {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  return adjustCredit(userId, delta);
}

/**
 * 管理员：赠送会员时长 / 取消会员 / 修改到期时间
 * @param {String} userId
 * @param {Object} payload
 *   - action: 'gift' 赠送时长 | 'cancel' 取消会员 | 'setExpire' 设置到期时间
 *   - type: day|month|year|permanent（gift 时必填）
 *   - days: 自定义天数（可选，覆盖 type 默认值）
 *   - expireAt: 毫秒时间戳（setExpire 时必填，0 表示取消）
 */
function adminSetVip(userId, payload) {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  payload = payload || {};
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === userId);
  if (!target) {
    throw bizError(1302, '用户不存在');
  }

  const action = payload.action;
  if (action === 'cancel') {
    target.vipPermanent = false;
    target.monthCardExpireAt = 0;
  } else if (action === 'setExpire') {
    const expireAt = Number(payload.expireAt);
    if (isNaN(expireAt) || expireAt < 0) {
      throw bizError(1201, '请填写有效的到期时间');
    }
    target.vipPermanent = false;
    target.monthCardExpireAt = expireAt;
  } else if (action === 'gift') {
    const type = payload.type;
    if (!VIP_CARD_DAYS.hasOwnProperty(type)) {
      throw bizError(1201, '请选择会员类型');
    }
    if (type === 'permanent') {
      target.vipPermanent = true;
      target.monthCardExpireAt = 0;
    } else {
      const days = payload.days ? parseInt(payload.days, 10) : VIP_CARD_DAYS[type];
      if (isNaN(days) || days <= 0) {
        throw bizError(1201, '请填写有效的天数');
      }
      target.vipPermanent = false;
      const base = Math.max(Date.now(), target.monthCardExpireAt || 0);
      target.monthCardExpireAt = base + days * 24 * 3600 * 1000;
    }
  } else {
    throw bizError(1201, '未知操作类型');
  }

  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return {
    vipPermanent: target.vipPermanent,
    monthCardExpireAt: target.monthCardExpireAt
  };
}

/* ===================== 会员卡卡密 ===================== */
function loadVipCards() {
  let cards = wx.getStorageSync(VIP_CARDS_KEY);
  if (!Array.isArray(cards)) {
    cards = [];
    wx.setStorageSync(VIP_CARDS_KEY, cards);
  }
  return cards;
}
function saveVipCards(cards) {
  wx.setStorageSync(VIP_CARDS_KEY, cards);
}

function randomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 10; i++) {
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}

/**
 * 管理员：批量生成会员卡卡密
 * @param {Object} payload { type: day|month|year|permanent, count, days }
 * @returns {Array} 新生成的卡密列表
 */
function adminGenerateVipCards(payload) {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  payload = payload || {};
  const type = payload.type;
  if (!VIP_CARD_DAYS.hasOwnProperty(type)) {
    throw bizError(1201, '请选择会员类型');
  }
  const count = Math.min(200, Math.max(1, parseInt(payload.count, 10) || 1));
  let days = VIP_CARD_DAYS[type];
  if (type !== 'permanent' && payload.days) {
    days = parseInt(payload.days, 10);
    if (isNaN(days) || days <= 0) {
      throw bizError(1201, '请填写有效的天数');
    }
  }

  const cards = loadVipCards();
  const usedCodes = {};
  cards.forEach((c) => { usedCodes[c.code] = true; });

  const admin = currentAdmin();
  const now = Date.now();
  const created = [];
  for (let i = 0; i < count; i++) {
    let code = randomCode();
    let guard = 0;
    while (usedCodes[code] && guard < 20) {
      code = randomCode();
      guard++;
    }
    usedCodes[code] = true;
    const card = {
      code: code,
      type: type,
      days: type === 'permanent' ? -1 : days,
      createdAt: now,
      createdBy: admin ? admin.id : '',
      usedBy: '',
      usedAt: 0,
      status: 'active'
    };
    cards.push(card);
    created.push(card);
  }
  saveVipCards(cards);
  return created;
}

/**
 * 管理员：列出所有卡密
 */
function adminListVipCards() {
  if (!currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  return loadVipCards().slice().sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * 用户：兑换卡密激活会员或增加会员时长
 */
function redeemVipCard(code) {
  const current = me();
  if (!current) {
    throw bizError(401, '请先登录');
  }
  code = String(code || '').trim().toUpperCase();
  if (!code) {
    throw bizError(1201, '请输入卡密');
  }
  const cards = loadVipCards();
  const card = cards.find((item) => item.code === code);
  if (!card) {
    throw bizError(1501, '卡密不存在');
  }
  if (card.status === 'used') {
    throw bizError(1502, '该卡密已被使用');
  }
  const accounts = loadAccounts();
  const target = resolveTargetAccount(accounts);
  if (card.type === 'permanent') {
    target.vipPermanent = true;
    target.monthCardExpireAt = 0;
  } else {
    target.vipPermanent = false;
    const base = Math.max(Date.now(), target.monthCardExpireAt || 0);
    target.monthCardExpireAt = base + card.days * 24 * 3600 * 1000;
  }
  card.status = 'used';
  card.usedBy = target.id;
  card.usedAt = Date.now();
  saveVipCards(cards);
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return {
    code: card.code,
    type: card.type,
    vipPermanent: target.vipPermanent,
    monthCardExpireAt: target.monthCardExpireAt
  };
}

/**
 * 标记首次随遇盲盒局免费权益已消耗
 */
function markFreeUsed(userId) {
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === userId);
  if (!target || target.freeUsed) return { freeUsed: true };
  target.freeUsed = true;
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return { freeUsed: true };
}

/**
 * 调整用户信誉分（违规扣减），最低 0 分
 * @param {String} userId 用户 ID
 * @param {Number} delta 变化值（负数为扣减）
 */
function adjustCredit(userId, delta) {
  const accounts = loadAccounts();
  const target = accounts.find((item) => item.id === userId);
  if (!target) {
    throw bizError(1302, '用户不存在');
  }
  const before = typeof target.creditScore === 'number' ? target.creditScore : 100;
  target.creditScore = Math.max(0, before + Number(delta || 0));
  saveAccounts(accounts);
  syncLoginFromAccount(target);
  return { creditScore: target.creditScore };
}

module.exports = {
  me,
  exchangePhoneCode,
  loginByWechat,
  loginByPassword,
  register,
  updateProfile,
  isProfileComplete,
  logout,
  currentAdmin,
  isBanned,
  internalListAll,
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
  completePortrait,
  listAdminAccounts,
  createAdminAccount,
  updateAdminAccount,
  removeAdminAccount,
  adminSetUserRole,
  isAdminRole,
  isSuperRole,
  hasVip,
  hasMonthCard,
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
  normalizeAvatar,
  bizError,
  // 来源码管理
  listSourceCodesLocal,
  createSourceCodeLocal,
  updateSourceCodeLocal,
  deleteSourceCodeLocal,
  listSourceCodeUsersLocal,
  resolveSourceCodeLocal,
  bumpSourceCountLocal
};
