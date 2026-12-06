# 蹭蹭 CengCeng 小程序说明文档

> 文档版本：v2026.11.23（当前工作分支快照）
> 特性：有拼团 · 无菠萝团购 · 付费管理三态 · 活动延期修复 · 来源码编辑

---

## 一、项目概览

### 1.1 项目定位

**蹭蹭 CengCeng** 是一款面向都市年轻人的微信小程序组局/社交平台。用户可以创建或参与「经典盲盒局」「主题活动局」「拼团局」，通过小程序完成报名、支付、组队、线下见面的全流程。

### 1.2 核心价值

| 维度 | 描述 |
|---|---|
| **场景** | 约饭、看展、户外、桌游、运动等小型线下组局 |
| **玩法** | 盲盒随机配对（经典局）+ 主题定向招募（活动局）+ 拼团裂变 |
| **商业模式** | 次卡 19 元 / 月卡 29 元（可由管理员动态调价）+ 付费管理三态开关 |
| **差异化** | 无门槛参与（首次免费）+ 学生身份认证通道 |

### 1.3 技术栈

| 层 | 技术 |
|---|---|
| **前端** | 微信小程序原生（WXML + WXSS + JS） |
| **后端** | 微信云开发（云函数 Node.js + 云数据库 + 云存储） |
| **支付** | 微信支付小程序版（`wx.requestPayment`） |
| **Mock** | 前端内置 Mock 层（`utils/mock/*.js`），脱离云端可独立开发调试 |
| **UI** | 自定义 nav-bar / activity-card / member-avatar / tag / empty-state 组件 |

### 1.4 角色体系

| 角色 | 权限 | 识别方式 |
|---|---|---|
| **游客** | 浏览首页/活动列表，不能报名 | 未登录态 |
| **普通用户** | 报名/发布活动、购买月卡、查看消息 | 登录后有 users 集合记录 |
| **月卡会员** | 不限次参与所有活动（含主题局 vip 门禁） | `users.hasMonthCard=true` + `monthCardExpireAt` |
| **学生认证用户** | 发布活动、学生通道优惠（如有） | `users.studentVerified=true` |
| **管理员** | 全后台权限 | `users.role='admin'`（由 super 创建） |

---

## 二、页面地图（46 页）

### 2.1 TabBar 四首页

| Tab | 页面 | 路径 | 说明 |
|---|---|---|---|
| 🏠 组局 | 首页 | `pages/index/index` | 经典盲盒局列表 + 底部通栏会员引导 |
| 🎯 拼团 | 拼团页 | `pages/pintuan/pintuan` | Banner 轮播 + 图标区 + 第三部分 gallery（左 1 大 + 右 2 横版）+ 图标按钮区 |
| 💬 消息 | 消息中心 | `pages/message/message` | 系统通知 + 报名/支付/组队通知 |
| 👤 我的 | 个人中心 | `pages/mine/mine` | VIP 入口 + 订单 + 发布 + 设置 + 学生认证 |

### 2.2 用户端（未登录/登录流程）

| 页面 | 路径 | 说明 |
|---|---|---|
| 欢迎引导 | `pages/welcome/welcome` | 首次启动时的 3 页引导 |
| 一键登录 | `pages/login/login` | 微信登录入口（已废弃 getUserProfile，自动放行） |
| 个人资料补全 | `pages/profile-complete/profile-complete` | 昵称/头像/兴趣标签 |
| 个人资料编辑 | `pages/profile-edit/profile-edit` | 修改昵称/头像/标签 |
| 学生认证 | `pages/student-verify/student-verify` | 上传学生证照片 → 管理员审核 |
| 心愿/兴趣 | `pages/wish/wish` | 用户填写想参与的活动类型 |
| 匹配引导 | `pages/match/match` | 首次登录后的画像引导 |

### 2.3 组局核心流程

