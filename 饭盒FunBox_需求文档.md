# 饭盒时间 Fun Time 微信小程序 · 产品需求文档（PRD）

> 版本：v1.0　|　更新日期：2026-10-06　|　适用平台：微信小程序

---

## 一、产品概述

### 1.1 产品定位

「饭盒时间 Fun Time」是一款面向**校园年轻人**的**盲盒式干饭社交**微信小程序。用户通过随机匹配的方式认识志趣相投的搭子，共同参与线下聚餐/主题活动，解决"一个人吃饭无聊、想认识新朋友但破冰困难"的痛点。

核心差异化：
- **盲盒机制**：随遇盲盒局随机匹配用餐伙伴，地点开场前 2 小时才解锁，充满惊喜感
- **自画像人设**：17 题问卷生成一句话人设，辅助同频匹配
- **双轨产品**：随遇盲盒局（低门槛、单次付费）+ 同频限定局（月卡专属、主题社交）

### 1.2 目标用户

| 人群 | 特征 | 核心诉求 |
|------|------|---------|
| 在校大学生 / 毕业 3 年内青年 | 18~28 岁，社交需求强，愿意尝试新鲜事物 | 低成本认识新朋友、不尬聊的线下社交 |
| 美食爱好者 | 喜欢探店、尝试不同菜系 | 有人陪吃、拓展美食地图 |
| 社恐但想社交的人 | 破冰困难，需要结构化社交场景 | 有主题/有规则的安全社交环境 |

### 1.3 用户角色

| 角色 | 说明 | 权限 |
|------|------|------|
| 普通用户 | 注册登录后的标准用户 | 报名活动、查看订单、编辑资料、参与自画像 |
| 月卡会员 | 购买 ¥29/30 月卡的用户 | 随遇盲盒局不限次、可报名同频限定局 |
| 永久会员 | `vipPermanent` 标记的用户 | 等同月卡会员，无到期时间 |
| 管理员 (admin) | 官方运营人员 | 发布/编辑/删除活动、查看报名成员、管理用户、设置展示人数、发消息、管理 Banner/月卡 |
| 超级管理员 (super) | 最高权限 | 管理员全部权限 + 管理管理员账号 |

---

## 二、核心业务模型

### 2.1 产品形态与定价

| 产品 | 说明 | 价格 |
|------|------|------|
| 随遇盲盒局（classic） | 随机匹配用餐伙伴的经典局，首次参与免费 | 首次免费 / 单次 ¥19 / 月卡期内不限次 |
| 同频限定局（theme/vip） | 主题化高阶社交活动，需月卡 | 月卡 ¥29/30 天 |
| 月卡 | 期内盲盒局不限次 + 限定局随心报 | ¥29 / 30 天 |

### 2.2 活动类型

| 类型 | 标识 | 特点 | 报名门槛 |
|------|------|------|---------|
| 随遇盲盒局 | `type: classic` | 随机匹配，开场前 2 小时解锁地点 | 免费（首次）/ ¥19 / 月卡 |
| 同频限定局 | `type: theme`, `vip: true` | 主题明确，带专项问卷 | 月卡会员专属 |

### 2.3 订单状态流转

```
matching（组队中）→ grouped（组队成功）→ ongoing（进行中）→ finished（已结束）
        ↓                ↓
     cancelled        cancelled（按退改规则退款）
```

### 2.4 关键业务规则

1. **报名门禁链**（首次组局必须依次通过）：
   登录 → 资料完善（手机号+性别）→ 新手公约同意 → 自画像问卷 → 报名

2. **签到规则**：
   - 签到窗口：开场前 1 小时 ~ 开场后 30 分钟
   - 签到方式：`wx.getLocation` 获取经纬度上传
   - 已签到后不可取消报名

3. **取消/退改规则**：
   - 组队中 / 开场 24 小时前取消：全额退款
   - 开场前 24~2 小时取消：退 50% + 扣信誉分 10
   - 开场前 2 小时内取消：不退 + 扣信誉分 10

4. **性别仅可修改一次**：注册/完善时选定后，修改一次即锁定

5. **展示报名人数**：管理员可人为设置 `displayJoinedCount`，用于运营展示（未设置时跟随实际报名人数）

---

## 三、页面与功能模块

### 3.1 页面清单

