// utils/share-config.js —— 页面分享配置拉取/缓存/默认值封装
// 4 个允许分享的页面 key 统一在此维护：
//   index     → 首页
//   blindbox  → 随遇盲盒局列表
//   zone      → 同频限定局列表
//   activity  → 同频限定局详情
const request = require('./request');
const cloudConfig = require('./cloud-config');

const DEFAULT_TITLE = '蹭蹭 · 一起干饭';
const DEFAULT_IMAGE = '/assets/brand/scene-team-success.png';

// 内存缓存：冷启动一次拉取，后续 onShow 直接读；管理员保存后调 invalidate
let cache = null;
let pendingPromise = null;

function fetchAll() {
  if (cache) return Promise.resolve(cache);
  if (pendingPromise) return pendingPromise;
  pendingPromise = request.get('/share-configs').then((res) => {
    cache = res || { pages: [], configs: {} };
    return cache;
  }).catch(() => {
    // 网络失败也给个默认结构，保证 get() 不会抛错
    cache = { pages: [], configs: {} };
    return cache;
  }).finally(() => {
    pendingPromise = null;
  });
  return pendingPromise;
}

// 给 Page 用的便捷调用：拿到指定 pageKey 的分享配置；兜底用默认值
function get(pageKey) {
  if (cache && cache.configs && cache.configs[pageKey]) {
    return Promise.resolve(cache.configs[pageKey]);
  }
  return fetchAll().then(() => {
    return (cache && cache.configs && cache.configs[pageKey]) || {
      pageKey: pageKey,
      title: DEFAULT_TITLE,
      imageUrl: DEFAULT_IMAGE
    };
  });
}

function invalidate() {
  cache = null;
  pendingPromise = null;
}

module.exports = {
  DEFAULT_TITLE: DEFAULT_TITLE,
  DEFAULT_IMAGE: DEFAULT_IMAGE,
  fetchAll: fetchAll,
  get: get,
  invalidate: invalidate
};