| 页面 | 路径 | 说明 |
|---|---|---|
| **首页（经典盲盒局列表）** | `pages/index/index` | 展示进行中的盲盒局卡片，底部通栏 `priceBar`（payMode=off 时隐藏） |
| **经典盲盒局列表（独立 Tab）** | `pages/blindbox/blindbox` | 底部 Tip `blindboxTipText`（payMode=off 时隐藏） |
| **场景选择** | `pages/scene/scene` | 创建活动时选类型 |
| **活动发布** | `pages/publish/publish` | 新建活动：标题/时间/地点/人数/是否 vip 主题局 |
| **活动详情** | `pages/activity-detail/activity-detail` | 看详情 → 报名（19 元 / 月卡 / 首次免费） |
| **报名确认** | `pages/signup-confirm/signup-confirm` | 支付前的确认弹窗 |
| **盲盒配对** | `pages/convention/convention` | 组局成功后显示对方信息 |
| **头像匹配** | `pages/portrait-match/portrait-match` | 趣味头像配对小游戏（独立模块） |

### 2.4 订单与会员

| 页面 | 路径 | 说明 |
|---|---|---|
| 我的订单 | `pages/orders/orders` | 列表：进行中/已完成/已取消 |
| 订单详情 | `pages/order-detail/order-detail` | 展示订单状态 + 报名活动 + 联系方式 |
| 团队管理 | `pages/team-manage/team-manage` | 发起人管理队员 |
| 参与成员列表 | `pages/activity-members/activity-members` | 活动的报名成员 |
| VIP 兑换码 | `pages/vip-redeem/vip-redeem` | 输入 12 位兑换码开通月卡 |

### 2.5 拼团（pintuan）

| 页面 | 路径 | 说明 |
|---|---|---|
| 拼团首页 | `pages/pintuan/pintuan` | TabBar 第二页，3 部分内容（Banner + 图标 + Gallery + 按钮） |
| 拼团后台 | `pages/admin-pintuan/admin-pintuan` | 配置 banners / icons / buttons，支持 miniProgram/page 跳转 |

### 2.6 管理后台（admin-*）

| 页面 | 路径 | 说明 |
|---|---|---|
| **后台首页** | `pages/admin/admin` | 13 个入口：用户 / 活动 / 付费管理 / 来源码 / Banner / VIP / 学生认证 / 审核 / 消息 / 拼团 / 孤儿数据 / 分享配置 |
| 用户管理 | `pages/admin-users/admin-users` | 列表 + 搜索 + 详情 |
| 用户详情/编辑 | `pages/admin-user-edit/admin-user-edit` | 查看/编辑单个用户 |
| 活动管理 | `pages/admin-activities/admin-activities` | 列表 + 搜索 + 改截止时间（延期） |
| Banner 管理 | `pages/admin-banners/admin-banners` | 首页通栏 banner 配置 |
| VIP 卡模板 | `pages/admin-vip-cards/admin-vip-cards` | 月卡兑换码模板配置 |
| 付费管理 🆕 | `pages/admin-pay/admin-pay` | **开关三态 + 价格 + 首页通栏文案 + 支付订单子页**（详见第四章） |
| 支付订单 | `pages/admin-payments/admin-payments` | 完整接管原 admin-payments |
| 来源码管理 | `pages/source-manage/source-manage` | **新建 + 编辑（code 固定不变）+ 删除 + 名单 + 分享** |
| 来源码用户名单 | `pages/source-users/source-users` | 某来源码下注册的所有用户 |
| 消息群发 | `pages/admin-message/admin-message` | 管理员群发系统通知 |
| 孤儿数据清理 | `pages/admin-orphan/admin-orphan` | 清理悬挂订单等异常数据 |
| 审核中心 | `pages/admin-audit/admin-audit` | 学生认证审核等 |
| 分享配置 | `pages/admin-share/admin-share` | 小程序分享文案模板 |
| 账号管理 | `pages/admin-accounts/admin-accounts` | 创建/管理管理员账号 |

### 2.7 其他

| 页面 | 路径 | 说明 |
|---|---|---|
| 帮助 | `pages/help/help` | 用户常见问题 |
| 用户协议 | `pages/agreement/agreement` | 注册时展示 |
| 隐私政策 | `pages/privacy/privacy` | 注册时展示 |
| 关于 | `pages/about/about` | 版本信息 |

---

## 三、核心业务流程

### 3.1 用户主流程

```
启动 → welcome（首次）→ login → profile-complete → 首页
                                               │
                                              ├─ 点活动卡 → activity-detail → signup-confirm → 付款/免费 → convention（配对）
                                              ├─ 点"立即开通" → mine → 购买月卡（payAndConfirm）
                                              └─ 自己发布 → publish → scene（选类型）→ 填表单 → 提交
```

