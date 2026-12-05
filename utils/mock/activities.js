// utils/mock/activities.js —— 活动 Mock 数据与"服务端"业务逻辑
// 活动类型 type：classic 经典局 / theme 主题活动局（同频限定局属于 theme 且 vip=true）
// 活动状态 status：open 报名中 / full 满员 / closed 已截止
// 报名记录状态 member.status：pending 待筛选 / selected 已入选 / rejected 未入选
// 扩展字段：minCount 最小成团人数 / vip 月卡专属 / category 分类 /
//           questions 专项问卷 / topicCards 行前破冰话题卡

const usersMock = require('./users');
const messagesMock = require('./messages');
const sensitive = require('../sensitive');

// v2：新增问卷/话题卡/成团人数字段，旧版缓存结构重建（演示数据可随时重置）
const DB_KEY = 'fb_activities_v2';

/* ---------- 基础构造工具 ---------- */
// 成员快速构造（种子成员默认视为"已入选"）
const M = (id, nickname, avatar, tags, gender) => ({
  id, nickname, avatar, tags: tags || [], status: 'selected',
  gender: gender || ''
});

// 常用成员（饭友池）
const POOL = {
  koala: M('m_01', '考拉仔', '🐨', ['日料', '安静'], 'male'),
  lemon: M('m_02', '柠檬', '🐱', ['奶茶', '探店'], 'female'),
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

// 发起人（与用户体系同构）
const HOST = {
  ju: M('u_1001', '阿橘', '🍊', ['美食', '火锅', '探店'], 'male'),
  ou: M('u_2002', '海鸥学长', '🕊️', ['桌游', '推理'], 'male'),
  tao: M('u_2003', '桃桃', '🍑', ['奶茶', '拍照'], 'female'),
  xiong: M('u_2004', '大熊', '🐻', ['烧烤', '运动'], 'male')
};
// 发起人补充简介（成员对象本身无 bio，展示时取 host.bio）
HOST.ju.bio = '人生苦短，再来一碗！';
HOST.ou.bio = '组局专业户，带你上车带你飞！';
HOST.tao.bio = '甜品胃永远在线，拍照先吃相机～';
HOST.xiong.bio = '没有什么是一顿烧烤解决不了的';

/* ---------- 专项问卷模板 ---------- */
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
// 同频限定局标准三问
const STD_QUESTIONS = [Q_PERSON, Q_DRINK, Q_TOPIC];

/* ---------- 行前话题卡模板 ---------- */
const T_FOOD = [
  '用一道菜形容你的性格，并说说为什么？',
  '最近挖到的宝藏小店是哪家？求安利！',
  '如果可以邀请任何人吃晚饭，你会选谁？',
  '手机相册里最近一张美食照片是什么？'
];
const T_KTV = [
  '你的「人生主题曲」是哪一首？',
  'K歌时你是麦霸还是气氛组？',
  '有没有一首必点的老歌？',
  '最近单曲循环的歌是什么？'
];
const T_TEA = [
  '用一款甜品形容今天的心情',
  '你是甜党还是咸党？为什么',
  '最近一次感到小确幸是什么时候？',
  '周末你更喜欢宅家还是出门？'
];
const T_GAME = [
  '剧本杀/桌游里你擅长什么角色？',
  '最近看过最反转的故事是什么？',
  '如果活在推理小说里，你会是谁？',
  '组队时你更相信直觉还是逻辑？'
];
const T_MUSIC = [
  '最近最想安利给别人的一首歌？',
  '你听音乐时最在意歌词还是旋律？',
  '第一张买过的实体专辑是什么？',
  '有没有因为一首歌爱上一座城？'
];
const T_PARTY = [
  '你收到过最惊喜的礼物是什么？',
  '变装成什么角色最符合你的隐藏人格？',
  '最近让你笑到停不下来的事？',
  '用三个词介绍你自己'
];

/**
 * 根据相对今天的天数 + 时分构造时间戳，保证演示时时间始终"鲜活"
 */
function dayTime(dayOffset, hour, minute) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute === undefined ? 0 : minute, 0, 0);
  return d.getTime();
}

