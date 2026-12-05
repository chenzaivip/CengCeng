// lib/seed.js —— 云数据库种子数据（与小程序 Mock 演示数据一致）
// 仅在集合为空时播种一次，保证线上演示开箱即用。

/* ---------- 基础构造工具 ---------- */
const M = (id, nickname, avatar, tags, gender) => ({
  id: id, nickname: nickname, avatar: avatar, tags: tags || [],
  status: 'selected', gender: gender || ''
});

const POOL = {
  koala: M('m_01', '考拉仔', '🐨', ['日料', '安静'], 'male'),
  lemon: M('m_02', '柠檬', '🍋', ['奶茶', '探店'], 'female'),
  chai: M('m_03', '阿柴', '🐶', ['烧烤'], 'male'),
  yu: M('m_04', '小鱼', '🐟', ['火锅', '猫咪'], 'female'),
  hu: M('m_05', '糊糊', '🦊', ['桌游', '音乐'], 'male'),
  bai: M('m_06', '白白', '🐰', ['甜品', '拍照'], 'female'),
  zhu: M('m_07', '猪猪包', '🐷', ['美食'], 'female'),
  long: M('m_08', '小龙', '🦖', ['川菜'], 'male'),
  jing: M('m_09', '鲸鱼', '🐳', ['运动', '旅行'], 'male'),
  ya: M('m_10', '嘎嘎鸭', '🦆', ['音乐', '电影'], 'female'),
  qi: M('m_11', '企鹅', '🐧', ['桌游', '电影'], 'male'),
  shi: M('m_12', '狮子', '🦁', ['健身', '烧烤'], 'male'),
  qing: M('m_13', '青蛙', '🐸', ['旅行', '摄影'], 'female'),
  hou: M('m_14', '猴小猴', '🐵', ['运动'], 'male'),
  du: M('m_15', '独角兽', '🦄', ['艺术', '咖啡'], 'female')
};

const HOST = {
  ju: M('u_1001', '阿橘', '🍊', ['美食', '火锅', '探店'], 'male'),
  ou: M('u_2002', '海鸥学长', '🕊️', ['桌游', '推理'], 'male'),
  tao: M('u_2003', '桃桃', '🍑', ['奶茶', '拍照'], 'female'),
  xiong: M('u_2004', '大熊', '🐻', ['烧烤', '运动'], 'male')
};
HOST.ju.bio = '人生苦短，再来一碗！';
HOST.ou.bio = '组局专业户，带你上车带你飞！';
HOST.tao.bio = '甜品胃永远在线，拍照先吃相机～';
HOST.xiong.bio = '没有什么是一顿烧烤解决不了的';

function dayTime(dayOffset, hour, minute) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute === undefined ? 0 : minute, 0, 0);
  return d.getTime();
}

/* ---------- 问卷与话题卡常量 ---------- */
const Q_PERSON = {
  id: 'q_person',
  label: '你的性格特质更偏向？',
  options: ['E人热情外放，先聊为敬', 'I人安静慢热，需要热身', '看场合和氛围自由切换']
};
const Q_DRINK = {
  id: 'q_drink',
  label: '你更喜欢哪种饮品？',
  options: ['奶茶续命，三分糖起步', '手冲咖啡，微苦刚好', '清爽果茶，解腻第一', '气泡水/纯茶，无糖更自在']
};
const Q_TOPIC = {
  id: 'q_topic',
  label: '你最想聊哪类话题？',
  options: ['美食探店，收藏夹一堆店', '影视综艺，吃瓜第一线', '旅行见闻，路上故事多', '音乐演出，Livehouse常客']
};
const STD_QUESTIONS = [Q_PERSON, Q_DRINK, Q_TOPIC];

const T_FOOD = [
  '用一道菜形容你的性格，并说说为什么？',
  '最近挖到的宝藏小店是哪家？求安利！',
  '如果可以邀请任何人吃晚饭，你会选谁？',
  '手机相册里最近一张美食照片是什么？'
];