| # | 页面 | 路径 | 说明 |
|---|------|------|------|
| 1 | 启动欢迎页 | `pages/welcome` | 品牌展示，2.4s 自动跳首页 |
| 2 | 首页 | `pages/index` | TabBar，Banner + 两大核心入口 + 价格权益 |
| 3 | 消息 | `pages/message` | TabBar，活动通知/组局进展/系统消息 |
| 4 | 我的 | `pages/mine` | TabBar，个人信息、会员、活动记录、管理入口 |
| 5 | 登录 | `pages/login` | 微信一键登录 / 手机号+密码登录注册 |
| 6 | 资料完善 | `pages/profile-complete` | 强制补齐手机号+性别 |
| 7 | 资料编辑 | `pages/profile-edit` | 头像/昵称/性别/简介/兴趣标签 |
| 8 | 随遇盲盒局 | `pages/blindbox` | classic 活动列表 + 报名入口 |
| 9 | 同频志趣专区 | `pages/zone` | VIP 活动列表，按分类筛选 |
| 10 | 活动详情 | `pages/activity-detail` | 活动信息 + 报名 + 订单整合 + 签到/取消 |
| 11 | 就餐偏好 | `pages/dining-pref` | 盲盒局报名：位置/餐费/忌口 |
| 12 | 报名确认 | `pages/signup-confirm` | 就餐偏好确认 + 须知 |
| 13 | 新手公约 | `pages/convention` | 首次报名强制同意 |
| 14 | 自画像问卷 | `pages/portrait` | 17 题 4 页，生成人设 |
| 15 | 自画像结果 | `pages/portrait-result` | 一句话人设展示 |
| 16 | 智能匹配 | `pages/match` | 同频搭子 + 志趣活动推荐 |
| 17 | 我的订单 | `pages/orders` | 全部/组队中/组队成功/已结束 |
| 18 | 订单详情 | `pages/order-detail` | 成团进度 + 二次确认报名 |
| 19 | 发布活动 | `pages/publish` | 管理员发布活动（简化表单） |
| 20 | 现场 | `pages/scene` | 进行中/即将开始活动动态 |
| 21 | VIP 兑换 | `pages/vip-redeem` | 邀请码（预留） |
| 22 | 管理后台 | `pages/admin` | 活动管理 + 用户管理 |
| 23 | 活动编辑 | `pages/activity-edit` | 管理员创建/编辑活动 |
| 24 | 活动成员 | `pages/activity-members` | 查看报名成员、组队、取消 |
| 25 | 管理员账号 | `pages/admin-accounts` | 超级管理员管理管理员 |
| 26 | Banner 管理 | `pages/admin-banners` | 首页 Banner 增删改 |
| 27 | 群发消息 | `pages/admin-message` | 给用户发站内消息 |
| 28 | 用户编辑 | `pages/admin-user-edit` | 修改用户资料/信誉/会员 |
| 29 | 月卡管理 | `pages/admin-vip-cards` | 月卡/兑换码管理 |

### 3.2 全局设计规范

- **导航栏**：背景色 `#A8D8FF`，白色文字，标题"饭盒时间 Fun Time"
- **TabBar**：3 项（首页 / 消息 / 我的），未选中 `#9AA8B8`，选中 `#FF8C69`
- **主题色**：主色天蓝 `#5B9BFF`，强调珊瑚 `#FF8C69`，文字 `#3D4A60`
- **全局背景**：`linear-gradient(160deg, #B8E0FF → #D6ECFF → #FFF1E0 → #FFD9BC)`
- **卡片风格**：毛玻璃 `backdrop-filter: blur(18rpx)` + 白边 + 蓝色霓虹光晕

---

## 四、核心功能详细说明

### 4.1 启动欢迎页

- 展示品牌视觉（霓虹饭盒玻璃卡 + 漂浮图标）
- 2.4 秒后自动 `reLaunch` 到首页
- 轻触画面可立即跳过

### 4.2 首页

**元素组成**：
1. **顶部标题区**："饭盒时间 FunTime" + 副标题"校园盲盒搭子" + CSS 饭盒图标
2. **聚餐插画**：本地图片，加载失败回退 CSS 场景
3. **Banner 轮播**：管理员配置，点击跳转页面（tabBar 页用 switchTab，其余 navigateTo）
4. **登录引导**：未登录时展示"去登录"按钮
5. **两大核心入口卡片**：
   - 随遇盲盒局（立即开盲盒 → blindbox）
   - 同频限定局（进入志趣专区 → zone）