/* ---------- 种子数据 ---------- */
function buildSeed() {
  const list = [
    /* ===== 经典局（共 9 条：7 报名中 / 1 满员 / 1 已截止） ===== */
    {
      id: 'a_c_01',
      type: 'classic',
      status: 'open',
      cover: '🐹',
      title: '周末牛油火锅局！就差你这双筷子',
      themeTags: [],
      host: HOST.ju,
      startTime: dayTime(1, 18, 30),
      location: '天河区 · 牛大佬老火锅（体育西店）',
      fee: { type: 'aa', amount: 88, text: 'AA 人均约 ¥88' },
      minCount: 4,
      maxCount: 6,
      members: [HOST.ju, HOST.tao, HOST.xiong],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '鸳鸯锅底已经订好，能吃辣的勇士请自动坐到红汤一侧！饭后步行 5 分钟有糖水铺，下半场自由组。'
    },
    {
      id: 'a_c_02',
      type: 'classic',
      status: 'open',
      cover: '🐹',
      title: '深夜食堂烤串拼桌，一起撸串碰杯',
      themeTags: [],
      host: HOST.xiong,
      startTime: dayTime(1, 21, 0),
      location: '海珠区 · 胖子烤串（滨江东店）',
      fee: { type: 'aa', amount: 65, text: 'AA 人均约 ¥65' },
      minCount: 4,
      maxCount: 8,
      members: [HOST.xiong, POOL.chai, POOL.zhu, POOL.long, HOST.ju],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '深夜放毒局！羊肉串、烤生蚝、冰啤酒管够，不能熬夜的小伙伴慎报～'
    },
    {
      id: 'a_c_03',
      type: 'classic',
      status: 'open',
      cover: '🐹',
      title: '工作日午餐拼桌 · 日式定食',
      themeTags: [],
      host: POOL.koala,
      startTime: dayTime(0, 12, 15),
      location: '天河区 · 小鹿定食（珠江新城店）',
      fee: { type: 'fixed', amount: 42, text: '人均 ¥42' },
      minCount: 2,
      maxCount: 4,
      members: [POOL.koala, POOL.lemon],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '午休一小时高效用餐，主打一个安静、好吃、轻松氛围，i 人友好。'
    },
    {
      id: 'a_c_04',
      type: 'classic',
      status: 'full',
      cover: '🍳',
      title: 'Brunch 班尼迪克蛋之约',
      themeTags: [],
      host: HOST.tao,
      startTime: dayTime(2, 10, 30),
      location: '越秀区 · Sunny Side Up 早午餐',
      fee: { type: 'fixed', amount: 78, text: '人均 ¥78' },
      minCount: 4,
      maxCount: 6,
      members: [HOST.tao, POOL.bai, POOL.yu, POOL.hu, POOL.du, POOL.lemon],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '流心班尼迪克蛋配手冲咖啡，窗边位置有限，先到先得（本场已报满）。'
    },
    {
      id: 'a_c_05',
      type: 'classic',
      status: 'open',
      cover: '🌶️',
      title: '湘菜探店 · 辣得跳脚挑战局',
      themeTags: [],
      host: POOL.long,
      startTime: dayTime(3, 19, 0),
      location: '白云区 · 湘当年（同和店）',
      fee: { type: 'aa', amount: 70, text: 'AA 人均约 ¥70' },
      minCount: 4,
      maxCount: 8,
      members: [POOL.long, HOST.ju, POOL.chai, POOL.zhu],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '剁椒鱼头、辣椒炒肉、小炒黄牛肉……怕辣星人请自带椰奶，勇士请上座！'
    },
    {
      id: 'a_c_06',
      type: 'classic',
      status: 'open',
      cover: '🥟',
      title: '老广早茶一盅两件，差一位',
      themeTags: [],
      host: HOST.xiong,
      startTime: dayTime(2, 9, 30),
      location: '越秀区 · 点都德（北京路店）',
      fee: { type: 'aa', amount: 55, text: 'AA 人均约 ¥55' },
      minCount: 5,
      maxCount: 8,
      members: [HOST.xiong, HOST.ju, HOST.tao, POOL.bai, POOL.koala, POOL.yu, POOL.hou],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '虾饺烧卖流沙包凤爪排骨，一盅两件叹早茶，早起才能吃到热乎的！'
    },
    {
      id: 'a_c_07',
      type: 'classic',
      status: 'open',
      cover: '🐹',
      title: '下班一起嗦碗粉',
      themeTags: [],
      host: POOL.yu,
      startTime: dayTime(0, 19, 0),
      location: '天河区 · 巷子里螺狮粉',
      fee: { type: 'fixed', amount: 25, text: '人均 ¥25' },
      minCount: 3,
      maxCount: 5,
      members: [POOL.yu],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '加酸笋加炸蛋！下班顺路的小伙伴一起来，吃完各回各家，轻松无压力。'
    },
    {
      id: 'a_c_08',
      type: 'classic',
      status: 'closed',
      cover: '🍶',
      title: '日式居酒屋小酌局',
      themeTags: [],
      host: HOST.ou,
      startTime: dayTime(-1, 20, 30),
      location: '天河区 · 隐泉居酒屋（天河南店）',
      fee: { type: 'aa', amount: 120, text: 'AA 人均约 ¥120' },
      minCount: 3,
      maxCount: 6,
      members: [HOST.ou, POOL.hu, POOL.qi],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '烤提灯、梅酒苏打、玉子烧，小酌用餐。本场报名已截止，查看后续加场。'
    },
    {
      id: 'a_c_09',
      type: 'classic',
      status: 'open',
      cover: '🐹',
      title: '韩式部队锅探店，芝士拉丝预警',
      themeTags: [],
      host: HOST.tao,
      startTime: dayTime(4, 18, 30),
      location: '海珠区 · 阿泽西部队锅（江南西店）',
      fee: { type: 'aa', amount: 75, text: 'AA 人均约 ¥75' },
      minCount: 4,
      maxCount: 6,
      members: [HOST.tao, POOL.lemon, POOL.bai],
      category: '美食',
      vip: false,
      questions: [],
      topicCards: T_FOOD,
      desc: '满满一锅火腿午餐肉泡菜豆腐，最后加芝士拉面炒饭收尾，碳水脑袋集合！'
    },

    /* ===== 主题活动局（含同频限定局 vip=true） ===== */
    {
      id: 'a_t_01',
      type: 'theme',
      status: 'open',
      cover: '🕵️',
      title: '剧本杀《海鸥山庄》推理之夜',
      themeTags: ['桌游', '推理'],
      host: HOST.ou,
      startTime: dayTime(1, 19, 0),
      location: '天河区 · 迷雾剧本杀（石牌桥店）',
      fee: { type: 'fixed', amount: 68, text: '人均 ¥68（含主持与茶饮）' },
      minCount: 5,
      maxCount: 8,
      members: [HOST.ou, POOL.hu, POOL.qi, POOL.ya],
      category: '桌游',
      vip: true,
      questions: STD_QUESTIONS,
      topicCards: T_GAME,
      desc: '4 男 4 女情感推理本，难度进阶，主持人已把剧本翻烂，就等各位大侦探入戏。'
    },
    {
      id: 'a_t_02',
      type: 'theme',
      status: 'open',
      cover: '🚴',
      title: '城市骑行 · 追日落小分队',
      themeTags: ['运动', '户外', '摄影'],
      host: POOL.jing,
      startTime: dayTime(0, 18, 30),
      location: '海珠区 · 滨江绿道广州塔底集合',
      fee: { type: 'free', amount: 0, text: '免费（自带车辆）' },
      minCount: 3,
      maxCount: 10,
      members: [POOL.jing, POOL.shi, POOL.hou],
      category: '运动',
      vip: false,
      questions: [],
      topicCards: [
        '你骑过最远的一段路是多远？',
        '城市里你最喜欢的骑行路线是哪条？',
        '上一次看日落是和谁一起？'
      ],
      desc: '沿滨江一路骑向西，在最佳机位等一场橘色日落。请自备车辆、头盔和饮用水。'
    },
    {
      id: 'a_t_03',
      type: 'theme',
      status: 'open',
      cover: '🎷',
      title: '黑胶唱片交换试听会',
      themeTags: ['音乐', '文艺', '咖啡'],
      host: POOL.ya,
      startTime: dayTime(5, 15, 0),
      location: '越秀区 · 巷子里咖啡（东山口店）',
      fee: { type: 'aa', amount: 35, text: 'AA 饮品约 ¥35' },
      minCount: 3,
      maxCount: 6,
      members: [POOL.ya, POOL.du],
      category: '文艺',
      vip: true,
      questions: [Q_TOPIC, Q_DRINK],
      topicCards: T_MUSIC,
      desc: '每人带一张愿意分享的唱片，轮流上台介绍并试听。没有唱片也欢迎来纯听歌！'
    },
    {
      id: 'a_t_04',
      type: 'theme',
      status: 'full',
      cover: '🎃',
      title: '万圣节变装主题夜',
      themeTags: ['主题', '节日'],
      host: HOST.tao,
      startTime: dayTime(3, 19, 30),
      location: '天河区 · 顶楼活动空间（体育中心店）',
      fee: { type: 'fixed', amount: 128, text: '人均 ¥128（含酒水小食）' },
      minCount: 6,
      maxCount: 8,
      members: [HOST.tao, POOL.bai, POOL.hu, POOL.qi, POOL.ya, POOL.zhu, POOL.long, POOL.du],
      category: '主题',
      vip: true,
      questions: STD_QUESTIONS,
      topicCards: T_PARTY,
      desc: '变装道具与南瓜灯已就位，最佳装扮赢走超大零食礼包！本场已报满。'
    },
    {
      id: 'a_t_05',
      type: 'theme',
      status: 'closed',
      cover: '🧘',
      title: '清晨公园瑜伽唤醒局',
      themeTags: ['运动', '疗愈'],
      host: POOL.shi,
      startTime: dayTime(-2, 7, 30),
      location: '荔湾区 · 荔湾湖公园南门草坪',
      fee: { type: 'free', amount: 0, text: '免费' },
      minCount: 3,
      maxCount: 6,
      members: [POOL.shi, POOL.jing, POOL.hou, POOL.yu],
      category: '运动',
      vip: false,
      questions: [],
      topicCards: ['最近在坚持的一个小习惯是什么？', '周末早起和睡懒觉你站哪队？'],
      desc: '用一场晨光瑜伽唤醒周末，零基础友好，自带瑜伽垫即可。本场报名已截止。'
    },
    {
      id: 'a_t_06',
      type: 'theme',
      status: 'open',
      cover: '🎤',
      title: '周末 KTV 麦霸召集 · 粤语金曲场',
      themeTags: ['音乐', 'K歌'],
      host: POOL.ya,
      startTime: dayTime(2, 19, 0),
      location: '天河区 · 唱吧 KTV（体育西店）',
      fee: { type: 'fixed', amount: 59, text: '人均 ¥59（含包间与果茶）' },
      minCount: 4,
      maxCount: 8,
      members: [POOL.ya, POOL.hu, POOL.qi],
      category: 'KTV',
      vip: true,
      questions: STD_QUESTIONS,
      topicCards: T_KTV,
      desc: '陈奕迅、张国荣、Beyond 专场，跑调没关系，气氛到位就是好声音！果盘茶水已包含。'
    },
    {
      id: 'a_t_07',
      type: 'theme',
      status: 'open',
      cover: '🫖',
      title: '露台英式下午茶 · 甜点自由局',
      themeTags: ['下午茶', '甜品', '拍照'],
      host: HOST.tao,
      startTime: dayTime(3, 15, 0),
      location: '越秀区 · 云顶露台咖啡（北京路店）',
      fee: { type: 'fixed', amount: 68, text: '人均 ¥68（含三层点心架）' },
      minCount: 3,
      maxCount: 6,
      members: [HOST.tao, POOL.bai],
      category: '下午茶',
      vip: true,
      questions: [Q_PERSON, Q_DRINK],
      topicCards: T_TEA,
      desc: '司康、马卡龙、慕斯杯配伯爵红茶，露台超出片，i 人也能安静享受的午后。'
    }
  ];

  // POOL/HOST 为跨活动共享对象，落地为种子数据时按活动克隆，
  // 避免在不同活动中给同一人设置不同报名状态时互相污染
  list.forEach((item) => {
    item.members = item.members.map((m) => ({
      id: m.id,
      nickname: m.nickname,
      avatar: m.avatar,
      gender: m.gender || '',
      tags: m.tags || [],
      status: 'selected'
    }));
  });

  // 预置筛选演示数据：
  // a_c_01 桃桃待筛选；a_c_02 小龙未入选（未入选不占用名额）
  const setMemberStatus = (activityId, memberId, status) => {
    const activity = list.find((item) => item.id === activityId);
    const member = activity && activity.members.find((item) => item.id === memberId);
    if (member) member.status = status;
  };
  setMemberStatus('a_c_01', 'u_2003', 'pending');
  setMemberStatus('a_c_02', 'm_08', 'rejected');

  // a_c_07「下班一起嗦碗粉」：预置演示账号 u_1001 已报名待成团（2/3，拼团中）
  const a07 = list.find((item) => item.id === 'a_c_07');
  a07.members.push({
    id: 'u_1001',
    nickname: '阿橘',
    avatar: '🍊',
    tags: ['美食', '火锅', '探店'],
    status: 'pending',
    applyTime: Date.now()
  });

  // 人数与活动状态统一由成员状态计算
  list.forEach((item) => recomputeStatus(item));
  return list;
}

