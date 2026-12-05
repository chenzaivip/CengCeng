// pages/dining-pref/dining-pref.js —— 盲盒局报名：就餐偏好 / 主题偏好填写
const request = require('../../utils/request');
const app = getApp();

// 旧活动没有 signupConfig 时的兜底配置
const DEFAULT_CONFIG = {
  locations: ['上城区', '拱墅区', '滨江区', '西湖区'],
  minSelect: 3,
  prices: ['150元以下', '150元-250元', '250元以上'],
  dietaryEnabled: true,
  dietaryOptions: ['完全不能吃辣', '对海鲜过敏', '清真']
};

Page({
  data: {
    activityId: '',
    activityTitle: '',
    loadType: 'classic',  // classic 经典盲盒局 | theme 主题盲盒局
    pageTitle: '就餐偏好',
    loading: true,
    loadError: false,

    // 活动配置
    minSelect: 3,
    dietaryEnabled: true,

    // 位置
    locationList: [],     // [{ name, checked, rank }]
    orderedLocations: [], // 按倾向先后排序
    activePrefIndex: -1,

    // 餐费
    priceList: [],        // [{ name, checked }]

    // 忌口
    dietaryOn: false,
    dietaryList: [],      // [{ name, checked }]
    otherChecked: false,
    otherText: '',

    // 备注（选填，不影响提交）
    remark: '',

    canSubmit: false
  },

  onLoad(options) {
    const activityId = (options && options.id) || '';
    const loadType = (options && options.type === 'theme') ? 'theme' : 'classic';
    const pageTitle = loadType === 'theme' ? '主题偏好' : '就餐偏好';
    if (!activityId) {
      this.setData({ loading: false, loadError: true });
      return;
    }
    // 动态设置导航栏标题（nav-bar 组件也会读 data.pageTitle）
    wx.setNavigationBarTitle({ title: pageTitle });
    this.setData({ activityId: activityId, loadType: loadType, pageTitle: pageTitle });
    this.loadActivity();
  },

  loadActivity() {
    this.setData({ loading: true, loadError: false });
    request.get('/activities/' + this.data.activityId).then((activity) => {
      const raw = activity.signupConfig || {};
      const locations = (raw.locations || []).length ? raw.locations : DEFAULT_CONFIG.locations.slice();
      const prices = (raw.prices || []).length ? raw.prices : DEFAULT_CONFIG.prices.slice();
      const dietaryOptions = (raw.dietaryOptions || []).length
        ? raw.dietaryOptions
        : DEFAULT_CONFIG.dietaryOptions.slice();
      const minSelect = raw.minSelect || Math.min(DEFAULT_CONFIG.minSelect, locations.length);
      // 主题局：用户只要求 位置 / 餐费 / 备注，去掉特殊忌口板块
      const dietaryEnabled = this.data.loadType === 'theme' ? false
        : (typeof raw.dietaryEnabled === 'boolean' ? raw.dietaryEnabled : DEFAULT_CONFIG.dietaryEnabled);

      this.setData({
        activityTitle: activity.title || '经典盲盒局',
        loading: false,
        minSelect: minSelect,
        dietaryEnabled: dietaryEnabled,
        dietaryOn: dietaryEnabled,
        locationList: locations.map((name) => ({ name: name, checked: false, rank: 0 })),
        priceList: prices.map((name) => ({ name: name, checked: false })),
        dietaryList: dietaryOptions.map((name) => ({ name: name, checked: false }))
      });
    }).catch(() => {
      this.setData({ loading: false, loadError: true });
    });
  },

  onRetry() {
    this.loadActivity();
  },

  /* ---------------- 位置选择 ---------------- */
  onTapLocation(e) {
    const name = e.currentTarget.dataset.name;
    const locationList = this.data.locationList.slice();
    const orderedLocations = this.data.orderedLocations.slice();
    const idx = locationList.findIndex((item) => item.name === name);
    if (idx === -1) return;

    const item = Object.assign({}, locationList[idx]);
    if (item.checked) {
      const orderIdx = orderedLocations.indexOf(name);
      if (orderIdx > -1) orderedLocations.splice(orderIdx, 1);
      item.checked = false;
      item.rank = 0;
    } else {
      orderedLocations.push(name);
      item.checked = true;
      item.rank = orderedLocations.length;
    }
    locationList[idx] = item;
    this.refreshRanks(locationList, orderedLocations);

    let activePrefIndex = this.data.activePrefIndex;
    if (activePrefIndex >= orderedLocations.length) activePrefIndex = -1;
    this.setData({
      locationList: locationList,
      orderedLocations: orderedLocations,
      activePrefIndex: activePrefIndex
    });
    this.refreshSubmit();
  },

  // 重排选中位置的序号
  refreshRanks(locationList, orderedLocations) {
    orderedLocations.forEach((n, i) => {
      const li = locationList.findIndex((x) => x.name === n);
      if (li > -1) locationList[li] = Object.assign({}, locationList[li], { rank: i + 1 });
    });
  },

  // 点击倾向排序标签：选中 / 取消选中
  onTapPref(e) {
    const index = Number(e.currentTarget.dataset.index);
    this.setData({
      activePrefIndex: this.data.activePrefIndex === index ? -1 : index
    });
  },

  // 前移 / 后移
  onMovePref(e) {
    const delta = Number(e.currentTarget.dataset.delta);
    const index = this.data.activePrefIndex;
    const orderedLocations = this.data.orderedLocations.slice();
    const target = index + delta;
    if (index < 0 || target < 0 || target >= orderedLocations.length) return;

    const tmp = orderedLocations[index];
    orderedLocations[index] = orderedLocations[target];
    orderedLocations[target] = tmp;

    const locationList = this.data.locationList.slice();
    this.refreshRanks(locationList, orderedLocations);
    this.setData({
      orderedLocations: orderedLocations,
      locationList: locationList,
      activePrefIndex: target
    });
  },

  // 移除当前选中的倾向标签
  onRemovePref() {
    const index = this.data.activePrefIndex;
    if (index < 0) return;
    const name = this.data.orderedLocations[index];
    const orderedLocations = this.data.orderedLocations.slice();
    orderedLocations.splice(index, 1);

    const locationList = this.data.locationList.slice();
    const li = locationList.findIndex((x) => x.name === name);
    if (li > -1) locationList[li] = Object.assign({}, locationList[li], { checked: false, rank: 0 });
    this.refreshRanks(locationList, orderedLocations);

    this.setData({
      locationList: locationList,
      orderedLocations: orderedLocations,
      activePrefIndex: -1
    });
    this.refreshSubmit();
  },

  /* ---------------- 餐费选择（单选） ---------------- */
  onTapPrice(e) {
    const name = e.currentTarget.dataset.name;
    const priceList = this.data.priceList.map((item) =>
      Object.assign({}, item, { checked: item.name === name }));
    this.setData({ priceList: priceList });
    this.refreshSubmit();
  },

  /* ---------------- 特殊忌口 ---------------- */
  onToggleDietary() {
    this.setData({ dietaryOn: !this.data.dietaryOn });
    this.refreshSubmit();
  },

  onTapDietary(e) {
    const name = e.currentTarget.dataset.name;
    const dietaryList = this.data.dietaryList.slice();
    const idx = dietaryList.findIndex((item) => item.name === name);
    if (idx === -1) return;
    dietaryList[idx] = Object.assign({}, dietaryList[idx], { checked: !dietaryList[idx].checked });
    this.setData({ dietaryList: dietaryList });
    this.refreshSubmit();
  },

  onTapOther() {
    this.setData({ otherChecked: !this.data.otherChecked });
    this.refreshSubmit();
  },

  onOtherInput(e) {
    this.setData({ otherText: e.detail.value });
    this.refreshSubmit();
  },

  /* ---------------- 备注（选填） ---------------- */
  onRemarkInput(e) {
    this.setData({ remark: e.detail.value });
  },

  getDietaryItems() {
    return this.data.dietaryList.filter((item) => item.checked).map((item) => item.name);
  },

  /* ---------------- 提交按钮可用性 ---------------- */
  refreshSubmit() {
    const locOk = this.data.orderedLocations.length >= this.data.minSelect;
    const priceOk = this.data.priceList.some((item) => item.checked);
    let dietOk = true;
    if (this.data.dietaryEnabled && this.data.dietaryOn) {
      const items = this.getDietaryItems();
      const other = this.data.otherChecked ? this.data.otherText.trim() : '';
      dietOk = items.length > 0 || !!other;
    }
    this.setData({ canSubmit: locOk && priceOk && dietOk });
  },

  /* ---------------- 提交 ---------------- */
  onSubmit() {
    if (this.data.orderedLocations.length < this.data.minSelect) {
      wx.showToast({ title: '请至少选择 ' + this.data.minSelect + ' 个位置', icon: 'none' });
      return;
    }
    const priceItem = this.data.priceList.find((item) => item.checked);
    if (!priceItem) {
      wx.showToast({ title: '请选择期望人均餐费', icon: 'none' });
      return;
    }

    let dietary = { enabled: false, items: [], other: '' };
    if (this.data.dietaryEnabled && this.data.dietaryOn) {
      const items = this.getDietaryItems();
      const other = this.data.otherChecked ? this.data.otherText.trim() : '';
      if (items.length === 0 && !other) {
        wx.showToast({ title: '请填写具体的饮食忌口', icon: 'none' });
        return;
      }
      dietary = { enabled: true, items: items, other: other };
    }

    const answers = {
      locations: this.data.orderedLocations.slice(),
      price: priceItem.name,
      dietary: dietary,
      // 备注为选填项：未填写时存空字符串，不阻断提交
      remark: (this.data.remark || '').trim()
    };
    // 暂存草稿供确认页读取
    app.signupDraft = {
      activityId: this.data.activityId,
      title: this.data.activityTitle,
      answers: answers
    };
    wx.navigateTo({
      url: '/pages/signup-confirm/signup-confirm?id=' + this.data.activityId
    });
  }
});
