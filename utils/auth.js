// utils/auth.js —— 登录态判断与登录引导
const usersMock = require('./mock/users');

const LOGIN_PAGE = '/pages/login/login';
// 强制资料完善页（微信登录后补手机号+性别）
const PROFILE_COMPLETE_PAGE = '/pages/profile-complete/profile-complete';
// 社交心愿页（首次登录后强制填写，填写前不可正常使用服务）
const WISH_PAGE = '/pages/wish/wish';

/**
 * 当前是否已登录
 */
function isLoggedIn() {
  return !!usersMock.me();
}

/**
 * 获取当前用户（未登录返回 null）
 */
function getCurrentUser() {
  return usersMock.me();
}

/**
 * 需要登录的操作前调用：
 * 已登录直接返回 true；未登录则携带回跳路径跳转登录页，并返回 false。
 * @param {String} redirect 登录成功后期望回跳的页面完整路径（可带参数）
 */
function requireLogin(redirect) {
  if (isLoggedIn()) return true;

  let target = redirect;
  if (!target) {
    // 默认回跳当前页面
    const pages = getCurrentPages();
    const current = pages[pages.length - 1];
    if (current) {
      target = '/' + current.route;
      if (current.options && Object.keys(current.options).length) {
        const qs = Object.keys(current.options)
          .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(current.options[k]))
          .join('&');
        target += '?' + qs;
      }
    }
  }

  wx.navigateTo({
    url: LOGIN_PAGE + '?redirect=' + encodeURIComponent(target || '')
  });
  return false;
}

/**
 * 当前用户资料是否已完善（手机号合法 + 已选性别）
 */
function isProfileComplete() {
  return usersMock.isProfileComplete(usersMock.me());
}

/**
 * 资料完善门禁：
 * 已登录但手机号/性别不完整时，重定向到强制完善页并返回 false；
 * 未登录不拦截（登录成功后由登录流程统一分流）。
 * @param {String} redirect 完善后期望回跳的页面完整路径（可带参数）
 */
function requireCompleteProfile(redirect) {
  const user = usersMock.me();
  if (!user || usersMock.isProfileComplete(user)) return true;

  let target = redirect;
  if (!target) {
    const pages = getCurrentPages();
    const current = pages[pages.length - 1];
    if (current) {
      target = '/' + current.route;
      if (current.options && Object.keys(current.options).length) {
        const qs = Object.keys(current.options)
          .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(current.options[k]))
          .join('&');
        target += '?' + qs;
      }
    }
  }

  wx.redirectTo({
    url: PROFILE_COMPLETE_PAGE + '?redirect=' + encodeURIComponent(target || '')
  });
  return false;
}

/**
 * 退出登录
 */
function logout() {
  usersMock.logout();
}

/**
 * 当前用户是否已完成社交心愿填写
 */
function isSocialWishDone() {
  const user = usersMock.me();
  return !!(user && user.wishDone);
}

/**
 * 社交心愿门禁：
 * 已登录且资料已完善但未填写社交心愿时，强制重定向到心愿页并返回 false；
 * 未登录 / 资料未完善时不拦截（由登录流程与资料完善门禁按顺序承接）。
 * @param {String} redirect 填写完成后期望回跳的页面完整路径（可带参数）
 */
function requireSocialWish(redirect) {
  const user = usersMock.me();
  if (!user || !usersMock.isProfileComplete(user)) return true;
  if (user.wishDone) return true;

  // 已在心愿页时不重复跳转，避免页面栈循环
  const pages = getCurrentPages();
  const current = pages[pages.length - 1];
  if (current && ('/' + current.route) === WISH_PAGE) return false;

  let target = redirect;
  if (!target && current) {
    target = '/' + current.route;
    if (current.options && Object.keys(current.options).length) {
      const qs = Object.keys(current.options)
        .map((k) => encodeURIComponent(k) + '=' + encodeURIComponent(current.options[k]))
        .join('&');
      target += '?' + qs;
    }
  }

  wx.redirectTo({
    url: WISH_PAGE + '?redirect=' + encodeURIComponent(target || '')
  });
  return false;
}

module.exports = {
  isLoggedIn,
  getCurrentUser,
  requireLogin,
  isProfileComplete,
  requireCompleteProfile,
  isSocialWishDone,
  requireSocialWish,
  logout
};