/* ---------- 本地"数据库" ---------- */
let db = null;

function loadDb() {
  if (db) return db;
  const cached = wx.getStorageSync(DB_KEY);
  if (cached && cached.length) {
    db = cached;
    // 旧缓存迁移：报名记录补齐筛选状态（历史报名默认已入选），并重算名额
    let changed = false;
    db.forEach((activity) => {
      activity.members.forEach((member) => {
        if (!member.status) {
          member.status = 'selected';
          changed = true;
        }
      });
      // 新字段缺失即迁移
      if (typeof activity.minCount !== 'number') {
        activity.minCount = Math.min(4, activity.maxCount);
        changed = true;
      }
      if (typeof activity.vip !== 'boolean') {
        activity.vip = false;
        changed = true;
      }
      if (!activity.category) {
        activity.category = activity.type === 'theme' ? '主题' : '美食';
        changed = true;
      }
      if (!Array.isArray(activity.questions)) {
        activity.questions = [];
        changed = true;
      }
      if (!Array.isArray(activity.topicCards)) {
        activity.topicCards = T_FOOD;
        changed = true;
      }
      if (!Array.isArray(activity.teams)) {
        activity.teams = [];
        changed = true;
      }
      // 展示报名人数：管理员可人为设置，0 表示未设置（用实际报名人数）
      if (typeof activity.displayJoinedCount !== 'number') {
        activity.displayJoinedCount = 0;
        changed = true;
      }
      // 虚拟人数基数：设置虚拟人数时的实际报名人数（用于展示数随真实增减联动）
      if (typeof activity.displayBaseCount !== 'number') {
        activity.displayBaseCount = 0;
        changed = true;
      }
      // 小队成员引用一致性修复
      activity.members.forEach((member) => {
        if (member.teamId && !activity.teams.some((t) => t.id === member.teamId)) {
          member.teamId = '';
          changed = true;
        }
      });
      const before = activity.joinedCount + '|' + activity.status;
      recomputeStatus(activity);
      if (before !== activity.joinedCount + '|' + activity.status) changed = true;
    });
    if (changed) wx.setStorageSync(DB_KEY, db);
  } else {
    db = buildSeed();
    wx.setStorageSync(DB_KEY, db);
  }
  return db;
}

