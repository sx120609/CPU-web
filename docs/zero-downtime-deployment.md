# 在线更新与蓝绿切换

教务 Agent 已改为独立网关。首次后端发布前必须完成 [独立网关迁移](jwxt-gateway-deployment.md)；没有迁移或任一基线节点未就绪时，发布在启动候选前停止。使用独立网关时，排空以旧网站 upstream 的连接为准，不再等待承载网关长连接的全部 nginx worker 退出。下面涉及 HTTP 回源与全局 worker 排空的步骤仅用于旧版中断发布恢复。

`bash deploy.sh update` 默认使用蓝绿更新。只接受当前完整 SHA 的 GitHub Linux 制品；不在运行目录安装依赖、覆盖后端代码或执行 `pm2 restart`。推送和 CI 不会自动执行生产部署。

## 正常流程

1. `flock` 串行化更新，拉取代码并验证精确 SHA 制品及各组件 SHA-256。
2. 在 `.deploy/blue-green/releases/<sha>-<attempt>/` 提取源文件和制品，以硬链接放入 CI 预装的服务端依赖（见下文“服务端依赖”）。生产机不执行 `npm ci` 或 `prisma generate`。上传目录、运行数据、创意工坊作品包、VoiceHub 头像和备份继续共享；不会删除旧版本目录。
3. 将网页资源同步到已配置的存储，保留本地旧哈希资源。先验证入口 JS/CSS 的 HTTP 状态和 Content-Type，再替换入口 HTML。
4. 后端/VoiceHub 有变化时，在备用的本机端口启动新实例。后端必须完成配置加载、数据库检查及已配置 Redis 的可用性检查。`/api/ready` 返回就绪状态及实例完整 SHA。
5. 保存恢复记录和 Nginx 原始配置，检查配置并平滑 reload。通过公网 `/api/ready` 核对新 SHA，并检查实际页面入口及资源。
6. 等待切换前的 Nginx worker 退出。此时旧连接仍由旧版本完成；新实例暂时把业务 HTTP API 转交旧实例，以保留旧实例的连接状态。不会自动重试 POST。
7. 排空后，将新的 API 请求交给新实例，再等转交中的请求完成。删除旧 PM2 进程之后才允许新实例启动后台轮询任务，最后保存 PM2 状态及成功部署 SHA。

**纯前端更新**在完成首次蓝绿接管后只替换入口，不重启后端。后端会按文件身份/修改时间重新读取 HTML 和静态资源清单；回退 HTML 也无需重启。首次接管仍需启动包含这些能力的后端。

## 前提与配置

服务器需要 Node.js 24、PM2、Nginx、Git、tar、GNU coreutils 和 util-linux 的 `flock`。更新不会在线升级 Node、杀掉 PM2 或安装操作系统依赖。执行用户需要管理现有 PM2 实例、写入所选 Nginx 配置并测试/reload Nginx 的权限。

