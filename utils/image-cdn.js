/**
 * utils/image-cdn.js —— 图片 / 音频资源统一入口
 *
 * 所有非 tabbar 图片都应该从这里拿 URL，方便：
 *  1. 统一从本地路径切到云存储 CDN URL（开发者上传图片后只改这一个文件）
 *  2. 主包瘦身时只需要把对应字段的 cloudUrl 填好，然后删掉本地文件
 *  3. Mock / 云环境下行为一致
 *
 * 使用约定：
 *   - tabbar 图标必须本地放（微信限制），不要放这里
 *   - 每条资源两个字段：local（本地路径 fallback）+ cloud（云存储 fileID / HTTPS URL）
 *   - 优先用 cloud，没有 cloud 时退回 local
 *
 * 开发者工作流：
 *   1. 在微信开发者工具 CloudIDE 里把图片批量上传到云存储（建议统一路径：
 *      cloud://<ENV>/cengceng/assets/<分类>/<文件名>.png）
 *   2. 把上传后的 cloud://xxx 路径贴到下面对应条目的 cloud 字段
 *   3. 从项目本地删除对应的 PNG 文件（主包瘦身）
 *   4. Ctrl+B 重新编译
 */

// ========= 云存储环境 ID =========
const CLOUD_ENV = 'cloud1-d8ger2g6bbcba30ef';
const CLOUD_PATH_PREFIX = 'cloud://' + CLOUD_ENV + '.636c-' + CLOUD_ENV + '-1310000000/funtime/assets';