/* ---------- 用户种子 ---------- */
function buildUsers() {
  return [
    {
      _id: 'u_1001',
      id: 'u_1001',
      phone: '13800138000',
      password: '123456',
      openid: '',
      role: 'user',
      banned: false,
      nickname: '阿橘',
      avatar: '🍊',
      gender: 'male',
      bio: '人生苦短，再来一碗！',
      tags: ['美食', '火锅', '探店'],
      creditScore: 100,
      freeUsed: false,
      monthCardExpireAt: 0,
      vipPermanent: false,
      conventionAgreedAt: 0,
      portraitDone: Date.now(),
      // 自画像问卷答案（17 题，key 与前端 utils/portrait-questions.js 一致）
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
      // 由问卷答案确定性匹配（与 utils/portrait-match.js 的 connector 结果一致）
      portraitResult: {
        key: 'connector',
        name: '暖心连接者',
        desc: '你是温柔靠谱的暖心连接者，一句轻声关照就能让整桌人放下拘谨、安心干饭。',
        icon: '💛'
      },
      createTime: Date.now()
    },
    {
      _id: 'u_admin',
      id: 'u_admin',
      phone: '13900000000',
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
      freeUsed: false,
      monthCardExpireAt: 0,
      vipPermanent: false,
      conventionAgreedAt: 0,
      portraitDone: 0,
      portrait: null,
      portraitResult: null,
      createTime: Date.now()
    },
    {
      _id: 'u_admin2',
      id: 'u_admin2',
      phone: '13999999999',
      password: '999999',
      openid: '',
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
      createTime: Date.now()
    },
    {
      _id: 'u_admin3',
      id: 'u_admin3',
      phone: '13666666666',
      password: '666666',
      openid: '',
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
      portrait: null,
      portraitResult: null,
      createTime: Date.now()
    },
    {
      _id: 'u_super',
      id: 'u_super',
      phone: '13941348898',
      password: 'qq111111',
      openid: '',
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
      createTime: Date.now()
    }
  ];
}

/**
 * 确保种子管理员账号始终存在（旧库升级时自动补齐新增管理员，不覆盖已有数据）。
 * 在 ensureSeeded 中调用（每个冷启动实例检查一次），与 Mock 端 loadAccounts 行为一致。
 */
async function ensureSeedAccounts() {
  const { db, USERS } = require('./db');
  // 受保护特殊账号手机号：若用户先自行注册了该手机号（自生成 _id），
  // 种子不得再插入同手机号的固定账号，否则会出现一号双文档、登录串号。
  const auditMod = require('./audit');
  const SUPER_PHONES = ['13900000000', auditMod.AUDITOR_PHONE];

  for (const account of buildUsers()) {
    // 仅补齐管理员类账号（普通演示用户的补齐交由全量种子/强制初始化处理）
    if (account.role !== 'admin' && account.role !== 'super') continue;
    let existing = null;
    try {
      const res = await db.collection(USERS).doc(account._id).get();
      existing = res.data;
    } catch (e) {
      // 固定 _id 不存在：先按手机号排查，防止与真实自注册账号撞号
      try {
        const phoneRes = await db.collection(USERS).where({ phone: account.phone }).limit(1).get();
        const phoneOwner = (phoneRes.data || [])[0] || null;
        if (phoneOwner) {
          // 同手机号账号已存在（如 u_1791720997935_53269）：不重复插入，
          // 仅在种子要求更高权限时做幂等升级（super/admin 种子账号）
          const rank = { user: 0, admin: 1, super: 2 };
          if ((rank[phoneOwner.role] || 0) < (rank[account.role] || 0)) {
            await db.collection(USERS).doc(phoneOwner._id).update({ data: { role: account.role } });
          }
          continue;
        }
      } catch (ePhone) {
        // 手机号查询失败时继续尝试按固定 _id 写入
      }
      // 不存在则写入
      try {
        await db.collection(USERS).add({ data: account });
      } catch (e2) {
        // 并发写入冲突时忽略
      }
      continue;
    }
    // 已存在：执行幂等角色升级（超级管理员锚点手机号固定为 super，可任命其他管理员）
    if (existing && SUPER_PHONES.indexOf(account.phone) > -1 && existing.role !== 'super') {
      try {
        await db.collection(USERS).doc(account._id).update({ data: { role: 'super' } });
      } catch (e) {
        // 并发升级时忽略
      }
    }
  }

  // 按手机号兜底：超级管理员锚点手机号若实际对应非固定 id 文档（如早期/自行注册生成的 id），
  // 同样升级为超级管理员，避免只按固定 _id 迁移而漏掉真实登录文档
  for (const phone of SUPER_PHONES) {
    try {
      const res = await db.collection(USERS).where({ phone: phone }).get();
      for (const doc of res.data || []) {
        if (doc.role !== 'super') {
          await db.collection(USERS).doc(doc._id).update({ data: { role: 'super' } });
        }
      }
    } catch (e) {
      // 查询或升级失败不阻塞启动（读会话链路还有锚点自愈）
    }
  }
}

