// components/activity-card/index.js —— 活动卡片组件
// 展示：类型/状态、标题、主题标签、时间地点费用、人数进度、发起人
// 点击整卡 triggerEvent('tap', { id })
// 地址门禁（与订单详情口径一致）：本人已报名时，仅当入选（selected/matched）
// 且开场前 24 小时内才显示真实地点；未入选/未到解锁时间显示占位提示。
const format = require('../../utils/format');
const auth = require('../../utils/auth');

// 地址提前解锁时间：开场前 24 小时（2026.11 从 2h 调整到 24h）
const UNLOCK_LEAD_MS = 24 * 60 * 60 * 1000;

Component({
  properties: {
    activity: {
      type: Object,
      value: {}
    },
    // 是否隐藏底部报名进度与人数（我的页订单卡片不展示）
    hideProgress: {
      type: Boolean,
      value: false
    },
    // 是否隐藏右下角发起人信息（同频限定局列表不展示）
    hideHost: {
      type: Boolean,
      value: false
    },
    // 报名进度是否简化为「已报名 X 人」文案（同频限定局列表使用，不展示进度条与上限）
    simpleProgress: {
      type: Boolean,
      value: false
    },
    // 是否隐藏地址（同频限定局列表不展示具体地点）
    hideLocation: {
      type: Boolean,
      value: false
    }
  },
  data: {
    statusText: '',
    startTimeText: '',
    percentVal: 0,
    feeVal: '',
    // 地点展示文本：已报名且未解锁时为占位提示，解锁后为真实地点
    locationText: '',
    // 当前登录用户在该活动中的报名状态：'' / pending / selected / rejected
    myStatus: '',
    myStatusText: '',
    // 对外展示报名人数：管理员设置虚拟人数后用虚拟值，隐藏实际已报名人数
    joinedCountVal: 0,
    // 发起人头像是否为图片地址（cloud:// / https:// / wxfile:// / data:）
    hostIsImage: false
  },
  observers: {
    activity(activity) {
      if (!activity || !activity.id) return;
      // 计算当前用户的报名状态（首页/我的页通用）
      const me = auth.getCurrentUser();
      const myRecord = me && activity.members ? activity.members.find((m) => m.id === me.id) : null;
      let myStatus = myRecord ? (myRecord.status || 'pending') : '';
      // 状态归一，与详情页（订单口径）保持一致：
      // - 活动已截止：不存在"组队中"，未确定状态按失败展示
      // - 盲盒 matched 归入组队成功样式
      // 组队制活动（随遇盲盒局 / 同频限定局）按组队失败 failed，普通主题局按未入选 rejected
      const teamBased = activity.type === 'classic' || !!activity.vip;
      if (myStatus === 'pending' && activity.status === 'closed') {
        myStatus = teamBased ? 'failed' : 'rejected';
      }
      if (myStatus === 'matched') myStatus = 'selected';
      // 发起人头像可能是上传后的图片地址，直接当文本渲染会出现 cloud:// 乱码
      const hostAvatar = activity.host && activity.host.avatar ? activity.host.avatar : '';
      const hostIsImage = /^(cloud:|https?:\/\/|wxfile:|data:image)/i.test(hostAvatar);
      // 展示人数口径：管理员设置虚拟基数后，展示数随真实报名/取消同步增减
      const joinedCountVal = format.displayJoined(activity);
      // 地点门禁（组队制活动盲盒局/同频局一致）：
      // 组队成功(selected/matched) 且开场前 24 小时内才显示真实地点，组队中显示解锁占位，失败不显示；
      // 普通主题局不限制成员状态，24 小时窗口内直接展示地点。
      let locationText = activity.location || '';
      if (teamBased) {
        if (myStatus === 'selected') {
          const unlockAt = activity.startTime - UNLOCK_LEAD_MS;
          if (activity.vip) {
            // 同频限定局：卡片上始终不展示完整地址，引导进入详情页查看
            locationText = '组队成功，开场前 24 小时解锁地点';
          } else {
            locationText = Date.now() >= unlockAt
              ? (activity.location || '')
              : '开场前 24 小时解锁（' + format.formatDateTime(unlockAt) + '）';
          }
        } else if (myStatus === 'rejected' || myStatus === 'failed') {
          locationText = '';
        } else if (myStatus === 'pending') {
          locationText = '组队成功后，开场前 24 小时解锁地点';
        } else {
          // 未报名：不泄露真实地址，展示占位提示
          locationText = '报名组队成功后解锁地点';
        }
      }
      this.setData({
        statusText: format.statusText(activity.status),
        startTimeText: format.formatDateTime(activity.startTime),
        percentVal: format.percent(joinedCountVal, activity.maxCount),
        feeVal: activity.fee && activity.fee.text ? activity.fee.text : format.feeText(activity.fee),
        locationText: locationText,
        myStatus: myStatus,
        myStatusText: myStatus ? format.signupStatusText(myStatus) : '',
        joinedCountVal: joinedCountVal,
        hostIsImage: hostIsImage
      });
    }
  },
  methods: {
    onTap() {
      this.triggerEvent('tap', { id: this.properties.activity.id });
    }
  }
});