function persist() {
  wx.setStorageSync(DB_KEY, db);
}

function bizError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/* ---------- 对外"接口" ---------- */

/**
 * 活动分页查询
 * @param {Object} params type/status/category/vip/relation/userId/page/size
 */
function query(params) {
  params = params || {};
  // 读取时先按时间刷新状态（必须在 status 筛选之前，避免过期活动仍按报名中参与筛选）
  let timeChanged = false;
  let baseChanged = false;
  const all = loadDb();
  all.forEach((item) => {
    if (syncStatusByTime(item)) timeChanged = true;
    // 虚拟人数基数自愈（同云端口径）
    if ((item.displayJoinedCount || 0) > 0 && typeof item.displayBaseCount !== 'number') {
      item.displayBaseCount = item.joinedCount || 0;
      baseChanged = true;
    }
  });
  if (timeChanged || baseChanged) persist();

  let list = all.slice();

  if (params.type) {
    list = list.filter((item) => item.type === params.type);
  }
  if (params.status) {
    list = list.filter((item) => item.status === params.status);
  }
  if (params.category && params.category !== '全部') {
    list = list.filter((item) => item.category === params.category);
  }
  if (params.vip === 'true' || params.vip === true) {
    list = list.filter((item) => item.vip === true);
  }
  // 我参与的 / 我发起的
  if (params.relation === 'joined' && params.userId) {
    list = list.filter((item) => item.members.some((m) => m.id === params.userId));
  }
  if (params.relation === 'created' && params.userId) {
    list = list.filter((item) => item.host.id === params.userId);
  }

  // 按开饭时间升序，越临近越靠前
  list.sort((a, b) => a.startTime - b.startTime);

  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const size = parseInt(params.size, 10) || 5;
  const start = (page - 1) * size;
  const pageList = list.slice(start, start + size);

  return {
    list: pageList,
    total: list.length,
    page: page,
    size: size,
    hasMore: start + size < list.length
  };
}

/**
 * 查询单个活动详情
 */
function findById(id) {
  const target = loadDb().find((item) => item.id === id);
  if (!target) {
    throw bizError(404, '活动不存在或已下线');
  }
  // 读取详情时按时间刷新：过了开场时间即显示已截止；虚拟人数基数自愈
  let changed = syncStatusByTime(target);
  if ((target.displayJoinedCount || 0) > 0 && typeof target.displayBaseCount !== 'number') {
    target.displayBaseCount = target.joinedCount || 0;
    changed = true;
  }
  if (changed) persist();
  return target;
}

/**
 * 报名活动（核心业务规则全部在此校验）
 * 1. 必须登录且未被封禁 2. 不能重复报名（按筛选状态区分提示）
 * 3. 满员/截止拒绝 4. 新报名一律为"待筛选"，由管理员确认入选
 * 4. 占用名额（待筛选+已入选）达上限自动变 full
 */
function signup(activityId, signupAnswers) {
  const user = usersMock.me();
  if (!user) {
    throw bizError(401, '请先登录');
  }
  // 封禁状态以账号库实时数据为准（管理员封禁后即时生效）
  if (usersMock.isBanned(user.id)) {
    throw bizError(1004, '你已被禁止报名活动，如有疑问请联系管理员');
  }
  // 资料不完整（微信登录后未补手机号/性别，或历史账号未填性别）禁止报名
  if (!usersMock.isProfileComplete(user)) {
    throw bizError(1005, '请先完善手机号与性别后再报名');
  }

  const activity = findById(activityId);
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
  if (activity.status === 'full') {
    throw bizError(1002, '名额已满');
  }
  if (activity.status === 'closed') {
    throw bizError(1003, '活动已截止报名');
  }

  // 写入报名记录，初始状态为待筛选
  activity.members.push({
    id: user.id,
    nickname: user.nickname,
    avatar: usersMock.normalizeAvatar(user.avatar, '🐹'),
    gender: user.gender || '',
    tags: user.tags || [],
    status: 'pending',
    applyTime: Date.now(),
    signupAnswers: signupAnswers || null
  });
  recomputeStatus(activity);

  persist();
  return activity;
}

/**
 * 用户本人取消报名（订单取消时联动），非管理员操作
 */
function cancelSelf(activityId, userId) {
  const activity = findById(activityId);
  const idx = activity.members.findIndex((m) => m.id === userId);
  if (idx === -1) return activity;
  activity.members.splice(idx, 1);
  recomputeStatus(activity);
  persist();
  return activity;
}

/**
 * 将指定用户的最新资料同步到所有活动的成员 / 发起人快照中
 * （用户自己编辑资料、管理员修改用户资料后都需要调用）
 */
function syncUserById(userId) {
  if (!userId) return;
  const user = usersMock.internalListAll().find((item) => item.id === userId);
  if (!user) return;
  let changed = false;
  loadDb().forEach((activity) => {
    activity.members.forEach((m) => {
      if (m.id === userId) {
        m.nickname = user.nickname;
        m.avatar = usersMock.normalizeAvatar(user.avatar, '🐹');
        m.gender = user.gender || '';
        m.tags = user.tags || [];
        changed = true;
      }
    });
    if (activity.host.id === userId) {
      activity.host.nickname = user.nickname;
      activity.host.avatar = usersMock.normalizeAvatar(user.avatar, '🐹');
      activity.host.gender = user.gender || '';
      activity.host.tags = user.tags || [];
      changed = true;
    }
  });
  if (changed) persist();
}

/**
 * 用户更新资料后，把最新昵称/头像/标签同步到其参与的活动成员与发起人信息
 */
function syncMember(user) {
  if (!user) return;
  syncUserById(user.id);
}

/* ===================== 普通用户：发布活动 ===================== */

/**
 * 问卷归一化：[{ label, options[] }]，最多 3 题，每题 2~6 个选项
 */
function normalizeQuestions(input) {
  if (!Array.isArray(input)) return [];
  const result = [];
  for (let i = 0; i < input.length && result.length < 3; i++) {
    const row = input[i] || {};
    const label = String(row.label || '').trim();
    let options = Array.isArray(row.options)
      ? row.options
      : String(row.optionsText || '').split(/[,，、]/);
    options = options.map((item) => String(item || '').trim()).filter(Boolean);
    if (!label || options.length < 2) continue;
    result.push({
      id: 'q_custom_' + (result.length + 1),
      label: label.slice(0, 30),
      options: options.slice(0, 6)
    });
  }
  return result;
}

