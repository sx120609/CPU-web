# 药大拾间状态监控

一个独立运行的小服务：定时从外部探测药大拾间的各个入口，记录 90 天可用率，提供公开的状态页，并在中断、恢复和证书临期时发通知。

它要部署在**主站以外的服务器**上，主站整机不可用时状态页和告警才还能工作。自己搭服务器运行时只用 Node.js 自带模块，不需要安装任何 npm 依赖；不读写主站的数据库，也不需要主站的任何密钥。

线上的 `status.cputime.cn` 用的是同一套代码的 EdgeOne Pages 版本，见下文“EdgeOne Pages 部署”。

## 探测什么

默认配置（`config.example.json`）包含：

| 检查项 | 探测方式 | 说明 |
| --- | --- | --- |
| 网站首页 | `GET /`，页面里要有 `id="app"` | 主要服务 |
| 页面资源 | 取回首页，再逐个请求它引用的脚本和样式 | 能发现发布后入口文件 404、CDN 不可用、资源被回退成 HTML |
| 接口服务 | `GET /api/health` | 主要服务 |
| 数据服务 | `GET /api/ready`，要求 `data.ready` 为真 | 主要服务；覆盖数据库、缓存和教务网关，同时读取主站当前版本 |
| 论坛 | `GET /api/boards` | 一次真实的数据库读取 |
| 教务 Agent | `GET /api/ready`，读取 `data.jwxtAgents` | 显示在线台数；全部离线算中断，只掉了一部分算降级 |
| 拾间 AI | `GET /api/ready`，读取 `data.assistantUpstreams` | 显示可用线路数；全部不可用算中断，主线路不可用但备用线路还在算降级 |
| 药苑之声 | `GET /voicehub/` | 独立的 Nuxt 服务 |
| www.cputime.cn、cpu.lizmt.cn | `GET /api/health` | 其他入口域名 |

每次 HTTPS 探测都会顺带读取证书到期时间，所以探测到的每个域名（包括静态资源域名）都会出现在“证书有效期”里，不用单独配置。

## 判定规则

- 每个检查项默认每 60 秒探测一次，每次都新建连接，各项错开启动。
- 一次探测失败后隔 3 秒重试，两次都失败才记为一次失败。
- 连续 2 次失败（约 2 分钟）判定为中断并发通知；之后第一次成功即恢复。
- 响应超过 3 秒记为“响应缓慢”，不算中断，也不发通知。
- 检查项可以配置降级规则（`degraded`）：服务可用但不完整时，状态页显示规则里的说明，连续 2 次命中后发“降级”通知，恢复时再通知一次。降级期间仍计入可用，不出现在“近期事件”里。
- 探测失败时会先确认监控机自己能不能上网（请求 `connectivity.urls`）。监控机断网期间的结果不计入可用率、不触发告警。
- 可用率按探测成功的次数计算。状态页上一天内失败不到 5% 标为“短暂异常”，否则标为“中断”。
- 证书剩余天数跌破 14、7、3、1 天时各提醒一次，证书换新后重新计。

这些数值都可以在配置里改，见下文。

## 部署

需要 Node.js 18 或更高版本。仓库是公开的，可以只取这个目录：

```bash
git clone --depth 1 --filter=blob:none --sparse https://github.com/sx120609/CPU-web.git cpu-status
cd cpu-status
git sparse-checkout set ops/status-monitor
cd ops/status-monitor
cp config.example.json config.json
```

先核对配置，每项探测一次并打印结果（不写数据、不发通知，有失败时退出码为 1）：

```bash
node bin/status-monitor.mjs --config config.json --once
```

确认无误后常驻运行。用 PM2：

```bash
pm2 start bin/status-monitor.mjs --interpreter node --name cpu-status -- --config config.json
pm2 save
```

或者用 systemd（`/etc/systemd/system/cpu-status.service`）。配置文件放在别处时，把其中的 `dataDir` 写成绝对路径：

```ini
[Unit]
Description=CPU-web status monitor
After=network-online.target
Wants=network-online.target

[Service]
User=cpu-status
WorkingDirectory=/opt/cpu-status/ops/status-monitor
EnvironmentFile=-/etc/cpu-status.env
ExecStart=/usr/bin/node bin/status-monitor.mjs --config /etc/cpu-status.json
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/var/lib/cpu-status

[Install]
WantedBy=multi-user.target
```

服务默认只监听 `127.0.0.1:8787`，对外访问交给 Nginx（宝塔里是“添加站点 → 反向代理”，目标填 `http://127.0.0.1:8787`，不要开启代理缓存）：

```nginx
location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host $host;
}
```

想不经 Nginx 直接访问，把 `listen.host` 改成 `0.0.0.0` 并放行端口。

更新时在目录里 `git pull` 再重启进程；历史数据在 `dataDir`，不受影响。

