// utils/portrait-questions.js —— 自画像问卷题库（17 题，分 4 页）
// 供 portrait 问卷页与 admin-user-edit 管理端展示共用，保证题目与答案回显一致。
//
// 题型：
// - single：单选（options 为字符串数组；MBTI 题带 desc 描述大卡）
// - multi ：多选
// - text  ：自由文本
//
// 答案存储结构（用户表 portrait 字段）：
// { mbti:'E人', role:'倾听者', dislikeBehavior:[], purpose:[], partnerTrait:[],
//   hobbies:[], topics:[], restMode:'', chatStyle:'', deepTopic:'',
//   avoidTopic:[], dietAvoid:'', budget:'', cuisine:[], time:[],
//   drink:'', special:'' }

const QUESTIONS = [
  /* ---------- 第 1 页 ---------- */
  {
    key: 'mbti', no: 1, title: 'MBTI人格', tip: '选择更接近你的MBTI人格',
    type: 'single', layout: 'grid',
    options: [
      { label: 'INTJ', name: '建筑师', desc: '独立果决的战略家' },
      { label: 'INTP', name: '逻辑学家', desc: '好奇理性的思想者' },
      { label: 'ENTJ', name: '指挥官', desc: '果断高效的领导者' },
      { label: 'ENTP', name: '辩论家', desc: '机敏跳脱的点子王' },
      { label: 'INFJ', name: '提倡者', desc: '安静坚定的理想派' },
      { label: 'INFP', name: '调停者', desc: '浪漫真诚的内心派' },
      { label: 'ENFJ', name: '主人公', desc: '热情温暖的组织者' },
      { label: 'ENFP', name: '竞选者', desc: '元气自由的乐天派' },
      { label: 'ISTJ', name: '物流师', desc: '稳重靠谱的执行者' },
      { label: 'ISFJ', name: '守卫者', desc: '细心周到的照顾者' },
      { label: 'ESTJ', name: '总经理', desc: '务实守序的管理者' },
      { label: 'ESFJ', name: '执政官', desc: '热心随和的连接者' },
      { label: 'ISTP', name: '鉴赏家', desc: '冷静灵活的行动派' },
      { label: 'ISFP', name: '探险家', desc: '随性细腻的审美派' },
      { label: 'ESTP', name: '企业家', desc: '大胆直接的冒险家' },
      { label: 'ESFP', name: '表演者', desc: '活泼乐观的气氛组' }
    ]
  },
  {
    key: 'role', no: 2, title: '饭局角色', type: 'single',
    options: ['倾听者', '均衡百搭', '表达者']
  },
  {
    key: 'dislikeBehavior', no: 3, title: '反感的社交行为', type: 'multi',
    options: ['查户口', '强行推销', '持续负能量', '全程玩手机', '强行劝酒', '攀比炫耀', '抬杠阴阳怪气']
  },
  {
    key: 'purpose', no: 4, title: '参加盲盒饭局目的', type: 'multi',
    options: ['认识新朋友', '交流想法', '探店干饭', '打发时间', '拓展人脉']
  },
  {
    key: 'partnerTrait', no: 5, title: '理想搭子特质', type: 'multi',
    options: ['情绪稳定', '礼貌温柔', '开朗好聊', '三观正', '干净自律', '同频合拍']
  },

  /* ---------- 第 2 页 ---------- */
  {
    key: 'hobbies', no: 6, title: '日常兴趣爱好', type: 'multi',
    options: ['影视', '阅读', '音乐', '探店美食', '游戏', '运动', '艺术拍照', '户外骑行', '宅家休闲']
  },
  {
    key: 'topics', no: 7, title: '喜欢讨论的话题', type: 'multi',
    options: ['娱乐八卦', '生活趣事', '社会热点', '文学心理', '学习成长', '美食旅行']
  },
  {
    key: 'restMode', no: 8, title: '休闲模式', type: 'single',
    options: ['独处充电', '小聚放松', '热闹合群']
  },
  {
    key: 'chatStyle', no: 9, title: '聊天风格', type: 'single',
    options: ['轻松闲聊', '适度深度', '佛系随缘']
  },
  {
    key: 'deepTopic', no: 10, title: '擅长深聊的话题', type: 'text',
    placeholder: '例如：动漫、考研、滑雪'
  },

  /* ---------- 第 3 页 ---------- */
  {
    key: 'avoidTopic', no: 11, title: '避雷不想聊的话题', type: 'multi',
    options: ['攀比家境、收入', '盘问感情私生活', '极端对立争议话题', '持续负能量吐槽', '打探个人隐私']
  },
  {
    key: 'dietAvoid', no: 12, title: '饮食忌口/过敏', type: 'text',
    placeholder: '例如：不吃香菜，海鲜过敏等；无忌口填无'
  },
  {
    key: 'budget', no: 13, title: '聚餐预算', type: 'single',
    options: ['50内平价', '50-100常规', '100+品质探店', '不限制']
  },
  {
    key: 'cuisine', no: 14, title: '菜系偏好', type: 'multi',
    options: ['火锅', '烧烤', '家常菜', '西餐', '日韩料理', '面食小吃', '甜品茶饮']
  },
  {
    key: 'time', no: 15, title: '可参与时间', type: 'multi',
    options: ['工作日晚间', '周末下午', '周末晚间', '节假日随缘']
  },

  /* ---------- 第 4 页 ---------- */
  {
    key: 'drink', no: 16, title: '饮酒偏好', type: 'single',
    options: ['不喝酒', '少量微醺', '正常饮酒']
  },
  {
    key: 'special', no: 17, title: '特殊匹配', type: 'text',
    placeholder: '例如：希望都是女生/男生，不喜欢和抽烟人士共进晚餐，安静饭局，无特殊要求'
  }
];

