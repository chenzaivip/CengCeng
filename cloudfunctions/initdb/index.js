// cloudfunctions/initdb/index.js —— 数据库初始化
// 部署后在开发者工具中「云端测试」运行一次即可：
// 它会调用 api 云函数的内部 /system/seed 接口，清空并重建演示数据。
// 注意：会清空 users / activities / messages 三个集合，仅用于首次部署或重置演示环境。
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async () => {
  try {
    const res = await cloud.callFunction({
      name: 'api',
      data: {
        method: 'POST',
        url: '/system/seed',
        data: { token: 'funbox-seed-2026' }
      }
    });
    return { success: true, result: res.result };
  } catch (err) {
    return {
      success: false,
      message: (err && err.message) || '初始化失败，请确认 api 云函数已部署'
    };
  }
};