/**
 * 普通用户发布活动（登录 + 资料完整即可）
 */
function publishByUser(payload) {
  payload = payload || {};
  const user = usersMock.me();
  if (!user) {
    throw bizError(401, '请先登录');
  }
  // 仅管理员可创建组局（业务规则：组局由官方/管理员发起）
  if (!usersMock.currentAdmin()) {
    throw bizError(1401, '仅管理员可创建组局，如有需要请联系蹭蹭官方');
  }
  if (usersMock.isBanned(user.id)) {
    throw bizError(1004, '你已被禁止发布活动，如有疑问请联系管理员');
  }
  if (!usersMock.isProfileComplete(user)) {
    throw bizError(1005, '请先完善手机号与性别后再发布活动');
  }

  const error = validatePayload(payload, 0);
  if (error) throw bizError(1201, error);

  // 氛围标签：去空白、去重，仅保留前 5 个
  const seen = {};
  const themeTags = (Array.isArray(payload.themeTags) ? payload.themeTags : [])
    .map((tag) => String(tag || '').trim())
    .filter((tag) => tag && !seen[tag] && (seen[tag] = true))
    .slice(0, 5);

  const maxCount = parseInt(payload.maxCount, 10);
  let minCount = parseInt(payload.minCount, 10);
  if (!minCount || minCount < 2) minCount = Math.min(4, maxCount);
  minCount = Math.max(2, Math.min(minCount, maxCount));

  const activity = {
    id: genActivityId('user'),
    type: 'classic',
    status: 'open',
    cover: String(payload.cover || '🐹').trim() || '🐹',
    title: String(payload.title).trim(),
    themeTags: themeTags,
    host: {
      id: user.id,
      nickname: user.nickname,
      avatar: user.avatar,
      gender: user.gender || '',
      tags: user.tags || [],
      bio: user.bio || ''
    },
    startTime: Number(payload.startTime),
    location: String(payload.location).trim(),
    fee: normalizeFee(
      payload.feeType || 'aa',
      payload.feeAmount !== undefined ? payload.feeAmount : 0
    ),
    minCount: minCount,
    maxCount: maxCount,
    members: [],
    joinedCount: 0,
    displayJoinedCount: 0,
    category: String(payload.category || '美食').trim() || '美食',
    vip: false,
    questions: normalizeQuestions(payload.questions),
    topicCards: [],
    signupConfig: normalizeSignupConfig(payload.signupConfig || {}),
    desc: String(payload.desc || '').trim() || '暂无更多介绍，到现场见！',
    descImages: cleanImageList(payload.descImages)
  };

  loadDb().push(activity);
  persist();
  return activity;
}

/* ===================== 管理员：报名成员管理 ===================== */

/**
 * 查询某活动全部已报名成员的详细信息
 * 以账号库最新数据为准（昵称/头像/简介/标签/手机号/封禁状态实时合并）
 */
function listMembers(activityId) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  // 签到信息：{ userId: { time, latitude, longitude } }（懒加载避免循环依赖）
  const checkinMap = require('./orders').checkinMapForActivity(activityId);
  const accountMap = {};
  usersMock.internalListAll().forEach((account) => {
    accountMap[account.id] = account;
  });

  const members = activity.members.map((member, index) => {
    const account = accountMap[member.id];
    // Object.assign 里不能让 activity.members[i] 的脏 checkin 污染 merged
    // 必须用显式字段白名单，checkin 从 checkinMap 统一注入
    const baseSrc = account
      ? {
        nickname: account.nickname,
        avatar: usersMock.normalizeAvatar(account.avatar, '🐹'),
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
    merged.order = index + 1; // 报名序号
    merged.signupStatus = member.status || 'pending'; // 待筛选/已入选/未入选
    merged.teamId = member.teamId || '';
    const team = activity.teams && activity.teams.find((t) => t.id === member.teamId);
    merged.teamName = team ? team.name : '';
    return merged;
  });

  const summary = countByStatus(activity);
  const teamSummaryResult = teamSummary(activity);

  return {
    activity: {
      id: activity.id,
      title: activity.title,
      type: activity.type,
      cover: activity.cover,
      status: activity.status,
      joinedCount: activity.joinedCount,
      maxCount: activity.maxCount,
      pendingCount: summary.pending,
      selectedCount: summary.selected,
      rejectedCount: summary.rejected,
      matchedCount: activity.members.filter((m) => m.status === 'matched').length,
      failedCount: activity.members.filter((m) => m.status === 'failed').length,
      teams: teamSummaryResult.teams
    },
    teams: teamSummaryResult.teams,
    members: members
  };
}

/**
 * 管理员筛选报名成员：设置为 已入选 / 未入选 / 重置为待筛选
 * 未入选释放名额（活动可自动回到报名中）；恢复占用时校验名额上限
 * 筛选结果通过站内消息通知用户
 */
function setMemberStatus(activityId, userId, status) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  if (['pending', 'selected', 'rejected'].indexOf(status) === -1) {
    throw bizError(1401, '筛选状态不合法');
  }

  const activity = findById(activityId);
  const member = activity.members.find((item) => item.id === userId);
  if (!member) {
    throw bizError(1404, '该用户未报名此活动');
  }
  if (member.status === status) {
    // 状态未变化，直接返回
    return { activity: {
      id: activity.id,
      status: activity.status,
      joinedCount: activity.joinedCount
    }, member: { id: userId, signupStatus: status } };
  }

  // 从"未入选"恢复为占用名额（待筛选/已入选）时，需要校验名额上限
  const willOccupy = status !== 'rejected';
  if (willOccupy && member.status === 'rejected') {
    const currentActive = activity.members.filter((m) => m.id !== userId && m.status !== 'rejected').length;
    if (currentActive + 1 > activity.maxCount) {
      throw bizError(1405, '入选名额已满（上限 ' + activity.maxCount + ' 人），无法恢复');
    }
  }

  member.status = status;
  recomputeStatus(activity);
  persist();

  // 发送筛选结果通知（普通主题局筛选制；组队制活动走小队接口，不经此通知）
  const account = usersMock.internalListAll().find((item) => item.id === userId);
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
    const notice = noticeMap[status];
    messagesMock.pushMessage({
      userId: userId,
      type: 'activity',
      title: notice.title,
      desc: notice.desc
    });
  }

  return {
    activity: {
      id: activity.id,
      status: activity.status,
      joinedCount: activity.joinedCount
    },
    member: { id: userId, signupStatus: status }
  };
}

/* ===================== 随遇盲盒局：小队匹配 ===================== */

