// pages/portrait/portrait.js —— 自画像问卷（首次组局前必须完成）
// 17 题分 4 页作答：单选 / 多选 / 自由文本，完成后提交 POST /user/portrait
const request = require('../../../utils/request');
const auth = require('../../../utils/auth');
const pq = require('../../../utils/portrait-questions');
const pm = require('../../../utils/portrait-match');

Page({
  data: {
    step: 0,               // 当前页索引 0~3
    totalPages: pq.TOTAL_PAGES,
    stepText: '1 / ' + pq.TOTAL_PAGES,
    questions: [],         // 当前页题目（选项已预计算 active 态）
    isLastPage: false,
    submitting: false,
    redirect: ''
  },

  onLoad(options) {
    this.answers = {}; // 全部答案，按题目 key 存放（非渲染数据，挂 this 避免频繁 setData）
    this.setData({ redirect: (options && options.redirect) || '' });
    this.renderPage(0);
  },

  /* ---------------- 分页渲染 ---------------- */
  renderPage(step) {
    this.setData({
      step: step,
      stepText: (step + 1) + ' / ' + pq.TOTAL_PAGES,
      questions: pq.buildPageQuestions(step, this.answers),
      isLastPage: step === pq.TOTAL_PAGES - 1
    });
    // 切页回滚到顶部
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  /* ---------------- 作答交互 ---------------- */
  // 单选
  onSingleTap(e) {
    const key = e.currentTarget.dataset.key;
    const label = e.currentTarget.dataset.label;
    this.answers[key] = label;
    this.refreshOptions();
  },

  // 多选（切换选中态）
  onMultiTap(e) {
    const key = e.currentTarget.dataset.key;
    const label = e.currentTarget.dataset.label;
    const list = Array.isArray(this.answers[key]) ? this.answers[key].slice() : [];
    const idx = list.indexOf(label);
    if (idx > -1) {
      list.splice(idx, 1);
    } else {
      list.push(label);
    }
    this.answers[key] = list;
    this.refreshOptions();
  },

  // 文本题
  onTextInput(e) {
    const key = e.currentTarget.dataset.key;
    this.answers[key] = e.detail.value;
  },

  // 仅重算当前页选项选中态
  refreshOptions() {
    this.setData({ questions: pq.buildPageQuestions(this.data.step, this.answers) });
  },

  /* ---------------- 翻页 / 提交 ---------------- */
  onPrev() {
    if (this.data.step > 0) {
      this.renderPage(this.data.step - 1);
    }
  },

  onNext() {
    const tip = pq.validatePage(this.data.step, this.answers);
    if (tip) {
      wx.showToast({ title: tip, icon: 'none' });
      return;
    }
    this.renderPage(this.data.step + 1);
  },

  onSubmit() {
    if (this.data.submitting) return;
    const tip = pq.validatePage(this.data.step, this.answers);
    if (tip) {
      wx.showToast({ title: tip, icon: 'none' });
      return;
    }
    if (!auth.requireLogin('/subportrait/pages/portrait/portrait')) return;

    this.setData({ submitting: true });
    wx.showLoading({ title: '提交中…', mask: true });
    // 根据选择题答案确定性生成一句话自画像 + 图片
    const result = pm.generatePortrait(this.answers);
    request.post('/user/portrait', { answers: this.answers, result: result }).then(() => {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: '自画像已完成', icon: 'success' });
      setTimeout(() => this.goNext(), 500);
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ submitting: false });
      wx.showToast({ title: err.message || '提交失败，请重试', icon: 'none' });
    });
  },

  goNext() {
    const pages = getCurrentPages();
    const prev = pages.length > 1 ? pages[pages.length - 2] : null;
    // 从画像结果页进入重新填写：提交后直接返回，结果页 onShow 自动刷新
    if (prev && prev.route === 'subportrait/pages/portrait-result/portrait-result') {
      wx.navigateBack({ delta: 1 });
      return;
    }
    // 首次完成：跳转画像结果页展示人设（携带回跳路径供「知道了」继续原流程）
    let url = '/subportrait/pages/portrait-result/portrait-result?from=submit';
    if (this.data.redirect) {
      url += '&redirect=' + encodeURIComponent(this.data.redirect);
    }
    wx.redirectTo({
      url: url,
      fail: () => {
        wx.reLaunch({ url: '/subportrait/pages/portrait-result/portrait-result?from=submit' });
      }
    });
  }
});