## EdgeOne Pages 部署

`eo/` 和 `cloud-functions/` 把同一套探测、判定和页面代码接到 EdgeOne Pages 的云函数上：没有常驻进程，由外部定时任务每次触发一轮探测，历史数据存在项目自带的 Blob 存储里。

| 路径 | 说明 |
| --- | --- |
| `/` | 状态页 |
| `/api/status` | 状态页的全部数据（JSON） |
| `/healthz` | 3 分钟没有新样本时返回 503 |
| `POST /api/internal/tick` | 执行一轮探测，要带 `Authorization: Bearer <密钥>` |

检查项写在 `eo/site-config.mjs`（不读 `config.json`），内容都是可以公开的。项目的环境变量里要配置：

| 变量 | 说明 |
| --- | --- |
| `STATUS_TRIGGER_SECRET` | 触发探测的密钥，至少 32 个字符，只填在控制台和定时任务里，不入库 |
| `STATUS_REQUIRED_REGION` | 可选。填了以后只有在这个地域执行的探测才会被记录，其余返回 503；线上填的是 `ap-nanjing` |

构建上传包：

```bash
npm install
npm test
node tools/build-eo.mjs
```

产物在 `output/upload`（不入库），把这个目录里的内容打成 ZIP，在 EdgeOne Pages 控制台用“直接上传”发布到现有项目。构建时固定了云函数地域为 `ap-nanjing`，要换地域得同时改 `tools/build-eo.mjs` 和 `STATUS_REQUIRED_REGION`。

和自己搭服务器的版本相比有几处不同：

- 探测间隔由外部定时任务决定，单次请求的时限是 4 秒。
- 历史条按实际采集到的时间范围显示：数据少时每条是几分钟，积累多了逐步变成小时、天，最多 90 条（手机上 45 条）。没有采集到数据的时段显示为“无数据”。
- 页面自动刷新 5 分钟后暂停，点“继续刷新”恢复。
- `eo/site-config.mjs` 里没有配置通知渠道。

## 配置

`config.json` 不入库。常用字段：

| 字段 | 默认值 | 说明 |
| --- | --- | --- |
| `title`、`siteName`、`siteUrl` | 药大拾间服务状态、药大拾间、`https://cputime.cn` | 状态页标题、品牌名和“返回主站”的地址 |
| `publicUrl` | 空 | 状态页自己的公网地址，填了会附在通知末尾 |
| `timezone` | `Asia/Shanghai` | 按这个时区划分自然日和显示时间 |
| `listen.host`、`listen.port` | `127.0.0.1`、`8787` | 监听地址 |
| `dataDir` | `data` | 历史数据目录，相对路径以配置文件所在目录为准 |
| `corsOrigins` | 空 | 允许跨域读取 `/api/status` 的来源，主站想在页面里显示状态时用 |
| `defaults.intervalSeconds` | 60 | 探测间隔，10 秒以上 |
| `defaults.timeoutMs` | 10000 | 单次探测的总时限 |
| `defaults.slowMs` | 3000 | 超过即“响应缓慢”，0 表示不判断 |
| `defaults.failureThreshold` | 2 | 连续失败几次判定中断 |
| `defaults.retryDelayMs` | 3000 | 失败后隔多久重试 |
| `connectivity.urls` | 百度、腾讯首页 | 用来判断监控机自己是否在线；设为空数组可关闭 |
| `certificate.warnDays` | 14 | 证书剩余多少天开始提醒 |

`groups` 是状态页上的分组，每组有若干检查项：

| 字段 | 说明 |
| --- | --- |
| `id` | 必填，小写字母、数字和连字符。历史数据按它保存，**改了 id 就等于换了一个新检查项** |
| `name`、`description` | 状态页上显示的名称和补充说明 |
| `url` | 探测地址 |
| `type` | `http`（默认）或 `assets`（取回页面并检查它引用的脚本和样式） |
| `critical` | 为真时，它中断会让总状态显示“主要服务中断”，否则是“部分服务异常” |
| `expect.status` | 允许的状态码，默认 200，可以是数组 |
| `expect.contains` | 响应体必须包含的文字 |
| `expect.json` | “路径: 期望值”，如 `{ "data.ready": true }` |
| `expect.jsonMin` | “路径: 最小值”，该字段必须是不小于它的数字，如 `{ "data.jwxtAgents.online": 1 }` |
| `failureText` | 取值不符合预期时显示的原因，如“机器人未连接”。响应里根本没有这个字段时，显示的是“未取得状态数据” |
| `degraded` | 降级规则：`json`、`jsonMin` 写法同上，`text` 是状态页和通知里的说明。`expect` 通过而这里不满足时算降级 |
| `detail` | 显示在状态旁边的一行数据，`{路径}` 会换成响应里的值，如 `在线 {data.jwxtAgents.online}/{data.jwxtAgents.total} 台` |
| `versionFrom` | 从响应 JSON 的这个路径读取主站版本，显示在页脚 |
| `method`、`headers`、`followRedirects` | 请求细节，默认 `GET`、无额外请求头、跟随重定向 |
| `intervalSeconds` 等 | `defaults` 里的五项都可以按检查项单独覆盖 |

