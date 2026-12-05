// lib/scenes.js —— 现场动态（无写操作，按当前时间动态生成，保证"进行中/即将开始"合理）
const MA = (avatar, nickname, gender) => ({
  avatar: avatar, nickname: nickname, tags: [], gender: gender || ''
});

function dayTime(dayOffset, hour, minute) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute === undefined ? 0 : minute, 0, 0);
  return d.getTime();
}

function getScenes() {
  const now = Date.now();
  const list = [
    {
      id: 's_01', activityId: 'a_c_01', title: '周末牛油火锅局', type: 'classic',
      status: 'ongoing', cover: '🐹', startTime: now - 25 * 60 * 1000,
      location: '牛大佬老火锅 · 体育西店',
      text: '红油锅底已经翻滚起来啦，阿橘正在调配秘制蘸料，就等你那双筷子！',
      participants: 6, audience: [MA('🍊', '阿橘', 'male'), MA('🍑', '桃桃', 'female'), MA('🐻', '大熊', 'male'), MA('🍋', '柠檬', 'female')]
    },
    {
      id: 's_02', activityId: 'a_t_03', title: '黑胶唱片交换试听会', type: 'theme',
      status: 'ongoing', cover: '🎷', startTime: now - 50 * 60 * 1000,
      location: '巷子里咖啡 · 东山口店',
      text: '爵士乐正从老音箱里缓缓流出，大家带来的唱片已经在桌上排起了小长队～',
      participants: 6, audience: [MA('🦆', '嘎嘎鸭', 'female'), MA('🦄', '独角兽', 'female'), MA('🦊', '糊糊', 'male')]
    },
    {
      id: 's_03', activityId: 'a_t_02', title: '城市骑行 · 追日落小分队', type: 'theme',
      status: 'upcoming', cover: '🚴', startTime: now + 2 * 60 * 60 * 1000,
      location: '滨江绿道 · 广州塔底集合',
      text: '傍晚六点半集合，沿江一路追着夕阳骑，记得给小轮胎打足气、带上水壶！',
      participants: 10, audience: [MA('🐳', '鲸鱼', 'male'), MA('🦁', '狮子', 'male'), MA('🐵', '猴小猴', 'male')]
    },
    {
      id: 's_04', activityId: 'a_t_01', title: '剧本杀《海鸥山庄》之夜', type: 'theme',
      status: 'upcoming', cover: '🕵️', startTime: dayTime(1, 19, 0),
      location: '迷雾剧本杀 · 石牌桥店',
      text: '四男四女推理本今晚开场，主持人已把剧本翻了二十遍，就等各位大侦探入戏。',
      participants: 8, audience: [MA('🕊️', '海鸥学长', 'male'), MA('🦊', '糊糊', 'male'), MA('🐧', '企鹅', 'male')]
    },
    {
      id: 's_05', activityId: 'a_c_06', title: '老广早茶一盅两件', type: 'classic',
      status: 'upcoming', cover: '🥟', startTime: dayTime(2, 9, 30),
      location: '点都德 · 北京路店',
      text: '虾饺烧卖流沙包已经在脑海里蒸上了，明早茶桌还差一位，快来占位！',
      participants: 8, audience: [MA('🐻', '大熊', 'male'), MA('🐰', '白白', 'female'), MA('🐟', '小鱼', 'female')]
    },
    {
      id: 's_06', activityId: 'a_t_04', title: '万圣节变装主题夜', type: 'theme',
      status: 'upcoming', cover: '🎃', startTime: dayTime(3, 19, 30),
      location: '顶楼活动空间 · 体育中心店',
      text: '变装道具和南瓜灯已就位，听说今年最佳装扮能赢走一大袋零食～',
      participants: 8, audience: [MA('🍑', '桃桃', 'female'), MA('🐷', '猪猪包', 'female'), MA('🦖', '小龙', 'male')]
    }
  ];

  list.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'ongoing' ? -1 : 1;
    return a.startTime - b.startTime;
  });
  return list;
}

module.exports = { getScenes };
