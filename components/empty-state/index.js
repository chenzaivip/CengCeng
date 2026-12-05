// components/empty-state/index.js —— 空态/加载失败占位组件
Component({
  properties: {
    // 大号 emoji 图标（传入 image 时不展示）
    icon: {
      type: String,
      value: '🐹'
    },
    // 吉祥物图片地址（/assets/mascot/xxx.png），优先级高于 emoji 图标
    image: {
      type: String,
      value: ''
    },
    // 主文案
    title: {
      type: String,
      value: '暂时空空如也'
    },
    // 引导副文案
    desc: {
      type: String,
      value: ''
    },
    // 操作按钮文案，为空则不展示按钮
    actionText: {
      type: String,
      value: ''
    }
  },
  methods: {
    onAction() {
      // 点击按钮时通知父组件（如重试加载、去发起）
      this.triggerEvent('action');
    }
  }
});