### 3.2 付费三态（payMode）

管理员在 **付费管理 → 开关** 中选择：

| payMode | 值 | 付费行为 | UI 显示 | 报名时的后端逻辑 |
|---|---|---|---|---|
| **on**（默认） | 真实付费 | 调起 `wx.requestPayment` | 正常展示价格、VIP 入口、首页通栏、盲盒 Tip | vip 主题局无月卡 throw 1603；经典局非首次+无月卡生成 19 元 unpaid 订单 |
| **free_hint** | 关闭但保留文案 | 跳过支付弹窗，直接走 confirm | 照常显示所有价格文案和会员入口 | payEnabled=false → 一律 `priceType='free'` signup |
| **off** | 完全隐藏 | 跳过支付弹窗 | 隐藏首页通栏 / 盲盒 Tip / 我的页 VIP 入口 | 同上 |

**关键保证**：payMode 无论是什么，用户都能正常报名。只有 payMode=on 时才会触发付费门禁。

### 3.3 月卡开通链路

```
前端 mine.onTapVip / 首页 onTapPrice
  → users/buyMonthCard（云函数）
    ├─ payMode !== 'on' → 创建 payStatus='free' 订单，跳过 createPayment
    └─ payMode === 'on' → 创建 unpaid 订单 → 调 payMod.createPayment → 得 payInfo
  → 前端 pay.js/payAndConfirm
    ├─ payStatus='free' → 跳过 wx.requestPayment，直接调 confirm
    └─ payStatus='unpaid' → wx.requestPayment(payInfo)
  → users/confirmBuyMonthCard（云函数）
    ├─ payStatus='free' → 幂等放行，直接开通
    └─ payStatus='paid' → 查微信流水校验金额后开通
```

### 3.4 经典盲盒局报名链路

```
activity-detail → signup-confirm
  → orders/createBlindOrder（云函数）
    ├─ !freeUsed → priceType=free，直接 signup
    ├─ hasMonthCard → priceType=monthcard，直接 signup
    ├─ payMode !== 'on' → !payEnabled → priceType=free（不消耗 freeUsed）
    └─ 正常付费 → priceType=single(¥19)，payStatus=unpaid
  → 前端 payAndConfirm → confirmOrderPayment
```

### 3.5 主题活动（vip=true）报名链路

```
activity-detail → vip 门禁：
  if (payMode === 'on' && activity.vip && !hasMonthCard) throw 1603 "请开通月卡"

orders/createActivityOrder（云函数）:
  ├─ payMode !== 'on' → 一律 signup + priceType=free
  ├─ activity.vip && !isEligibleForFirstFree && !payEnabled → throw 1603
  └─ 正常三场景（free / monthcard / single）
```

### 3.6 活动延期（管理员改截止时间）

管理员在 **活动管理 → 编辑 → 改 startTime 到未来时间** 后：

```js
// 云函数 orders.js update()
activity.startTime = Number(patch.startTime);  // 同步到内存对象
recomputeStatus(activity);                     // 重新计算状态
// recomputeStatus 现在是简单 else，不再有 "status !== 'closed'" 兜住条件
// → 已截止活动延期后自动从 closed → open，报名恢复
```

### 3.7 来源码（Source Code）

```
来源码用途：在 URL 中带 scene 参数（如 friend_2026），注册时自动归因到该来源码
来源码管理：管理员在 source-manage 页
  ├─ 新建：label + desc + code（code 留空自动生成，创建后不可改）
  ├─ ✏️ 编辑：只改 label/desc，code 固定不变
  ├─ 名单：查看该来源码下所有注册用户
  ├─ 分享：生成分享卡片 + 链接
  └─ 删除：会同时影响历史归因数据（谨慎）
后端 adminUpdateSourceCode 只更 label/desc，不碰 code — 双保险
```

---

## 四、付费管理模块详解

### 4.1 入口

```
管理后台首页 → 💰 付费管理
```

### 4.2 四个 Tab