| 变量 | 默认值/用途 |
| --- | --- |
| `NGINX_SITE_CONFIG` | `/www/server/panel/vhost/nginx/cpu.lizmt.cn.conf` |
| `NGINX_BIN` | `/www/server/nginx/sbin/nginx` |
| `DEPLOY_NGINX_CONFIG` | 可选。指定实际包含主站 `proxy_pass http://127.0.0.1:<当前端口>` 的文件 |
| `DEPLOY_NGINX_CONFIGS` | 可选。已核对的多个代理文件绝对路径组成的 JSON 数组；用于主站和 QQBot 等独立 location 分散在不同文件时，统一备份、切换及回滚 |
| `DEPLOY_BLUE_PORT` / `DEPLOY_GREEN_PORT` | `PORT + 100` / `PORT + 101`，默认 23433 / 23434 |
| `DEPLOY_VOICE_BLUE_PORT` / `DEPLOY_VOICE_GREEN_PORT` | `PORT + 200` / `PORT + 201`，默认 23533 / 23534 |
| `DEPLOY_VERIFY_URL` | `https://cputime.cn`，用于验证公网切换 |
| `DEPLOY_INTERNAL_ORIGIN` | `https://cputime.cn`，VoiceHub 调用主站的稳定入口，不能指向会退役的实例端口 |
| `DEPLOY_DRAIN_SECONDS` | 每阶段默认等 120 秒 |
| `DEPLOY_DRAIN_FORCE_SECONDS` | 流量切换后旧实例最多保留 300 秒。到时仍有连接则回收旧实例，这些连接断开后由客户端重连到新实例。设为 0 时不回收，保留两个实例等待下一次 `update` |
| `DEPLOY_KEEP_RELEASES` | 部署回到 `active` 后保留最新的 3 个 release 目录（按目录名中的创建时间），可设为 1–1000 |
| `DEPLOY_CI_FETCH_TIMEOUT_SECONDS` | HTTP下载不可用时才回退Git，单次默认最多600秒；只对长期停滞或超过总限时的进程终止，不永久占用部署锁 |
| `DEPLOY_CI_GIT_LOW_SPEED_LIMIT` / `DEPLOY_CI_GIT_LOW_SPEED_SECONDS` | Git HTTP 连续 30 秒低于 10 KiB/s 时中止本次拉取，并进入受限重试 |
| `DEPLOY_ARTIFACT_URL` | 制品分支拉取失败后的首选 Release 地址；默认使用生产机实测更快且支持断点续传的 `gh.noki.eu.org` 镜像 |
| `DEPLOY_ARTIFACT_FALLBACK_URL` | 首选 Release 地址失败后的备用地址；默认回退到 `ghfast.top`，沿用同一分片继续下载 |
| `DEPLOY_ARTIFACT_PRIMARY_TIMEOUT_SECONDS` | 首选 Release 镜像单次最多使用1800秒；低速或失败时提前保留分片并切换备用地址 |
| `DEPLOY_ARTIFACT_RELEASE_TIMEOUT_SECONDS` | Release 单次下载总时限，默认1800秒；下载文件保留并在重试或下次部署时续传 |
| `DEPLOY_ARTIFACT_RELEASE_LOW_SPEED_LIMIT` / `DEPLOY_ARTIFACT_RELEASE_LOW_SPEED_SECONDS` | Release连续30秒低于10 KiB/s时切换下载通道，保留分片；可按实际网络调整，并显示实时进度 |
| `ADMIN_DEPLOY_TIMEOUT_SECONDS` | 后台部署 runner 默认最多运行 7200 秒；超时先终止部署进程组，10 秒后仍未退出则强制结束并释放锁 |

默认在站点配置和其所在目录下的绝对路径 include 中寻找唯一的主站代理文件。间接 upstream、多个匹配文件、外部配置或不明确的匹配会停止更新，需明确指定 `DEPLOY_NGINX_CONFIG`。检测到配置被其他操作修改时不覆盖。不要同时通过宝塔或另一个工具修改同一代理配置。

若同一旧端口服务于多个文件中的 location，首次接管应使用 `DEPLOY_NGINX_CONFIGS` 列出所有相关文件，不能只选择首页所在的代理。后续部署会从活动状态中复用并重新验证这组路径，无需后台任务再次注入变量。所有配置写入完成并通过 `nginx -t` 后才 reload；中断或写入失败时可恢复部分已切换文件。回滚前先检查整组配置，发现外部编辑则保留实例、停止恢复，避免覆盖未知修改。

Nginx 不能配置非零 `worker_shutdown_timeout` 强制终止旧连接；检测到该设置时更新会停止。保留 Nginx 默认的优雅退出行为。

外部访问及内部调用应使用稳定的 Nginx 入口。旧的 `23333` 是首次接管前的进程端口，不再作为之后的稳定直连地址。若另有服务硬编码了该端口，应先改为稳定入口。新实例只监听 `127.0.0.1`，无需开放备用端口到公网。