// 分页：每页包含的题目 key
const PAGE_GROUPS = [
  ['mbti', 'role', 'dislikeBehavior', 'purpose', 'partnerTrait'],
  ['hobbies', 'topics', 'restMode', 'chatStyle', 'deepTopic'],
  ['avoidTopic', 'dietAvoid', 'budget', 'cuisine', 'time'],
  ['drink', 'special']
];

const TOTAL_PAGES = PAGE_GROUPS.length;

/**
 * 把某页的题目渲染成 WXML 可直接使用的结构：
 * 选项预计算 { label, desc, active }，避免 WXML 中函数调用/复杂表达式。
 */
function buildPageQuestions(pageIndex, answers) {
  answers = answers || {};
  const keys = PAGE_GROUPS[pageIndex] || [];
  return keys.map((key) => {
    const q = QUESTIONS.find((item) => item.key === key);
    const value = answers[q.key];
    if (q.type === 'text') {
      return {
        key: q.key, no: q.no, title: q.title, tip: q.tip || '',
        type: q.type, isMulti: false, placeholder: q.placeholder || '',
        textValue: typeof value === 'string' ? value : ''
      };
    }
    const options = (q.options || []).map((opt) => {
      const label = typeof opt === 'string' ? opt : opt.label;
      const active = q.type === 'multi'
        ? (Array.isArray(value) && value.indexOf(label) > -1)
        : value === label;
      return {
        label: label,
        desc: typeof opt === 'string' ? '' : (opt.desc || ''),
        name: typeof opt === 'string' ? '' : (opt.name || ''),
        active: active
      };
    });
    return {
      key: q.key, no: q.no, title: q.title, tip: q.tip || '',
      type: q.type, isMulti: q.type === 'multi', layout: q.layout || '',
      options: options
    };
  });
}

/**
 * 校验某页答案：单选/多选必选，文本题选填。
 * 返回 '' 表示通过，否则返回提示文案。
 */
function validatePage(pageIndex, answers) {
  const keys = PAGE_GROUPS[pageIndex] || [];
  for (let i = 0; i < keys.length; i += 1) {
    const q = QUESTIONS.find((item) => item.key === keys[i]);
    const value = answers[q.key];
    if (q.type === 'single' && !value) {
      return '请选择「' + q.title + '」';
    }
    if (q.type === 'multi' && (!Array.isArray(value) || value.length === 0)) {
      return '请至少选择一项「' + q.title + '」';
    }
  }
  return '';
}

/**
 * 管理端展示：把答案格式化为 [{ no, title, answerText }] 列表
 */
function formatPortraitRows(portrait) {
  if (!portrait) return [];
  return QUESTIONS.map((q) => {
    const value = portrait[q.key];
    let answerText = '未填写';
    if (q.type === 'text') {
      answerText = (typeof value === 'string' && value.trim()) ? value.trim() : '未填写';
    } else if (q.type === 'multi') {
      answerText = (Array.isArray(value) && value.length) ? value.join('、') : '未选择';
    } else if (value) {
      answerText = value;
    }
    return { no: q.no, title: q.title, answerText: answerText };
  });
}

/**
 * 提交前清洗答案：只保留题目定义的 key，并按题型收敛类型/长度。
 * 单选收敛为字符串（≤20 字），多选收敛为字符串数组（≤12 项），文本收敛为字符串（≤100 字）。
 */
function sanitizeAnswers(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {};
  QUESTIONS.forEach((q) => {
    const v = src[q.key];
    if (q.type === 'multi') {
      out[q.key] = Array.isArray(v)
        ? v.filter((item) => typeof item === 'string')
            .map((item) => item.trim().slice(0, 20))
            .filter(Boolean)
            .slice(0, 12)
        : [];
    } else if (q.type === 'text') {
      out[q.key] = typeof v === 'string' ? v.trim().slice(0, 100) : '';
    } else {
      out[q.key] = typeof v === 'string' ? v.trim().slice(0, 20) : '';
    }
  });
  return out;
}

module.exports = {
  QUESTIONS: QUESTIONS,
  PAGE_GROUPS: PAGE_GROUPS,
  TOTAL_PAGES: TOTAL_PAGES,
  buildPageQuestions: buildPageQuestions,
  validatePage: validatePage,
  formatPortraitRows: formatPortraitRows,
  sanitizeAnswers: sanitizeAnswers
};
