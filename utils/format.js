// utils/format.js —— 时间、人数进度、费用、状态等通用格式化工具

const pad = (n) => (n < 10 ? '0' + n : '' + n);

/**
 * 活动状态码 -> 中文文案
 */
const STATUS_TEXT = {
  open: '报名中',
  full: '满员',
  closed: '已截止'
};

/**
 * 活动类型码 -> 中文文案
 */
const TYPE_TEXT = {
  classic: '经典盲盒局',
  theme: '主题盲盒局'  // type=theme 活动强制 vip，不再有非 VIP 分支
};

/**
 * 个人报名状态码 -> 中文文案（全站用户侧统一为组队体系：组队中/组队成功/组队失败）
 * pending/matching 组队中 / selected/matched/grouped 组队成功 / rejected/failed 组队失败
 */
const SIGNUP_STATUS_TEXT = {
  pending: '组队中',
  matched: '组队成功',
  failed: '组队失败',
  selected: '组队成功',
  rejected: '组队失败'
};

/**
 * 格式化为「今天/明天/MM月DD日 HH:mm」形式
 * @param {Number} ts 时间戳
 */
function formatDateTime(ts) {
  if (!ts) return '时间待定';
  const d = new Date(ts);
  const now = new Date();
  const hm = pad(d.getHours()) + ':' + pad(d.getMinutes());

  if (d.toDateString() === now.toDateString()) {
    return '今天 ' + hm;
  }
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (d.toDateString() === tomorrow.toDateString()) {
    return '明天 ' + hm;
  }
  if (d.getFullYear() === now.getFullYear()) {
    return pad(d.getMonth() + 1) + '月' + pad(d.getDate()) + '日 ' + hm;
  }
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + hm;
}

/**
 * 完整日期时间 yyyy/MM/dd HH:mm（详情页使用）
 */
function formatFull(ts) {
  if (!ts) return '时间待定';
  const d = new Date(ts);
  return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/**
 * 相对时间（消息/动态使用）：刚刚 / x分钟前 / x小时前 / 昨天 / MM-DD
 */
function timeAgo(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return '刚刚';
  if (diff < hour) return Math.floor(diff / minute) + '分钟前';
  if (diff < day) return Math.floor(diff / hour) + '小时前';
  if (diff < 2 * day) return '昨天';
  const d = new Date(ts);
  return pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/**
 * 人数进度文案，如 3/8
 */
function progressText(current, max) {
  return (current || 0) + '/' + (max || 0);
}

/**
 * 进度条百分比，限制在 0~100
 */
function percent(current, max) {
  if (!max) return 0;
  const p = Math.round(((current || 0) / max) * 100);
  return Math.max(0, Math.min(100, p));
}

/**
 * 费用文案：免费 / AA / 固定金额 / 自定义
 */
function feeText(fee) {
  if (!fee) return '费用未知';
  if (fee.type === 'custom') return fee.text || '费用面议';
  if (fee.text) return fee.text;
  if (fee.type === 'free') return '免费';
  if (fee.type === 'aa') return fee.amount ? ('AA 人均约 ¥' + fee.amount) : '费用 AA';
  if (fee.type === 'fixed') return '人均 ¥' + (fee.amount || 0);
  return '费用未知';
}

/**
 * 状态码转中文
 */
function statusText(status) {
  return STATUS_TEXT[status] || status || '';
}

/**
 * 类型码转中文
 */
function typeText(type) {
  return TYPE_TEXT[type] || '活动';
}

/**
 * 个人报名状态码转中文
 */
function signupStatusText(status) {
  return SIGNUP_STATUS_TEXT[status] || '组队中';
}

/**
 * 对外展示报名人数：
 * 管理员设置虚拟基数（displayJoinedCount > 0）时，
 * 展示数 = 虚拟基数 +（当前实际报名 - 设置时的实际基数 displayBaseCount），
 * 用户报名 / 取消报名时展示人数同步增减；未设置虚拟人数时用实际报名人数。
 */
function displayJoined(activity) {
  if (!activity) return 0;
  const real = activity.joinedCount || 0;
  const virtual = activity.displayJoinedCount || 0;
  if (virtual <= 0) return real;
  // 兼容未记录基数的旧数据：基数视为当前实际，展示数退化为虚拟值
  const base = typeof activity.displayBaseCount === 'number' ? activity.displayBaseCount : real;
  return Math.max(0, virtual + (real - base));
}

module.exports = {
  STATUS_TEXT,
  TYPE_TEXT,
  SIGNUP_STATUS_TEXT,
  formatDateTime,
  formatFull,
  timeAgo,
  progressText,
  percent,
  feeText,
  statusText,
  typeText,
  signupStatusText,
  displayJoined
};
