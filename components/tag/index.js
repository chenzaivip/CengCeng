// components/tag/index.js —— 通用标签组件
// type 取值：theme 主题标签（橙）/ interest 兴趣标签（黄）/ accent 强调（橙红）
// selected：选中态（兴趣标签多选用）
Component({
  properties: {
    text: {
      type: String,
      value: ''
    },
    type: {
      type: String,
      value: 'interest'
    },
    selected: {
      type: Boolean,
      value: false
    }
  }
});