更新期间需要同时容纳两个后端（若 VoiceHub 更新则也需要两个 VoiceHub）及隔离依赖。端口占用、依赖准备失败或健康检查失败均不停止旧实例。部署回到 `active` 阶段后自动删除 `.deploy/blue-green/releases` 下的旧目录，保留 state.json 引用的目录（含 VoiceHub 进程名对应的目录）、任一进程的工作目录或命令行指向的目录、PM2 列表中任一进程（含已停止的）引用的目录，以及最新的 `DEPLOY_KEEP_RELEASES` 个目录。其余阶段一律不清理。删除前先把旧目录中的创意工坊包收进共享目录；删除只解除指向共享上传、运行数据和 `.env` 的链接，不进入链接目标。清理失败只记录警告，不影响部署结果。

## 失败、长连接与恢复

状态保存在 `.deploy/blue-green/state.json`，配置和 HTML 备份在对应 release 目录，权限限制为部署用户可读。

- `active`：实例接管及旧进程回收均完成。
- `preparing` / `switching`：中断在准备或切换期间。再次执行更新会先验证旧实例、检查配置快照并恢复旧路由，然后等候候选实例连接排空。
- `rollback-draining`：已恢复旧路由，但保留候选实例完成可能已收到的请求。
- `recovery-required`：恢复配置失败，例如配置被别人改过。再次更新只在当前配置与已保存的原始/候选配置一致时继续，不会覆盖未知配置。
- `draining`：新页面和入口已切换，但转交请求或 QQBot 交接尚未结束，或 `DEPLOY_DRAIN_FORCE_SECONDS` 设为 0 且旧连接未排空。命令以未完成退出，不记录新的成功部署 SHA。再次执行 `update` 会先完成排空和接管，不能直接开始第三个版本。旧连接未排空在默认配置下不产生此状态。

教务 Agent 通过独立常驻网关连接，常规网站更新不重启网关或要求 Agent 重连。

用户侧的长连接不阻塞发布，分两层处理：

- 旧实例读到交接文件后立即结束自己持有的长连接：拾间节点的事件流（节点 2 秒后重连）和任务进度流（页面自动重新订阅），并拒绝新的节点连接。重连的请求由 Nginx 送到新实例。新增长连接接口时用 `server/src/utils/deploymentDrain.ts` 的 `onDeploymentDrain` 登记关闭函数。
- 部署程序等待旧实例端口空闲 `DEPLOY_DRAIN_SECONDS`，仍有连接时继续等到 `DEPLOY_DRAIN_FORCE_SECONDS`，然后回收旧实例。此时仍连着的请求都早于流量切换、已持续超过该时限，断开后由客户端重连或重试。

NapCat 主动连接模式已纳入自动发布交接。新实例通过就绪检查、Nginx 切换及公网验证后，部署程序向旧实例写入绑定旧/新 release ID 的本地交接文件。旧实例等待消息处理、动作回执、延迟 AI 回复和正在交互的刷课任务结束，并持续空闲 5 秒后，用 WebSocket `1012` 请求 NapCat 正常重连。交接文件出现 180 秒后仍有未结束的工作时，旧实例同样请求重连，不再等待。若旧实例原来在线，发布必须确认 NapCat 已连接新实例才回收旧进程；重连超时保留两个实例，后续 `update` 按持久化记录继续，不把未完成交接计为成功。此过程会短暂重建 QQBot 连接，常规发布无需逐次人工确认；不会重建登录 Agent 连接。

没有 `qqbotDrainFile` 的旧版实例不支持上述控制协议，首次升级需要通过旧实例的管理员配置接口提交空配置补丁触发一次正常重连，配置值保持原样。不要用杀进程代替首次迁移。新旧前后端接口仍需兼容，不能在一次发布中删除旧页面正在调用的接口。

`logs`、`voicehub-logs`、`restart` 会识别当前受管实例。手动 `restart` 是有意重启，不具有在线 `update` 的不中断保证。恢复中的状态会拒绝不明确的运行实例操作。

项目自启动单元在蓝绿接管后使用 `pm2 resurrect` 恢复已保存的实例和独立目录，不再从旧的 `server/dist` 启动另一个主服务。

## 数据库变更

普通更新不会猜测数据库变更是否向后兼容。发现 schema/迁移变化，或执行强制全量更新时，默认先停止，旧服务继续运行。

只有审查过向后兼容的扩展迁移后，才使用：

