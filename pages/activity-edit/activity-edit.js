// pages/activity-edit/activity-edit.js —— 管理员创建 / 编辑活动表单
const request = require('../../utils/request');
const usersMock = require('../../utils/mock/users');

// 类型 / 费用 / 状态选项（WXML 只绑定选项数组，不做函数调用）
const TYPE_OPTIONS = [
  { key: 'classic', name: '经典盲盒局', desc: '经典局 · 随机用餐体验' },
  { key: 'theme', name: '主题盲盒局', desc: '月卡专属 · 主题活动' }
];
const COVER_OPTIONS = [
  '🐹', '🥟', '🍳', '🌶️', '🍶', '🍣', '🍜', '🍕', '🍔', '🥗',
  '🎉', '🕵️', '🚴', '🎷', '🎃', '🧘', '🎲', '☕', '🎬', '🎤'
];
const FEE_OPTIONS = [
  { key: 'free', name: '免费' },
  { key: 'aa', name: 'AA 人均' },
  { key: 'fixed', name: '固定人均' },
  { key: 'custom', name: '自定义' }
];
const STATUS_OPTIONS = [
  { key: 'open', name: '报名中' },
  { key: 'closed', name: '已截止' }
];

const pad = (n) => (n < 10 ? '0' + n : '' + n);