6. **价格权益卡**：首次免费 / 单次 ¥19 / 月卡 ¥29

**门禁**：onShow 时检查资料完善，未完善跳转 profile-complete

### 4.3 登录

**两种方式**：
1. **微信一键登录**：`wx.getUserProfile` 获取头像昵称 → `wx.login` 获取 code → POST `/user/login-wx`
2. **手机号登录/注册**：
   - 登录：手机号 + 密码
   - 注册：手机号 + 密码 + 确认密码 + 性别（必选）
   - 校验：手机号正则 `^1[3-9]\d{9}$`，密码 ≥ 6 位

**登录成功后**：
- 若资料未完善（缺手机号/性别）→ 跳转 profile-complete
- 否则按 redirect 回跳，默认进首页

### 4.4 资料完善（强制）

- 补齐**手机号** + **性别**，完成前不可跳过
- 校验：手机号正则、性别必选
- 提交后写入用户，回跳来源页

### 4.5 资料编辑

- **头像**：`wx.chooseMedia` 选择，云模式上传云存储，Mock 模式保存本地文件
- **昵称**：必填
- **性别**：仅可修改一次，改过即锁定
- **简介**：自由文本
- **兴趣标签**：预设 14 个 + 自定义（最多 8 个，每个 ≤ 8 字）
- **自画像入口**：已有结果 → 结果页；否则 → 问卷页

### 4.6 随遇盲盒局

**列表**：
- 拉取 `type=classic, status=open` 的活动
- 仅展示距开始时间 ≤ 24 小时的活动
- 展示：日期、星期、时间、报名截止文案、费用、展示报名人数

**报名流程**：
```
点击报名 → 登录校验 → 公约校验(未同意跳公约) → 自画像校验(未完成跳问卷) → 就餐偏好页
```
- 公约/问卷完成后返回本页，`onShow` 自动续接报名流程

### 4.7 同频志趣专区

- 拉取 `vip=true` 的活动
- 按分类筛选（全部 + 动态分类）
- 非月卡用户点击活动 → 引导开通月卡（¥29/30天）
- 月卡用户可正常报名

### 4.8 活动详情

**信息展示**：封面、标题、状态、时间、地点、人数、费用、标签、描述、成员列表

**报名逻辑**（按活动类型分流）：

| 类型 | 流程 |
|------|------|
| classic（盲盒局） | 公约校验 → 就餐偏好页（收集位置/餐费/忌口） |
| theme（限定局） | 月卡校验 → 专项问卷填写 → 公约校验 → 确认提交 |

**订单整合**（已报名用户）：
- 展示订单状态、组队进度、我的报名信息
- **签到按钮**：开场前 1 小时 ~ 开场后 30 分钟可点击，调用 `wx.getLocation`
- **取消按钮**：组队中/开场前可取消，按退改规则退款

**错误码处理**：
| code | 处理 |
|------|------|
| 1601 | 跳转公约页 |
| 1607 | 跳转自画像问卷 |
| 1603 | 引导开通月卡 |
| 1604 | 提示完成专项问卷 |
| 1605 | 提示已报名，刷新详情 |
| 1004 | 弹窗展示无法报名原因 |
| 1005 | 跳转资料完善页 |

### 4.9 就餐偏好（盲盒局报名专用）

**收集项**：
1. **位置选择**：多选（至少 minSelect 个），可排序（前移/后移/移除）
2. **餐费选择**：单选（如 150 以下 / 150-250 / 250 以上）
3. **忌口**：开关 + 多选预设 + 自定义文本

**提交**：暂存到 `app.signupDraft` → 跳转报名确认页

### 4.10 报名确认

- 展示就餐偏好摘要（位置/餐费/忌口）
- 展示 4 条须知（改期退款、邀请函、现场签到、到场准备）
- 确认后 POST `/orders`（带 signupAnswers）→ 跳转活动详情

### 4.11 新手公约

- 首次报名强制同意
- 勾选后 POST `/user/agree-convention`
- 同意后返回上一页，由上一页 onShow 续接报名

### 4.12 自画像问卷

- **17 题，分 4 页**，题型：单选 / 多选 / 自由文本
- 题目涵盖：MBTI、饭局角色、反感行为、社交目的、搭子特质、爱好、话题、休息方式、聊天风格、深度话题、回避话题、饮食忌口、预算、菜系、时段、饮品、特别说明
- 提交后由 `portrait-match.js` 确定性生成一句话人设 + 图片
- 完成后标记 `portraitDone`，后续报名不再拦截

