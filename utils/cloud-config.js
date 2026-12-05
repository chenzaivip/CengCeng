// utils/cloud-config.js —— 微信云开发环境配置
//
// 部署步骤：
// 1. 在微信开发者工具打开「云开发」控制台，开通环境并复制环境 ID；
// 2. 把下面的 ENV_ID 替换为你的真实环境 ID；
// 3. 把 USE_CLOUD 改为 true，即从本地 Mock 切换到云端后端（页面代码无需改动）；
// 4. 右键 cloudfunctions 下的 api、initdb 两个云函数，依次「上传并部署：云端安装依赖」；
// 5. 首次打开小程序会自动播种演示数据；也可在云控制台对 initdb 执行一次「云端测试」重置数据。

module.exports = {
  // 是否启用云开发后端。false = 本地 Mock 单机演示；true = 云端多用户互通
  // 已启用云开发，数据在云端持久化、多用户实时互通
  USE_CLOUD: true,
  // 云开发环境 ID
  ENV_ID: 'cloud1-d8ger2g6bbcba30ef'
};