// ========= 资源映射表 =========
// cloud 字段留空表示尚未上传，此时走 local fallback
const MAP = {

  // ===== 吉祥物（本地 120x120/300x300 人设头像，走 /assets/brand/）=====
  // 人设映射：wave→foodie smile→foodie cheer→party cry→relaxer headphones→music shy→observer heart→connector
  mascotWave:  { local: '/assets/brand/foodie.png',     cloud: '', hint: 'mascot-wave → foodie 专业干饭人' },
  mascotCheer: { local: '/assets/brand/party.png',      cloud: '', hint: 'mascot-cheer → party 元气气氛组' },
  mascotCry:   { local: '/assets/brand/relaxer.png',   cloud: '', hint: 'mascot-cry → relaxer 佛系随缘派' },
  mascotSmile: { local: '/assets/brand/foodie.png',     cloud: '', hint: 'mascot-smile → foodie 专业干饭人' },
  mascotShy:   { local: '/assets/brand/observer.png',  cloud: '', hint: 'mascot-shy → observer 冷静观察者' },
  mascotHeadphones: { local: '/assets/brand/music.png', cloud: '', hint: 'mascot-headphones → music 音乐发烧友' },
  mascotHeart: { local: '/assets/brand/connector.png',  cloud: '', hint: 'mascot-heart → connector 暖心连接者' },

  // ===== 公约规则（本地占位图：用人设头像裁剪生成）=====
  ruleDining:    { local: '/assets/convention-icons/rule-dining.png',    cloud: '', hint: 'rule-dining.png' },
  ruleSafe:      { local: '/assets/convention-icons/rule-safe.png',      cloud: '', hint: 'rule-safe.png' },
  ruleTrust:     { local: '/assets/convention-icons/rule-trust.png',     cloud: '', hint: 'rule-trust.png' },
  ruleInsurance: { local: '/assets/convention-icons/rule-insurance.png', cloud: '', hint: 'rule-insurance.png' },

  // ===== 菜单图标（正式版：饭盒IP拟人图标）=====
  menuEdit:     { local: '/assets/menu-icons/menu-edit.png',     cloud: '', hint: 'menu-edit.png' },
  menuRecord:   { local: '/assets/menu-icons/menu-record.png',   cloud: '', hint: 'menu-record.png' },
  menuAdmin:    { local: '/assets/menu-icons/menu-admin.png',    cloud: '', hint: 'menu-admin.png' },
  menuCreated:  { local: '/assets/menu-icons/menu-created.png',  cloud: '', hint: 'menu-created.png' },
  menuHelp:     { local: '/assets/menu-icons/menu-help.png',     cloud: '', hint: 'menu-help.png' },

  // ===== 客服悬浮按钮 =====
  customerService: { local: '/assets/icons/customer-service.png', cloud: '', hint: 'customer-service.png' },

  // ===== 首页 banner（透明 PNG 570x320，本地）=====
  heroLunchbox: { cloud: '', local: '/assets/home/hero-lunchbox.png', hint: 'hero-lunchbox.png' },

  // ===== 自画像人格头像（本地新版透明底，全部 512×512 放 subportrait 分包）=====
  // 中文标签 ↔ 项目 key 映射：
  //   元气气氛组→party  暖心连接者→connector  冷静观察者→observer  深度思想者→thinker
  //   专业干饭人→foodie  佛系随缘派→relaxer  小众同频者→niche  务实拓展家→pragmatist
  //   周末放松家→chill  夜聊能量站→nightowl  探店雷达→explorer  运动活力派→sporty
  //   宅家治愈家→homebody  剧本杀戏精→drama  音乐发烧友→music  游戏同好会→gamer
  //   光影记录者→photographer  成长上进派→grower
  portrait: {
    explorer:   { local: '/subportrait/assets/portrait/explorer.png',   cloud: '' },
    foodie:     { local: '/subportrait/assets/portrait/foodie.png',     cloud: '' },
    niche:      { local: '/subportrait/assets/portrait/niche.png',      cloud: '' },
    sporty:     { local: '/subportrait/assets/portrait/sporty.png',     cloud: '' },
    party:      { local: '/subportrait/assets/portrait/party.png',      cloud: '' },
    connector:  { local: '/subportrait/assets/portrait/connector.png',  cloud: '' },
    relaxer:    { local: '/subportrait/assets/portrait/relaxer.png',    cloud: '' },
    nightowl:   { local: '/subportrait/assets/portrait/nightowl.png',   cloud: '' },
    chill:      { local: '/subportrait/assets/portrait/chill.png',      cloud: '' },
    observer:   { local: '/subportrait/assets/portrait/observer.png',   cloud: '' },
    gamer:      { local: '/subportrait/assets/portrait/gamer.png',      cloud: '' },
    photographer:{ local: '/subportrait/assets/portrait/photographer.png', cloud: '' },
    grower:     { local: '/subportrait/assets/portrait/grower.png',     cloud: '' },
    music:      { local: '/subportrait/assets/portrait/music.png',      cloud: '' },
    pragmatist: { local: '/subportrait/assets/portrait/pragmatist.png', cloud: '' },
    drama:      { local: '/subportrait/assets/portrait/drama.png',      cloud: '' },
    thinker:    { local: '/subportrait/assets/portrait/thinker.png',    cloud: '' },
    homebody:   { local: '/subportrait/assets/portrait/homebody.png',   cloud: '' }
  }
};

// ========= 工具函数：取 URL =========
function get(key) {
  const entry = MAP[key];
  if (!entry) return '';
  // 简单资源
  if (entry.cloud !== undefined || entry.local !== undefined || entry.hint) {
    return entry.cloud || entry.local || '';
  }
  // portrait 子对象
  if (MAP.portrait && MAP.portrait[key]) {
    const p = MAP.portrait[key];
    return p.cloud || p.local || '';
  }
  return '';
}

// 批量导出 WXML 友好的对象
function exportAll() {
  const obj = {};
  Object.keys(MAP).forEach((k) => {
    const v = MAP[k];
    if (v.cloud !== undefined || v.local !== undefined || v.hint) {
      obj[k] = v.cloud || v.local || '';
    } else if (k === 'portrait') {
      obj[k] = {};
      Object.keys(v).forEach((pk) => {
        obj[k][pk] = v[pk].cloud || v[pk].local || '';
      });
    }
  });
  return obj;
}

module.exports = {
  CLOUD_ENV,
  CLOUD_PATH_PREFIX,
  get,
  // 在 WXML 里用 {{imageCdn.mascotWave}} 这种格式
  // （通过 app.js 的 globalData 或 setData 注入）
  ...exportAll()
};