| Tab | 内容 |
|---|---|
| **1. 开关** | payMode 三态切换（on / free_hint / off），带"当前生效状态"提示条 + 确认弹窗防误操作 |
| **2. 价格** | 次卡价格（blindPrice）+ 月卡价格（monthCardPrice），独立数字输入框 |
| **3. 首页通栏文案 + 弹窗文案** | priceBarTitle / priceBarSubtitle / priceBarCta + memberModalTitle / memberModalContent，支持 `{{blindPrice}}` 和 `{{monthCardPrice}}` 占位符，右侧实时预览 |
| **4. 支付订单** | 完整接管原 admin-payments 的过滤/列表/退款功能 |

### 4.3 后端数据模型

`config` 集合（单文档，key=`funbox_global`）：

```json
{
  "payMode": "on",
  "blindPrice": 19,
  "monthCardPrice": 29,
  "priceBarTitle": "经典局/主题局，免费体验",
  "priceBarSubtitle": "次卡{{blindPrice}}元，月卡{{monthCardPrice}}元不限次",
  "priceBarCta": "立即开通",
  "memberModalTitle": "开通 VIP月卡",
  "memberModalContent": "¥{{monthCardPrice}} / 30天 ...",
  "blindboxTipText": "首次参与免费 · 之后单次 ¥{{blindPrice}} · 月卡 ¥{{monthCardPrice}} 不限次"
}
```

### 4.4 相关接口

| 接口 | 方法 | 说明 |
|---|---|---|
| `/admin/price` | POST | 管理员保存价格配置（含 payMode 三态 + 所有文案字段） |
| `/pay-config` | GET | 前端公开读取配置（不含 admin-only 字段） |
| `/users/buyMonthCard` | POST | 创建月卡订单（payMode 感知） |
| `/users/confirmBuyMonthCard` | POST | 确认月卡支付（payMode 感知） |
| `/orders/createBlindOrder` | POST | 经典盲盒局报名（payMode 感知） |
| `/orders/createActivityOrder` | POST | 主题活动报名（payMode 感知） |

---

## 五、云函数架构

### 5.1 入口：`cloudfunctions/api/index.js`

标准微信云开发入口，统一接收 HTTP + 事件触发请求，分发到 router.js。

### 5.2 路由：`cloudfunctions/api/lib/router.js`

所有接口注册在这里。格式：

```js
{ method: 'GET', path: '/activities', handler: activitiesMod.list }
{ method: 'POST', path: '/orders/createBlindOrder', handler: ordersMod.createBlindOrder }
```

**特殊处理**：菠萝团购已删除，router.js 没有 `/pineapple/` 分支。菠萝完整版本保留在独立备份中。

### 5.3 业务模块（20 个）

| 模块 | 职责 |
|---|---|
| `users.js` | 登录、注册、个人资料、月卡开通/确认、兑换码、学生认证、来源码 CRUD |
| `activities.js` | 活动 CRUD、发布、列表、详情、延期（recomputeStatus）、孤儿清理 |
| `orders.js` | 经典盲盒局报名、主题活动报名、confirmOrderPayment、退款、名单查询 |
| `config.js` | 全局配置读写（payMode / 价格 / 文案），提供 `isPayEnabled()` / `isPayHidden()` |
| `pay.js` | 微信支付 createPayment / queryPayment / refund 封装 |
| `pintuan.js` | 拼团配置读取 / 后台保存 |
| `banners.js` | 首页 Banner CRUD |
| `messages.js` | 系统通知、后台群发 |
| `audit.js` | 学生认证审核 |
| `scenes.js` | 场景配置 |
| `share-configs.js` | 分享文案模板 |
| `avatar-url.js` | 头像 URL 规范化 |
| `portrait-match.js` | 头像配对小游戏后端逻辑 |
| `sensitive.js` | 敏感词过滤 |
| `seed.js` | 初始化种子数据（首次启动时调 ensureSeeded） |
| `db.js` | 云数据库集合名常量（集中管理） |
| `util.js` | 通用工具函数（权限校验 bizError / adminGuard 等） |

### 5.4 Mock 层（前端开发时用）

`utils/mock/*.js` 实现了云函数层的完整替身：

| Mock 模块 | 对应云函数 |
|---|---|
| `mock/users.js` | cloudfunctions/api/lib/users.js |
| `mock/orders.js` | cloudfunctions/api/lib/orders.js |
| `mock/activities.js` | cloudfunctions/api/lib/activities.js |

