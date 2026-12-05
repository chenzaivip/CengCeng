// utils/sensitive.js —— 敏感词库与校验（前端侧）
// 与 cloudfunctions/api/lib/sensitive.js 同步维护（云函数无法引用前端目录）
// 用途：拦截领导人姓名、政治敏感词、侮辱性脏话、色情招嫖等，
//       禁止其作为用户名/昵称或填写至问卷、报名信息等任何用户输入。
// 覆盖：谐音变体（沙雕/尼玛/卧槽）、拼音缩写（sb/nmsl/mmp）、
//       插入符号变体（傻.逼）、全角字母（ＳＢ）、英文 leet 变体（sh1t）。

// 政治敏感 / 领导人姓名（含简体、繁体）
const POLITICAL_WORDS = [
  // 现任/历任领导人
  '习近平', '习大大', '习总', '习包子', '李克强', '毛泽东', '毛主席',
  '邓小平', '江泽民', '胡锦涛', '温家宝', '周恩来', '朱镕基', '刘少奇',
  '朱德', '陈云', '李鹏', '栗战书', '汪洋', '王沪宁', '赵乐际', '韩正',
  '李强', '蔡奇', '丁薛祥', '习仲勋', '宋平',
  '曾庆红', '周永康', '令计划', '薄熙来', '徐才厚', '郭伯雄', '孙政才', '孟建柱',
  '蒋介石', '蒋经国',
  // 邪教 / 政治事件
  '法轮功', '法轮', '转法轮', '李洪志', '大法弟子', '大纪元', '新唐人',
  '九评', '退党',
  '六四', '六四事件', '天安门', '天安门事件', '屠城', '坦克人',
  '刘晓波', '零八宪章',
  // 分裂势力
  '藏独', '疆独', '台独', '港独', '达赖', '达赖喇嘛',
  '东突', '东突厥', '突厥斯坦', '热比娅', '世维会',
  '蔡英文', '赖清德', '陈水扁', '李登辉', '苏贞昌',
  '占中', '反送中', '光复香港', '时代革命', '黄之锋', '罗冠聪',
  '戴耀廷', '周庭', '支联会', '雨伞革命',
  // 反动词
  '反共', '反华', '反政府', '共匪', '赤匪',
  // 繁体形式
  '習近平', '毛澤東', '鄧小平', '蔣介石', '法輪功', '台獨', '港獨',
  '藏獨', '疆獨', '陳水扁', '李登輝', '達賴', '天安門', '他媽的',
  '光復香港', '時代革命',
  // 英文/拼音
  'tiananmen', 'falun', 'falungong', 'xijinping', 'xjp'
];

// 侮辱性 / 脏话（含谐音、拼音缩写、隐晦变体）
const INSULT_WORDS = [
  // 傻逼 系列
  '傻逼', '傻b', '煞笔', '煞b', '沙比', '沙逼', '沙壁', '傻比',
  '傻吊', '傻屌', '沙雕', 'sb', 's13', '2b',
  // 操你妈 / 草泥马 系列
  '操你妈', '艹你妈', '草你妈', '操你娘', '草泥马', '艹泥马',
  '擦你妈', '艹你大爷', '草你大爷',
  // 妈逼 / 麻痹 系列
  '你妈逼', '你妈b', '妈逼', '麻痹', '妈b', '他妈的', '特么的',
  '特么', '他娘的', '他丫的',
  // 贱 / 婊
  '贱人', '贱货', '贱逼', '贱b', '贱种', '贱骨头',
  '婊子', '婊砸', '绿茶婊', '心机婊', '圣母婊',
  // 生殖器 / 妓女
  '妓女', '鸡巴', '鸡吧', '鸡婆',
  // 蛋 / 龟 / 兔
  '王八蛋', '王八羔子', '混蛋', '浑蛋', '滚蛋', '兔崽子',
  '龟儿子', '龟孙子',
  // 狗系列
  '狗日的', '狗娘养', '狗杂种', '狗东西', '狗操', '狗艹',
  // 人渣 / 汉奸 / 畜生
  '人渣', '败类', '汉奸', '卖国贼', '走狗', '畜生',
  // 智商侮辱
  '白痴', '智障', '弱智', '脑瘫', '脑残', '废物', '蠢货', 'nc', 'ncf',
  // 死亡诅咒
  '去死', '去死吧', '该死', '死全家', '不得好死', '断子绝孙',
  // 屎屁
  '狗屁', '狗屎', '吃屎', '屎', '屁话', '放屁',
  // 谐音隐晦
  '尼玛', '尼玛逼', '尼玛币', '你妹', '娘炮', '扑街',
  '日了狗', '日狗', '我日', '日你',
  '卧槽', '我操', '我艹', '卧艹',
  // 方言脏话
  '妈卖批', 'mmp', '娘希匹',
  // 拼音缩写
  'mlgb', 'nmsl', 'cnm', 'wcnm', 'cnmb', 'gnmb',
  // 丑 / 骚 / 淫
  '丑逼', '丑b', '骚货', '骚逼', '骚b', '淫荡', '淫乱', '淫娃',
  // 流氓 / 色狼
  '色狼', '色鬼', '流氓', '死变态',
  // 英文脏话及变体
  'fuck', 'fck', 'fuk', 'fuq', 'phuck', 'fux', 'motherfucker', 'fml', 'wtf',
  'shit', 'sht', 'sh1t', '5hit',
  'bitch', 'btch', 'b1tch', 'biatch',
  'asshole', 'bastard', 'whore', 'slut',
  'faggot', 'fag', 'nigger', 'nigga', 'retard',
  'dick', 'cunt', 'pussy', 'cock', 'homo', 'dumbass'
];