Page({
  data: {
    id: '',
    isEdit: false,
    typeOptions: TYPE_OPTIONS,
    coverOptions: COVER_OPTIONS,
    // picker 组件需要纯字符串数组，选中值通过 feeTypeIndex/statusIndex 映射回 key
    feeLabels: FEE_OPTIONS.map((item) => item.name),
    statusLabels: STATUS_OPTIONS.map((item) => item.name),

    // 表单值
    title: '',
    type: 'classic',
    cover: '🐹',
    themeTagsText: '',
    date: '',
    time: '18:30',
    location: '',
    feeTypeIndex: 0,
    feeAmount: '',
    feeCustomText: '', // 费用类型为「自定义」时的手动说明
    maxCount: 6,
    statusIndex: 0,
    desc: '',
    // 活动介绍配图（最多 6 张，云模式存 cloud:// fileID，Mock 模式存本地持久路径）
    descImages: [],
    descImageCount: 0,
    uploadingImage: false,
    // 月卡 / 学生专属开关
    vip: false,
    studentOnly: false,
    q1Label: '',
    q1Options: '',
    q2Label: '',
    q2Options: '',

    // 随遇盲盒局报名信息设置
    locText: '',
    minSelect: 3,
    priceText: '',
    dietaryEnabled: true,
    dietaryOptText: '',

    // 编辑态信息
    membersCount: 0, // 已报名人数（人数上限下限提示）
    minMaxCount: 2,
    saving: false
  },

  onLoad(options) {
    // 实时管理员鉴权
    if (!usersMock.currentAdmin()) {
      wx.showToast({ title: '无管理员权限', icon: 'none' });
      setTimeout(() => {
        wx.navigateBack({ delta: 1, fail: () => {
          wx.switchTab({ url: '/pages/index/index' });
        }});
      }, 600);
      return;
    }

    // 默认日期为明天
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const defaultDate = tomorrow.getFullYear() + '-' +
      pad(tomorrow.getMonth() + 1) + '-' + pad(tomorrow.getDate());
    this.setData({ date: defaultDate });

    if (options && options.id) {
      this.setData({ id: options.id, isEdit: true });
      wx.setNavigationBarTitle({ title: '修改活动' });
      this.loadActivity(options.id);
    } else {
      wx.setNavigationBarTitle({ title: '创建活动' });
    }
  },

  /* ---------------- 拉取活动并回填 ---------------- */
  loadActivity(id) {
    wx.showLoading({ title: '加载中…', mask: true });
    request.get('/activities/' + id).then((activity) => {
      wx.hideLoading();
      const d = new Date(activity.startTime);
      const feeIndex = FEE_OPTIONS.findIndex((item) => item.key === activity.fee.type);
      // 满员状态由人数自动计算，编辑时选择器只暴露 报名中/已截止
      const statusIndex = activity.status === 'closed' ? 1 : 0;

      const questions = activity.questions || [];
      const q1 = questions[0] || {};
      const q2 = questions[1] || {};

      // 报名信息设置回填
      const signupConfig = activity.signupConfig || {};

      this.setData({
        title: activity.title,
        type: activity.type,
        cover: activity.cover || '🐹',
        themeTagsText: (activity.themeTags || []).join('，'),
        date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
        time: pad(d.getHours()) + ':' + pad(d.getMinutes()),
        location: activity.location,
        feeTypeIndex: feeIndex > -1 ? feeIndex : 0,
        feeAmount: activity.fee.amount ? String(activity.fee.amount) : '',
        feeCustomText: activity.fee.type === 'custom' ? (activity.fee.text || '') : '',
        maxCount: activity.maxCount,
        statusIndex: statusIndex,
        desc: activity.desc || '',
        descImages: Array.isArray(activity.descImages) ? activity.descImages.slice(0, 6) : [],
        descImageCount: Array.isArray(activity.descImages) ? Math.min(activity.descImages.length, 6) : 0,
        vip: !!activity.vip,
        studentOnly: !!activity.studentOnly,
        q1Label: q1.label || '',
        q1Options: (q1.options || []).join('，'),
        q2Label: q2.label || '',
        q2Options: (q2.options || []).join('，'),
        locText: (signupConfig.locations || []).join('，'),
        minSelect: signupConfig.minSelect || 3,
        priceText: (signupConfig.prices || []).join('，'),
        dietaryEnabled: signupConfig.dietaryEnabled !== false,
        dietaryOptText: (signupConfig.dietaryOptions || []).join('，'),
        membersCount: activity.joinedCount,
        minMaxCount: Math.max(2, activity.joinedCount)
      });
    }).catch((err) => {
      wx.hideLoading();
      wx.showToast({ title: err.message || '活动加载失败', icon: 'none' });
    });
  },

  /* ---------------- 表单交互 ---------------- */
  onTypeTap(e) {
    const t = e.currentTarget.dataset.type;
    // type=theme 强制开启 vip（主题盲盒局为月卡专属）
    const patch = { type: t };
    if (t === 'theme') {
      patch.vip = true;
    }
    this.setData(patch);
  },
  onCoverTap(e) {
    this.setData({ cover: e.currentTarget.dataset.cover });
  },
  onTitleInput(e) {
    this.setData({ title: e.detail.value });
  },
  onTagsInput(e) {
    this.setData({ themeTagsText: e.detail.value });
  },
  onLocationInput(e) {
    this.setData({ location: e.detail.value });
  },
  onFeeAmountInput(e) {
    // 仅允许数字与小数点
    this.setData({ feeAmount: e.detail.value.replace(/[^\d.]/g, '') });
  },
  onFeeCustomInput(e) {
    // 自定义费用说明：限 20 字
    this.setData({ feeCustomText: e.detail.value.slice(0, 20) });
  },
  onDescInput(e) {
    this.setData({ desc: e.detail.value });
  },

  /* ---------------- 活动介绍配图 ---------------- */
  // 选择图片并上传（最多 6 张）
  onChooseDescImage() {
    const remain = 6 - this.data.descImages.length;
    if (remain <= 0) {
      wx.showToast({ title: '最多上传 6 张图片', icon: 'none' });
      return;
    }
    if (this.data.uploadingImage) {
      wx.showToast({ title: '图片上传中，请稍候', icon: 'none' });
      return;
    }
    wx.chooseMedia({
      count: remain,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const files = (res.tempFiles || []).map((f) => f.tempFilePath).filter(Boolean);
        if (!files.length) return;
        if (request.USE_CLOUD) {
          // 云模式：逐张上传到云存储，<image> 可直接渲染 cloud:// fileID
          this.uploadDescImages(files, 0, []);
        } else {
          // Mock 模式：保存为本地持久文件，单设备演示
          const fs = wx.getFileSystemManager();
          let pending = files.length;
          const saved = [];
          files.forEach((tempFilePath) => {
            fs.saveFile({
              tempFilePath: tempFilePath,
              success: (r) => saved.push(r.savedFilePath),
              fail: () => saved.push(tempFilePath),
              complete: () => {
                pending -= 1;
                if (pending === 0) this.appendDescImages(saved);
              }
            });
          });
        }
      }
    });
  },

  // 云存储逐张串行上传，避免并发冲突
  uploadDescImages(files, index, done) {
    if (index >= files.length) {
      this.appendDescImages(done);
      return;
    }
    this.setData({ uploadingImage: true });
    wx.showLoading({ title: '上传图片 ' + (index + 1) + '/' + files.length, mask: true });
    const tempFilePath = files[index];
    const ext = (tempFilePath.split('.').pop() || 'jpg').split('?')[0];
    const cloudPath = 'activity-desc/' + Date.now() + '_' +
      Math.floor(Math.random() * 1000) + '_' + index + '.' + ext;
    wx.cloud.uploadFile({
      cloudPath: cloudPath,
      filePath: tempFilePath,
      success: (upRes) => {
        done.push(upRes.fileID);
      },
      fail: (err) => {
        console.error('[activity-desc] 云存储上传失败', err);
        wx.showToast({ title: '第 ' + (index + 1) + ' 张图片上传失败', icon: 'none' });
      },
      complete: () => {
        wx.hideLoading();
        this.setData({ uploadingImage: false });
        this.uploadDescImages(files, index + 1, done);
      }
    });
  },

  appendDescImages(urls) {
    const images = this.data.descImages.concat(urls).slice(0, 6);
    this.setData({ descImages: images, descImageCount: images.length });
  },

  // 删除已选配图
  onRemoveDescImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (isNaN(index)) return;
    const images = this.data.descImages.slice();
    images.splice(index, 1);
    this.setData({ descImages: images, descImageCount: images.length });
  },

  // 预览大图（云 fileID 需先换取临时链接）
  onPreviewDescImage(e) {
    const index = Number(e.currentTarget.dataset.index);
    const urls = this.data.descImages;
    if (isNaN(index) || !urls[index]) return;
    const cloudIds = urls.filter((u) => String(u).indexOf('cloud://') === 0);
    if (cloudIds.length && wx.cloud && wx.cloud.getTempFileURL) {
      wx.cloud.getTempFileURL({
        fileList: cloudIds,
        success: (res) => {
          const map = {};
          (res.fileList || []).forEach((f) => { map[f.fileID] = f.tempFileURL; });
          const httpUrls = urls.map((u) => map[u] || u);
          wx.previewImage({ current: httpUrls[index], urls: httpUrls });
        },
        fail: () => wx.previewImage({ current: urls[index], urls: urls })
      });
    } else {
      wx.previewImage({ current: urls[index], urls: urls });
    }
  },
  onDateChange(e) {
    this.setData({ date: e.detail.value });
  },
  onTimeChange(e) {
    this.setData({ time: e.detail.value });
  },
  onFeeTypeChange(e) {
    this.setData({ feeTypeIndex: Number(e.detail.value) });
  },
  onStatusChange(e) {
    this.setData({ statusIndex: Number(e.detail.value) });
  },

  onVipToggle() {
    // type=theme 活动强制 vip=true，不允许关闭
    if (this.data.type === 'theme') return;
    const vip = !this.data.vip;
    this.setData({ vip: vip });
    // 切到非 vip 时，强制关闭 studentOnly
    if (!vip) {
      this.setData({ studentOnly: false });
    }
  },
  onStudentOnlyToggle() {
    this.setData({ studentOnly: !this.data.studentOnly });
  },
  onQ1LabelInput(e) { this.setData({ q1Label: e.detail.value }); },
  onQ1OptionsInput(e) { this.setData({ q1Options: e.detail.value }); },
  onQ2LabelInput(e) { this.setData({ q2Label: e.detail.value }); },
  onQ2OptionsInput(e) { this.setData({ q2Options: e.detail.value }); },

  // 随遇盲盒局报名信息设置
  onLocTextInput(e) { this.setData({ locText: e.detail.value }); },
  onMinSelectInput(e) {
    const val = parseInt(e.detail.value, 10);
    this.setData({ minSelect: isNaN(val) ? '' : val });
  },
  onPriceTextInput(e) { this.setData({ priceText: e.detail.value }); },
  onDietaryToggle() { this.setData({ dietaryEnabled: !this.data.dietaryEnabled }); },
  onDietaryOptInput(e) { this.setData({ dietaryOptText: e.detail.value }); },

  // 人数上限：文本框手动输入（2~100），失焦时收敛到合法范围
  onMaxCountInput(e) {
    const raw = String(e.detail.value || '').replace(/\D/g, '').slice(0, 3);
    this.setData({ maxCount: raw === '' ? '' : parseInt(raw, 10) });
  },
  onMaxCountBlur() {
    const val = parseInt(this.data.maxCount, 10);
    if (isNaN(val) || val < 2) {
      wx.showToast({ title: '人数上限至少为 2 人', icon: 'none' });
      this.setData({ maxCount: Math.max(2, this.data.minMaxCount) });
      return;
    }
    if (val < this.data.minMaxCount) {
      wx.showToast({
        title: this.data.isEdit && this.data.membersCount >= 2
          ? '不能少于已报名人数'
          : '人数上限至少为 2 人',
        icon: 'none'
      });
      this.setData({ maxCount: this.data.minMaxCount });
      return;
    }
    if (val > 100) {
      wx.showToast({ title: '人数上限最多 100 人', icon: 'none' });
      this.setData({ maxCount: 100 });
      return;
    }
    this.setData({ maxCount: val });
  },

  /* ---------------- 保存 ---------------- */
  // 解析主题标签输入（逗号/中文逗号/空格分隔），去重去空
  parseTags(text) {
    const seen = {};
    return String(text || '')
      .split(/[,，\s]+/)
      .map((tag) => tag.trim())
      .filter((tag) => tag && !seen[tag] && (seen[tag] = true))
      .slice(0, 5);
  },

  buildPayload() {
    // iOS 兼容：使用「斜杠日期 + 空格时间」构造时间戳
    const startTime = new Date(this.data.date.replace(/-/g, '/') + ' ' + this.data.time + ':00').getTime();
    const feeType = FEE_OPTIONS[this.data.feeTypeIndex].key;
    const isTeamBasedType = this.data.type === 'classic' || this.data.type === 'theme';

    // 组装问卷（同频限定局可填）
    const questions = [];
    if (this.data.q1Label.trim()) {
      questions.push({ label: this.data.q1Label.trim(), optionsText: this.data.q1Options });
    }
    if (this.data.q2Label.trim()) {
      questions.push({ label: this.data.q2Label.trim(), optionsText: this.data.q2Options });
    }

    return {
      title: this.data.title.trim(),
      type: this.data.type,
      cover: this.data.cover,
      themeTags: this.parseTags(this.data.themeTagsText),
      startTime: startTime,
      // location：classic/theme 活动由管理员组队时为每个小队单独配置地址，
      // 创建活动时不再强制填，这里保留原活动值（编辑态）或空串（新建）
      location: isTeamBasedType ? '' : this.data.location.trim(),
      feeType: feeType,
      feeAmount: feeType === 'free' || feeType === 'custom' ? 0 : Number(this.data.feeAmount) || 0,
      feeText: feeType === 'custom' ? this.data.feeCustomText.trim() : '',
      maxCount: this.data.maxCount,
      status: STATUS_OPTIONS[this.data.statusIndex].key,
      desc: this.data.desc.trim(),
      descImages: this.data.descImages.slice(0, 6),
      vip: this.data.type === 'theme' ? true : this.data.vip,
      // 学生专属：classic 或 vip=true 的盲盒局可设
      studentOnly: (this.data.type === 'classic' || (this.data.type === 'theme' && this.data.vip)) && this.data.studentOnly,
      questions: questions,
      // 随遇盲盒局报名信息设置
      signupConfig: {
        locations: this.parseTags(this.data.locText),
        minSelect: this.data.minSelect,
        prices: this.parseTags(this.data.priceText),
        dietaryEnabled: this.data.dietaryEnabled,
        dietaryOptions: this.parseTags(this.data.dietaryOptText)
      }
    };
  },

  onSave() {
    if (this.data.saving) return;
    if (this.data.uploadingImage) {
      wx.showToast({ title: '图片还在上传，请稍候', icon: 'none' });
      return;
    }

    // 前端基础校验（服务端 Mock 会再次校验）
    if (!this.data.title.trim()) {
      wx.showToast({ title: '请填写活动标题', icon: 'none' });
      return;
    }
    const isTeamBasedType = this.data.type === 'classic' || this.data.type === 'theme';
    if (!isTeamBasedType && !this.data.location.trim()) {
      wx.showToast({ title: '请填写活动地点', icon: 'none' });
      return;
    }
    if (!this.data.date || !this.data.time) {
      wx.showToast({ title: '请选择活动时间', icon: 'none' });
      return;
    }
    const maxCountVal = parseInt(this.data.maxCount, 10);
    if (isNaN(maxCountVal) || maxCountVal < 2) {
      wx.showToast({ title: '人数上限至少为 2 人', icon: 'none' });
      return;
    }
    if (maxCountVal > 100) {
      wx.showToast({ title: '人数上限最多 100 人', icon: 'none' });
      return;
    }
    if (this.data.isEdit && maxCountVal < this.data.membersCount) {
      wx.showToast({ title: '人数上限不能少于已报名人数', icon: 'none' });
      return;
    }
    const feeType = FEE_OPTIONS[this.data.feeTypeIndex].key;
    if (feeType === 'custom') {
      if (!this.data.feeCustomText.trim()) {
        wx.showToast({ title: '请填写自定义费用说明', icon: 'none' });
        return;
      }
    } else if (feeType !== 'free' && (!this.data.feeAmount || Number(this.data.feeAmount) <= 0)) {
      wx.showToast({ title: '请填写正确的费用金额', icon: 'none' });
      return;
    }
    if (this.data.type === 'theme' && this.parseTags(this.data.themeTagsText).length === 0) {
      wx.showToast({ title: '主题活动请至少填写 1 个主题标签', icon: 'none' });
      return;
    }
    if (this.data.type === 'classic') {
      const locs = this.parseTags(this.data.locText);
      const prices = this.parseTags(this.data.priceText);
      if (locs.length === 0) {
        wx.showToast({ title: '请填写至少 1 个可参与位置', icon: 'none' });
        return;
      }
      const minSel = Number(this.data.minSelect);
      if (!minSel || minSel < 1) {
        wx.showToast({ title: '请填写正确的最少选择数', icon: 'none' });
        return;
      }
      if (minSel > locs.length) {
        wx.showToast({ title: '最少选择数不能超过位置数量', icon: 'none' });
        return;
      }
      if (prices.length === 0) {
        wx.showToast({ title: '请填写至少 1 个期望餐费选项', icon: 'none' });
        return;
      }
    }

    const payload = this.buildPayload();
    this.setData({ saving: true });
    wx.showLoading({ title: this.data.isEdit ? '保存中…' : '创建中…', mask: true });

    const req = this.data.isEdit
      ? request.put('/admin/activities/' + this.data.id, payload)
      : request.post('/admin/activities', payload);

    req.then(() => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({
        title: this.data.isEdit ? '修改成功' : '创建成功',
        icon: 'success'
      });
      // 返回管理后台，其 onShow 会自动刷新列表
      setTimeout(() => {
        wx.navigateBack({ delta: 1 });
      }, 700);
    }).catch((err) => {
      wx.hideLoading();
      this.setData({ saving: false });
      wx.showToast({ title: err.message || '保存失败，请重试', icon: 'none' });
    });
  }
});
