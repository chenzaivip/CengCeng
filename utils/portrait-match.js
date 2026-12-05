// utils/portrait-match.js —— 自画像匹配引擎
// 根据问卷「选择题」答案（14 道：mbti/role/dislikeBehavior/purpose/partnerTrait/
// hobbies/topics/restMode/chatStyle/avoidTopic/budget/cuisine/time/drink），
// 按加权规则给 18 种预设人设打分，取最高分人设的一句话描述。
//
// 确定性保证：规则固定、打分固定、同分按预设顺序取前者，
// 因此「选择题作答完全相同」的用户一定得到相同的一句话描述与 key；
// 问答题（deepTopic/dietAvoid/special）不参与计算。
//
// 形象说明：18 种人设的卡通形象位于分包 subportrait/assets/portrait/{key}.png
// （由本文件 ARCHETYPES 的 key 命名，展示页按 key 拼接路径，新旧画像数据均可显示）；
// icon 字段保留 emoji 作为无图时的兜底。

// 某多选题是否包含指定项
function has(a, key, label) {
  const v = a[key];
  return Array.isArray(v) && v.indexOf(label) > -1;
}
// 多选题已选数量
function countOf(a, key) {
  const v = a[key];
  return Array.isArray(v) ? v.length : 0;
}

const ARCHETYPES = [
  {
    key: 'party',
    name: '元气气氛组',
    desc: '你是饭局上自带BGM的气氛组，主动热场、金句频出，有你在的局永远热气腾腾。',
    icon: '🎉',
    score(a) {
      let s = 0;
      s += { ESFP: 4, ENFP: 3, ESTP: 3, ESFJ: 2, ENFJ: 2, ENTP: 1 }[a.mbti] || 0;
      if (a.role === '表达者') s += 3;
      if (a.restMode === '热闹合群') s += 4;
      if (a.drink === '正常饮酒') s += 2;
      if (a.drink === '少量微醺') s += 1;
      if (a.chatStyle === '轻松闲聊') s += 1;
      if (has(a, 'purpose', '打发时间')) s += 1;
      return s;
    }
  },
  {
    key: 'connector',
    name: '暖心连接者',
    desc: '你是温柔靠谱的暖心连接者，一句轻声关照就能让整桌人放下拘谨、安心干饭。',
    icon: '💙',
    score(a) {
      let s = 0;
      s += { ESFJ: 4, ENFJ: 4, ISFJ: 2 }[a.mbti] || 0;
      if (a.role === '倾听者' || a.role === '均衡百搭') s += 2;
      if (has(a, 'partnerTrait', '礼貌温柔')) s += 3;
      if (has(a, 'partnerTrait', '情绪稳定')) s += 1;
      if (has(a, 'partnerTrait', '开朗好聊')) s += 1;
      if (has(a, 'purpose', '认识新朋友')) s += 3;
      if (a.chatStyle === '轻松闲聊') s += 2;
      if (has(a, 'dislikeBehavior', '抬杠阴阳怪气')) s += 1;
      if (has(a, 'dislikeBehavior', '强行劝酒')) s += 1;
      return s;
    }
  },
  {
    key: 'observer',
    name: '冷静观察者',
    desc: '你是安静敏锐的冷静观察者，话不多却句句在点，在自己的节奏里舒服地享受饭局。',
    icon: '🔍',
    score(a) {
      let s = 0;
      s += { ISTJ: 3, ISTP: 3, INTJ: 2, ISFJ: 2 }[a.mbti] || 0;
      if (a.role === '倾听者') s += 3;
      if (a.restMode === '独处充电') s += 4;
      if (a.drink === '不喝酒') s += 3;
      if (a.chatStyle === '佛系随缘') s += 1;
      if (a.budget === '50内平价') s += 1;
      if (has(a, 'purpose', '打发时间')) s += 1;
      return s;
    }
  },
  {
    key: 'thinker',
    name: '深度思想者',
    desc: '你是爱较真也爱深聊的思想者，一顿饭的时间就能从宇宙起源聊到人生旷野。',
    icon: '💭',
    score(a) {
      let s = 0;
      s += { INTJ: 4, INTP: 4, INFJ: 3 }[a.mbti] || 0;
      if (a.chatStyle === '适度深度') s += 4;
      if (has(a, 'purpose', '交流想法')) s += 4;
      if (has(a, 'topics', '文学心理')) s += 2;
      if (has(a, 'topics', '学习成长')) s += 2;
      if (has(a, 'topics', '社会热点')) s += 1;
      if (a.role === '表达者') s += 1;
      if (a.restMode === '独处充电') s += 1;
      return s;
    }
  },
  {
    key: 'foodie',
    name: '专业干饭人',
    desc: '你是不折不扣的专业干饭人，鼻子先于导航找到好店，味蕾是你最忠实的生活评委。',
    icon: '🐹',
    score(a) {
      let s = 0;
      if (has(a, 'purpose', '探店干饭')) s += 5;
      if (has(a, 'topics', '美食旅行')) s += 2;
      const cuisineCount = countOf(a, 'cuisine');
      if (cuisineCount >= 4) s += 3;
      else if (cuisineCount >= 2) s += 1;
      if (a.budget === '100+品质探店') s += 2;
      if (has(a, 'hobbies', '探店美食')) s += 2;
      if (has(a, 'time', '节假日随缘')) s += 1;
      return s;
    }
  },
  {
    key: 'chill',
    name: '佛系随缘派',
    desc: '你是随遇而安的佛系随缘派，不挑局不冷场，跟谁都能舒服自然地吃上一顿。',
    icon: '☁️',
    score(a) {
      let s = 0;
      if (a.chatStyle === '佛系随缘') s += 5;
      if (a.role === '均衡百搭') s += 3;
      if (a.restMode === '小聚放松') s += 3;
      if (a.budget === '不限制') s += 2;
      if (a.drink === '少量微醺') s += 1;
      if (has(a, 'partnerTrait', '同频合拍')) s += 1;
      if (has(a, 'time', '节假日随缘')) s += 1;
      return s;
    }
  },
  {
    key: 'niche',
    name: '小众同频者',
    desc: '你是审美在线的小众同频者，比起热闹更在意聊得来，愿为同频的人多走两站路。',
    icon: '🎨',
    score(a) {
      let s = 0;
      s += { INFP: 4, ISFP: 3, INFJ: 2 }[a.mbti] || 0;
      if (has(a, 'partnerTrait', '同频合拍')) s += 4;
      if (has(a, 'partnerTrait', '三观正')) s += 1;
      if (has(a, 'hobbies', '艺术拍照')) s += 2;
      if (has(a, 'hobbies', '户外骑行')) s += 2;
      if (has(a, 'hobbies', '阅读')) s += 1;
      if (countOf(a, 'avoidTopic') >= 3) s += 2;
      if (a.restMode === '独处充电') s += 1;
      if (has(a, 'purpose', '认识新朋友')) s += 1;
      return s;
    }
  },
  {
    key: 'pragmatist',
    name: '务实拓展家',
    desc: '你是目标清晰的务实拓展家，一顿饭既能好好干饭，也能高效认识有趣的人。',
    icon: '💼',
    score(a) {
      let s = 0;
      s += { ENTJ: 4, ESTJ: 3 }[a.mbti] || 0;
      if (has(a, 'purpose', '拓展人脉')) s += 5;
      if (a.role === '表达者') s += 1;
      if (a.chatStyle === '适度深度') s += 1;
      if (a.budget === '100+品质探店' || a.budget === '不限制') s += 1;
      if (a.restMode === '热闹合群') s += 1;
      if (has(a, 'time', '工作日晚间')) s += 1;
      return s;
    }
  },
  {
    key: 'relaxer',
    name: '周末放松家',
    desc: '你是把周末交给饭局的放松家，一杯微醺、一桌烟火，就是给一周努力最好的奖励。',
    icon: '🍿',
    score(a) {
      let s = 0;
      if (has(a, 'purpose', '打发时间')) s += 4;
      if (has(a, 'time', '周末晚间')) s += 3;
      if (has(a, 'time', '周末下午')) s += 2;
      if (has(a, 'time', '节假日随缘')) s += 1;
      if (a.restMode === '小聚放松') s += 2;
      if (a.drink === '少量微醺') s += 2;
      if (a.drink === '正常饮酒') s += 1;
      if (a.chatStyle === '轻松闲聊' || a.chatStyle === '佛系随缘') s += 1;
      return s;
    }
  },
  {
    key: 'nightowl',
    name: '夜聊能量站',
    desc: '你是越夜越有电量的夜聊能量站，晚间局的快乐开关，总由你一键点亮。',
    icon: '🌙',
    score(a) {
      let s = 0;
      if (has(a, 'time', '工作日晚间')) s += 3;
      if (has(a, 'time', '周末晚间')) s += 3;
      s += { ENTP: 3, ENFP: 2, ESTP: 2 }[a.mbti] || 0;
      if (a.chatStyle === '轻松闲聊') s += 2;
      if (has(a, 'hobbies', '游戏')) s += 1;
      if (has(a, 'topics', '娱乐八卦')) s += 1;
      if (a.restMode === '热闹合群') s += 1;
      return s;
    }
  },
  {
    key: 'explorer',
    name: '探店雷达',
    desc: '你是行走的城市探店雷达，哪家新开了宝藏小店，你永远比点评软件早一步知道。',
    icon: '🧭',
    score(a) {
      let s = 0;
      if (has(a, 'hobbies', '探店美食')) s += 4;
      if (has(a, 'purpose', '探店干饭')) s += 2;
      if (has(a, 'topics', '美食旅行')) s += 3;
      if (a.budget === '100+品质探店') s += 2;
      s += { ESTP: 2, ENFP: 2, ESFP: 1 }[a.mbti] || 0;
      if (countOf(a, 'cuisine') >= 3) s += 1;
      return s;
    }
  },
  {
    key: 'sporty',
    name: '运动活力派',
    desc: '你是停不下来的运动活力派，干饭是奖励，流汗是日常，组局也要组得元气满满。',
    icon: '🏃',
    score(a) {
      let s = 0;
      if (has(a, 'hobbies', '运动')) s += 5;
      if (has(a, 'hobbies', '户外骑行')) s += 3;
      if (has(a, 'partnerTrait', '干净自律')) s += 3;
      s += { ESTP: 2, ESFP: 2, ENFJ: 1 }[a.mbti] || 0;
      if (has(a, 'time', '周末下午')) s += 1;
      return s;
    }
  },
  {
    key: 'homebody',
    name: '宅家治愈家',
    desc: '你是懂得取悦自己的宅家治愈家，出门干饭要挑对人，宅家躺平也自得其乐。',
    icon: '🛋️',
    score(a) {
      let s = 0;
      if (has(a, 'hobbies', '宅家休闲')) s += 5;
      if (a.restMode === '独处充电') s += 2;
      if (has(a, 'hobbies', '影视')) s += 2;
      if (has(a, 'hobbies', '游戏')) s += 2;
      s += { ISFP: 2, INTP: 2, INFP: 1, ISTP: 1 }[a.mbti] || 0;
      if (a.drink === '不喝酒') s += 1;
      return s;
    }
  },
  {
    key: 'drama',
    name: '剧本杀戏精',
    desc: '你是入戏超快的剧本杀戏精，一桌饭能吃出连续剧的张力，永远不缺名场面。',
    icon: '🎭',
    score(a) {
      let s = 0;
      if (has(a, 'hobbies', '游戏')) s += 3;
      if (has(a, 'topics', '娱乐八卦')) s += 3;
      if (a.role === '表达者') s += 2;
      s += { ENFP: 3, ESFP: 2, ENTP: 2 }[a.mbti] || 0;
      if (a.restMode === '热闹合群') s += 2;
      if (a.chatStyle === '轻松闲聊') s += 1;
      return s;
    }
  },
  {
    key: 'music',
    name: '音乐发烧友',
    desc: '你是耳机不离身的音乐发烧友，从黑胶听到现场，歌单就是你的第二重人格。',
    icon: '🎧',
    score(a) {
      let s = 0;
      if (has(a, 'hobbies', '音乐')) s += 5;
      if (has(a, 'topics', '娱乐八卦')) s += 1;
      s += { ISFP: 3, INFP: 2, ESFP: 1 }[a.mbti] || 0;
      if (a.chatStyle === '佛系随缘') s += 1;
      if (has(a, 'time', '周末晚间')) s += 1;
      return s;
    }
  },
  {
    key: 'gamer',
    name: '游戏同好会',
    desc: '你是随时能开黑的游戏同好会会长，聊起副本和手速，眼睛比火锅还亮。',
    icon: '🎮',
    score(a) {
      let s = 0;
      if (has(a, 'hobbies', '游戏')) s += 5;
      if (has(a, 'hobbies', '宅家休闲')) s += 2;
      s += { INTP: 3, ISTP: 2, ENTP: 1 }[a.mbti] || 0;
      if (a.restMode === '独处充电') s += 1;
      if (has(a, 'time', '工作日晚间')) s += 1;
      return s;
    }
  },
  {
    key: 'photographer',
    name: '光影记录者',
    desc: '你是镜头不离手的光影记录者，饭前先拍照不是仪式感，是认真生活的证据。',
    icon: '📸',
    score(a) {
      let s = 0;
      if (has(a, 'hobbies', '艺术拍照')) s += 5;
      if (has(a, 'hobbies', '户外骑行')) s += 2;
      if (has(a, 'topics', '美食旅行')) s += 2;
      s += { ISFP: 3, INFP: 2, INFJ: 1 }[a.mbti] || 0;
      if (has(a, 'partnerTrait', '同频合拍')) s += 1;
      return s;
    }
  },
  {
    key: 'grower',
    name: '成长上进派',
    desc: '你是把成长当日常的上进派，聊学习聊规划眼里有光，同路人总能被你点燃。',
    icon: '📚',
    score(a) {
      let s = 0;
      if (has(a, 'topics', '学习成长')) s += 4;
      if (has(a, 'hobbies', '阅读')) s += 3;
      if (has(a, 'purpose', '交流想法')) s += 2;
      s += { INTJ: 2, INFJ: 2, ENTJ: 2, INTP: 1 }[a.mbti] || 0;
      if (a.chatStyle === '适度深度') s += 2;
      if (has(a, 'partnerTrait', '干净自律')) s += 2;
      return s;
    }
  }
];

/**
 * 根据选择题答案生成自画像结果：{ key, name, desc, icon }
 * 纯函数，无随机；答案全空时兜底为 chill。
 */
function generatePortrait(answers) {
  const a = answers || {};
  let best = null;
  ARCHETYPES.forEach((arch, idx) => {
    const score = arch.score(a);
    if (!best || score > best.score || (score === best.score && idx < best.idx)) {
      best = { arch: arch, score: score, idx: idx };
    }
  });
  const arch = best && best.score > 0
    ? best.arch
    : ARCHETYPES.filter((item) => item.key === 'chill')[0];
  return { key: arch.key, name: arch.name, desc: arch.desc, icon: arch.icon };
}

// 合法人设 key 白名单（供后端校验）
const ARCHETYPE_KEYS = ARCHETYPES.map((arch) => arch.key);

module.exports = {
  ARCHETYPES: ARCHETYPES,
  ARCHETYPE_KEYS: ARCHETYPE_KEYS,
  generatePortrait: generatePortrait
};