// 色情 / 招嫖信息
const PORN_WORDS = [
  '约炮', '炮友', '打炮', '一夜情', '包养', '援交',
  '卖淫', '嫖娼', '嫖妓', '找小姐', '站街女', '外围女',
  '裸聊', '卖逼', '卖b', '卖批', '色情', 'a片', '黄片', '黄网', '毛片',
  'blowjob', 'handjob', 'porn', 'porno', 'sex', 'sexy', 'av'
];

const SENSITIVE_WORDS = POLITICAL_WORDS.concat(INSULT_WORDS).concat(PORN_WORDS);

// 全角 ASCII（含全角空格）转半角
function toHalfWidth(text) {
  return String(text || '').replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)
  ).replace(/\u3000/g, ' ');
}

// 归一化：全角转半角、去空白与常见标点、转小写，
// 用于拦截插空格/符号的变体（如「傻.逼」「Ｓ Ｂ」）
function compactText(text) {
  return toHalfWidth(text)
    .replace(/[\s·.,，。!！?？:：;；\-_~`'"“”‘’()（）\[\]{}<>《》\/\\|@#$%^&*+=]/g, '')
    .toLowerCase();
}

// 判断是否为纯字母/数字（用于缩写词边界匹配，避免英文句子误杀）
function isLatinWord(word) {
  return /^[a-z0-9]+$/.test(word);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 预编译归一化词与边界正则
const COMPILED_WORDS = SENSITIVE_WORDS.map((word) => {
  const compact = compactText(word);
  return {
    raw: word,
    compact: compact,
    latin: isLatinWord(compact),
    boundaryReg: isLatinWord(compact)
      ? new RegExp('(^|[^a-z0-9])' + escapeRegExp(compact) + '([^a-z0-9]|$)')
      : null
  };
});

/**
 * 检查文本是否包含敏感词
 * @param {String} text 待检查文本
 * @returns {String} 命中的敏感词；未命中返回 ''
 */
function findSensitive(text) {
  const raw = String(text || '');
  if (!raw) return '';
  const compact = compactText(raw);
  for (let i = 0; i < COMPILED_WORDS.length; i += 1) {
    const item = COMPILED_WORDS[i];
    if (item.latin) {
      // 缩写词：要求两侧非字母数字，避免 "science""submit" 等误判
      if (item.boundaryReg.test(compact)) return item.raw;
    } else if (raw.indexOf(item.raw) > -1 || compact.indexOf(item.compact) > -1) {
      return item.raw;
    }
  }
  return '';
}

/**
 * 断言文本不含敏感词，命中则抛业务错误（错误码 1207）
 * @param {String} text 待检查文本
 * @param {String} label 字段名称（用于错误提示）
 */
function assertClean(text, label) {
  const hit = findSensitive(text);
  if (hit) {
    const err = new Error((label || '内容') + '包含敏感词「' + hit + '」，请修改后再提交');
    err.code = 1207;
    throw err;
  }
}

/**
 * 递归扫描对象 / 数组中的所有字符串值
 * @param {*} value 任意值
 * @returns {String} 命中的敏感词；未命中返回 ''
 */
function findInDeep(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return findSensitive(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = findInDeep(value[i]);
      if (hit) return hit;
    }
    return '';
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i += 1) {
      const hit = findInDeep(value[keys[i]]);
      if (hit) return hit;
    }
  }
  return '';
}

// 递归断言：对象内任何字符串命中敏感词即抛错
function assertDeepClean(value, label) {
  const hit = findInDeep(value);
  if (hit) {
    const err = new Error((label || '提交内容') + '包含敏感词「' + hit + '」，请修改后再提交');
    err.code = 1207;
    throw err;
  }
}

module.exports = {
  SENSITIVE_WORDS,
  findSensitive,
  assertClean,
  findInDeep,
  assertDeepClean
};