/**
 * 取出用户在某活动中所属小队的引用，并清理无效引用
 */
function ensureTeamConsistency(activity) {
  activity.teams = activity.teams || [];
  activity.members.forEach((m) => {
    if (m.teamId && !activity.teams.some((t) => t.id === m.teamId)) {
      m.teamId = '';
    }
  });
}

/**
 * 管理员创建小队并分配成员（随遇盲盒局 / 同频限定局匹配成功）
 * - 同一用户在同一局内只能属于一个小队
 * - 被分配的成员状态变为 matched
 * @param {Array} memberIds 要加入同一小队的用户 ID 列表
 * @param {String} name 小队名称（可选）
 * @param {String} address 小队活动地址（可选，每个小队独立配置）
 * @param {String} code 小队暗号（可选）
 * @param {Number} latitude 地理纬度（可选，由 wx.chooseLocation 写入）
 * @param {Number} longitude 地理经度（可选）
 */
function createTeam(activityId, memberIds, name, address, code, latitude, longitude) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  if (activity.type !== 'classic' && activity.type !== 'theme') {
    throw bizError(1410, '仅随遇盲盒局与主题盲盒局支持小队匹配');
  }
  ensureTeamConsistency(activity);

  if (!Array.isArray(memberIds) || memberIds.length < 2) {
    throw bizError(1411, '一个小队至少需要 2 名成员');
  }
  // 去重
  const uniqueIds = Array.from(new Set(memberIds));
  const members = activity.members.filter((m) => uniqueIds.indexOf(m.id) > -1);
  if (members.length !== uniqueIds.length) {
    throw bizError(1412, '部分用户未报名此活动');
  }

  const teamId = 'team_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  const team = {
    id: teamId,
    name: name || ('小队 ' + (activity.teams.length + 1)),
    address: String(address || '').trim(),
    code: String(code || '').trim(),
    latitude: latitude ? Number(latitude) : 0,
    longitude: longitude ? Number(longitude) : 0,
    memberIds: [],
    createdAt: Date.now()
  };

  members.forEach((m) => {
    // 若已在其他小队，先移出（同一用户仅属一个小队）
    if (m.teamId) {
      const oldTeam = activity.teams.find((t) => t.id === m.teamId);
      if (oldTeam) {
        oldTeam.memberIds = oldTeam.memberIds.filter((id) => id !== m.id);
      }
    }
    m.teamId = teamId;
    m.status = 'matched';
    m.matchedAt = Date.now();
    team.memberIds.push(m.id);
  });

  // 清理空小队
  activity.teams = activity.teams.filter((t) => t.memberIds.length > 0);
  activity.teams.push(team);

  recomputeStatus(activity);
  persist();

  // 通知匹配成功
  members.forEach((m) => {
    messagesMock.pushMessage({
      userId: m.id,
      type: 'activity',
      title: '🎉 组队成功！',
      desc: '你已成功加入「' + activity.title + '」的' + team.name + '，开场前 24 小时将解锁具体地点～'
    });
  });

  return teamSummary(activity);
}

/**
 * 管理员将用户标记为匹配失败（单次付费用户自动退款）
 */
function failMember(activityId, userId) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  const member = activity.members.find((m) => m.id === userId);
  if (!member) {
    throw bizError(1404, '该用户未报名此活动');
  }
  ensureTeamConsistency(activity);

  // 移出所属小队
  if (member.teamId) {
    const team = activity.teams.find((t) => t.id === member.teamId);
    if (team) {
      team.memberIds = team.memberIds.filter((id) => id !== userId);
    }
    member.teamId = '';
  }
  member.status = 'failed';
  member.failedAt = Date.now();

  activity.teams = activity.teams.filter((t) => t.memberIds.length > 0);
  recomputeStatus(activity);
  persist();

  // 单次付费用户匹配失败 → 自动退款
  let refunded = false;
  try {
    const ordersModule = require('./orders');
    refunded = ordersModule.refundFailedMember(userId, activityId);
  } catch (e) {}

  messagesMock.pushMessage({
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
function settleMemberFailed(activityId, userId) {
  const activity = findById(activityId);
  const member = activity.members.find((m) => m.id === userId);
  if (!member) return false;
  if (member.status !== 'pending') return false;

  if (member.teamId) {
    const team = activity.teams.find((t) => t.id === member.teamId);
    if (team) {
      team.memberIds = team.memberIds.filter((id) => id !== userId);
    }
    member.teamId = '';
    activity.teams = activity.teams.filter((t) => t.memberIds.length > 0);
  }
  member.status = 'failed';
  member.failedAt = Date.now();
  recomputeStatus(activity);
  persist();
  return true;
}

/**
 * 管理员重置用户为待匹配状态（移出小队，回到 pending）
 */
function resetMember(activityId, userId) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  const member = activity.members.find((m) => m.id === userId);
  if (!member) {
    throw bizError(1404, '该用户未报名此活动');
  }
  if (member.teamId) {
    const team = activity.teams.find((t) => t.id === member.teamId);
    if (team) {
      team.memberIds = team.memberIds.filter((id) => id !== userId);
    }
    member.teamId = '';
  }
  member.status = 'pending';
  activity.teams = activity.teams.filter((t) => t.memberIds.length > 0);
  recomputeStatus(activity);
  persist();

  // 联动订单：把已失败的订单恢复为组队中，保证用户端状态同步
  try {
    const ordersModule = require('./orders');
    if (ordersModule.resetFailedMember) {
      ordersModule.resetFailedMember(userId, activityId);
    }
  } catch (e) {}

  return teamSummary(activity);
}

/**
 * 管理员解散小队：小队成员全部回到待匹配状态
 */
function disbandTeam(activityId, teamId) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  ensureTeamConsistency(activity);
  activity.members.forEach((m) => {
    if (m.teamId === teamId) {
      m.teamId = '';
      m.status = 'pending';
    }
  });
  activity.teams = activity.teams.filter((t) => t.id !== teamId);
  recomputeStatus(activity);
  persist();
  return teamSummary(activity);
}

/**
 * 输出活动的小队与成员状态汇总
 */