/* ---------- 活动种子 ---------- */
function recomputeStatus(activity) {
  const activeCount = activity.members.filter((m) => m.status !== 'rejected').length;
  activity.joinedCount = activeCount;
  if (activeCount >= activity.maxCount) {
    activity.status = 'full';
  } else if (activity.status !== 'closed') {
    activity.status = 'open';
  }
}

function buildActivities() {
  const list = [
    {
      _id: 'a_c_01', id: 'a_c_01', type: 'classic', status: 'open', cover: '🐹',
      title: '周末牛油火锅局！就差你这双筷子', themeTags: [], host: HOST.ju,
      startTime: dayTime(1, 18, 30), location: '天河区 · 牛大佬老火锅（体育西店）',
      fee: { type: 'aa', amount: 88, text: 'AA 人均约 ¥88' },
      maxCount: 6, members: [HOST.ju, HOST.tao, HOST.xiong],
      desc: '鸳鸯锅底已经订好，能吃辣的勇士请自动坐到红汤一侧！饭后步行 5 分钟有糖水铺，下半场自由组。'
    },
    {
      _id: 'a_c_02', id: 'a_c_02', type: 'classic', status: 'open', cover: '🐹',
      title: '深夜食堂烤串拼桌，一起撸串碰杯', themeTags: [], host: HOST.xiong,
      startTime: dayTime(1, 21, 0), location: '海珠区 · 胖子烤串（滨江东店）',
      fee: { type: 'aa', amount: 65, text: 'AA 人均约 ¥65' },
      maxCount: 8, members: [HOST.xiong, POOL.chai, POOL.zhu, POOL.long, HOST.ju],
      desc: '深夜放毒局！羊肉串、烤生蚝、冰啤酒管够，不能熬夜的小伙伴慎报～'
    },
    {
      _id: 'a_c_03', id: 'a_c_03', type: 'classic', status: 'open', cover: '🐹',
      title: '工作日午餐拼桌 · 日式定食', themeTags: [], host: POOL.koala,
      startTime: dayTime(0, 12, 15), location: '天河区 · 小鹿定食（珠江新城店）',
      fee: { type: 'fixed', amount: 42, text: '人均 ¥42' },
      maxCount: 4, members: [POOL.koala, POOL.lemon],
      desc: '午休一小时高效用餐，主打一个安静、好吃、轻松氛围，i 人友好。'
    },
    {
      _id: 'a_c_04', id: 'a_c_04', type: 'classic', status: 'full', cover: '🍳',
      title: 'Brunch 班尼迪克蛋之约', themeTags: [], host: HOST.tao,
      startTime: dayTime(2, 10, 30), location: '越秀区 · Sunny Side Up 早午餐',
      fee: { type: 'fixed', amount: 78, text: '人均 ¥78' },
      maxCount: 6, members: [HOST.tao, POOL.bai, POOL.yu, POOL.hu, POOL.du, POOL.lemon],
      desc: '流心班尼迪克蛋配手冲咖啡，窗边位置有限，先到先得（本场已报满）。'
    },
    {
      _id: 'a_c_05', id: 'a_c_05', type: 'classic', status: 'open', cover: '🌶️',
      title: '湘菜探店 · 辣得跳脚挑战局', themeTags: [], host: POOL.long,
      startTime: dayTime(3, 19, 0), location: '白云区 · 湘当年（同和店）',
      fee: { type: 'aa', amount: 70, text: 'AA 人均约 ¥70' },
      maxCount: 8, members: [POOL.long, HOST.ju, POOL.chai, POOL.zhu],
      desc: '剁椒鱼头、辣椒炒肉、小炒黄牛肉……怕辣星人请自带椰奶，勇士请上座！'
    },
    {
      _id: 'a_c_06', id: 'a_c_06', type: 'classic', status: 'open', cover: '🥟',
      title: '老广早茶一盅两件，差一位', themeTags: [], host: HOST.xiong,
      startTime: dayTime(2, 9, 30), location: '越秀区 · 点都德（北京路店）',
      fee: { type: 'aa', amount: 55, text: 'AA 人均约 ¥55' },
      maxCount: 8, members: [HOST.xiong, HOST.ju, HOST.tao, POOL.bai, POOL.koala, POOL.yu, POOL.hou],
      desc: '虾饺烧卖流沙包凤爪排骨，一盅两件叹早茶，早起才能吃到热乎的！'
    },
    {
      _id: 'a_c_07', id: 'a_c_07', type: 'classic', status: 'open', cover: '🐹',
      title: '下班一起嗦碗粉', themeTags: [], host: POOL.yu,
      startTime: dayTime(0, 19, 0), location: '天河区 · 巷子里螺狮粉',
      fee: { type: 'fixed', amount: 25, text: '人均 ¥25' },
      maxCount: 5, members: [POOL.yu],
      desc: '加酸笋加炸蛋！下班顺路的小伙伴一起来，吃完各回各家，轻松无压力。'
    },
    {
      _id: 'a_c_08', id: 'a_c_08', type: 'classic', status: 'closed', cover: '🍶',
      title: '日式居酒屋小酌局', themeTags: [], host: HOST.ou,
      startTime: dayTime(-1, 20, 30), location: '天河区 · 隐泉居酒屋（天河南店）',
      fee: { type: 'aa', amount: 120, text: 'AA 人均约 ¥120' },
      maxCount: 6, members: [HOST.ou, POOL.hu, POOL.qi],
      desc: '烤提灯、梅酒苏打、玉子烧，小酌用餐。本场报名已截止，查看后续加场。'
    },
    {
      _id: 'a_c_09', id: 'a_c_09', type: 'classic', status: 'open', cover: '🐹',
      title: '韩式部队锅探店，芝士拉丝预警', themeTags: [], host: HOST.tao,
      startTime: dayTime(4, 18, 30), location: '海珠区 · 阿泽西部队锅（江南西店）',
      fee: { type: 'aa', amount: 75, text: 'AA 人均约 ¥75' },
      maxCount: 6, members: [HOST.tao, POOL.lemon, POOL.bai],
      desc: '满满一锅火腿午餐肉泡菜豆腐，最后加芝士拉面炒饭收尾，碳水脑袋集合！'
    },
    {
      _id: 'a_t_01', id: 'a_t_01', type: 'theme', status: 'open', cover: '🕵️',
      title: '剧本杀《海鸥山庄》推理之夜', themeTags: ['桌游', '推理'], host: HOST.ou,
      startTime: dayTime(1, 19, 0), location: '天河区 · 迷雾剧本杀（石牌桥店）',
      fee: { type: 'fixed', amount: 68, text: '人均 ¥68（含主持与茶饮）' },
      maxCount: 8, members: [HOST.ou, POOL.hu, POOL.qi, POOL.ya],
      desc: '4 男 4 女情感推理本，难度进阶，主持人已把剧本翻烂，就等各位大侦探入戏。'
    },
    {
      _id: 'a_t_02', id: 'a_t_02', type: 'theme', status: 'open', cover: '🚴',
      title: '城市骑行 · 追日落小分队', themeTags: ['运动', '户外', '摄影'], host: POOL.jing,
      startTime: dayTime(0, 18, 30), location: '海珠区 · 滨江绿道广州塔底集合',
      fee: { type: 'free', amount: 0, text: '免费（自带车辆）' },
      maxCount: 10, members: [POOL.jing, POOL.shi, POOL.hou],
      desc: '沿滨江一路骑向西，在最佳机位等一场橘色日落。请自备车辆、头盔和饮用水。'
    },
    {
      _id: 'a_t_03', id: 'a_t_03', type: 'theme', status: 'open', cover: '🎷',
      title: '黑胶唱片交换试听会', themeTags: ['音乐', '文艺', '咖啡'], host: POOL.ya,
      startTime: dayTime(5, 15, 0), location: '越秀区 · 巷子里咖啡（东山口店）',
      fee: { type: 'aa', amount: 35, text: 'AA 饮品约 ¥35' },
      maxCount: 6, members: [POOL.ya, POOL.du],
      desc: '每人带一张愿意分享的唱片，轮流上台介绍并试听。没有唱片也欢迎来纯听歌！'
    },
    {
      _id: 'a_t_04', id: 'a_t_04', type: 'theme', status: 'full', cover: '🎃',
      title: '万圣节变装主题夜', themeTags: ['主题', '节日'], host: HOST.tao,
      startTime: dayTime(3, 19, 30), location: '天河区 · 顶楼活动空间（体育中心店）',
      fee: { type: 'fixed', amount: 128, text: '人均 ¥128（含酒水小食）' },
      maxCount: 8, members: [HOST.tao, POOL.bai, POOL.hu, POOL.qi, POOL.ya, POOL.zhu, POOL.long, POOL.du],
      desc: '变装道具与南瓜灯已就位，最佳装扮赢走超大零食礼包！本场已报满。'
    },
    {
      _id: 'a_t_05', id: 'a_t_05', type: 'theme', status: 'closed', cover: '🧘',
      title: '清晨公园瑜伽唤醒局', themeTags: ['运动', '疗愈'], host: POOL.shi,
      startTime: dayTime(-2, 7, 30), location: '荔湾区 · 荔湾湖公园南门草坪',
      fee: { type: 'free', amount: 0, text: '免费' },
      maxCount: 6, members: [POOL.shi, POOL.jing, POOL.hou, POOL.yu],
      desc: '用一场晨光瑜伽唤醒周末，零基础友好，自带瑜伽垫即可。本场报名已截止。'
    }
  ];

  // 克隆成员，避免跨活动共享对象
  list.forEach((item) => {
    item.members = item.members.map((mem) => ({
      id: mem.id, nickname: mem.nickname, avatar: mem.avatar,
      tags: mem.tags || [], status: 'selected'
    }));
  });

  // 补齐 v2 字段（minCount / vip / category / questions / topicCards / teams / signupConfig）
  list.forEach((item) => {
    if (item.minCount === undefined) item.minCount = 2;
    // 月卡专属主题局（与 Mock 种子保持一致）：剧本杀 / 黑胶试听会 / 万圣节变装
    const VIP_THEME_IDS = { a_t_01: 1, a_t_03: 1, a_t_04: 1 };
    if (item.vip === undefined) {
      item.vip = item.type === 'theme' && !!VIP_THEME_IDS[item.id];
    }
    if (item.category === undefined) item.category = '';
    // 随遇盲盒局改用就餐偏好页收集信息，不再使用旧问卷
    if (item.questions === undefined) item.questions = [];
    if (item.topicCards === undefined) item.topicCards = item.type === 'classic' ? T_FOOD : [];
    if (item.teams === undefined) item.teams = [];
    if (item.signupConfig === undefined) {
      item.signupConfig = item.type === 'classic' ? {
        locations: ['上城区', '拱墅区', '滨江区', '西湖区'],
        minSelect: 3,
        prices: ['150元以下', '150元-250元', '250元以上'],
        dietaryEnabled: true,
        dietaryOptions: ['完全不能吃辣', '对海鲜过敏', '清真']
      } : null;
    }
  });

  // 同频限定局（主题局中部分设为 vip=true）
  const vipIds = ['a_t_01', 'a_t_02'];
  list.forEach((item) => {
    if (vipIds.indexOf(item.id) !== -1) {
      item.vip = true;
      item.category = '主题限定';
      item.questions = STD_QUESTIONS;
    }
  });
  // 预置筛选演示：桃桃待筛选、小龙未入选
  const setStatus = (aid, mid, status) => {
    const act = list.find((it) => it.id === aid);
    const mem = act && act.members.find((it) => it.id === mid);
    if (mem) mem.status = status;
  };
  setStatus('a_c_01', 'u_2003', 'pending');
  setStatus('a_c_02', 'm_08', 'rejected');
  // 给待筛选演示成员补一份报名信息
  const demoPending = list.find((it) => it.id === 'a_c_01');
  const demoMem = demoPending && demoPending.members.find((it) => it.id === 'u_2003');
  if (demoMem) {
    demoMem.signupAnswers = {
      locations: ['上城区', '滨江区', '西湖区'],
      price: '150元-250元',
      dietary: { enabled: false, items: [], other: '' }
    };
  }

  list.forEach((item) => recomputeStatus(item));
  return list;
}