### 4.13 智能匹配

- 拉取 `/recommend`，返回同频搭子列表 + 推荐活动列表
- "换一批"按钮通过 seed 刷新
- 点击活动卡片 → 活动详情

### 4.14 我的订单

- 分组筛选：全部 / 组队中 / 组队成功 / 已结束
- 点击订单 → 订单详情（有 activityId 则跳转活动详情）

### 4.15 订单详情

- **正常模式**：展示订单详情（盲盒局等无 activityId 的订单在此页展示）
- **二次确认模式**（`?confirm=1`）：确认报名后创建订单
- 取消订单功能

### 4.16 消息中心

**分类**：全部 / 活动通知 / 组局进展 / 系统消息

**功能**：
- 点击消息 → 弹窗展示完整内容 + 标记已读
- 一键已读全部
- 单条已读
- 未读消息同步 TabBar 角标（索引 1）

### 4.17 我的

**模块**：
1. **用户信息卡**：头像、昵称、性别、信誉分、会员状态
2. **功能入口**：编辑资料、我的饭局记录、（管理员）我发起的、VIP 月卡、邀请有礼、管理后台
3. **活动记录**：
   - 我参与的（所有用户）
   - 我发起的（仅管理员）
4. **退出登录**

**会员逻辑**：
- 非会员点击 VIP → 弹窗确认开通（¥29/30天）
- 会员点击 VIP → 弹窗展示有效期

### 4.18 现场

- 聚合进行中 + 即将开始的活动动态
- 点击 → 活动详情

### 4.19 管理员后台

**活动管理**：
- 活动列表（全部类型/状态）
- 创建活动 → activity-edit
- 编辑活动 → activity-edit
- 删除活动（二次确认）
- 修改展示报名人数（`displayJoinedCount`）
- 查看报名成员 → activity-members

**用户管理**：
- 用户列表（角色、手机/微信、标签、自画像状态）
- 编辑用户 → admin-user-edit
- 发送消息 → admin-message
- 禁止/恢复报名（`banned` 字段）

**其他入口**（仅管理员）：
- 管理员账号管理（仅 super）
- Banner 管理
- 月卡管理

### 4.20 活动编辑（管理员）

**表单字段**：
- 标题、类型（classic/theme）、封面 emoji、主题标签
- 日期、时间、地点
- 费用类型（免费/AA人均/固定人均）+ 金额
- 人数上限、状态（报名中/已截止）
- 描述
- **theme 专属**：是否 VIP、专项问卷（最多 2 题，每题 label + options）
- **classic 专属**：报名信息设置（位置选项、最小选择数、餐费选项、忌口开关+选项）

### 4.21 活动成员（管理员）

- 展示活动报名成员列表（含报名信息：位置/餐费/忌口）
- 组队功能：创建小队、添加成员、重命名小队
- 取消指定成员报名
- 查看成员手机号

---

## 五、技术架构

### 5.1 技术栈

| 层级 | 技术 |
|------|------|
| 前端框架 | 微信小程序原生框架（WXML + WXSS + JS） |
| 数据层 | 双模式：本地 Mock（`utils/mock/*`）/ 微信云开发（云函数 + 云数据库 + 云存储） |
| 请求封装 | `utils/request.js`（统一路由表，Mock/云/自建后端可切换） |
| 状态管理 | `app.globalData.userInfo` + 本地缓存 `fb_current_user_v1` |

### 5.2 目录结构

```
funbox/
├── app.js / app.json / app.wxss        # 全局逻辑与配置
├── pages/                               # 29 个页面
│   ├── welcome/ index/ message/ mine/   # TabBar + 启动页
│   ├── login/ profile-complete/ profile-edit/  # 账号体系
│   ├── blindbox/ zone/ activity-detail/ # 活动浏览与报名
│   ├── dining-pref/ signup-confirm/     # 盲盒局报名流程
│   ├── convention/ portrait/ portrait-result/  # 报名门禁
│   ├── match/ orders/ order-detail/ scene/  # 匹配与订单
│   ├── publish/ vip-redeem/             # 发布与兑换
│   └── admin*/ activity-edit/ activity-members/  # 管理后台
├── components/                          # 公共组件
│   ├── activity-card/ tag/ empty-state/ member-avatar/
├── utils/
│   ├── request.js      # 统一请求封装（Mock/云/后端切换）
│   ├── auth.js         # 登录态与门禁
│   ├── format.js       # 时间/状态/费用格式化
│   ├── avatar.js       # 头像处理
│   ├── portrait-questions.js  # 自画像题库
│   ├── portrait-match.js      # 人设生成算法
│   ├── cloud-config.js        # 云开发配置
│   └── mock/                  # 本地 Mock 数据
└── assets/                      # 静态资源
```

