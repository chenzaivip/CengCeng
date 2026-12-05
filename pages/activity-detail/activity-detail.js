// pages/activity-detail/activity-detail.js —— 活动详情
// 核心流程：查看活动信息 → 专项问卷（同频局强制）→ 新手公约强确认 → 提交订单 → 单次付费走支付流程
const request = require('../../utils/request');
const auth = require('../../utils/auth');
const format = require('../../utils/format');
const app = getApp();
const shareConfig = require('../../utils/share-config');
const pay = require('../../utils/pay');

// 格式化报名时填写的信息，供详情页展示
function formatSignupAnswers(answers) {
  if (!answers) return null;
  const dietary = answers.dietary || {};
  let dietText = '无';
  if (dietary.enabled) {
    const parts = (dietary.items || []).slice();
    if (dietary.other) parts.push('其他：' + dietary.other);
    if (parts.length) dietText = parts.join('、');
  }
  const remarkText = String(answers.remark || '').trim();
  return {
    locationText: (answers.locations || []).join('；') || '未选择',
    priceText: answers.price || '未选择',
    dietText: dietText,
    remarkText: remarkText,
    hasRemark: !!remarkText
  };
}

// 组队制活动订单视图标记：
// - classic（随遇盲盒局）：小队匹配 / 2 小时解锁 / 成员掩码
// - theme（主题盲盒局，月卡专属）：同样小队匹配 / 2 小时解锁 / 成员掩码
// 二者共用小队匹配 UI；普通固定 fee 活动不走小队制
function withTeamBased(order) {
  if (order) {
    // 优先用后端 decorator 下发的 isTeamBasedActivity 字段（最权威）
    if (typeof order.isTeamBasedActivity === 'boolean') {
      order.isTeamBased = order.isTeamBasedActivity;
    } else {
      // 兜底：基于 classic / theme 类型判断
      const isClassic = !!order.isClassicBlind;
      const isTheme = !!order.isThemeBlind || order.activityType === 'theme';
      order.isTeamBased = isClassic || isTheme;
    }
  }
  return order;
}

// 详情页分享标题插值：管理员配置标题里可写 {title} 占位符替换为活动名；
// 没有占位符时 fallback 追加「· <活动名>」，活动为空则直接用原标题。
function interpolateTitle(base, activityTitle) {
  if (!activityTitle) return base;
  if (base && typeof base === 'string' && base.indexOf('{title}') > -1) {
    return base.replace(/\{title\}/g, activityTitle);
  }
  return base + ' · ' + activityTitle;
}

