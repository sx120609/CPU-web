# CPU-web

药大拾间是一个面向中国药科大学学生的校园信息聚合站点；代码按学校档案与驱动组织，也可接入其他学校。当前仓库已经不是单纯的 Web MVP，而是一个完整的多端项目，包含：

- `web/`：Vue 3 前端站点与 `/schedule` PWA 课表页
- `server/`：Express + Prisma + PostgreSQL 后端
- `voicehub/`：药苑之声 Nuxt 全栈子应用（完整保留 VoiceHub 点歌系统）
- `ios_next/`：当前 iOS 客户端（SwiftUI 原生外壳与课表、WidgetKit 小组件、Apple Watch）
- `android/`：Android 正式版客户端（Jetpack Compose 原生外壳与课表、桌面小组件）
- `android-next/`：药大拾间 NEXT，独立包名的 Android 测试版，可与正式版并存
- `harmony/`：HarmonyOS 客户端（ArkUI 原生外壳与课表、服务卡片）
- `miniprogram/`：微信小程序（开发版）
- `workshop-sdk/`：创意工坊的作品模板与 SDK
- `desktop/`：Windows / Apple Silicon macOS 桌面端（Electron 单窗口标签页，OAuth2 登录 + 校园网自动连接 + 学习通标签页）

仓库地址：[https://github.com/sx120609/CPU-web](https://github.com/sx120609/CPU-web)

想先用不那么专业的方式了解整个项目，可以阅读：
[《药大拾间完整技术路线》](./docs/technical-overview.md)，也可以直接下载[排版好的 PDF 版本](./output/pdf/yaoda-shijian-complete-technical-route.pdf)。

> 说明
>
> - 本项目为学生自发聚合站，非中国药科大学官方平台。
> - 学校统一认证只用于用户授权后的教务数据获取；项目不保存学校密码和验证码。
> - 二手功能是论坛信息交流板块；本站不提供站内下单、支付、担保、退款或结算。

## 当前能力

### 访问边界

| 模块 | 典型路径 | 访问要求 | 说明 |
|---|---|---|---|
| 首页 / 公告 / 站内搜索 | `/home` `/announcements` `/search/results` | 公开 | 展示站内聚合内容、校园公告与搜索结果 |
| 拾间 AI / 拾小间 | `/search` `/xiaojian` | 拾间 AI 页面公开，拾小间需登录 | 校园问答助手与个人助理；先用每日额度，用完后消耗点数 |
| 论坛入口 / 板块 / 帖子 | `/forum` `/forum/b/:slug` `/forum/topic/:id` | 公开或受社区权限控制 | 公开入口可访问，具体社区内容仍会受服务端权限与功能开关拦截 |
| 热榜 / 最新 / 二手交流 / 课程点评 | `/forum/hot` `/forum/latest` `/forum/b/market` `/coursereview` | 浏览按社区权限控制，发布需站内登录 | 受 `forum` / `market` / `coursereview` 功能开关与社区权限控制 |
| 发帖 / 编辑 / 回复 / 点赞 / 消息 | `/post` `/post/:id/edit` `/messages` | 站内登录 | 帖子正文支持 Markdown、匿名、图片上传与审核 |
| 教务页壳 | `/jwxt` `/schedule` | 页面可公开访问 | 真正拉取课表、成绩、考试等数据时需要学校 SSO 授权得到 `jwxtToken` |
| 共享课表 | `/schedule/share/:code` | 公开 | 通过分享码只读查看他人共享的学期课表 |
| 日程 / 宿舍课表 | `/agenda` `/dorm-schedule` | 站内登录 | 浏览器中在课表页内打开，原生客户端可直接进入 |
| 图书馆借阅 | `/library` | 站内登录 | 是否可用取决于所在学校的接入情况 |
| 校园服务导航 | `/services` | 公开 | 聚合校内外常用入口与说明 |
| 红色资源 | `/services/red-resources` | 公开 | 与校园小工具同级，可按栏目名、标题或正文关键词检索，文章附资料来源 |
| 校园小工具入口 | `/services/tools` `/services/tools/:slug` | 公开 | 具体工具是否要求登录由工具配置决定 |
| 三维校园 | `/services/tools/yaoda-can-fly/campus-3d` | 公开 | 联机时游客显示随机名，登录后显示站内昵称 |
| 创意工坊 | `/workshop` `/workshop/:id` `/workshop/develop` | 浏览与运行公开，投稿需登录 | 同学制作的小游戏、工具与站点扩展，审核后公开 |
| 小游戏 | `/services/tools/games` | 公开 | 药大人能飞、番茄鸡蛋面、药大人大战僵尸、药大人生等 |
| 艾绒树洞 | `/treehole` | 站内登录，默认要求学校统一认证账号 | 匿名留言倾诉、预约线下倾诉、心理支持社群 |
| 失物招领 | `/lost-found` | 浏览公开，发布与认领需登录 | 按校区、地点、时间和认领状态查找，认领信息私下提交 |
| 部门联系 | `/services/tools/department_contacts` | 公开 | 按部门、校区或办事需求查找公开联系方式 |
| 药苑之声 | `/voicehub/` | 排期与歌曲公开，投稿/投票/后台需登录 | 复用本站会话，无需在 VoiceHub 二次注册或登录 |
| 问卷填写 / 文件提交 | `/services/tools/questionnaires/:slug` `/services/tools/filestore/submit/:slug` | 通常公开 | 支持按工具设置切换是否要求登录 |
| 成绩核对查询 | `/services/tools/grade-checks/:slug` | 默认需登录 | 登录后只看自己的学号记录 |
| 个人中心 / 赞助 | `/profile` `/u/:id` `/vip` `/sponsor` | 部分公开、部分登录 | 赞助页公开；个人资料、VIP、赞助订单需登录 |
| 账号与隐私 / 存储与缓存 | `/profile/privacy` `/profile/storage` | 页面公开 | 管理 AI 同意、屏蔽列表与账号删除；按类别清理本机缓存 |
| 使用教程 / 更新日志 / 客户端下载 / 致谢 | `/guide` `/changelog` `/download` `/thanks` | 公开 | 分章节教程、各版本更新内容、各端下载入口与贡献者名单 |
| 管理后台 | `/admin` | `mod` / `admin` | 含用户、板块、站务、AI 审核、支付、数据库等后台 |

### 功能摘要

- 校园公告聚合：多公告源定时抓取，自动同步到只读公告板块。
- 论坛社区：支持普通讨论、提问、树洞、课程点评、匿名发帖、点赞、消息通知与站内私聊；私聊记录持久化保存，发起方在对方首次回复前最多发送两条。
- 二手交流：作为论坛板块提供闲置、求购和经验帖，复用论坛的发帖、回复、审核与管理能力，不涉及站内交易。
- 社区风控：支持文本 AI 审核、图片审核、人工复核、编辑相似度拦截、用户信誉与匿名额度控制。
- 教务系统：支持学校统一认证登录、课表、成绩、期中成绩、考试、培养方案、教务应用聚合。
- 课表增强：支持周/日/月视图、六种课表风格、主题配色与本地背景、单次停课与调课、重叠课程优先显示、节假日与调休标记、PWA 离线打开、客户端云同步编辑，以及各端桌面小组件和 iOS Scriptable 小组件。
- 日程与考试：可手动添加日程，或由拾间 AI 从截图、文字中识别；考试安排可加入日程，日程随课表一起显示并在各端同步。
- 课表共享：可为学期生成分享码供他人只读查看、把他人的课表叠加到自己的课表上，也可绑定[情侣课表](./docs/couple-schedule.md)。
- 宿舍课表：宿舍码多人加入后汇总室友的课表快照，按天给出「全宿舍都有空」的时间块，并列出未来一周谁有早八。详见 [宿舍课表](docs/dorm-schedule.md)。
- 校园服务：聚合教务、就业、图书馆、心理、信息化等常用入口，并内置宿舍电费查询代理。
- 红色资源支持在网站、客户端及微信小程序内阅读。文章维护在 [redResources.json](server/src/data/redResources.json)，各端共用 `GET /api/services/red-resources` 目录和 `GET /api/services/red-resources/:slug` 正文。发布新文章时请保留旧文章的标识，以免已分享的链接失效。
- 校园小工具：当前内置创意工坊、部门联系、需求反馈、在线问卷、成绩表核对、文件收集、PDF 工具、校历与地图、三维校园、场馆预约、失物招领、艾绒树洞、药苑之声、小游戏、药大今天吃什么、课程点评、化合索检器和综测填表工具。
- 拾间 AI：依据[学校事务资料库](./server/assets/knowledge/README.md)与站内信息回答问题，可查询带来源的[部门联系方式](./docs/department-contacts.md)，并提供任务模式和个人助理拾小间。
- 艾绒树洞：朋辈匿名倾诉，不属于专业心理咨询；角色、权限与危机转介见[艾绒树洞](./docs/treehole.md)。
- 多学校接入：代码内置中国药科大学、南京医科大学、南京中医药大学和东北大学的教务驱动；除中国药科大学外默认不开放，由平台管理员在后台启用。接入方法见[接入一所学校](./docs/school-onboarding.md)。
- 三维校园：非官方的江宁校区三维模型，可鸟瞰、导览、切换四季与昼夜；自由探索时能步行、游泳、开车、骑车，并看到同时在逛的其他人。详见 [三维校园](docs/campus-3d.md)。
- 药苑之声：完整保留 VoiceHub 的点歌、投票、播出排期、重播申请、评论、通知、歌词播放器和广播站管理后台；原账号系统已替换为本站会话桥接。
- 文件收集：Vue 正式工作台与 Express API 集成在主站，任务、提交、模板与文件记录统一写入 PostgreSQL。
- 支付与赞助：支持易支付配置、赞助下单、订单状态管理、鸣谢墙展示、过期订单自动关闭。
- 多端客户端：iOS、Android 与 HarmonyOS 均采用原生外壳和原生课表，其余页面复用现有站点；另有 Windows / macOS 桌面端和微信小程序。

## 技术栈

| 层级 | 技术 |
|---|---|
| 前端 | Vue 3、Vite、TypeScript、Vue Router、Pinia、Element Plus、Axios、ECharts |
| 后端 | Node.js、Express、TypeScript、Prisma 5、PostgreSQL |
| 内容处理 | marked、DOMPurify、Cheerio、Turndown、iconv-lite、`@resvg/resvg-js` |
| 文件与图片 | multer、sharp、xlsx、pdf-lib、pdfjs-dist、PhotoSwipe |
| AI 知识库 | 本地向量模型（onnxruntime-node）检索学校资料，生成由后台配置的 AI 服务完成 |
| 鉴权与安全 | JWT、bcryptjs、学校统一认证会话、Zod |
| 缓存与存储 | Redis（可选）、本地磁盘、腾讯云 COS、阿里云 OSS、世纪互联 OneDrive / SharePoint |
| 客户端 | SwiftUI + WidgetKit、Jetpack Compose、ArkUI、Electron、微信小程序原生框架 |
| 药苑之声 | Nuxt 4、Nitro、Drizzle ORM、独立 PostgreSQL、WebSocket 音乐状态同步 |
| 三维校园 | three.js 0.160（WebGL2、EffectComposer 后处理）、Shadow DOM 隔离 |

## 目录结构

```text
CPU-web/
├── android/                 # Android 正式版（Compose 原生外壳 + 桌面小组件）
├── android-next/            # 药大拾间 NEXT（独立包名的 Android 测试版）
├── harmony/                 # HarmonyOS 客户端（ArkUI 原生外壳 + 服务卡片）
├── miniprogram/             # 微信小程序
├── ios/                     # 旧版 iOS WebView 客户端（独立保留）
├── ios_next/                # 当前 SwiftUI iOS 客户端 + Apple Watch + WidgetKit
├── flutter_client/          # Flutter 客户端（独立保留）
├── desktop/                 # Electron 桌面端（不参与主站部署链路，单独构建）
├── server/
│   ├── assets/knowledge/    # 拾间 AI 检索用的学校事务资料与向量
│   ├── prisma/              # Prisma schema、迁移、种子数据
│   ├── scripts/             # 调试脚本与数据修复脚本
│   └── src/
│       ├── routes/          # auth / forum / jwxt / payments / tools / admin 等接口
│       ├── schools/         # 各学校的档案、教务驱动与公告源
│       ├── services/        # 公告抓取、教务、赞助、AI 审核、Filestore 等服务
│       ├── middleware/      # 鉴权、参数校验、错误处理
│       └── utils/           # JWT、密码、响应格式、客户端识别等工具
├── voicehub/                # 药苑之声：原 VoiceHub 全量源码 + CPU-web 用户桥接
├── web/
│   ├── public/              # PWA manifest、图标、离线缓存脚本、静态资源
│   └── src/
│       ├── api/             # 前端 API 封装
│       ├── components/      # 通用组件、论坛组件、教务组件等
│       ├── data/            # 服务工具元数据
│       ├── layouts/         # 主布局
│       ├── router/          # 路由与守卫
│       ├── stores/          # Pinia 状态
│       ├── styles/          # 全局样式
│       ├── utils/           # 客户端桥接、Markdown、缓存与格式化工具
│       └── views/           # 页面视图
├── workshop-sdk/            # 创意工坊模板、SDK 与打包命令
├── docs/                    # 技术路线、部署、发布与各功能的专题文档
├── ops/                     # 蓝绿更新、Nginx、动态防护、状态监控与 CDN 证书脚本
├── tools/                   # 测试运行、资料导入等仓库工具
├── deploy.sh                # Debian / Ubuntu 一键部署脚本（主站 + 教务代理）
├── deploy-agent.ps1         # Windows 出站教务 Agent 部署脚本
├── deploy-agent.cmd         # Windows 命令行入口（自动绕过脚本执行策略）
├── package.json             # 根目录脚本入口
└── README.md
```

## 快速开始

### 环境要求

- Node.js `>= 22`
- npm `>= 9`
- PostgreSQL `>= 14`
- 建议本地使用 Node.js 24，与 CI 一致；生产环境的蓝绿更新要求 Node.js 24
- Redis 可选

### 1. 安装依赖

```bash
npm run install:all
```

该命令按各目录已提交的 lockfile 依次对根目录、`server/`、`web/` 和 `voicehub/` 执行 `npm ci`，不会改写 lockfile。根目录的 `npm install` 只安装根目录工具，不再自动安装子项目。

### 2. 创建后端环境变量

复制示例配置并按部署环境修改：

```bash
cp server/.env.example server/.env
```

核心配置示例：

```env
PORT=3000
NODE_ENV=development
DATABASE_URL="postgresql://user:password@127.0.0.1:5432/cpu_web?schema=public"
VOICEHUB_DATABASE_URL="postgresql://user:password@127.0.0.1:5432/cpu_web_voicehub"
VOICEHUB_ORIGIN="http://127.0.0.1:3001"
VOICEHUB_PORT=3001
# 主站与药苑之声共用，至少 32 位随机字符
VOICEHUB_INTEGRATION_SECRET="replace-with-one-shared-random-secret-at-least-32-characters"
JWT_SECRET="please-change-this-in-production"
JWT_EXPIRES_IN="7d"

JWXT_PROXY_URL=""
JWXT_PROXY_AUTH=""
# 首次保存“管理后台 -> 教务节点”后，节点配置改由数据库接管
# SSO_LOGIN_LOCAL_ENABLED=false
SSO_LOGIN_LOCAL_WEIGHT=1
SSO_LOGIN_TIMEOUT_MS=15000
PROXY_AUTH=""
PROXY_PORT=23334

MEDIA_STORAGE_PROVIDER="local"
MEDIA_STORAGE_IMAGE_PROVIDER="local"
MEDIA_STORAGE_VIDEO_PROVIDER="local"
MEDIA_STORAGE_REMOTE_PREFIXES="forum"
ONEDRIVE_CN_TENANT_ID=""
ONEDRIVE_CN_CLIENT_ID=""
ONEDRIVE_CN_CLIENT_SECRET=""
ONEDRIVE_CN_DRIVE_ID=""
ONEDRIVE_CN_ROOT_PATH="cpu-web-media"
```

### 3. 初始化数据库

```bash
npm run db:setup
```

该命令会：

- 执行主站的 `prisma db push`，再运行增量 SQL 与数据回填脚本
- 写入种子数据
- 在 `VOICEHUB_DATABASE_URL` 指向的独立数据库中执行 VoiceHub 原始 Drizzle 迁移

`VOICEHUB_DATABASE_URL` 不能和 `DATABASE_URL` 指向同一个数据库。VoiceHub 保留了自己的业务表；用户进入药苑之声时，服务端会用 CPU-web 的 HttpOnly 会话确认身份，再在独立库中自动建立/更新不可登录的映射资料。原 VoiceHub 注册、密码登录和 OAuth 接口已停用。

如需清空并重建：

```bash
npm run db:reset
```

### 4. 启动开发环境

```bash
npm run dev
```

默认地址：

- 前端：<http://localhost:5173>
- 后端：<http://localhost:3000>
- 药苑之声：<http://localhost:5173/voicehub/>（Nuxt 本机端口为 `3001`）
- 健康检查：<http://localhost:3000/api/health>
- Filestore 工作台：<http://localhost:5173/services/tools/filestore>

Vite 已代理以下路径到后端：

- `/api`
- `/uploads`
- `/filestore`
- `/share`

`/voicehub`（含 WebSocket）则代理到本机 `3001` 端口的 Nuxt 服务。

### 5. 默认种子账号

| 账号 | 密码 | 说明 |
|---|---|---|
| `alice` | `123456` | 普通测试用户 |
| `bob` | `123456` | 普通测试用户 |
| `carol` | `123456` | 普通测试用户 |
| `admin` | `admin123` | 管理员 |

补充说明：

- `school-bot` 为种子机器人账号，不用于手动登录。
- 生产环境默认关闭公开注册；`/api/auth/register` 仅在开发模式开放。
- 学校统一认证登录走 `/api/auth/sso-begin` 与 `/api/auth/sso-login`。

## Electron OAuth2 接口

主站为 Electron 等公开客户端提供 Authorization Code + PKCE（S256）认证流程。Electron 不需要保存 `client_secret`，应使用系统浏览器打开授权地址，并使用本机回调地址接收授权结果。

### 配置

OAuth 客户端配置位于服务端环境变量：

```env
OAUTH_CLIENT_ID=cpu-electron
OAUTH_ALLOWED_REDIRECT_URIS=http://127.0.0.1,http://localhost
```

`OAUTH_ALLOWED_REDIRECT_URIS` 使用逗号分隔。对于 `http://127.0.0.1` 和 `http://localhost`，服务端允许 Electron 使用随机本机端口，例如 `http://127.0.0.1:43127/callback`。其他地址应配置完整且固定的 origin，生产环境应只配置实际需要的回调 origin。

AI 接口复用站点设置中的 AI 服务池和场景路由，不新增单独的 OAuth AI 密钥配置。AI API 密钥始终只保存在服务端，不能下发给 Electron。

管理后台“AI 管理 → 服务线路”里可以一次配置多个厂家/兼容接口（包括 Ollama），再给拾间 AI、网课解题、智慧发帖、文字审核、歌曲审核、图片审核和视频审核各排一条线路：第一环是主服务和它的模型，后面依次是回退。某个服务出故障时在这一页把它停用，由它承载的场景立即改走各自线路里的下一环，恢复后自动回到原线路；页面上能看到每个服务最近请求的成败，也能对线路上的服务和模型发一条真实请求做实测。Ollama 地址可填写 `http://127.0.0.1:11434`，服务端会使用 Ollama 的 OpenAI 兼容 Chat Completions 接口，API Key 可以留空，模型填写本机已安装的模型名，例如 `qwen3:8b`。Ollama 地址必须能从运行 CPU-web 服务端的机器访问。

### 授权流程

1. Electron 使用密码学安全随机数生成 `state` 和 `code_verifier`。
2. 使用 SHA-256 和 Base64URL 编码生成 `code_challenge`。
3. 通过系统浏览器打开 `/api/oauth/authorize`。
4. 用户在主站完成登录后，服务端将 `code` 和原始 `state` 重定向到 Electron 回调地址。
5. Electron 校验 `state`，然后调用 `/api/oauth/token` 并提交 `code_verifier`。
6. 服务端返回 OAuth2 access token，Electron 使用 `Authorization: Bearer <access_token>` 调用其他接口。

授权码有效期为 60 秒且只能使用一次。access token 当前有效期为 30 天。Electron 应使用系统安全存储，例如 Electron `safeStorage`，不要将 token 写入渲染进程的 `localStorage`。

### `GET /api/oauth/authorize`

授权端点要求用户已经登录。请求参数：

| 参数 | 必填 | 说明 |
|---|---|---|
| `response_type` | 是 | 固定为 `code` |
| `client_id` | 是 | 默认 `cpu-electron` |
| `redirect_uri` | 是 | 已配置的回调 origin 下的地址 |
| `scope` | 是 | 空格分隔，支持 `openid profile ai` |
| `state` | 是 | Electron 生成的随机状态值 |
| `code_challenge` | 是 | PKCE S256 challenge |
| `code_challenge_method` | 是 | 固定为 `S256` |

示例：

```text
GET /api/oauth/authorize?response_type=code&client_id=cpu-electron&redirect_uri=http%3A%2F%2F127.0.0.1%3A43127%2Fcallback&scope=openid%20profile%20ai&state=...&code_challenge=...&code_challenge_method=S256
```

授权成功后回调：

```text
http://127.0.0.1:43127/callback?code=...&state=...
```

失败时回调会携带 `error` 和 `state` 参数。Electron 必须先校验 `state`，再处理 `code`。

### `POST /api/oauth/token`

使用 `application/x-www-form-urlencoded` 或 JSON 提交：

```json
{
  "grant_type": "authorization_code",
  "code": "授权回调中的 code",
  "redirect_uri": "http://127.0.0.1:43127/callback",
  "client_id": "cpu-electron",
  "code_verifier": "发起授权时生成的原始 verifier"
}
```

成功响应遵循 OAuth2 标准格式，不使用站内通用响应包装：

```json
{
  "access_token": "...",
  "token_type": "Bearer",
  "expires_in": 2592000,
  "scope": "openid profile ai"
}
```

### `GET /api/oauth/userinfo`

请求头：

```http
Authorization: Bearer <access_token>
```

需要 `profile` scope。返回用户基础信息、用户等级、AI 每日额度、今日已用次数、剩余次数和 AI 点数。`dailyRemaining` 是当日剩余的免费次数，`assistantPoints` 是点数余额，`aiBalance` 是两者之和；它们都不是金额余额或 Token 余额。

### `POST /api/oauth/revoke`

Electron 可以主动撤销 access token：

```json
{
  "token": "需要撤销的 access_token",
  "client_id": "cpu-electron"
}
```

接口始终返回 HTTP 200，避免通过响应差异泄露 token 是否存在。撤销后的 token 不能继续调用 OAuth 接口。

### `POST /api/oauth/v1/responses`

这是面向外部客户端新增的 OpenAI Responses 兼容代理接口，不是 `/api/search/assistant` 的直接复用。它复用站点 AI 上游配置和校园 AI 每日额度系统，但普通请求的 `input` 只接受一条 `user` 消息，不允许客户端提交 `system`、`developer`、`assistant` 消息或未知扩展字段；服务端仍会执行敏感话题拦截。

当站点 AI URL 配置为 `/v1/responses` 时，服务端使用 Responses API 的 `input` 格式；配置为 `/v1/chat/completions` 时，会将 Responses 请求转换为 Chat Completions 的 `messages` 格式。服务端始终使用后台为所选难度档位配置的模型和 API Key，并检查 `ai.review.enabled`。

服务端会按 OAuth 客户端和服务端模型生成稳定的 `prompt_cache_key`，并在上游支持时请求 24 小时提示缓存保留。若兼容上游拒绝缓存保留参数或缓存键，服务端会自动降级并重试；接入本代理的聊天与后续 AI 解答功能无需在客户端保存或传递上游缓存参数。

请求头：

```http
Authorization: Bearer <access_token>
Content-Type: application/json
```

请求体接受常用 Responses 字段，仅支持非流式请求，`stream` 只能为 `false` 或省略：

```json
{
  "model": "客户端可传入，但服务端始终使用站点配置中的模型",
  "input": [
    {
      "role": "user",
      "content": [
        { "type": "input_text", "text": "请描述这张图片" },
        {
          "type": "input_image",
          "image_url": "data:image/png;base64,...",
          "detail": "auto"
        }
      ]
    }
  ],
  "temperature": 0.7,
  "reasoningEffort": "low",
  "stream": false
}
```

纯文本也支持简写形式：`"content": "你好"`，服务端会在发送到 Responses API 前自动转换为 `input_text` 内容项。图片只支持 `data:image/jpeg|png|webp|gif;base64,...`；为避免服务端请求任意地址，`http://` 和 `https://` 图片会被拒绝，客户端需先转换为 Data URL。`reasoningEffort` 可选 `low`、`high`、`max`，默认 `low`，对应后台配置的三个难度档位。

需要 `ai` scope。每次请求优先消耗 1 次当日额度；当日额度用完后改扣 AI 点数，扣点与所选难度档位有关：

- 参数校验失败、令牌无效、scope 不足或额度不足：不扣额度。
- 请求已扣额度后，上游 AI 返回失败或网络异常：退还本次额度或点数。
- 上游 AI 返回成功：保留本次扣减。
- `stream: true` 不受支持。

成功响应使用 Responses 格式，并只保留模型文本；另附 `learning_answer` 字段，内容是从该文本解析出的答案与说明（下例省略）：

```json
{
  "output_text": "回答内容",
  "output": [
    {
      "type": "message",
      "role": "assistant",
      "content": [
        { "type": "output_text", "text": "回答内容", "annotations": [] }
      ]
    }
  ]
}
```

每日额度由站点设置中的 `assistant.dailyQuotas` 根据用户等级决定。上游失败状态码和错误内容会转发给 Electron；成功响应会裁剪为上述格式，服务端不会把上游 API Key 返回给客户端。

### Scope

| Scope | 权限 |
|---|---|
| `openid` | 表示使用本站 OAuth2 身份 |
| `profile` | 调用 `/api/oauth/userinfo` 获取用户等级、额度等信息 |
| `ai` | 调用 `/api/oauth/v1/responses` |

除 Electron 外，大义软商、去 AI 味、CPU Date 与有机机理台等独立站点可作为服务客户端登录：回调地址固定，换取 token 时须提交 `client_secret`，且只能申请 `openid profile`。对应变量见 `server/.env.example`，CPU Date 的字段说明见 [CPU Date OAuth2 对接](./docs/cpudate-oauth.md)。

建议 Electron 默认申请 `openid profile ai`，并在本地明确保存授权 scope。

## 常用脚本

### 根目录

| 命令 | 说明 |
|---|---|
| `npm run install:all` | 按 lockfile（`npm ci`）安装根目录、Server、Web 与 VoiceHub 依赖 |
| `npm test` | 运行 `server/tests` 与 `web/tests` 的 Node.js 测试（`tools/run-node-tests.mjs`，可追加文件名过滤；与 CI 一致使用 Node.js 24） |
| `npm run harmony:generate` | 重新生成 HarmonyOS 课表桥接与原生主题配色文件 |
| `npm run android:generate` | 重新生成 Android 课表桥接与原生主题配色文件 |
| `npm run android-next:generate` | 重新生成药大拾间 NEXT 的对应文件 |
| `npm run dev` | 同时启动后端、前端与药苑之声 |
| `npm run dev:server` | 只启动后端 |
| `npm run dev:web` | 只启动前端 |
| `npm run dev:voicehub` | 只启动药苑之声 |
| `npm run build` | 构建 Server、Web 与 VoiceHub |
| `npm run typecheck` | 后端构建 + 前端类型检查 |
| `npm run db:setup` | 迁移主站数据库、写入种子数据并迁移药苑之声数据库 |
| `npm run db:voicehub` | 只迁移药苑之声数据库 |
| `npm run db:reset` | 重建数据库并重新写入种子数据 |
| `npm run start` | 启动构建后的后端与药苑之声 |
| `npm run start:server` | 只启动构建后的后端 |
| `npm run desktop:install` | 安装桌面端依赖 |
| `npm run desktop:dev` | 启动桌面端 |
| `npm run desktop:test` | 运行桌面端测试 |
| `npm run desktop:dist:win` | 打包 Windows 桌面端 |

### `server/`

| 命令 | 说明 |
|---|---|
| `npm run dev --prefix server` | 后端热重载 |
| `npm run build --prefix server` | `prisma generate` + TypeScript 编译 |
| `npm run start --prefix server` | 启动主服务 |
| `npm run jwxt-agent --prefix server` | 运行构建后的出站教务 Agent |
| `npm run proxy:dev --prefix server` | 教务代理开发模式 |
| `npm run proxy --prefix server` | 教务代理生产运行 |
| `npm run db:studio --prefix server` | Prisma Studio |
| `npm run prisma:generate --prefix server` | 手动生成 Prisma Client |
| `npm run knowledge:model --prefix server` | 下载拾间 AI 知识库使用的本地向量模型 |
| `npm run forum:recount-stats --prefix server` | 重新统计论坛数据 |

### `web/`

| 命令 | 说明 |
|---|---|
| `npm run dev --prefix web` | 启动前端开发服务器 |
| `npm run build --prefix web` | 前端类型检查 + 生产构建 |
| `npm run preview --prefix web` | 预览构建结果 |
| `npm run type-check --prefix web` | 仅做前端类型检查 |

## 环境变量

后端主要读取 `server/.env`：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `PORT` | `3000` | 主服务端口 |
| `NODE_ENV` | `development` | 生产环境请设为 `production` |
| `DATABASE_URL` | 无 | PostgreSQL 连接串 |
| `VOICEHUB_DATABASE_URL` | 无 | 药苑之声独立数据库连接串，不能与 `DATABASE_URL` 相同 |
| `VOICEHUB_INTEGRATION_SECRET` | 空 | 主站与药苑之声内部通信的共享密钥，至少 32 位；缺失时药苑之声无法发送通知 |
| `REDIS_ENABLED` | `true` | 是否启用 Redis；Agent 机器应设为 `false` |
| `REDIS_URL` | 空 | Redis 连接串，可由 `./deploy.sh redis-init` 写入 |
| `JWT_SECRET` | `cpu-web-dev-secret` | 站内 JWT 签名密钥；生产环境强制至少 32 位，部署脚本会自动生成 |
| `JWT_EXPIRES_IN` | `7d` | 站内登录 token 有效期 |
| `MARKET_ENCRYPTION_SECRET` | 从 `JWT_SECRET` 派生 | 仅用于兼容保留的旧商城数据；当前二手论坛不读取收款资料或电子交付内容 |
| `BROWSER_SESSION_IDLE_MS` | `1800000` | 未勾选“保持登录”时的服务端会话空闲期，默认 30 分钟 |
| `BROWSER_SESSION_ABSOLUTE_MS` | `31536000000` | 勾选“保持登录”时的滑动有效期，默认 365 天；活跃使用会自动续期 |
| `JWXT_SESSION_IDLE_MS` | `31536000000` | 加密教务会话与跨 Agent 密文副本的空闲有效期，默认 365 天 |
| `CORS_ALLOWED_ORIGINS` | 空 | 额外允许的同源 Web 地址，逗号分隔；不要填写通配符 `*` |
| `WORKSHOP_STORAGE_ROOT` | `server/workshop-packages` | 创意工坊作品包目录，须与数据库一起备份，不能放入公开的 `/uploads` |
| `WORKSHOP_MAIN_ORIGIN` / `WORKSHOP_RUNTIME_ORIGIN` | 见示例配置 | 允许嵌入作品的主站 origin，以及可选的独立作品资源域名 |
| `SHOP_*` / `NOAI_*` / `CPUDATE_*` / `ORGCHEM_*` | 见示例配置 | 独立站点的登录集成；密钥不足 32 位时对应客户端关闭 |
| `DORM_ELECTRIC_CAMPUS_BASE` | `http://10.200.13.18:8899` | 仅 Agent 使用的校内宿舍电费接口地址；主服务不读取 |
| `JWXT_PROXY_URL` | 空 | 配置后主服务通过教务代理访问教务/CMS |
| `JWXT_PROXY_AUTH` | 空 | 主服务访问代理时使用的共享密钥 |
| `JWXT_PROXY_TIMEOUT_MS` | `15000` | 主服务调用代理的超时（毫秒） |
| `JWXT_AGENTS` | 空 | 首次启动用的 Agent JSON 配置；后台保存后由数据库配置接管 |
| `JWXT_CRAWL_AGENT_ID` | 空 | 初始公告抓取 Agent；公告抓取不参与负载均衡 |
| `JWXT_AGENT_PATH` | `/api/internal/jwxt-agent/connect` | Agent 主动连接主服务的 WebSocket 路由 |
| `JWXT_AGENT_SERVER` | 空 | Agent 节点连接的主服务 `ws(s)` 地址 |
| `JWXT_AGENT_ID` | 空 | Agent ID，必须与后台一致 |
| `JWXT_AGENT_TOKEN` | 空 | Agent 密钥，必须与后台生成值一致 |
| `JWXT_AGENT_KEY_FILE` | `.jwxt-agent-identity.json` | Agent 的 RSA 加密身份文件；必须持久化并限制为运行账户可读 |
| `JWXT_LOCAL_AGENT_KEY_FILE` | `.jwxt-local-agent-identity.json` | 本机参与教务池时使用的 RSA 加密身份文件 |
| `JWXT_SESSION_SYNC_KEYS` | 空 | 本地敏感会话缓存的轮换密钥环，按“新密钥,旧密钥”排列，每项至少 32 位 |
| `JWXT_SESSION_SYNC_KEY` | 从 `JWT_SECRET` 派生 | 单密钥兼容配置；新部署优先使用 `JWXT_SESSION_SYNC_KEYS` |
| `SSO_LOGIN_NODES` | 空 | 统一认证登录远端节点 JSON 数组；节点字段为 `id`、可选 `name`、`url`、可选 `auth`、`enabled`、`weight` |
| `SSO_LOGIN_LOCAL_ENABLED` | `false` | 兼容环境变量：本机是否参与完整教务服务池（登录与查询绑定） |
| `SSO_LOGIN_LOCAL_WEIGHT` | `1` | 本机教务服务节点权重，范围 `1..100` |
| `SSO_LOGIN_TIMEOUT_MS` | `JWXT_PROXY_TIMEOUT_MS` | 登录池单节点请求超时（毫秒） |
| `PROXY_AUTH` | 空 | 教务代理端校验密钥 |
| `PROXY_PORT` | `23334` | 教务代理监听端口 |
| `MEDIA_STORAGE_PROVIDER` | `local` | 媒体资源默认存储后端；可设为 `local`、`onedrive-cn`、`cos` 或 `oss`，未单独指定图片/视频时作为回退值 |
| `MEDIA_STORAGE_IMAGE_PROVIDER` | 空 | 图片资源存储后端；可选值同上，留空时沿用默认后端 |
| `MEDIA_STORAGE_VIDEO_PROVIDER` | 空 | 视频资源存储后端；可选值同上，留空时沿用默认后端 |
| `MEDIA_STORAGE_REMOTE_PREFIXES` | `forum` | 哪些 `/uploads/...` 前缀走远端存储，逗号分隔 |
| `ONEDRIVE_CN_TENANT_ID` | 空 | 世纪互联版 Microsoft 365 / Entra 租户 ID |
| `ONEDRIVE_CN_CLIENT_ID` | 空 | 世纪互联应用注册的客户端 ID |
| `ONEDRIVE_CN_CLIENT_SECRET` | 空 | 世纪互联应用注册的客户端密钥 |
| `ONEDRIVE_CN_DRIVE_ID` | 空 | SharePoint 文档库或 OneDrive 对应的 Drive ID |
| `ONEDRIVE_CN_ROOT_PATH` | 空 | 远端根目录下的存储子路径，例如 `cpu-web-media` |
| `TENCENT_COS_*` | 空 | 腾讯云 COS 的密钥、存储桶、地域、根路径与公开域名，完整变量见 `server/.env.example` |
| `ALIYUN_OSS_*` | 空 | 阿里云 OSS 的对应配置，完整变量见 `server/.env.example` |
| `WEB_STATIC_PROVIDER` | 图片使用 OSS 时为 `oss`，否则为 `cos` | Web 构建静态文件使用的对象存储，与图片、视频后端相互独立 |
| `COS_TO_OSS_SHADOW_MIRROR` | 开启 | 部署后在后台把 OSS 缺少的 COS 对象增量镜像过去；设为 `0` 关闭 |
| `DESKTOP_APP_DOWNLOAD_URL` | 空 | PDS 解析失败时的可选备用下载页，必须是 https。留空时不会再回落到旧蓝奏云链接 |
| `DESKTOP_APP_DOWNLOAD_PASSWORD` | 空 | 备用网盘分享页的提取码；PDS 直链模式下不显示 |
| `DESKTOP_PDS_SHARE_URL` | 桌面端固定文件夹分享 | 阿里云盘企业版（PDS）文件夹分享链接。建议内含 `Windows` / `macOS` 子目录；服务端递归选择最后更新的 `.exe` 与 Apple Silicon `.dmg`，每次请求临时换取直链并由本站稳定地址 302 跳转 |
| `DESKTOP_PDS_SHARE_PASSWORD` | 空 | PDS 分享提取码；无提取码时留空 |
| `ANDROID_APP_PDS_SHARE_URL` | 复用桌面端 PDS 分享 | 可选的安卓专用 PDS 文件夹分享链接；未配置时复用 `DESKTOP_PDS_SHARE_URL`，选择 `server/src/releases/android.json` 指定的 APK，不因上传了更高版本而自动发布 |
| `ANDROID_APP_PDS_SHARE_PASSWORD` | 复用桌面端 PDS 提取码 | 安卓专用 PDS 分享提取码；仅在配置安卓专用分享链接时使用 |
| `ASSESSMENT_TOOL_PDS_SHARE_URL` | 复用桌面端 PDS 分享 | 综测填表工具的可选独立分享链接；默认在桌面端分享中选择版本号最高的 `药大拾间-综测填表工具-v*.zip` |
| `ASSESSMENT_TOOL_PDS_SHARE_PASSWORD` | 复用桌面端 PDS 提取码 | 综测填表工具独立分享的提取码；仅在配置独立分享链接时使用 |
| `DESKTOP_APP_VERSION` | 空 | 桌面端安装包版本号的可选显式覆盖；Windows 与 macOS 的 PDS 标准文件名会自动提取版本 |
| `CAMPUS_MAP_PDS_SHARE_URL` | 校园地图原图固定分享 | 校园地图原图的阿里云盘企业版分享链接；服务端选择其中体积最大的图片，为页面查看与“下载原图”分别换取内联/附件直链并 302 跳转，原图不进入前端包，也不经过本站带宽 |
| `CAMPUS_MAP_PDS_SHARE_PASSWORD` | 空 | 校园地图原图 PDS 分享提取码；无提取码时留空 |
| `PG_DUMP_BIN` | `pg_dump` | 后台数据库备份使用的命令路径 |

补充说明：

- AI 文本审核、图片审核、匿名信誉阈值、站点域名等配置现在主要保存在数据库 `site_settings` 中，通过管理后台维护。
- APNs 实况活动采用逐设备远程启动 + 学校统一广播更新：iOS 18 及以上同步已加载学期的最小启动时间计划，无需每天打开 App；课前提前量可设为 0–60 分钟，默认 15 分钟。课程详情保存在本机，启动 token 在服务端加密。后台「APNs 推送」只需配置凭据，频道自动创建并跨日复用，无需手动管理。详见 [APNs 配置与验收](docs/apns.md)。
- 构建后的前端静态资源可直接由 Express 提供，单独运行服务不依赖 Nginx；但默认的蓝绿更新通过切换 Nginx 上游完成，生产环境需要 Nginx。
- 腾讯云 COS 与阿里云 OSS 也可在管理后台配置，不必写入环境变量。
- 世纪互联版 OneDrive / SharePoint 媒体存储现在支持直接在管理后台配置：填写 Azure 应用 ID、密钥、SharePoint 站点地址后，点击“登录授权”完成回调授权，再选择文档库即可。
- 管理后台支持按媒体类型分别切换后端，例如“图片走 COS、视频走世纪互联”。切换后会立刻影响后续新上传文件；历史远端文件仍可继续读取，不会因切换而失效。
- 回调地址固定为 `https://你的站点域名/api/storage/onedrive-cn/callback`；如果你在后台配置了“网站域名”，系统会优先用它生成回调地址。
- 推荐在世纪互联环境给该应用授予 Microsoft Graph 委托权限 `offline_access`、`User.Read`、`Files.ReadWrite.All`、`Sites.ReadWrite.All`，并完成管理员同意。
- `MEDIA_STORAGE_PROVIDER`、`MEDIA_STORAGE_IMAGE_PROVIDER`、`MEDIA_STORAGE_VIDEO_PROVIDER` 与 `ONEDRIVE_CN_*` 这些环境变量仍可作为后备方式使用，但新的后台授权流程优先面向管理后台配置。

## 出站教务 Agent 与负载均衡

推荐使用出站 Agent 替代 FRP。主服务只暴露一个 WebSocket 路由，校内机器主动连接主服务，因此 Agent 机器不需要公网 IP 或入站端口。

```text
浏览器 ──HTTPS──► 主服务
                   ▲
                   │ WSS（Agent 主动发起）
          ┌────────┼────────┐
       校内 Agent A     校内 Agent B     其它 Agent
          │                │
          └──────► 统一认证 / 教务系统
```

在“管理后台 → 教务节点”中完成配置：

- “教务服务”是一项完整能力，统一包含统一认证登录、教务登录、会话建立、课表/成绩等后续查询，以及校内宿舍电费查询，不能分别开关。
- 多台启用“教务服务”的 Agent 与可选的本机组成加权负载均衡池；正常查询粘在创建会话的节点，节点离线、超时或丢失内存会话后，主服务会把加密快照恢复到另一节点。
- 宿舍电费查询不依赖教务会话，会在可用的远程校园 Agent 之间负载均衡并自动换节点重试；主服务保留 30 秒结果缓存，不需要再暴露 FRP HTTP 地址。
- “公告抓取”是独立能力。具有该能力的 Agent 可以有多台，但实际抓取只走后台明确指定的一台，不参与负载均衡；不指定时回退到旧 HTTP 代理或本机。
- Agent 首次部署到支持远程更新的版本后，可在管理后台直接点击对应节点的“远程更新”。节点会先确认指令，再由独立进程拉取代码、构建并重启，完成后自动重连；日志写入 `server/logs/agent-remote-update.log`。
- Agent 成功启动后会自动从 PM2 中注销已被取代的 `cpu-jwxt-proxy`，宿舍电费与教务访问均不再需要该入站代理。
- 管理接口不会返回已有密钥明文。新增或重置密钥时只显示一次，需立即复制到 Agent 机器。

Agent 机器使用与主服务相同版本的 `server` 代码，构建后配置：

```env
JWXT_AGENT_SERVER=wss://your-main-site.example.com/api/internal/jwxt-agent/connect
JWXT_AGENT_ID=campus-a
JWXT_AGENT_TOKEN=后台生成的密钥
JWXT_AGENT_KEY_FILE=.jwxt-agent-identity.json
NODE_ENV=production
REDIS_ENABLED=false
# 校园侧地址不是默认值时才需要设置
DORM_ELECTRIC_CAMPUS_BASE=http://10.200.13.18:8899
```

然后运行：

```bash
./deploy.sh agent-init
# 后续更新
./deploy.sh agent-update
# 查看连接日志
./deploy.sh agent-logs
# 开启、查看或关闭 Linux 开机自启
./deploy.sh agent-autostart
./deploy.sh agent-autostart-status
./deploy.sh agent-autostart-off
```

Windows Agent 使用仓库根目录的脚本：

```powershell
# 首次部署
.\deploy-agent.cmd init
# 后续更新
.\deploy-agent.cmd update
# 查看连接日志
.\deploy-agent.cmd logs -Lines 200
# 查看状态
.\deploy-agent.cmd status
# 开启当前用户登录后的自动启动
.\deploy-agent.cmd autostart
# 查看自动启动状态
.\deploy-agent.cmd autostart-status
# 关闭自动启动
.\deploy-agent.cmd autostart-off
```

Windows 脚本会检查并安装 Node.js 22+ 与 PM2；更新前会停止 Agent，避免运行中的 Prisma DLL 阻止构建，失败时会尝试恢复原进程。执行 `autostart` 后，脚本会为当前 Windows 用户注册登录启动项，并以隐藏窗口启动 Agent，无需管理员权限；启动失败原因会写入 `server\logs\jwxt-agent-autostart.log`。仓库路径变化后重新执行一次 `autostart` 即可更新启动项。

只配置了 `JWXT_AGENT_*` 且没有 `DATABASE_URL` 的 Agent 机器，也可以继续执行 `./deploy.sh update`，脚本会自动识别并切换到 Agent 更新流程。旧部署使用 `proxy-update` 时，如果检测到 `JWXT_AGENT_*`，也会自动迁移到 Agent 流程。

如果主服务前面有 Nginx，需要允许 WebSocket Upgrade：

```nginx
location /api/internal/jwxt-agent/connect {
    proxy_pass http://127.0.0.1:23333;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_read_timeout 90s;
}
```

`JWXT_AGENTS`、`JWXT_CRAWL_AGENT_ID`、`SSO_LOGIN_LOCAL_ENABLED` 和 `SSO_LOGIN_LOCAL_WEIGHT` 仍可用于首次启动。管理后台首次保存后，数据库中的配置成为权威配置。旧 `LOGIN_AGENT_*` 变量、`login-agent` 命令、`JWXT_PROXY_URL` 和 `SSO_LOGIN_NODES` 路径保留用于平滑迁移，但新部署无需 FRP，也无需运行旧 `proxy` 服务。

安全与部署注意：

- 每台 Agent 使用不同的至少 32 位连接密钥并只通过 WSS 传输；Web 登录时，浏览器会用目标 Agent 的 RSA 公钥封装 AES-256-GCM 凭据，远程登录密码不会以明文经过主服务。启用本机教务服务时，主服务本身就是登录节点，因此仍会在该进程内处理密码。
- Agent 首次成功连接时会固定其 RSA-3072 公钥。后续公钥不匹配的连接会被拒绝；合法轮换时应先停止 Agent、备份并移走旧 `JWXT_AGENT_KEY_FILE`，再在后台“解除身份固定”，随后启动 Agent。Linux 部署脚本会设置 `0600`，Windows 脚本会收紧 ACL。
- 活动 CookieJar 由源 Agent 针对每个目标 Agent 分别使用 RSA-OAEP-SHA256 + AES-256-GCM 加密。主服务与 Redis 只保存目标节点可解密的密文，不能读取远程 Agent 的 CookieJar；空闲期由 `JWXT_SESSION_IDLE_MS` 控制，默认 365 天。
- 跨节点仅自动重试课表、成绩、日历等幂等查询，不会重放密码提交。若学校按出口 IP 绑定会话，迁移失败时仍会要求用户重新登录。
- 本科用户只登录一次 `id.cpu.edu.cn` 统一认证；服务端复用统一认证会话自动向 `jwxt.cpu.edu.cn/jsxsd/sso.jsp` 换取教务会话，不使用教务独立账号密码或验证码登录。课表、成绩、考试、校历和培养方案全部从 `jwxt.cpu.edu.cn/jsxsd` 读取；登录入口沿用学校在统一认证中登记的 `jsxsd.cpu.edu.cn` 服务地址，不从该域名读取任何教务数据。各域 Cookie 都只保存在加密 CookieJar 中。
- pending 登录、浏览器会话和本机教务会话在写入 Redis/内存缓存前使用 AES-256-GCM 加密。生产环境建议配置 `JWXT_SESSION_SYNC_KEYS=新密钥,旧密钥`；轮换时先把新密钥放到首位，等待超过最长会话有效期后再删除旧密钥。多主服务实例必须共享同一密钥环。
- 加密快照与凭据封装使用 Agent v2 协议，v1 Agent 会被明确拒绝。升级时先安排维护窗口，停止旧 Agent，更新主服务和所有 Agent 后再恢复连接，不能混跑 v1/v2。
- 多个主服务实例必须共享 `JWT_SECRET`。目前 Agent WebSocket 会话属于接收连接的主服务实例，网关层需保证相关教务请求到达同一主实例。

浏览器侧防护：

- 站内与教务 token 只保存在服务端加密会话中；浏览器仅持有 `HttpOnly`、`Secure`、`SameSite=Strict` 的不透明会话 Cookie，旧版 Local Storage token 会在首次迁移后删除。
- 所有 Cookie 认证的写请求必须同时通过同源/允许来源检查和双提交 CSRF 校验；登录入口另有按 IP 与账号散列计数的限流。
- 认证、用户和教务响应均发送 `Cache-Control: no-store`。前端启用强制 CSP、Trusted Types 与 DOMPurify；生产响应同时启用 HSTS、`nosniff`、点击劫持和权限策略防护。
- 浏览器不再保存学校账号密码，旧版保存的凭据和成绩等敏感离线缓存会被清理。课表仍可保留非凭据的离线展示缓存。

## 部署

仓库自带 `deploy.sh`，面向 Debian / Ubuntu：

```bash
chmod +x deploy.sh
./deploy.sh
./deploy.sh update
./deploy.sh update-all
./deploy.sh swap-init 6
./deploy.sh build-status
./deploy.sh artifact-check
./deploy.sh nginx-http-fix
./deploy.sh restart
./deploy.sh logs
./deploy.sh status
# 开启、查看或关闭主服务 Linux 开机自启
./deploy.sh autostart
./deploy.sh autostart-status
./deploy.sh autostart-off
./deploy.sh reset-db
```

### PostgreSQL 初始化

脚本可以直接帮你创建数据库与账号：

```bash
./deploy.sh postgres-init
./deploy.sh
```

如果你已有现成 PostgreSQL：

```bash
./deploy.sh postgres-config "postgresql://user:password@127.0.0.1:5432/cpu_web?schema=public"
# 远程数据库需显式提供第二个独立数据库；本机 PostgreSQL 会自动创建 cpu_web_voicehub
./deploy.sh voicehub-postgres-config "postgresql://user:password@127.0.0.1:5432/cpu_web_voicehub"
./deploy.sh update
```

部署脚本会同时构建并由 PM2 管理 `cpu-web` 与 `cpu-voicehub`。`./deploy.sh autostart` 会为这两个主服务生成独立的 systemd 启动单元；Agent 机器使用 `./deploy.sh agent-autostart`，两套单元互不代替，也不会通过全局 `pm2 resurrect` 拉起无关进程。请用实际运行对应 PM2 进程的同一个 Linux 账号执行自启命令，脚本会在需要写入 systemd 时自动调用 `sudo`。关闭自启不会停止当前正在运行的进程。

`./deploy.sh update` 默认使用蓝绿更新：在备用端口启动新实例，就绪后切换 Nginx，再排空旧实例。服务端依赖与 Prisma 客户端由 CI 预装，生产机不执行 `npm ci`。首次使用前需完成教务 Agent 独立网关迁移，流程、前提与回退见[在线更新与蓝绿切换](./docs/zero-downtime-deployment.md)和[独立网关迁移](./docs/jwxt-gateway-deployment.md)。需要停机的更新须显式设置 `DEPLOY_UPDATE_MODE=maintenance`；已有蓝绿实例时不能再使用该模式。

更新会根据上次成功部署以来的变更路径，只处理受影响的子项目：只改主站不会重装、迁移、构建或重启药苑之声；只改药苑之声也不会重建主站。部署基线记录在 Git 元数据中，因此即使先手动执行 `git pull`，随后运行 `update` 也不会漏掉尚未部署的改动；首次启用基线记录时会安全地完整更新一次。维护模式下，依赖清单变更才会执行对应项目的 `npm ci`。需要完整重建时，使用 `./deploy.sh update-all`。主站把 `/voicehub/`（含 WebSocket）反向代理到仅监听 `127.0.0.1:23335` 的 Nuxt/Nitro 进程；可用 `./deploy.sh voicehub-logs` 单独查看日志。

低配生产机应先执行一次 `./deploy.sh swap-init 6`。该命令只使用固定路径 `/swapfile-cpu-web`，创建并持久启用 6 GiB Swap，同时设置 `vm.swappiness=10`；已启用时可重复执行。所有本机 `npm ci` 与生产构建都会经过资源护栏：低 CPU/IO 优先级、默认 2304 MiB Node heap、2 GiB 磁盘余量检查，并在低内存机器没有至少 2 GiB Swap 时拒绝冒险编译。可用 `./deploy.sh build-status` 查看实时资源状态。

GitHub Actions 是正式生产制品的权威构建来源，本地构建只用于按需开发验证，不是强制推送门禁或正式制品；详细门禁与完成判定见 [`docs/production-requirements.md`](docs/production-requirements.md)。`main` 的每次推送（包括仅修改文档或工作流）都会触发 `Linux deployment artifact` GitHub Actions。工作流在 Ubuntu/Node 24 上构建 `server/dist`、`web/dist` 与 `voicehub/.output`，生成绑定完整提交 SHA 的清单和三个 SHA-256 校验值，连同 CI 预装的服务端依赖信息一起上传为短期 Actions 审计制品 `cpu-web-linux-<SHA>`；每个 SHA 的构建都会完整运行，不会因后续推送被取消。随后的发布任务只在该 SHA 仍是 `main` 最新提交时，才强制更新仅含当前制品的 `deploy-artifacts` Git 传输分支和同名预发布资产（用于审计和手动取回），较旧的运行不会覆盖较新的制品。`./deploy.sh update`（包括 `DEPLOY_UPDATE_MODE=maintenance`）只经仓库当前 `origin`（可为已配置的 GitHub 镜像）取得制品，等待并验证它与当前 `HEAD` 完全匹配后再暂存、原子发布和健康检查。只有显式设置 `DEPLOY_ARTIFACT_URL` 时才会启用额外的 HTTP 下载备用源，默认不会绕过 `origin` 直连 GitHub。正式生产发布应使用 `DEPLOY_BUILD_MODE=ci`；默认的 `auto` 与 `ci` 相同，精确 SHA 的 GitHub 制品缺失时失败关闭，不会回退到生产机编译。只有在明确授权的应急维护更新中显式设置 `DEPLOY_BUILD_MODE=local` 才会在本机编译，蓝绿更新始终拒绝 `local`。`./deploy.sh artifact-check [完整提交 SHA]` 只下载、校验并缓存制品，不发布文件。解压后的制品缓存在 `.git/cpu-web-deploy-artifacts/`，默认只保留最近使用的 3 个（可用 `DEPLOY_ARTIFACT_CACHE_KEEP` 调整），本次使用的制品和上次成功部署的制品不会被清理。

`./deploy.sh redis-init` 会优先启用发行版自带的 `redis-server` systemd 服务。若日志明确出现 `libjemalloc.so.2: failed to map segment`，且原服务启用了 `MemoryDenyWriteExecute`，脚本只为该服务写入最小 drop-in 兼容覆盖并重新验证；切换失败时会恢复临时 daemon，避免部署期间直接丢失 Redis。

若宝塔把 HTTP 与 HTTPS 合并在同一个 Nginx `server` 中，可执行一次 `./deploy.sh nginx-http-fix`。脚本会备份 `/www/server/panel/vhost/nginx/cpu.lizmt.cn.conf`，把 80 端口拆成只负责跳转的入口，保留宝塔 ACME 验证 include，并把 `cputime.cn`、`www.cputime.cn`、`cpu.lizmt.cn` 统一 301 到 `https://cputime.cn`；只有 `nginx -t`、reload 和本机响应头回读全部通过才保留新配置，否则自动恢复备份。前端还包含同域 HTTP 页面兜底跳转，用于处理内置 WebView 未正确遵循代理跳转的情况。

生产环境的站点超级管理员也可以在“管理后台 → 更新部署”中触发同一套增量更新。后台入口只执行固定的 `bash deploy.sh update`，使用独立 runner 和 Git 元数据目录中的文件锁、状态及脱敏日志，因此主服务被 PM2 重载后仍能继续查询结果。首次加入该功能时仍需按原方式部署一次；如需紧急关闭后台部署，可在 `server/.env` 设置 `ADMIN_DEPLOY_ENABLED=false` 并重启主服务。

### 教务代理部署

```bash
./deploy.sh proxy-init
./deploy.sh proxy-update
./deploy.sh proxy-restart
./deploy.sh proxy-logs
```

部署脚本默认行为：

- 主服务端口：`23333`
- 教务代理端口：`23334`
- 药苑之声内部端口：`23335`（仅本机）
- Node 版本：脚本首次安装 Node 22；使用蓝绿更新前需升级到 Node 24
- 进程管理：`pm2`

## 多端与子项目说明

- iOS 客户端说明见 [ios_next/README.md](./ios_next/README.md)；旧版 WebView 客户端见 [ios/README.md](./ios/README.md)
- Android 正式版说明见 [android/README.md](./android/README.md)，测试版见 [android-next/README.md](./android-next/README.md)
- Android 打包、签名和发布操作见 [发布操作手册](./docs/android-release-runbook.md)，发布门禁与真机验收见 [发布要求](./docs/android-release.md)。
- HarmonyOS 客户端说明见 [harmony/README.md](./harmony/README.md)
- 微信小程序说明见 [miniprogram/README.md](./miniprogram/README.md)
- 桌面端说明见 [desktop/README.md](./desktop/README.md)
- 站外状态监控见 [ops/status-monitor/README.md](./ops/status-monitor/README.md)，源站动态防护见 [CPU-web 动态防护](./docs/dynamic-waf.md)

| 客户端 | 系统要求 | 获取方式 |
|---|---|---|
| iOS / iPadOS | 15.0 及以上（原生界面与小组件需 17.0） | [App Store](https://apps.apple.com/cn/app/id6811073406) |
| Android 正式版 | 8.0 及以上 | 站点 `/download` 页面 |
| 药大拾间 NEXT | Android 7.0 及以上 | 站点 `/next` 页面，凭邀请码 |
| HarmonyOS | 6.0 及以上 | 华为应用市场 |
| 桌面端 | Windows 10 / 11（64 位）、Apple Silicon macOS | 站点 `/download` 页面 |

当前多端能力概览：

- `/schedule` 已配置 PWA，可离线打开最近一次课表缓存。
- iOS、Android 与 HarmonyOS 的原生课表共用网页侧的课表桥；小组件或卡片的显示规则见 [小组件显示规则](./docs/schedule-widget-rules.md)。
- 两个 Android 工程的桥接脚本与原生配色分别由 `npm run android:generate` 和 `npm run android-next:generate` 生成，修改相关网页代码后需重新生成并一起提交，否则 CI 会失败。
- HarmonyOS 客户端注入 `CPUHarmony` 与 `CPUAndroid` 兼容桥接。桥接脚本 `NativeWebCompatibility.js` 和原生配色 `SchedulePalettes.ets` 由 `harmony/bridge/` 及其引用的 `web/src` 课表与主题代码生成：修改相关代码后在根目录运行 `npm run harmony:generate` 并一起提交，否则 CI 的“Verify HarmonyOS schedule bridges”步骤会失败。
- 后端提供 `/api/site/downloads/android-app`，会跳转到 `server/src/releases/android.json` 指定的企业盘 APK；`web/public/downloads/` 只保留当前版本，供 CI 校验签名与版本。

## 创意工坊

网页端提供游戏、工具与站点扩展的上传、私有预览、站长审核、公开使用和版本管理。扩展通过受控 SDK 使用公开信息、界面提示等能力；开屏与弹窗由站长单独启用确切版本。开发者可从 `/workshop/develop` 下载三类模板并生成中文 Agent 开发提示词；运行协议、SDK、打包方式与持久存储配置见[创意工坊开发与维护](docs/workshop.md)。

## 开发注意事项

- 当前主库仅支持 PostgreSQL；README 与部署脚本都以 PostgreSQL 为准。
- `web/public/sw.js` 当前只重点缓存 `/schedule` 相关静态资源，不是整站离线。
- 论坛、二手交流板块、课程点评、宿舍电费、赞助等能力都受站点功能开关控制。
- 学校 SSO 的教务 token 与站内 JWT 是两套独立会话。
- `web/src/views/services/campus3d/` 下的场景代码、界面、样式、图片和 OSM 数据由独立的建模工程导出生成，不要手改；联机位置只存在内存里，接口见 [三维校园](docs/campus-3d.md#联机)。
- 课表编辑上云要求 Android / iOS / Harmony / 桌面端容器环境，部分客户端能力只在对应容器内可用。
- Windows 下如果 Prisma 的 DLL 被占用，`prisma generate` 或 `server` 构建可能失败；先停止正在运行的 Node 后端进程再试。
- 根目录 `npm test` 运行 `server/tests` 与 `web/tests` 中除需要 PostgreSQL 或 `web/dist` 的少数文件外的全部 Node.js 测试，CI 在 Node.js 24 上执行同一命令（部分引用 `server/src` 的 Web 测试在 Node 22 上会因 tsx 的 CommonJS/ESM 互操作失败）；此外日常校验依赖后端构建、前端类型检查与前端构建。

## 安全与边界

- 项目不代表学校官方立场。
- 教务数据仅在用户授权后读取，不保存学校密码和验证码。
- 用户内容仅代表发布者本人观点；管理后台可对违规内容执行隐藏、锁帖、人工复核等操作。
- 二手交流只承载公开帖子与回复，不承诺交易真实性，也不提供资金托管或纠纷结算；用户应自行核验信息并优先在安全的校内公共场所沟通。

## 开源与非商业使用说明

药大拾间由学生自主开发和维护，仅供个人学习、技术研究、校园公益及非商业社区使用。**严禁未经项目维护方书面授权，将药大拾间品牌、官方构建、在线服务、生产资源或运营成果用于收费服务、商业推广、转售、付费部署及其他营利活动。**

站点名称、Logo、域名、官方安装包、生产配置、密钥、用户数据、学校标识、第三方素材和部署数据不随代码许可授权。不得以“药大拾间官方”“学校官方”或其他可能造成混淆的名义运营衍生项目。

仓库中可识别的开源代码与第三方组件仍按各自许可证执行；本说明不会改变 OCS、Electron 等第三方项目的既有许可，也不追溯撤销已经按既有许可证取得的权利。

## License

本项目建议采用 `AGPL-3.0-or-later` 作为代码开源协议；正式发布时请以仓库顶层 `LICENSE` 文件为准。

选择 AGPL 的原因是本项目主要以 Web 服务形式运行。社区可以自由学习、部署、修改和贡献代码；如果修改后的版本通过网络向用户提供服务，也应向相应用户开放对应源码。药大拾间品牌、官方构建、在线服务和生产资源不包含在该代码许可中，严禁未经授权用于商业用途。

除代码外，站点名称、视觉标识、域名、学校相关标识、用户数据、生产环境配置、密钥、第三方素材和部署数据均不随本协议授权。正式部署前请自行评估合规、隐私、安全和运维风险。