### 5.3 请求层设计

`utils/request.js` 通过路由表统一分发：

```javascript
// 切换数据来源
const USE_CLOUD = !!cloudConfig.USE_CLOUD;  // true=云开发, false=本地Mock
const USE_MOCK = !USE_CLOUD;

// 路由表：[method + path, handler]
const ROUTES = [
  ['GET /activities', (payload) => activitiesMock.query(payload)],
  ['POST /orders', (payload) => ordersMock.createActivityOrder(...)],
  // ...
];
```

对接真实后端时：将 `USE_CLOUD` 设为 false 且不走 Mock，配置 `BASE_URL` 为线上域名即可，页面层无需改动。

### 5.4 通用组件

| 组件 | 用途 |
|------|------|
| `activity-card` | 活动卡片（列表复用） |
| `tag` | 标签（主题/兴趣/强调/选中态） |
| `empty-state` | 空状态占位 |
| `member-avatar` | 成员头像组 |

---

## 六、接口清单（Mock 路由表）

### 6.1 用户与认证

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/user/login-wx` | 微信一键登录 |
| POST | `/user/login` | 手机号密码登录 |
| POST | `/user/register` | 手机号注册 |
| POST | `/user/logout` | 退出登录 |
| GET | `/user` | 获取当前用户信息 |
| PUT | `/user` | 更新用户资料（头像/昵称/性别/简介/标签） |
| POST | `/user/agree-convention` | 同意新手公约 |
| POST | `/user/portrait` | 提交自画像问卷 |

### 6.2 活动

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/activities` | 活动列表（支持 type/status/vip/page/size） |
| GET | `/activities/:id` | 活动详情 |
| POST | `/activities/:id/signup` | 活动报名 |
| GET | `/my/activities` | 我的活动（relation=joined/created） |

### 6.3 盲盒局

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/blind/pool` | 盲盒匹配池状态 |
| POST | `/blind/signup` | 报名盲盒局 |

### 6.4 订单

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/orders` | 创建订单（activityId + answers/signupAnswers） |
| GET | `/orders` | 我的订单列表（group=all/matching/grouped/finished） |
| GET | `/orders/:id` | 订单详情 |
| POST | `/orders/:id/cancel` | 取消订单（退改+信誉） |
| POST | `/orders/:id/checkin` | 签到（经纬度） |

### 6.5 推荐与现场

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/recommend` | 同频搭子 + 推荐活动（seed） |
| GET | `/scenes` | 现场动态 |

### 6.6 消息

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/messages` | 消息列表（type 筛选） |
| POST | `/messages/:id/read` | 单条已读 |
| POST | `/messages/read-all` | 全部已读 |

### 6.7 月卡

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/month-card/buy` | 购买月卡 |

### 6.8 Banner

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/banners` | Banner 列表 |