Page({
  data: {
    id: '',
    activity: null,
    // 展示用派生字段
    startTimeText: '',
    feeTextVal: '',
    statusTextVal: '',
    // 顶部徽标：未报名时为活动状态，已报名且订单加载后切换为订单组队状态
    heroStatusTextVal: '',
    heroStatusCode: '',
    // 付费配置（payMode）：payMode !== 'on' 时前端跳过 vip 月卡门禁引导
    payMode: 'on',
    showPayTip: true,
    // 顶部导航标题：按活动类型动态展示
    navTitle: '活动详情',
    isJoined: false,
    hasMonthCard: false,
    loading: true,
    loadError: false,
    submitting: false,
    // 专项问卷答案：{ questionId: answer }
    answers: {},
    answeredCount: 0,
    questionCount: 0,
    // 我提交的报名信息
    mySignupInfo: null,
    // 组队制活动：随遇盲盒局 / 同频限定局（月卡专属）
    isTeamBasedActivity: false,
    // 我的订单（整合订单详情内容）
    order: null,
    // 签到/取消按钮状态（组队成功后按时间窗计算）
    checkin: { checkedIn: false, inWindow: false, canCancel: false, hint: '' },
    // 对外展示剩余名额：有虚拟人数时按虚拟人数计算，不暴露实际已报名人数
    remainingSlotsVal: 0,
    // 本局专属群（解锁后由用户所属小队 team.groupQr + 时间窗共同决定）
    groupQr: '',
    groupQrUnlocked: false,
    showQrSheet: false
  },

  onLoad(options) {
    const id = (options && options.id) || '';
    this.setData({ id: id });
    // 活动详情页支持未登录浏览，仅在报名/签到等操作前触发登录门禁
  },

  onShow() {
    // 注册页 / 刷新缓存 / 本地 draft 变化都在此触发 loadDetail
    // 从 signup-confirm 跳转过来时带 from=signup 标记：此时需等 app.refreshUser() 完成再拉详情
    // （confirm-pay 后端补调 signup 可能已落库，但前端全局 user 对象尚未更新）
    if (this.data.id) {
      this.loadDetail();
    } else {
      // 无 id 时，等下一次 onLoad
    }

    // 预加载分享卡片配置（详情页 path 需带 activityId）
    this.loadShareConfig();

    // 组局规则页同意返回后，校验本次确实同意，再自动续接报名
    const pendingAgreedAt = this.pendingAgreedAt || 0;
    const meNow = auth.getCurrentUser();
    const agreedThisTime = meNow && (meNow.conventionAgreedAt || 0) > pendingAgreedAt;
    this.pendingAgreedAt = 0;

    // 随遇盲盒局：续接进入就餐偏好页
    if (this.pendingClassicId) {
      const id = this.pendingClassicId;
      this.pendingClassicId = '';
      if (agreedThisTime) {
        setTimeout(() => {
          wx.navigateTo({
            url: '/pages/dining-pref/dining-pref?id=' + id + '&type=classic'
          });
        }, 400);
      }
    }

    // 主题盲盒局：续接进入主题偏好页（复用 dining-pref，type=theme）
    if (this.pendingThemeId) {
      const id = this.pendingThemeId;
      this.pendingThemeId = '';
      if (agreedThisTime) {
        setTimeout(() => {
          wx.navigateTo({
            url: '/pages/dining-pref/dining-pref?id=' + id + '&type=theme'
          });
        }, 400);
      }
    }
  },

  /* ---------------- 拉取详情 ---------------- */
  loadDetail() {
    this.setData({ loading: true, loadError: false });
    // 并行拉活动详情 + pay-config（vip 门禁判断必须要 payMode）
    request.get('/activities/' + this.data.id).then((activity) => {
      this.applyActivity(activity);
      this.setData({ loading: false });
    }).catch((err) => {
      this.setData({ loading: false, loadError: true });
      wx.showToast({ title: err.message || '加载失败，请稍后重试', icon: 'none' });
    });
    request.get('/pay-config').then((cfg) => {
      if (cfg) {
        const mode = cfg.payMode || 'on';
        this.setData({ payMode: mode, showPayTip: mode !== 'off' });
      }
    }).catch(() => { /* 忽略 */ });
  },

  applyActivity(activity) {
    const me = auth.getCurrentUser();
    // 用云端真实 userId 比对 members：
    // 后端 signup 存进 members 的是 ctx.user.id（云端 id，通常是 u_ 前缀），
    // 前端 auth.getCurrentUser() 可能走 mock / 本地缓存（id 可能不同）。
    // 优先用 activity._meUserId（loadDetail 从后端拉详情时附带的当前云端用户 id），
    // 回退再用 auth.getCurrentUser()。
    const realUserId = (activity && activity._meUserId) || (me && me.id);
    const myRecord = realUserId ? activity.members.find((m) => m.id === realUserId) : null;
    // 兜底：再用本地 me.id 做一次宽松比对（兼容历史成员数据）
    const myRecord2 = !myRecord && me ? activity.members.find((m) => m.id === me.id) : null;
    const finalRecord = myRecord || myRecord2;
    console.log('[activity-detail] applyActivity realUserId=', realUserId, 'me.id=', me && me.id, 'memberIds=', (activity.members || []).map((m) => m.id).join(','), 'match=', !!finalRecord);

    // 月卡状态（含永久会员）
    const hasCard = me && (!!me.vipPermanent || (me.monthCardExpireAt || 0) > Date.now());
    // 首次免费权益：freeUsed=false 表示从未使用过首次免费
    // 主题盲盒局 / 经典盲盒局都给每个新用户一次免费机会（后端 order 创建逻辑一致）
    const hasFirstFree = me && me.freeUsed === false;

    // 随遇盲盒局 / 主题盲盒局 都改用偏好页收集信息，详情页不再展示旧的专项问卷
    const questionsForView = (activity.type === 'classic' || activity.type === 'theme') ? [] : (activity.questions || []);
    const validAnswers = {};
    questionsForView.forEach((q) => {
      if (this.data.answers[q.id]) validAnswers[q.id] = this.data.answers[q.id];
    });

    // 顶部导航标题：经典盲盒局 / 主题盲盒局
    const navTitle = activity.type === 'classic' ? '经典盲盒局' : '主题盲盒局';
    const mySignupInfo = finalRecord ? formatSignupAnswers(finalRecord.signupAnswers) : null;

    // 对外展示剩余名额：设置了虚拟基数时按「虚拟基数+实际增减」计算，不暴露实际人数
    const usedForDisplay = format.displayJoined(activity);
    const remainingSlotsVal = Math.max(0, activity.maxCount - usedForDisplay);

    // 本局专属群解锁条件：用户所属小队有 groupQr 图片 + 已报名组队成功 + 现在 >= startTime - 24h
    // 注意：groupQr 现在是小队级字段，每个小队可以有自己的专属群二维码
    let teamGroupQr = '';
    if (finalRecord && finalRecord.teamId && Array.isArray(activity.teams)) {
      const userTeam = activity.teams.find((t) => t.id === finalRecord.teamId);
      if (userTeam && userTeam.groupQr) teamGroupQr = String(userTeam.groupQr).trim();
    }
    const unlockAt = activity.startTime - (24 * 60 * 60 * 1000);
    const groupQrUnlocked = !!teamGroupQr && !!finalRecord && Date.now() >= unlockAt;

    this.setData({
      activity: activity,
      isJoined: !!finalRecord,
      hasMonthCard: !!hasCard,
      hasFirstFree: !!hasFirstFree,
      startTimeText: format.formatFull(activity.startTime),
      feeTextVal: activity.fee && activity.fee.text ? activity.fee.text : format.feeText(activity.fee),
      statusTextVal: format.statusText(activity.status),
      heroStatusTextVal: format.statusText(activity.status),
      heroStatusCode: activity.status,
      navTitle: navTitle,
      questionCount: questionsForView.length,
      answers: validAnswers,
      answeredCount: Object.keys(validAnswers).length,
      mySignupInfo: mySignupInfo,
      isTeamBasedActivity: activity.type === 'classic' || activity.type === 'theme',
      order: finalRecord
        ? this.data.order
        : ((this.data.order && this.data.order.activityId === this.data.id) ? this.data.order : null),
      remainingSlotsVal: remainingSlotsVal,
      groupQr: teamGroupQr,
      groupQrUnlocked: groupQrUnlocked,
      checkin: finalRecord
        ? this.data.checkin
        : { checkedIn: false, inWindow: false, canCancel: false, hint: '' }
    });

    // 已报名：加载对应订单，展示订单详情（组队进度/解锁信息/取消等）
    if (finalRecord) {
      this.loadMyOrder();
    }
  },

  // 加载当前用户针对本活动的订单（未登录时跳过，报名等操作入口另有登录门禁）
  loadMyOrder() {
    if (!auth.isLoggedIn()) return;
    request.get('/orders', { group: 'all' }).then((res) => {
      const list = (res && res.list) || [];
      const isClassic = this.data.activity && this.data.activity.type === 'classic';
      let target = list.find((o) => o.activityId && o.activityId === this.data.id);
      if (!target && isClassic) {
        // 仅盲盒局才允许用进行中的盲盒订单兜底（activityId 为空）
        target = list.find((o) =>
          o.kind === 'blind' && !o.activityId &&
          ['matching', 'grouped', 'ongoing', 'finished'].indexOf(o.status) > -1);
      }
      if (target) {
        // 从订单恢复专项问卷答案到详情页问卷卡片：
        // order.answers 为 [{ questionId, question, answer }] 数组，
        // WXML 问卷卡片渲染依赖 this.data.answers = { questionId: answer } 映射。
        // 仅在当前页面尚未有本地编辑态（answeredCount 为 0）时回填，避免覆盖用户修改。
        const currentAnswers = Object.assign({}, this.data.answers);
        let changedAnswers = false;
        if (!this.data.answeredCount && Array.isArray(target.answers) && target.answers.length) {
          target.answers.forEach((item) => {
            if (item && item.questionId && item.answer) {
              currentAnswers[item.questionId] = item.answer;
              changedAnswers = true;
            }
          });
        }
        const patched = withTeamBased(target);
        // 重要：命中订单后，isJoined 必须同步为 true —— 兜底 race condition 下
        // applyActivity 里 members.find 暂时找不到的情况。只要有 activityId 匹配的订单，
        // 就说明当前用户确实已报名，不能让底部按钮继续显示「立即报名」。
        if (!this.data.isJoined && patched.activityId && patched.activityId === this.data.id) {
          patched.__alsoUpdateIsJoined = true;
        }
        const patch = { order: patched };
        if (patched.__alsoUpdateIsJoined) {
          patch.isJoined = true;
        }
        if (changedAnswers) {
          patch.answers = currentAnswers;
          patch.answeredCount = Object.keys(currentAnswers).length;
        }
        this.setData(patch);
        this.applyOrderState();
        this.applyHeroStatus(target);
      }
    }).catch((err) => {
      // 保留 console 方便定位 iOS 端 race condition / 接口异常
      console.warn('[activity-detail] loadMyOrder failed:', err && err.message, err);
    });
  },

  // 已报名：顶部徽标统一显示订单组队状态（组队中/组队成功/组队失败等），
  // 与「我的订单」列表口径一致，避免列表与详情页状态用词不一致
  applyHeroStatus(order) {
    if (!order) return;
    this.setData({
      heroStatusTextVal: order.statusTextVal,
      heroStatusCode: order.status
    });
  },

  // 根据订单状态与活动时间计算签到/取消按钮状态
  // 签到窗口：开场前 1 小时 ~ 开场后 30 分钟；取消：组队成功且开场前
  applyOrderState() {
    const order = this.data.order;
    if (!order) {
      this.setData({ checkin: { checkedIn: false, inWindow: false, canCancel: false, hint: '' } });
      return;
    }
    // 以活动当前 startTime 为准（活动可能被改期，订单为快照）
    const start = (this.data.activity && this.data.activity.startTime) || order.startTime || 0;
    const now = Date.now();
    const checkedIn = !!(order.checkin && order.checkin.time);
    const groupedOk = ['grouped', 'ongoing'].indexOf(order.status) > -1;
    // 组队中与组队成功且开场前均可取消；已签到后不可取消
    const canCancel = !checkedIn && now < start &&
      (order.status === 'matching' || groupedOk);
    const inWindow = groupedOk && !checkedIn &&
      now >= start - 60 * 60 * 1000 && now <= start + 30 * 60 * 1000;
    let hint = '';
    if (groupedOk && !checkedIn && !inWindow && now < start - 60 * 60 * 1000) {
      hint = '💡 签到将于开场前 1 小时开放';
    }
    this.setData({
      checkin: { checkedIn: checkedIn, inWindow: inWindow, canCancel: canCancel, hint: hint }
    });
  },

  /* ---------------- 签到 ---------------- */
  onCheckin() {
    if (!this.data.order || !this.data.checkin.inWindow) {
      wx.showToast({ title: '当前不在签到时间内（开场前1小时至开场后30分钟）', icon: 'none' });
      return;
    }
    wx.getLocation({
      type: 'gcj02',
      success: (loc) => {
        // 小队活动：做距离校验（管理员 wx.chooseLocation 写入的小队经纬度）
        const order = this.data.order;
        const teamGeo = order && order.locationGeo;
        const forceCheckin = () => {
          wx.showLoading({ title: '签到中…', mask: true });
          request.post('/orders/' + order.id + '/checkin', {
            latitude: loc.latitude,
            longitude: loc.longitude,
            force: true
          }).then((o) => {
            wx.hideLoading();
            this.setData({ order: withTeamBased(o) });
            this.applyOrderState();
            wx.showToast({ title: '强制签到成功', icon: 'none' });
          }).catch((err) => {
            wx.hideLoading();
            wx.showToast({ title: err.message || '签到失败，请重试', icon: 'none' });
          });
        };
        if (teamGeo && teamGeo.latitude && teamGeo.longitude) {
          const dist = this._haversine(loc.latitude, loc.longitude, teamGeo.latitude, teamGeo.longitude);
          if (dist > 500) {
            wx.showModal({
              title: '距离活动地点过远',
              content: '您当前距活动地点约 ' + Math.round(dist) + ' 米（建议 500 米内签到），是否仍要强制签到？\n\n管理员将看到此签到标记为「强制签到」。',
              confirmText: '强制签到',
              confirmColor: '#E74C3C',
              cancelText: '再想想',
              success: (r) => { if (r.confirm) forceCheckin(); }
            });
            return;
          }
        }
        // 小队未配经纬度（老数据兼容）或距离在范围内：直接正常签到
        wx.showLoading({ title: '签到中…', mask: true });
        request.post('/orders/' + order.id + '/checkin', {
          latitude: loc.latitude,
          longitude: loc.longitude
        }).then((o) => {
          wx.hideLoading();
          this.setData({ order: withTeamBased(o) });
          this.applyOrderState();
          wx.showToast({ title: '签到成功', icon: 'success' });
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '签到失败，请重试', icon: 'none' });
        });
      },
      fail: () => {
        wx.showToast({ title: '获取位置失败，请授权位置信息后重试', icon: 'none' });
      }
    });
  },

  /** 两点经纬度距离（单位：米）—— Haversine 公式 */
  _haversine(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  },

  onRetry() {
    this.loadDetail();
  },

  /* ---------------- 专项问卷填写 ---------------- */
  onSelectAnswer(e) {
    const qid = e.currentTarget.dataset.qid;
    const value = e.currentTarget.dataset.value;
    const answers = Object.assign({}, this.data.answers);
    if (answers[qid] === value) return;
    answers[qid] = value;
    this.setData({
      answers: answers,
      answeredCount: Object.keys(answers).length
    });
  },

  /* ---------------- 提交报名主流程 ---------------- */
  onSubmit() {
    if (this.data.submitting) return;

    // 1. 登录门禁
    if (!auth.requireLogin('/pages/activity-detail/activity-detail?id=' + this.data.id)) return;

    const me = auth.getCurrentUser();
    const activity = this.data.activity;
    // activity 可能还没加载完成（loadDetail 失败 / 极短时间窗口），此时点击底部按钮会崩
    if (!activity) {
      wx.showToast({ title: '活动信息加载中，请稍候', icon: 'none' });
      return;
    }

    // 2. 自画像问卷门禁：仅报名同频限定局（theme）时强制完成，随遇盲盒局自愿填写
    if (activity.type === 'theme' && me && !me.portraitDone) {
      wx.navigateTo({
        url: '/subportrait/pages/portrait/portrait'
      });
      return;
    }

    // 2.5 学生认证门禁：活动为学生专属且用户未完成认证 → 弹引导
    if (activity.studentOnly) {
      const cert = me && me.studentCertStatus;
      if (cert !== 'approved' && cert !== 'pending') {
        wx.showModal({
          title: '学生专属活动',
          content: '该活动为「学生专属」，请先在「我的 → 学生认证」上传学信网截图，提交后即可继续报名',
          confirmText: '去认证',
          cancelText: '我再看看',
          confirmColor: '#5B9BFF',
          success: (res) => {
            if (res.confirm) {
              wx.navigateTo({ url: '/pages/student-verify/student-verify' });
            }
          }
        });
        return;
      }
    }

    if (this.data.isJoined) {
      // 已报名：滚动到订单区（组队制组队中/失败时订单卡隐藏，与盲盒局行为一致）
      wx.pageScrollTo({ selector: '#my-order', duration: 300 });
      return;
    }
    if (activity.status === 'full') {
      wx.showToast({ title: '名额已满', icon: 'none' });
      return;
    }
    if (activity.status === 'closed') {
      wx.showToast({ title: '活动已截止报名', icon: 'none' });
      return;
    }

    // 2. 同频限定局 / 主题盲盒局：月卡门禁
    // 但有首次免费权益（freeUsed=false）的新用户可以跳过月卡门禁，直接走免费报名
    // payMode !== 'on'（关闭付费）时：前端也跳过这个门禁，让用户直接走报名链
    if (this.data.payMode === 'on' && activity.vip && !this.data.hasMonthCard && !this.data.hasFirstFree) {
      this.promptBuyCard();
      return;
    }

    // 随遇盲盒局（classic）：组局规则强确认后，进入就餐偏好页填写报名信息
    if (activity.type === 'classic') {
      // 每一次报名都必须进入规则页重新勾选同意；同意返回后由 onShow 续接就餐偏好页
      this.pendingClassicId = this.data.id;
      this.pendingAgreedAt = me.conventionAgreedAt || 0;
      wx.navigateTo({
        url: '/pages/convention/convention'
      });
      return;
    }

    // 主题盲盒局（theme）：组局规则强确认后，进入主题偏好页（复用 dining-pref，type=theme）
    // 复用经典局的整个报名链：公约 → 偏好填写 → signup-confirm → 提交
    if (activity.type === 'theme') {
      this.pendingThemeId = this.data.id;
      this.pendingAgreedAt = me.conventionAgreedAt || 0;
      wx.navigateTo({
        url: '/pages/convention/convention'
      });
      return;
    }

    // 3. 专项问卷（仅普通固定 fee 活动，classic / theme 已在上分支返回）
    if (this.data.questionCount > 0 &&
        this.data.answeredCount < this.data.questionCount) {
      wx.showToast({ title: '请完成全部专项问卷后再报名', icon: 'none' });
      return;
    }

    // 4. 组局规则强确认：每一次报名都必须进入规则页重新勾选同意
    // 同意返回后由 onShow 续接「确认报名」弹窗
    this.pendingThemeSubmit = true;
    this.pendingAgreedAt = me.conventionAgreedAt || 0;
    wx.navigateTo({
      url: '/pages/convention/convention?redirect=' +
        encodeURIComponent('/pages/activity-detail/activity-detail?id=' + this.data.id)
    });
  },

  // 主题盲盒局：弹出确认报名框，确认后提交
  proceedToConfirm() {
    const activity = this.data.activity;
    if (!activity) return;
    const fee = activity.fee || {};
    const priceTip = fee.type === 'fixed'
      ? '需支付 ¥' + (fee.amount || 0)
      : (fee.text || '费用待确认');
    wx.showModal({
      title: '确认报名',
      content: '「' + activity.title + '」\n' + priceTip + '，确定提交吗？',
      confirmText: '确认报名',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (res.confirm) this.doSubmit();
      }
    });
  },

  doSubmit() {
    // 防重复提交：弹窗确认按钮可能被快速连点，直接在 doSubmit 入口拦截
    if (this.data.submitting) return;
    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中…', mask: true });
    request.post('/orders', {
      activityId: this.data.id,
      answers: this.data.answers
    }).then(async (order) => {
      // 单次付费订单：需调起微信支付 + 服务端确权
      if (order && order.payment) {
        wx.hideLoading();
        try {
          await pay.payOrder(order.payment, order.id);
        } catch (payErr) {
          this.setData({ submitting: false });
          // 用户主动取消支付（errCode=-2）不算失败，提示后等用户重新点击
          if (payErr && payErr.code === -2) {
            wx.showToast({ title: '已取消支付', icon: 'none' });
          } else {
            wx.showToast({ title: payErr.message || '支付失败，请重试', icon: 'none' });
          }
          return;
        }
      }

      wx.hideLoading();
      this.setData({ submitting: false });
      app.refreshUser();
      wx.showToast({ title: '报名成功', icon: 'success' });
      // 报名成功后立即同时刷新两条数据：活动详情（确认 members 状态 + isJoined）
      // 和我的订单（确认 order.status / isTeamBased / 组队状态 banner）。
      // 不再靠 applyActivity → finalRecord 条件分支间接触发 loadMyOrder，
      // 避免 iOS 端 race condition 下 finalRecord 暂时找不到（DB 写入/读取时序
      // 或 _meUserId 解析延迟）导致 order 被置 null、订单区 UI 全部隐藏。
      this.loadDetail();
      this.loadMyOrder();
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ submitting: false });
      this.handleSubmitError(err);
    });
  },

  handleSubmitError(err) {
    const code = err.code;
    if (code === 1601) {
      wx.navigateTo({
        url: '/pages/convention/convention?redirect=' +
          encodeURIComponent('/pages/activity-detail/activity-detail?id=' + this.data.id)
      });
    } else if (code === 1607) {
      wx.navigateTo({ url: '/subportrait/pages/portrait/portrait' });
    } else if (code === 1608) {
      wx.showModal({
        title: '学生专属活动',
        content: '该活动为「学生专属」，请先在「我的 → 学生认证」上传学信网截图，提交后即可继续报名',
        confirmText: '去认证',
        cancelText: '我再看看',
        confirmColor: '#5B9BFF',
        success: (res) => {
          if (res.confirm) {
            wx.navigateTo({ url: '/pages/student-verify/student-verify' });
          }
        }
      });
    } else if (code === 1603) {
      this.promptBuyCard();
    } else if (code === 1604) {
      wx.showToast({ title: '请完成全部专项问卷后再报名', icon: 'none' });
    } else if (code === 1605) {
      wx.showModal({
        title: '你已报名该活动',
        content: '将为你跳转到订单详情',
        showCancel: false,
        confirmText: '去看看',
        success: () => {
          this.loadDetail();
        }
      });
    } else if (code === 1004) {
      wx.showModal({
        title: '无法报名',
        content: err.message,
        showCancel: false
      });
    } else if (code === 1005) {
      wx.navigateTo({
        url: '/pages/profile-complete/profile-complete?redirect=' +
          encodeURIComponent('/pages/activity-detail/activity-detail?id=' + this.data.id)
      });
    } else {
      wx.showToast({ title: err.message || '提交失败，请稍后重试', icon: 'none' });
    }
  },

  /* ---------------- 开通月卡引导 ---------------- */
  promptBuyCard() {
    wx.showModal({
      title: '开通 VIP月卡',
      content: '¥29 / 30天，开通后可不限次报名主题盲盒局和经典盲盒局。是否立即开通？',
      confirmText: '立即开通',
      confirmColor: '#5B9BFF',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '开通中…', mask: true });
        request.post('/month-card/buy').then(async (result) => {
          // 真实支付：buy 返回 payment 包 + orderId，需先调起支付再 confirm
          if (result && result.payment && result.orderId) {
            wx.hideLoading();
            try {
              await pay.payMonthCard(result.payment, result.orderId);
            } catch (payErr) {
              if (payErr && payErr.code === -2) {
                wx.showToast({ title: '已取消支付', icon: 'none' });
              } else {
                wx.showToast({ title: payErr.message || '支付失败，请重试', icon: 'none' });
              }
              return;
            }
          }
          wx.hideLoading();
          app.refreshUser();
          wx.showToast({ title: '开通成功，可提交报名啦', icon: 'none' });
          this.loadDetail();
        }).catch((err) => {
          wx.hideLoading();
          wx.showToast({ title: err.message || '开通失败', icon: 'none' });
        });
      }
    });
  },

  /* ---------------- 取消报名 ---------------- */
  onCancelOrder() {
    if (!this.data.order) return;
    const order = this.data.order;

    // 三段式退款规则（与后端 selfRefundOrder + cancel 接口完全一致）
    //   hoursToStart >= 24       → 全额退款
    //   2 <= hoursToStart < 24   → 退款 20% + 扣信誉 10 分
    //   hoursToStart < 2         → 不可自助退款（走 cancel，不退 + 扣信誉 10 分）
    const startAt = (this.data.activity && this.data.activity.startTime) || order.startTime || 0;
    const hoursToStart = (startAt - Date.now()) / 3600000;
    const paidAmount = Number(order.amount || 0);

    // 仅已支付的订单走自助退款接口；未支付/免费走原有 cancel 接口
    const canSelfRefund = order.payStatus === 'paid' && order.kind === 'activity' && hoursToStart >= 2;

    let title, content, confirmText, api;
    let isSelfRefund = false;
    let expectedRefundAmount = 0;

    if (canSelfRefund && hoursToStart >= 24) {
      // 段 A：开场前 24 小时以上 → 全额退
      isSelfRefund = true;
      expectedRefundAmount = paidAmount;
      title = '确认取消报名并全额退款';
      content = '活动开始前 24 小时以上，本次报名将全额退款 ¥' + paidAmount + '。确认取消吗？';
      confirmText = '确认取消';
      api = '/orders/' + order.id + '/refund';
    } else if (canSelfRefund) {
      // 段 B：开场前 2 ~ 24 小时 → 退 20% + 扣信誉 10 分
      isSelfRefund = true;
      expectedRefundAmount = Math.round(paidAmount * 0.2 * 100) / 100;
      title = '确认取消报名';
      content = '活动开始前 24 ~ 2 小时内取消，将退款 ¥' + expectedRefundAmount + '（支付金额的 20%）并扣减信誉分 10 分。确认取消吗？';
      confirmText = '确认取消';
      api = '/orders/' + order.id + '/refund';
    } else {
      // 段 C：开场前 2 小时以内 / 已开始 / 未支付订单 → 走 cancel（不退 + 扣信誉 10 分）
      title = '确认取消报名';
      content = hoursToStart < 2 && hoursToStart >= 0
        ? '活动开始前 2 小时以内取消，不予退款并扣减信誉分 10 分。确定取消吗？'
        : hoursToStart < 0
          ? '活动已开始，取消报名不予退款并扣减信誉分 10 分。确定取消吗？'
          : '确定取消本次报名吗？';
      confirmText = '确定取消';
      api = '/orders/' + order.id + '/cancel';
    }

    console.log('[onCancelOrder] hoursToStart=', hoursToStart.toFixed(1), 'paid=', paidAmount, 'isSelfRefund=', isSelfRefund);

    wx.showModal({
      title: title,
      content: content,
      confirmText: confirmText,
      confirmColor: '#E04A4A',
      success: (res) => {
        if (!res.confirm) return;
        wx.showLoading({ title: '处理中…', mask: true });
        // 🚨 双端差异诊断：打印将要发出的请求细节
        const fullApi = api;
        console.log('[onCancelOrder] 📤 将要 POST', fullApi, 'isSelfRefund=', isSelfRefund, 'orderId=', order.id, 'order.userId=', order.userId);
        request.post(fullApi).then((resp) => {
          wx.hideLoading();
          // 🚨 诊断：打印响应
          console.log('[onCancelOrder] 📥 收到响应', resp);

          // 🔍 即使没进 catch 也要检查 resp.code，后端 bizError 可能也会 resolve
          if (resp && resp.code && resp.code !== 0) {
            console.error('[onCancelOrder] ❌ 后端返回非 0 code', resp.code, resp.message);
            wx.showModal({
              title: '操作失败',
              content: '错误码：' + resp.code + '\n错误信息：' + (resp.message || '未知错误') + '\n（请把此弹窗内容截图发给开发）',
              showCancel: false,
              confirmText: '知道了'
            });
            return;
          }

          app.refreshUser();
          if (isSelfRefund) {
            this.loadDetail();
            const refunded = (resp && resp.refundAmount) || expectedRefundAmount;
            const tierLabel = (resp && resp.tierLabel) || (expectedRefundAmount === paidAmount ? '全额退款' : '20% 退款');
            const creditPenalty = (resp && resp.creditPenalty) || 0;
            const suffix = creditPenalty > 0 ? '，并扣减信誉分 ' + creditPenalty + ' 分' : '';
            wx.showToast({ title: tierLabel + ' ¥' + refunded + suffix + '，名额已释放', icon: 'none', duration: 2500 });
          } else {
            const newOrder = withTeamBased(resp);
            this.setData({ order: newOrder });
            this.applyOrderState();
            this.applyHeroStatus(newOrder);
            wx.showToast({
              title: resp.refundAmount > 0 ? ('已退 ¥' + resp.refundAmount) : '订单已取消',
              icon: 'none'
            });
          }
        }).catch((err) => {
          wx.hideLoading();
          // 🚨 鸿蒙/iOS 双端差异诊断：把完整错误弹出来，让用户能截图
          const errMsg = (err && err.message) || (err && String(err)) || '未知错误';
          console.error('[onCancelOrder] ❌ 退款失败', err);
          wx.showModal({
            title: '操作失败',
            content: '错误信息：' + errMsg + '\n（请把此弹窗内容截图发给开发）',
            showCancel: false,
            confirmText: '知道了'
          });
        });
      }
    });
  },

  onOpenLocation() {
    const order = this.data.order;
    if (!order || !order.unlock || !order.unlock.locationGeo) {
      wx.showToast({ title: '该小队暂未设置地图定位', icon: 'none' });
      return;
    }
    const geo = order.unlock.locationGeo;
    // 优先使用带名称/地址的完整调用，失败时降级到极简 openLocation
    try {
      wx.openLocation({
        latitude: Number(geo.latitude),
        longitude: Number(geo.longitude),
        name: geo.name || order.unlock.location || '集合地点',
        address: geo.address || order.unlock.location || '集合地点',
        scale: 16,
        fail: () => {
          wx.openLocation({
            latitude: Number(geo.latitude),
            longitude: Number(geo.longitude),
            scale: 16
          });
        }
      });
    } catch (_) {
      wx.openLocation({
        latitude: Number(geo.latitude),
        longitude: Number(geo.longitude),
        scale: 16
      });
    }
  },

  /* ---------------- 本局专属群二维码 ---------------- */
  onOpenGroupQr() {
    if (!this.data.groupQrUnlocked) {
      wx.showToast({ title: '二维码尚未解锁', icon: 'none' });
      return;
    }
    if (!this.data.groupQr) {
      wx.showToast({ title: '本小队管理员暂未上传群二维码', icon: 'none' });
      return;
    }
    this.setData({ showQrSheet: true });
  },
  onCloseQrSheet() {
    this.setData({ showQrSheet: false });
  },
  onPreviewGroupQr() {
    if (!this.data.groupQr) return;
    wx.previewImage({ urls: [this.data.groupQr] });
  },
  onStopTap() { /* 阻止弹窗内点击冒泡 */ },

  // 预览活动介绍大图（云函数已把 cloud:// 换成 http 临时链接，直接预览即可）
  onPreviewDescImage(e) {
    const activity = this.data.activity || {};
    const urls = Array.isArray(activity.descImages) ? activity.descImages : [];
    const index = Number(e.currentTarget.dataset.index);
    if (isNaN(index) || !urls[index]) return;
    wx.previewImage({ current: urls[index], urls: urls });
  },

  loadShareConfig() {
    shareConfig.get('activity').then((cfg) => {
      this.setData({
        shareTitle: cfg.title,
        shareImage: cfg.imageUrl
      });
    });
  },
  // 转发给朋友（详情页：动态标题 + 带 activityId 的 path）
  onShareAppMessage() {
    const base = this.data.shareTitle || shareConfig.DEFAULT_TITLE;
    const title = interpolateTitle(base, this.data.activity && this.data.activity.title);
    return {
      title: title || shareConfig.DEFAULT_TITLE,
      path: '/pages/activity-detail/activity-detail?id=' + (this.data.id || ''),
      imageUrl: this.data.shareImage || shareConfig.DEFAULT_IMAGE
    };
  },
  // 分享到朋友圈（详情页：query 必须带 activityId，否则打开页面白屏）
  onShareTimeline() {
    const base = this.data.shareTitle || shareConfig.DEFAULT_TITLE;
    const title = interpolateTitle(base, this.data.activity && this.data.activity.title);
    return {
      title: title || shareConfig.DEFAULT_TITLE,
      query: 'id=' + (this.data.id || ''),
      imageUrl: this.data.shareImage || shareConfig.DEFAULT_IMAGE
    };
  }
});