```bash
DEPLOY_ALLOW_SCHEMA_EXPAND=1 bash deploy.sh update
```

该开关是迁移兼容性的人工确认，不是自动验证证明。删除/重命名字段、收紧约束、重写数据等需要分阶段发布或安排维护窗口。数据库写入不随文件回退自动撤销。

管理后台的“更新并部署”会在弹窗中要求超级管理员作出同样的一次性确认，并把授权只传给本次 detached runner。授权会写入脱敏部署日志，但会从候选服务和 PM2 运行环境中移除；后台不接受自定义命令或持久化该开关。

`DEPLOY_UPDATE_MODE=maintenance` 仅保留给尚未接管蓝绿的旧安装，明确允许短暂中断；已有蓝绿状态时拒绝混用旧式运行目录更新。维护更新同样只发布精确 SHA 的 GitHub 制品，制品缺失时失败关闭；只有明确授权的应急场景显式设置 `DEPLOY_BUILD_MODE=local` 才会在生产机编译。

## 验证范围

GitHub Actions 在 Ubuntu 24.04 / Node.js 24 下运行准备失败、配置冲突、错误 SHA、切换/回退失败、排空超时、前端热更新/回退及请求转交测试，并使用真实 Nginx 持续请求和正在传输的旧响应验证平滑 reload。测试不能代替生产接入验收；第一次生产接管仍需实际核对代理文件、稳定内部入口、资源容量和长连接状态。

此流程消除的是正常部署停止唯一后端造成的空窗，不覆盖 CDN 停服、主机断电、数据库不兼容、外部网络故障等独立故障。


### 服务端依赖

`server/node_modules`（含生成好的 Prisma 客户端）只在 CI 中构建，生产机从不安装 npm 包。

- **依赖键**：`server/package.json` 的依赖字段、`package-lock.json`、`.npmrc` 和 `prisma/schema.prisma` 的 SHA-256（`node ops/deploy/server-modules.mjs key server`）。脚本字段和行尾不影响依赖键。
- **CI**：在 Ubuntu 24.04、Node.js 24 上按锁文件全新安装并生成 Prisma 客户端，删去 onnxruntime-node 中非 linux/x64 的库，以固定顺序、属主和时间打包。附件名为 `cpu-web-server-modules-<包的 SHA-256>.tar.gz`，同名附件内容必然相同，已存在时不重复上传。部署清单的 `serverModules` 记录依赖键、文件名、大小和 SHA-256。
- **部署**：`deploy.sh update` 读取清单；本机 `.deploy/blue-green/server-modules/<依赖键>/` 已完整时不下载，否则按与部署包相同的镜像顺序续传下载并核对大小和 SHA-256。蓝绿脚本核对依赖键与本次源码一致后，以低 CPU、低 IO 优先级解包一次，再用 `cp -al` 硬链接进新版本目录。
- 依赖未变的后端更新不下载、不解包，只建立硬链接。依赖仓库保留仍有版本目录链接的依赖集，其余在部署成功后删除。
- 清单没有 `serverModules` 的旧制品一律拒绝部署，旧版本继续运行。

### 慢速产物下载

默认优先通过按提交固定的 `cpu-web-linux-COMMIT_SHA.tar.gz` Release 资产下载，再回退到 Git transport。每个 SHA 的资产独立发布，即使 main 已前进也能取得对应版本，不再依赖会被镜像缓存的共享文件名。固定 SHA 地址不追加随机尝试参数或禁用缓存请求头，允许镜像复用完整文件；自定义共享地址仍追加提交参数。

- 单次 HTTP 下载默认允许 1800 秒；连续30秒低于10 KiB/s时提前切换备用通道，避免几百字节/秒的传输长时间占用部署锁。
- 禁用 curl 内部重试，由部署程序切换通道并从已保存的字节位置续传，避免 curl 重试时截断本轮已下载内容。
- Git回退默认允许600秒，不再20秒终止传输。
- 等待对应产物默认3600秒；后台部署任务总上限7200秒，可通过原有环境变量调整。
- 仍保留完整SHA、包清单和组件哈希验证，不接受其他提交的包，不回退生产机编译。