Mock 层通过 `global._FUNBOX_PRICE_CONFIG_` 同步 payMode 三态，确保前端未上传云函数时也能完整调试付费逻辑。

---

## 六、目录结构

```
funbox/
├── app.js                       # 全局启动逻辑（初始化云开发 / 版本检查）
├── app.json                     # 页面注册 / TabBar / window 配置
├── app.wxss                     # 全局样式变量
├── project.config.json          # 微信开发者工具项目配置
├── sitemap.json                 # 微信小程序索引配置
│
├── cloudfunctions/
│   ├── api/                     # 主云函数（统一入口）
│   │   ├── index.js
│   │   ├── package.json
│   │   └── lib/                 # 20 个业务模块（见第五章）
│   └── initdb/                  # 数据库初始化（种子）
│
├── pages/                       # 46 个页面（见第二章）
│   ├── index/                   # 首页（经典盲盒局）
│   ├── pintuan/                 # 拼团首页
│   ├── message/                 # 消息中心
│   ├── mine/                    # 我的
│   ├── welcome/                 # 引导页
│   ├── login/                   # 登录
│   ├── publish/                 # 发布活动
│   ├── activity-detail/         # 活动详情
│   ├── blindbox/                # 经典盲盒局独立列表
│   ├── orders/                  # 订单列表
│   ├── signup-confirm/          # 报名确认
│   ├── convention/              # 配对展示
│   ├── vip-redeem/              # VIP 兑换码
│   ├── student-verify/         # 学生认证
│   ├── wish/                    # 心愿
│   ├── profile-complete/        # 资料补全
│   ├── profile-edit/            # 资料编辑
│   ├── help/agreement/privacy/about/     # 静态页
│   ├── admin/                   # 管理后台首页
│   ├── admin-pay/               # 💰 付费管理（4 Tab）
│   ├── admin-payments/          # 支付订单
│   ├── admin-users/admin-user-edit/
│   ├── admin-activities/
│   ├── admin-banners/
│   ├── admin-vip-cards/
│   ├── admin-message/
│   ├── admin-audit/
│   ├── admin-orphan/
│   ├── admin-share/
│   ├── admin-accounts/
│   ├── admin-pintuan/
│   ├── source-manage/           # 来源码管理
│   ├── source-users/            # 来源码名单
│   └── ...（其他）
│
├── components/                  # 5 个自定义组件
│   ├── activity-card/           # 活动卡片（列表用）
│   ├── member-avatar/           # 成员头像（重叠展示）
│   ├── nav-bar/                 # 自定义导航栏（胶囊下方适配）
│   ├── tag/                     # 通用标签（绿/红/灰）
│   └── empty-state/             # 空状态占位
│
├── utils/                       # 前端工具层
│   ├── request.js               # 请求封装（Mock 层在这里）
│   ├── pay.js                   # 支付封装（payMode 感知）
│   ├── auth.js                  # 登录态管理
│   ├── format.js                # 时间/金额格式化
│   ├── avatar.js                # 头像处理
│   ├── image-cdn.js             # 图片 CDN 上传
│   ├── cloud-config.js          # 云环境 ID 配置
│   ├── sensitive.js             # 前端敏感词过滤
│   ├── share-config.js          # 分享模板
│   ├── portrait-match.js        # 头像配对工具
│   ├── portrait-questions.js    # 配对题目库
│   └── mock/                    # Mock 业务层
│       ├── users.js
│       ├── orders.js
│       └── activities.js
│
└── assets/                      # 静态资源
    ├── tabbar/                  # TabBar 8 个图标
    └── subportrait/             # 配对小游戏肖像
```

---

## 七、管理后台使用指引

### 7.1 首次进入后台

1. 用管理员账号登录小程序
2. 在"我的"页 → 右上角齿轮 ⚙️ → **管理后台**（或直接访问 `pages/admin/admin`）

### 7.2 付费管理（最常用）

```
admin → 💰 付费管理
  ├─ 开关 Tab：payMode 三态切换 → 保存后立即生效
  ├─ 价格 Tab：改次卡/月卡价格 → 保存
  ├─ 通栏文案 Tab：改首页通栏标题/副标题/按钮 + 点击弹窗文案 → 实时预览 → 保存
  └─ 支付订单 Tab：看所有月卡/次卡订单 + 支持退款
```