/* ---------- 公共消息种子 ----------
 * 不再注入全员公共消息：新用户首次登录时仅收到一条定向的「注册成功」消息
 *（见 users.js 注册 / 首次微信登录逻辑）
 */
function buildMessages() {
  return [];
}

/* ---------- 订单种子 ---------- */
function buildOrders() {
  const now = Date.now();
  const HOUR = 60 * 60 * 1000;

  // 盲盒等待池成员（与 orders.js 的 BLIND_WAITING 保持一致）
  const blindWaiting = [
    { id: 'b_01', nickname: '考拉仔', avatar: '🐨', tags: ['日料', '安静'] },
    { id: 'b_02', nickname: '柠檬', avatar: '🐱', tags: ['奶茶', '探店'] },
    { id: 'b_03', nickname: '阿柴', avatar: '🐶', tags: ['烧烤', '桌游'] }
  ];

  return [
    // 订单 1：随遇盲盒局 · 已成团（开场约 80 分钟后，落在 2 小时解锁窗口内）
    {
      _id: 'o_blind_demo',
      id: 'o_blind_demo',
      orderNo: 'FB' + Date.now() + '01',
      userId: 'u_1001',
      kind: 'blind',
      activityId: '',
      title: '随遇盲盒局 · 惊喜用餐夜',
      cover: '🎁',
      category: '盲盒',
      startTime: now + 80 * 60 * 1000,
      amount: 0,
      priceType: 'free',
      status: 'grouped',
      answers: [],
      members: blindWaiting.map((m) => Object.assign({}, m, { status: 'selected' }))
        .concat([{ id: 'u_1001', nickname: '阿橘', avatar: '🍊', tags: ['美食', '火锅', '探店'], status: 'selected' }]),
      createdAt: now - 2 * 24 * HOUR,
      groupedAt: now - 2 * 24 * HOUR + 30 * HOUR
    },
    // 订单 2：普通活动 · 拼团中（周末牛油火锅局）
    {
      _id: 'o_act_demo',
      id: 'o_act_demo',
      orderNo: 'FB' + Date.now() + '02',
      userId: 'u_1001',
      kind: 'activity',
      activityId: 'a_c_01',
      title: '周末牛油火锅局！就差你这双筷子',
      cover: '🐹',
      category: '美食',
      startTime: now + 1 * 24 * HOUR + 18 * HOUR + 30 * 60 * 1000,
      amount: 88,
      priceType: 'normal',
      status: 'matching',
      answers: [],
      members: [
        { id: 'u_1001', nickname: '阿橘', avatar: '🍊', tags: ['美食', '火锅', '探店'], status: 'selected' },
        { id: 'u_2003', nickname: '桃桃', avatar: '🍑', tags: ['奶茶', '拍照'], status: 'selected' },
        { id: 'u_2004', nickname: '大熊', avatar: '🐻', tags: ['烧烤', '运动'], status: 'selected' }
      ],
      minCount: 2,
      maxCount: 6,
      currentCount: 3,
      createdAt: now - 1 * 24 * HOUR
    }
  ];
}

/* ---------- Banner 种子 ---------- */
function buildBanners() {
  return [
    {
      _id: 'b_01',
      id: 'b_01',
      image: 'https://trae-api-cn.mchost.guru/api/ide/v1/text_to_image?prompt=funbox%20warm%20orange%20food%20banner&image_size=landscape_16_9',
      title: '首单免费 · 盲盒限时福利',
      desc: '新人首单随遇盲盒局免费体验，快来打开你的盲盒饭局！',
      linkType: 'page',
      linkPath: '/pages/blindbox/blindbox',
      enabled: true,
      sort: 1,
      createTime: Date.now()
    }
  ];
}

module.exports = {
  buildUsers,
  buildActivities,
  buildMessages,
  buildOrders,
  buildBanners,
  recomputeStatus
};