状态页和通知里的失败原因是公开的，只会出现“HTTP 502”“请求超时”这类简短说明，不含探测地址。

## 通知

`notify` 是渠道列表，为空时不发通知。短时间内的多个事件会合并成一条消息。

```json
"notify": [
  { "name": "企业微信", "format": "text", "urlEnv": "STATUS_NOTIFY_URL" },
  { "name": "QQ 群", "format": "onebot", "url": "http://127.0.0.1:3000/send_group_msg", "groupId": 123456789, "tokenEnv": "ONEBOT_TOKEN", "events": ["down", "recovered"] }
]
```

| `format` | 适用 | 请求体 |
| --- | --- | --- |
| `text` | 企业微信群机器人、钉钉自定义机器人 | `{"msgtype":"text","text":{"content":"…"}}` |
| `feishu` | 飞书自定义机器人 | `{"msg_type":"text","content":{"text":"…"}}` |
| `onebot` | NapCat 等 OneBot 11 的 HTTP 接口 | `{"group_id":…,"message":"…"}`，需要 `groupId` 或 `userId`，可选 `token` |
| `generic` | 自己的接收端 | `{"title","text","site","statusPage","events"}` |

- 地址和令牌带密钥，建议用 `urlEnv`、`tokenEnv` 从环境变量读取；它们不会出现在日志里。
- `events` 可以只订阅 `down`、`degraded`、`recovered`、`certificate` 中的一部分，默认全部。
- 钉钉机器人请用“自定义关键词”方式，关键词填品牌名（消息标题以“【药大拾间】”开头）；加签方式不支持。
- 用 OneBot 时，不要把通知发到和主站同一台机器上的机器人，否则主站整机故障时消息发不出来。

配置好以后发一条测试消息：

```bash
node bin/status-monitor.mjs --config config.json --test-notify
```

## 接口

| 路径 | 说明 |
| --- | --- |
| `/` | 状态页，每分钟自动刷新 |
| `/api/status` | 状态页的全部数据（JSON） |
| `/healthz` | 监控自身的健康检查，探测循环停滞时返回 503 |

所有响应都是 `Cache-Control: no-store`。

## 数据和日志

- 历史数据只有一个文件：`dataDir/state.json`，包含每个检查项 90 天的按日统计、最近 200 条事件和证书到期时间。备份或迁移时复制它即可。
- 文件损坏时会被改名为 `state.json.corrupt-<时间戳>`，监控从空数据继续运行。
- 日志每行一个 JSON 对象，写到标准输出：`check_failed`（单次探测失败）、`status_down`、`status_degraded`、`status_recovered`、`status_certificate`、`monitor_offline`（监控机自己断网）、`notify_sent`、`notify_failed`。

## 局限

- 只有一个探测点。监控机到主站之间的线路故障会被当成主站故障；监控机整体断网能识别出来并跳过。
- 教务 Agent 的在线数来自主站 `/api/ready` 的 `data.jwxtAgents`（只有 `total` 和 `online` 两个数字，口径是已启用且承担教务的 Agent）。主站版本早于这个字段时，该检查项会显示“未取得状态数据”。
- 示例配置里“少于 2 台在线算降级”是按两台 Agent 写的，增减 Agent 后要改 `degraded.jsonMin`；“全部离线算中断”假定教务只走 Agent，如果开启了主站本机直连教务，这条规则要相应调整。
- 拾间 AI 的线路数来自主站 `/api/ready` 的 `data.assistantUpstreams`（`total`、`online` 两个数字和 `primaryOnline`，口径是拾间 AI 的主服务加上已配置的回退服务）。“可用”指主站读得到该服务的模型目录、并且目录里有要用的模型，不发起真实对话，所以上游欠费或限流这类只在生成时才暴露的问题探测不到；生图、联网搜索和各服务自己的额度也不在其中。主站约每 30 秒重新探测一次，状态页上看到的会晚一轮。主站版本早于这个字段，或进程刚启动还没有探测结果时，该检查项会显示“未取得状态数据”。
- 后台关闭 AI 总开关时可用线路为 0，状态页会显示中断。
- 学校教务系统本身是否可用不在探测范围内。
- 监控停机期间没有数据，状态页上对应的日期显示为“无数据”。

## 测试

```bash
npm test
```

测试只用本机回环地址，不访问外网。它们没有接入 GitHub Actions 的生产构建流程，改动这个目录后请在本地运行。