### 7.3 活动延期

```
admin → 活动管理 → 找到已截止的活动 → 编辑 → 改截止时间到未来 → 保存
活动自动从"已截止"变回"报名中"，用户可重新报名
```

### 7.4 来源码

```
admin → 来源码管理
  ├─ 新建：填名称 + 描述（code 可留空自动生成）
  ├─ ✏️ 编辑：只改名称和描述，code 固定不变（双保险防误改）
  ├─ 名单：看该来源码下所有注册用户
  ├─ 分享：生成带 scene 参数的分享卡片
  └─ 路径复制：生成带 query 参数的 URL，粘贴到各推广渠道
```

---

## 八、部署说明

### 8.1 开发模式（本地 Mock）

直接在微信开发者工具里打开 funbox 目录，Mock 层会自动拦截 `/api/*` 请求，无需云环境。

### 8.2 线上模式（云端依赖）

1. **第一次部署**：云开发控制台创建环境 → 上传 `initdb` 云函数 → 执行一次种子
2. **每次代码更新**：右键 `cloudfunctions/api` → 上传并部署：云端安装依赖
3. **数据库集合**（首次启动自动创建，或手动创建）：
   - users / activities / orders / config / banners / pintuanConfig / sourceCodes / messages
4. **云存储**：头像 / 学生证件 / Banner 图

### 8.3 菠萝团购注意事项

- 当前 funbox **不含**菠萝团购代码，router.js 没有 `/pineapple/` 路由分支
- 菠萝完整版本保留在 `funbox-v1.7.40-pineapple-full-20261116-113918`
- 菠萝独立模块备份在 `pineapple-module-standalone-backup-20261119`
- 如需重新接入，从菠萝完整版本拿 `app.json` + `router.js` 的菠萝改动 + 独立模块备份的 pages 目录

---

## 九、备份清单

| 备份路径 | 时间 | 核心特性 |
|---|---|---|
| `backup-funbox-20261119-大象-付费管理三态全链路+月卡orderPrice修复` | **11/19** | 有拼团 · 无菠萝 · 付费管理完整 + orderPrice 修复 |
| `pineapple-module-standalone-backup-20261119` | **11/19** | 菠萝专属代码独立提取（118 文件） |
| `funbox-v1.7.40-pineapple-full-20261116-113918` | 11/16 | 菠萝团购完整版本（全套 funbox + 菠萝改动） |
| `backup-funbox-20261117-棕熊-拼团+活动延期修复` | 11/17 | 有拼团 · 无菠萝 · 活动延期修复（付费管理未加） |
| `backup-funbox-20261111-棕色水豚+拼团tab` | 11/11 | 有拼团 · 无菠萝（回溯基准） |
| `backup-funbox-20261110-棕色卡皮巴拉` | 11/10 | 纯净无拼团无菠萝 |

---

## 十、关键 Bug 修复记录（2026.11）

| Bug | 根因 | 修复 |
|---|---|---|
| **一键登录取消授权** | `wx.getUserProfile` 2022 年底已废弃，新版微信不弹窗直接 fail | 移除 getUserProfile，用默认昵称/头像放行 |
| **活动延期不生效** | update() 没把 patch.startTime 同步到 activity 对象 → recomputeStatus 用旧值；recomputeStatus 有兜住条件 `status !== 'closed'` 不允许 closed 重开 | activity.startTime 同步 + recomputeStatus 改为简单 else |
| **月卡 confirmBuyMonthCard orderPrice not defined** | orderPrice 在 `if (!isFreeMode)` 块内定义，free_hint 路径下未赋值就引用 | orderPrice 提到外层作用域 |
| **经典盲盒局 payMode=free_hint 仍生成 19 元订单** | createBlindOrder 价格决策段没加 payMode 守卫 | 加 `!payEnabled → priceType=free` 分支 |
| **主题活动 vip=on payMode=off 仍 throw 1603** | 云函数 + Mock 门禁没 payMode 守卫 | throw 前加 `payEnabled &&` 前置条件 |

---

> 文档基于当前 `funbox/` 目录快照生成（2026-11-23）。后续变更请同步更新。
