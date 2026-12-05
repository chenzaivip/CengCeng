// components/member-avatar/index.js —— 报名成员头像组件
// 头像 avatar 支持两种形态：
// 1) 图片地址（http(s)、wxfile 临时文件、本地相对路径）→ image 渲染
// 2) emoji / 为空（取昵称首字）→ 圆形色块文字渲染
Component({
  properties: {
    member: {
      type: Object,
      value: {}
    },
    // 头像直径，单位 rpx
    size: {
      type: Number,
      value: 72
    },
    // 是否已签到：true 时头像右下角显示绿色签到标记
    checkedIn: {
      type: Boolean,
      value: false
    }
  },
  data: {
    isImage: false,
    display: '饭',
    fontSize: 36,
    genderClass: ''
  },
  observers: {
    'member, size': function (member, size) {
      this.updateView(member || {}, size || 72);
    }
  },
  lifetimes: {
    attached() {
      this.updateView(this.properties.member || {}, this.properties.size);
    }
  },
  methods: {
    updateView(member, size) {
      const avatar = member.avatar || '';
      // 命中图片地址规则才使用 image 组件，其余按 emoji/首字处理
      // 云存储 fileID / 网络图片 / 相册临时文件 / 本地图片资源路径
      const isCloudFile = /^cloud:\/\//.test(avatar);
      const isNetworkImage = /^https?:\/\//.test(avatar);
      const isTempFile = /^wxfile:\/\//.test(avatar) || /^blob:/.test(avatar);
      const isLocalImage = /^(\.\/|\.\.\/|\/)/.test(avatar) &&
        /\.(png|jpe?g|gif|webp|bmp)$/i.test(avatar);
      const isImage = isCloudFile || isNetworkImage || isTempFile || isLocalImage;

      let display;
      if (avatar && !isImage) {
        display = avatar;                 // emoji 头像
      } else if (member.nickname) {
        display = member.nickname.slice(0, 1); // 昵称首字兜底
      } else {
        display = '饭';
      }
      // 性别圆圈：male 蓝圈 / female 粉圈，未填写保持默认白圈
      let genderClass = '';
      if (member.gender === 'male') {
        genderClass = 'member-avatar--male';
      } else if (member.gender === 'female') {
        genderClass = 'member-avatar--female';
      }
      this.setData({
        isImage: isImage,
        display: display,
        fontSize: Math.round(size * 0.5),
        genderClass: genderClass
      });
    }
  }
});
