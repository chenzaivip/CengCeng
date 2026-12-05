// pages/message/message.js —— 消息中心：活动通知 / 组局动态 / 系统消息
const request = require('../../utils/request');
const format = require('../../utils/format');
const auth = require('../../utils/auth');

// 分类元数据：图标、名称、左侧吉祥物形象（同一分类始终使用同一形象）
// - 活动通知：招手问候（报名/开饭/延期提醒）
// - 组局进展：友好微笑（伙伴动态/满员进展）
// - 系统消息：戴耳机的客服助手（系统通知/资料提醒）
const CATEGORY = {
  activity: { icon: '🎫', name: '活动通知', avatar: '/assets/brand/scene-no-activity.png' },
  group: { icon: '👥', name: '组局进展', avatar: '/assets/brand/scene-no-activity.png' },
  system: { icon: '🔔', name: '系统消息', avatar: '/assets/brand/scene-no-message.png' }
};

Page({
  data: {
    activeType: '', // 空字符串=全部
    filterList: [
      { key: '', name: '全部' },
      { key: 'activity', name: '活动通知' },
      { key: 'group', name: '组局进展' },
      { key: 'system', name: '系统消息' }
    ],
    list: [],
    loaded: false,
    // 自定义导航：状态栏高度 + 标题栏高度（与右上角胶囊按钮对齐）
    statusBarHeight: 20,
    navBarHeight: 44,
    popup: { visible: false, title: '', desc: '', typeName: '', timeText: '' }
  },

  onLoad() {
    // 计算自定义导航尺寸
    const sysInfo = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
    const statusBarHeight = sysInfo.statusBarHeight || 20;
    let navBarHeight = 44;
    // 胶囊按钮位置（存在时标题栏与其同高）
    if (wx.getMenuButtonBoundingClientRect) {
      const rect = wx.getMenuButtonBoundingClientRect();
      if (rect && rect.top) {
        navBarHeight = (rect.top - statusBarHeight) * 2 + rect.height;
      }
    }
    this.setData({ statusBarHeight: statusBarHeight, navBarHeight: navBarHeight });
  },

  onShow() {
    // 资料完善门禁：已登录但手机号/性别不完整时，强制跳转完善页
    if (!auth.requireCompleteProfile()) return;
    // 社交心愿门禁：首次登录后强制填写，未填写退出再进入仍会拦截
    if (!auth.requireSocialWish()) return;
    // 每次进入页面刷新（确保已读状态、红点同步）
    this.loadMessages();
  },

  onPullDownRefresh() {
    this.loadMessages(true);
  },

  /**
   * 加载消息并装饰展示字段
   */
  loadMessages(fromPull) {
    request.get('/messages', { type: this.data.activeType }).then(async (res) => {
      // 第一步：统一渲染字段
      const rawList = (res.list || []).map((src) => {
        const item = Object.assign({}, src);
        if (!item.id) item.id = item._id;
        return Object.assign(item, {
          icon: (CATEGORY[item.type] || {}).icon || '🔔',
          avatar: (CATEGORY[item.type] || {}).avatar || '/assets/brand/scene-no-activity.png',
          typeName: (CATEGORY[item.type] || {}).name || '消息',
          timeText: format.timeAgo(item.time)
        });
      });

      // 第二步：把云存储 fileID（cloud://...）转成临时 HTTPS 链接
      // <image src> 和 wx.previewImage 都只认 http/https/localfile
      let hasCloudFileId = false;
      const fileIds = [];
      rawList.forEach((msg) => {
        if (Array.isArray(msg.images)) {
          msg.images.forEach((url) => {
            if (typeof url === 'string' && url.indexOf('cloud://') === 0) {
              fileIds.push(url);
              hasCloudFileId = true;
            }
          });
        }
      });

      let list = rawList;
      if (hasCloudFileId && fileIds.length > 0) {
        try {
          const tempRes = await wx.cloud.getTempFileURL({ fileList: fileIds });
          const fileIdToUrl = {};
          (tempRes.fileList || []).forEach((f) => {
            if (f.fileID && f.tempFileURL) fileIdToUrl[f.fileID] = f.tempFileURL;
          });
          list = rawList.map((msg) => {
            if (!Array.isArray(msg.images)) return msg;
            // 只保留成功拿到 HTTPS 的图；没转成功的 fileID 直接剔除，
            // 避免 wx.previewImage 因 cloud:// 协议挂起
            const resolved = msg.images
              .map((u) => fileIdToUrl[u] || '')
              .filter((u) => typeof u === 'string' && /^https?:\/\//.test(u));
            return Object.assign({}, msg, { images: resolved });
          });
        } catch (e) {
          // getTempFileURL 整体失败：清空 images 数组，避免残留 cloud:// 让预览挂起
          console.warn('[message] getTempFileURL failed:', e && e.errMsg);
          list = rawList.map((msg) =>
            Object.assign({}, msg, { images: Array.isArray(msg.images) ? [] : (msg.images || []) })
          );
        }
      }

      this.setData({ list: list, loaded: true });
      // 同步 TabBar 未读角标
      if (res.unreadCount > 0) {
        wx.setTabBarBadge({
          index: 1,
          text: res.unreadCount > 99 ? '99+' : String(res.unreadCount),
          fail: () => {}
        });
      } else {
        wx.removeTabBarBadge({ index: 1, fail: () => {} });
      }
    }).catch(() => {
      this.setData({ loaded: true });
      wx.showToast({ title: '加载失败，请稍后重试', icon: 'none' });
    }).then(() => {
      if (fromPull) wx.stopPullDownRefresh();
    });
  },

  // 分段筛选切换
  onFilter(e) {
    const type = e.currentTarget.dataset.type;
    if (type === this.data.activeType) return;
    this.setData({ activeType: type });
    this.loadMessages();
  },

  /**
   * 点击消息：标记已读 + 弹窗展示完整内容
   */
  onTapMessage(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.list.find((item) => item.id === id);
    if (!target) return;
    // 打开弹窗
    this.setData({
      popup: {
        visible: true,
        id: target.id,
        title: target.title,
        desc: target.desc,
        typeName: target.typeName,
        timeText: target.timeText
      }
    });
    // 未读则标记已读
    if (!target.read) {
      request.post('/messages/' + id + '/read').then(() => {
        const list = this.data.list.map((item) => {
          if (item.id === id) return Object.assign({}, item, { read: true });
          return item;
        });
        this.setData({ list: list });
        this.refreshBadge();
      }).catch(() => {});
    }
  },

  // 一键已读
  onReadAll() {
    const unread = this.data.list.filter((item) => !item.read);
    if (unread.length === 0) {
      wx.showToast({ title: '暂无未读消息', icon: 'none' });
      return;
    }
    request.post('/messages/read-all').then(() => {
      const list = this.data.list.map((item) => Object.assign({}, item, { read: true }));
      this.setData({ list: list });
      this.refreshBadge();
      wx.showToast({ title: '已全部标记为已读', icon: 'success' });
    }).catch(() => {
      wx.showToast({ title: '网络异常，请稍后重试', icon: 'none' });
    });
  },

  // 单条标记已读（点击消息右侧「一键已读」按钮）
  onReadOne(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.list.find((item) => item.id === id);
    if (!target || target.read) return;
    request.post('/messages/' + id + '/read').then(() => {
      const list = this.data.list.map((item) => {
        if (item.id === id) return Object.assign({}, item, { read: true });
        return item;
      });
      this.setData({ list: list });
      this.refreshBadge();
    }).catch(() => {
      wx.showToast({ title: '网络异常，请稍后重试', icon: 'none' });
    });
  },

  // 长按消息：确认后删除
  onLongPressMessage(e) {
    const id = e.currentTarget.dataset.id;
    const target = this.data.list.find((item) => item.id === id);
    if (!target) return;
    wx.showActionSheet({
      itemList: ['删除该消息'],
      itemColor: '#E85A5A',
      success: (res) => {
        if (res.tapIndex === 0) this.confirmDelete(id);
      }
    });
  },

  // 消息详情弹窗内删除
  onDeletePopup() {
    const id = this.data.popup.id;
    if (!id) return;
    this.setData({ 'popup.visible': false });
    this.confirmDelete(id);
  },

  // 二次确认并执行删除
  confirmDelete(id) {
    wx.showModal({
      title: '删除消息',
      content: '删除后不可恢复，确定删除这条消息吗？',
      confirmText: '删除',
      confirmColor: '#E85A5A',
      success: (res) => {
        if (!res.confirm) return;
        request.del('/messages/' + id).then(() => {
          const list = this.data.list.filter((item) => item.id !== id);
          this.setData({ list: list });
          this.refreshBadge();
          wx.showToast({ title: '已删除', icon: 'success' });
        }).catch((err) => {
          // 透出云端具体原因（如旧版云函数返回「接口不存在」），便于定位
          wx.showToast({
            title: (err && err.message) || '删除失败，请稍后重试',
            icon: 'none'
          });
        });
      }
    });
  },

  // 关闭弹窗
  onClosePopup() {
    this.setData({ 'popup.visible': false });
  },
  onStopTap() {},

  // 重新查询未读数并更新 TabBar 红点（消息 tab 索引为 1）
  refreshBadge() {
    const unread = this.data.list.filter((item) => !item.read).length;
    if (unread > 0) {
      wx.setTabBarBadge({ index: 1, text: String(unread), fail: () => {} });
    } else {
      wx.removeTabBarBadge({ index: 1, fail: () => {} });
    }
  },

  onRetry() {
    this.loadMessages();
  },

  // 预览管理员发来的图片消息
  onPreviewImage(e) {
    const { src, list } = e.currentTarget.dataset;
    if (!list || list.length === 0) return;
    // 二次保险：只留 http/https，剔除可能残留的 cloud:// 或空串
    const safeList = list.filter((u) => typeof u === 'string' && /^https?:\/\//.test(u));
    if (safeList.length === 0) {
      wx.showToast({ title: '图片加载失败，请稍后重试', icon: 'none' });
      return;
    }
    // current 必须精确等于 urls 里的某一个（否则 wx.previewImage 会挂起）
    const current = safeList.indexOf(src) > -1 ? src : safeList[0];
    wx.previewImage({
      current: current,
      urls: safeList,
      fail: () => {
        wx.showToast({ title: '图片暂时无法预览', icon: 'none' });
      }
    });
  }
});