### 6.9 管理员

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/admin/users` | 用户列表 |
| GET | `/admin/users/:id` | 用户详情 |
| PUT | `/admin/users/:id` | 编辑用户 |
| POST | `/admin/users/:id/ban` | 禁止/恢复报名 |
| GET | `/admin/activities` | 全部活动 |
| POST | `/admin/activities` | 创建活动 |
| PUT | `/admin/activities/:id` | 编辑活动 |
| DELETE | `/admin/activities/:id` | 删除活动 |
| PUT | `/admin/activities/:id/display-count` | 设置展示报名人数 |
| GET | `/admin/activities/:id/members` | 活动报名成员 |
| POST | `/admin/activities/:id/members/:uid/cancel` | 取消成员报名 |
| POST | `/admin/activities/:id/teams` | 创建小队 |
| GET | `/admin/banners` | Banner 管理列表 |
| POST | `/admin/banners` | 创建 Banner |
| PUT | `/admin/banners/:id` | 编辑 Banner |
| DELETE | `/admin/banners/:id` | 删除 Banner |
| POST | `/admin/messages/send` | 发送站内消息 |
| GET | `/admin/vip-cards` | 月卡列表 |
| POST | `/admin/vip-cards` | 创建月卡/兑换码 |

---

## 七、数据模型（核心实体）

### 7.1 User（用户）

```
{
  id: String,
  phone: String,              // 手机号
  nickname: String,           // 昵称
  avatar: String,             // 头像
  gender: 'male' | 'female',  // 性别
  genderModified: Boolean,    // 性别是否已修改过（锁定用）
  bio: String,                // 简介
  tags: String[],             // 兴趣标签
  role: 'user' | 'admin' | 'super',
  banned: Boolean,            // 是否被禁止报名
  reputation: Number,         // 信誉分
  conventionAgreedAt: Number, // 公约同意时间戳
  portraitDone: Boolean,      // 自画像是否完成
  portraitResult: {           // 一句话人设
    name: String,
    desc: String,
    image: String
  },
  monthCardExpireAt: Number,  // 月卡到期时间戳
  vipPermanent: Boolean,      // 是否永久会员
  adminNote: String           // 管理员备注
}
```

### 7.2 Activity（活动）

```
{
  id: String,
  title: String,
  type: 'classic' | 'theme',
  cover: String,              // emoji 封面
  category: String,           // 分类
  themeTags: String[],        // 主题标签
  startTime: Number,          // 开始时间戳
  location: String,           // 地点
  minCount: Number,           // 最小成团人数
  maxCount: Number,           // 人数上限
  joinedCount: Number,        // 实际报名人数
  displayJoinedCount: Number, // 展示报名人数（运营）
  fee: { type: 'free'|'aa'|'fixed', amount: Number, text: String },
  status: 'open' | 'full' | 'closed' | 'ongoing' | 'finished',
  vip: Boolean,               // 是否月卡专属
  desc: String,
  questions: [{ label, options }],  // theme 专项问卷
  signupConfig: {             // classic 报名信息配置
    locations: String[],
    minSelect: Number,
    prices: String[],
    dietaryEnabled: Boolean,
    dietaryOptions: String[]
  },
  members: [{ id, nickname, avatar, status, signupAnswers }],
  hostId: String              // 发起人（管理员）
}
```

### 7.3 Order（订单）

```
{
  id: String,
  userId: String,
  activityId: String,         // 盲盒局可能为空
  kind: 'activity' | 'blind',
  status: 'matching' | 'grouped' | 'ongoing' | 'finished' | 'cancelled',
  startTime: Number,
  fee: Number,                // 实付金额
  refundAmount: Number,       // 退款金额
  checkin: { time: Number, latitude: Number, longitude: Number },
  answers: Object,            // 专项问卷答案
  signupAnswers: {            // 就餐偏好
    locations: String[],
    price: String,
    dietary: { enabled, items, other }
  },
  teamId: String,             // 所属小队
  createdAt: Number
}
```

### 7.4 Message（消息）

```
{
  id: String,
  userId: String,
  type: 'activity' | 'group' | 'system',
  title: String,
  desc: String,
  read: Boolean,
  time: Number
}
```

---

## 八、非功能需求

### 8.1 性能

- 首屏加载 ≤ 2 秒
- 列表分页：每页 20~50 条
- 图片使用压缩模式上传

### 8.2 安全

- 登录态本地缓存 key：`fb_current_user_v1`
- 云模式下通过云端会话校验登录态，401 时清除缓存
- 管理员操作实时鉴权（每次 onShow 校验角色）
- 性别修改仅允许一次（后端强校验）

### 8.3 兼容性

- 微信基础库 ≥ 3.0
- 支持 `wx.getUserProfile`、`wx.chooseMedia`、`wx.getLocation` 等 API

### 8.4 权限

- `scope.userLocation`：活动签到记录位置
- `requiredPrivateInfos: getLocation`

---

## 九、待办 / 预留功能

| 功能 | 状态 | 说明 |
|------|------|------|
| 邀请有礼 / VIP 兑换 | 预留页 | vip-redeem 已有邀请码展示，邀请奖励逻辑待对接 |
| 真实支付 | Mock | 月卡购买走 Mock，需对接微信支付 |
| 地图导航 | Mock | activity-detail 中"打开位置"暂为 toast |
| 云开发全量切换 | 可配置 | cloud-config.js 中 `USE_CLOUD` 切换 |

---

*本文档基于当前代码实现梳理，后续功能迭代请同步更新。*