function teamSummary(activity) {
  ensureTeamConsistency(activity);
  const memberMap = {};
  activity.members.forEach((m) => { memberMap[m.id] = m; });
  const teams = activity.teams.map((t) => {
    const memberDetails = (t.memberIds || [])
      .map((mid) => memberMap[mid])
      .filter(Boolean)
      .map((m) => ({
        id: m.id,
        nickname: m.nickname,
        avatar: usersMock.normalizeAvatar(m.avatar, '🐹'),
        gender: m.gender || '',
        status: m.status || 'pending',
        phone: m.phone || ''
      }));
    return {
      id: t.id,
      name: t.name,
      address: t.address || '',
      code: t.code || '',
      latitude: t.latitude || 0,
      longitude: t.longitude || 0,
      memberIds: t.memberIds.slice(),
      groupQr: t.groupQr || '',
      count: t.memberIds.length,
      members: memberDetails
    };
  });
  return {
    activity: {
      id: activity.id,
      status: activity.status,
      joinedCount: activity.joinedCount
    },
    teams: teams
  };
}

/**
 * 管理员向已有小队添加成员
 * - 成员必须已报名且状态为 pending
 * - 同一用户仅属一个小队
 */
function addTeamMember(activityId, teamId, userId) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  if (activity.type !== 'classic' && !activity.vip) {
    throw bizError(1410, '仅随遇盲盒局与同频限定局支持小队匹配');
  }
  ensureTeamConsistency(activity);

  const team = activity.teams.find((t) => t.id === teamId);
  if (!team) throw bizError(1604, '小队不存在');

  const member = activity.members.find((m) => m.id === userId);
  if (!member) throw bizError(1404, '该用户未报名此活动');
  if (member.status === 'failed') {
    throw bizError(1406, '该用户已标记匹配失败，请先重置');
  }
  if (member.teamId && member.teamId !== teamId) {
    throw bizError(1603, '该用户已在其他小队中');
  }
  if (member.teamId === teamId) {
    return teamSummary(activity);
  }

  member.teamId = teamId;
  member.status = 'matched';
  member.matchedAt = Date.now();
  team.memberIds.push(userId);

  recomputeStatus(activity);
  persist();

  // 组队成功站内消息
  messagesMock.pushMessage({
    userId: userId,
    type: 'activity',
    title: '🎉 组队成功！',
    desc: '你已成功加入「' + activity.title + '」的' + team.name +
      '，开场前 24 小时将解锁具体地点，记得准时赴约～'
  });

  return teamSummary(activity);
}

/**
 * 管理员将成员移出小队（回到待匹配状态）
 */
function removeTeamMember(activityId, teamId, userId) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  ensureTeamConsistency(activity);

  const team = activity.teams.find((t) => t.id === teamId);
  if (!team) throw bizError(1604, '小队不存在');

  team.memberIds = (team.memberIds || []).filter((id) => id !== userId);
  const member = activity.members.find((m) => m.id === userId);
  if (member) {
    member.teamId = '';
    member.status = 'pending';
  }

  // 清理空小队
  activity.teams = activity.teams.filter((t) => (t.memberIds || []).length > 0);
  recomputeStatus(activity);
  persist();
  return teamSummary(activity);
}

/**
 * 管理员更新小队信息（名称 / 地址 / 暗号）
 */
function updateTeam(activityId, teamId, patch) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  ensureTeamConsistency(activity);

  const team = activity.teams.find((t) => t.id === teamId);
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

  persist();
  return teamSummary(activity);
}

/**
 * 管理员取消指定用户在某活动的报名
 */
function removeMember(activityId, userId) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(activityId);
  const idx = activity.members.findIndex((member) => member.id === userId);
  if (idx === -1) {
    throw bizError(1404, '该用户未报名此活动');
  }

  activity.members.splice(idx, 1);
  // 取消报名后人数减少，自动从满员恢复为报名中
  recomputeStatus(activity);
  persist();

  return {
    success: true,
    removedId: userId,
    joinedCount: activity.joinedCount,
    status: activity.status
  };
}

/* ===================== 管理员：活动增 / 改 / 删 ===================== */

/**
 * 费用对象归一化
 * @param {String} feeType free / aa / fixed
 * @param {Number} amount 金额
 */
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

/**
 * 生成同类型下一个活动 ID（a_c_01 / a_t_01 / a_u_01 …）
 */
function genActivityId(kind) {
  let prefix = 'a_c_';
  if (kind === 'theme') prefix = 'a_t_';
  else if (kind === 'user') prefix = 'a_u_';
  let max = 0;
  loadDb().forEach((item) => {
    if (item.id.indexOf(prefix) === 0) {
      const num = parseInt(item.id.slice(prefix.length), 10);
      if (num > max) max = num;
    }
  });
  const next = max + 1;
  return prefix + (next < 10 ? '0' + next : '' + next);
}

/**
 * 表单字段校验，返回错误文案，无错误返回空串
 */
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
  if (!payload.startTime || isNaN(Number(payload.startTime))) {
    return '请选择活动时间';
  }
  // 仅新建活动要求时间晚于当前；编辑已有活动时允许保留历史时间
  if (!isUpdate && Number(payload.startTime) <= Date.now()) {
    return '活动时间需要晚于当前时间';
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

/**
 * 按报名记录状态重算人数与活动状态
 * 占用名额：pending 待筛选 + selected 已入选；rejected 未入选不占名额
 * closed 已截止为管理员手动状态，仅在报满时被 full 覆盖，否则保留
 */
function recomputeStatus(activity) {
  const activeCount = activity.members.filter((m) =>
    m.status !== 'rejected' && m.status !== 'failed').length;
  activity.joinedCount = activeCount;
  // 已过开场时间：一律截止，不再按人数回到报名中/满员
  if (activity.startTime && Date.now() >= activity.startTime) {
    activity.status = 'closed';
    // 同步 settle 未确定的成员（pending → 组队制变 failed，普通主题局变 rejected），
    // 与 syncStatusByTime 语义一致，避免成员状态卡在 pending 导致订单 syncStatus 被误判。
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
  const teamBased = activity.type === 'classic' || !!activity.vip;
  activity.members.forEach((m) => {
    if (m.status !== 'pending') return;
    m.status = teamBased ? 'failed' : 'rejected';
    m.failedAt = now;
    if (teamBased && m.teamId) {
      const team = (activity.teams || []).find((t) => t.id === m.teamId);
      if (team) team.memberIds = team.memberIds.filter((id) => id !== m);
      m.teamId = '';
    }
  });
  if (teamBased) {
    activity.teams = (activity.teams || []).filter((t) => t.memberIds.length > 0);
  }
  activity.joinedCount = activity.members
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

/**
 * 统计各筛选状态人数
 */
function countByStatus(activity) {
  const summary = { pending: 0, selected: 0, rejected: 0 };
  activity.members.forEach((m) => {
    if (summary[m.status] !== undefined) {
      summary[m.status] += 1;
    }
    // matched / failed 不进入 pending 统计（listMembers 单独计算）
  });
  return summary;
}

/**
 * 创建活动（仅管理员）
 */
function create(payload) {
  const admin = usersMock.currentAdmin();
  if (!admin) {
    throw bizError(403, '无管理员权限');
  }

  const error = validatePayload(payload, 0);
  if (error) throw bizError(1201, error);

  const type = payload.type === 'theme' ? 'theme' : 'classic';
  // 主题标签：去空白、去重，仅保留前 5 个
  let themeTags = [];
  if (type === 'theme' && Array.isArray(payload.themeTags)) {
    const seen = {};
    themeTags = payload.themeTags
      .map((tag) => String(tag || '').trim())
      .filter((tag) => tag && !seen[tag] && (seen[tag] = true))
      .slice(0, 5);
  }

  const maxCount = parseInt(payload.maxCount, 10);
  const activity = {
    id: genActivityId(type),
    type: type,
    status: payload.status === 'closed' ? 'closed' : 'open',
    cover: String(payload.cover || (type === 'theme' ? '🎉' : '🐹')).trim() || '🐹',
    title: String(payload.title).trim(),
    themeTags: themeTags,
    // 发起人即创建活动的管理员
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
    minCount: Math.max(2, Math.min(parseInt(payload.minCount, 10) || Math.min(4, maxCount), maxCount)),
    maxCount: maxCount,
    members: [],
    joinedCount: 0,
    displayJoinedCount: 0,
    teams: [],
    category: String(payload.category || (type === 'theme' ? '主题' : '美食')).trim(),
    vip: type === 'theme' ? true : !!payload.vip,
    // 学生专属标签：classic 或 theme（此时 vip 必为 true）可设
    studentOnly: (type === 'classic' || type === 'theme') ? !!payload.studentOnly : false,
    questions: normalizeQuestions(payload.questions),
    topicCards: [],
    signupConfig: normalizeSignupConfig(payload.signupConfig || {}),
    desc: String(payload.desc || '').trim() || '暂无更多介绍，到现场见！',
    descImages: cleanImageList(payload.descImages)
  };

  loadDb().push(activity);
  persist();
  return activity;
}

/**
 * 修改活动（仅管理员），可改任意字段，原报名成员保留
 */
function update(id, patch) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(id);
  patch = patch || {};

  // 先合并后统一校验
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

  if (patch.type === 'theme' || patch.type === 'classic') {
    activity.type = patch.type;
  }
  if (patch.cover !== undefined && String(patch.cover).trim()) {
    activity.cover = String(patch.cover).trim();
  }
  if (patch.title !== undefined) activity.title = String(patch.title).trim();
  if (patch.location !== undefined) activity.location = String(patch.location).trim();
  if (patch.startTime !== undefined) activity.startTime = Number(patch.startTime);
  if (patch.desc !== undefined) {
    activity.desc = String(patch.desc).trim() || activity.desc;
  }
  if (Array.isArray(patch.descImages)) {
    activity.descImages = cleanImageList(patch.descImages);
  }
  if (patch.feeType !== undefined) {
    activity.fee = normalizeFee(
      patch.feeType,
      patch.feeAmount !== undefined ? patch.feeAmount : activity.fee.amount,
      patch.feeText !== undefined ? patch.feeText : activity.fee.text
    );
  } else if (patch.feeAmount !== undefined) {
    activity.fee = normalizeFee(activity.fee.type, patch.feeAmount);
  }
  if (patch.maxCount !== undefined) {
    activity.maxCount = parseInt(patch.maxCount, 10);
  }
  if (typeof patch.minCount === 'number') {
    activity.minCount = Math.max(2, Math.min(patch.minCount, activity.maxCount));
  }

  // 主题标签随类型联动
  if (activity.type === 'theme' && Array.isArray(patch.themeTags)) {
    const seen = {};
    activity.themeTags = patch.themeTags
      .map((tag) => String(tag || '').trim())
      .filter((tag) => tag && !seen[tag] && (seen[tag] = true))
      .slice(0, 5);
  } else if (activity.type === 'classic') {
    activity.themeTags = [];
  }

  // vip 与分类
  if (patch.vip !== undefined) {
    activity.vip = activity.type === 'theme' ? true : !!patch.vip;
  }
  if (patch.studentOnly !== undefined) {
    const eligible = activity.type === 'classic' || activity.type === 'theme';
    activity.studentOnly = eligible ? !!patch.studentOnly : false;
  }
  if (patch.category !== undefined) {
    activity.category = String(patch.category).trim() || activity.category;
  }
  if (Array.isArray(patch.questions)) {
    activity.questions = normalizeQuestions(patch.questions);
  }
  if (patch.signupConfig !== undefined && patch.signupConfig && typeof patch.signupConfig === 'object') {
    activity.signupConfig = normalizeSignupConfig(patch.signupConfig);
  }

  // 管理员可手动设为报名中/已截止；满员状态由人数自动计算
  if (patch.status === 'open' || patch.status === 'closed') {
    activity.status = patch.status;
  }
  recomputeStatus(activity);

  persist();
  return activity;
}

/**
 * 设置活动展示报名人数（仅管理员）
 * 用于盲盒局等场景，管理员可人为设置前台展示的报名人数。
 * count 为 0 时表示清除人为设置，回退到实际报名人数。
 */
function setDisplayJoinedCount(id, count) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const activity = findById(id);
  const next = Math.max(0, Math.min(9999, parseInt(count, 10) || 0));
  activity.displayJoinedCount = next;
  // 记录设置时的实际报名人数为基数，用户侧展示数随报名/取消同步增减
  activity.displayBaseCount = next > 0 ? (activity.joinedCount || 0) : 0;
  persist();
  return {
    id: activity.id,
    displayJoinedCount: next,
    joinedCount: activity.joinedCount
  };
}

/**
 * 删除活动（仅管理员）
 */
function remove(id) {
  if (!usersMock.currentAdmin()) {
    throw bizError(403, '无管理员权限');
  }
  const list = loadDb();
  const idx = list.findIndex((item) => item.id === id);
  if (idx === -1) {
    throw bizError(404, '活动不存在或已下线');
  }
  list.splice(idx, 1);
  persist();
  return { success: true, id: id };
}

module.exports = {
  query,
  findById,
  signup,
  cancelSelf,
  publishByUser,
  syncMember,
  syncUserById,
  listMembers,
  setMemberStatus,
  removeMember,
  createTeam,
  failMember,
  settleMemberFailed,
  resetMember,
  disbandTeam,
  addTeamMember,
  removeTeamMember,
  updateTeam,
  teamSummary,
  create,
  update,
  setDisplayJoinedCount,
  remove
};
