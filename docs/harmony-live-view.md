# 鸿蒙上课实况窗

鸿蒙 App 的课程实况窗（锁屏、通知中心、状态栏胶囊），用华为 Live View Kit 的「课程提醒 SCHEDULE」场景。

## 状态

| 时间 | 事 |
| --- | --- |
| 2026-11-04 | 第一次申请开发权益，当时没有课程场景；写了端侧的第一版，没有提交 |
| 2026-11-06 | 申请被驳回：场景不在开放范围 |
| 2026-11 | 华为新增「课程提醒 SCHEDULE」，适用高校课程表，允许 Push Kit 创建 |
| 2026-11-30 | 以课程提醒场景重新申请开发权益；端侧接着完善，补上云端 |
| 2026-12-01 | 开发权益通过，AGC 显示「调测中」；本机 `.p7b` 换成含 `com.huawei.service.liveView.entry` 的 Profile。正式权限未申请，验收方式是从应用市场下载体验 |

代码已写。2026-11-30 在 HarmonyOS 7 模拟器（API 26）上显示过，模拟器不查权益；真机在权益批下来之前一律回 1003500005。后台「鸿蒙客户端 › 上课实况窗」默认不开放，App 里不出现入口；「管理员和测试账号」时只对管理员和名单里的账号（填学号）开放，借别人的手机测就把机主的账号加进去。

## 规则

申请材料里就是这样写的，改规则要先想到它。

- 用户在课表「更多 › 上课实况窗」里自己打开，默认关闭。关掉或退出登录时立即结束、删除服务器上的计划。
- 上课前 15 分钟出现，可改为 30 分钟。课间不超过 30 分钟的课共用一个实况窗；超过就结束，下一节课前重新出现。单个不超过 8 小时。
- 节点：即将上课、上课中（每 15 分钟刷新进度，胶囊倒计时由系统走）、课间（下一节）、已下课（通知中心留 5 分钟）。
- 出现、课间和换教室时响铃或振动，上课那一刻不响。
- 换教室更新同一个实况窗；停课、删课、放假结束它；用户划掉的不再出现，到下一段课为止。
- 只有课程名称、地点、教师、时间和状态。没有营销内容，没有成绩、学号。

## 样子

全用系统模板，不用自定义扩展区：华为只在现有模板都不合适时才允许，而且 App 最低支持 HarmonyOS 6，旧系统没有这种扩展。

- **即将上课、课间**：强调文本模板。教室号放大（八个字母宽以内，一个汉字算两个），上面是楼或校区；右边即将上课是一扇开着的门，课间是一杯茶。教室名太长时用左右文本模板，写起止时间。
- **上课中**：粗进度条，起点实心圆、终点空心圆，没有指示图。
- **胶囊**：倒计时加教室；上课中是离下课的倒计时；换教室时写「换教室」和新教室。
- 被取消、被替换、用户关掉的立即消失；正常下课的在通知中心留 5 分钟，进度走满。

图片在 `harmony/art/live-view/`（SVG 和出图脚本），产物是 rawfile 里的 `live_*.png`，端侧和服务端用同样的文件名。胶囊图标铺满，由系统裁成圆形。

## 两份时间线

`server/src/services/harmonyLiveViewTimeline.ts` 和 `harmony/entry/src/main/ets/schedule/CourseLiveViewTimeline.ets` 是同一套规则，逐分钟对拍在 `harmony/tests/course-live-view.test.mjs`。改一处要改两处。

## 谁来更新

- **云端**：后台填了服务账号密钥时，App 把今天起两周的课程（`PUT /api/harmony-live-view/plan`）和 Push Token 交给服务端。服务端每 5 秒看一遍到点的设备，按“此刻该显示什么”推进（`liveStep`）：创建、更新、结束，漏掉的下一次补上。App 自己不再动它。
- **端侧**：没配密钥、拿不到 Push Token 时由 App 更新。系统只许在前台创建，App 被关掉后不再更新，面板上写明。
- 同一段课的实况窗编号由开始时间和 `generation` 算出，两边一致；版本号是 2026 年起的秒数。关掉再打开 `generation` 加一：Push Kit 12 小时内不许重建同一编号。

`PUT /plan` 里的日期范围替换服务端那几天的课，范围外的保留。同样的计划 12 小时内不重复上传。`/revoke` 用上传时发的加密凭据，退出登录后也能用。

`HarmonyLiveViewDevice` 里 Push Token 和课程计划用教务会话同一套密钥加密；`active` 只有编号、时间和摘要，没有课程文字。计划在最后一节课结束一天后删除，90 天没有动静的设备删除，注销账号时一并删除。

## 上线步骤

1. 开发权益批下来后，在 AGC 重新生成发布 Profile，换本机 `.p7b`。
2. 华为开发者联盟 API Console 给「药大拾间」项目建服务账号密钥，JSON 放到生产服务器，后台填路径，「按测试消息发」保持打开，开放给「仅管理员」。
3. 在 App「上课实况窗」面板长按标题复制 Push Token，到 AGC「推送服务 › 配置 › 实况窗 › 调测设备管理」加设备（24 小时内生效），真机联调：创建、更新、结束、点击、划掉、退出登录、进程被杀后的云端更新、平板。
4. 用真机截图申请正式权限（方案评审和测试验收约 15 个工作日）。
5. 批下来后关掉「按测试消息发」，开放给「所有人」，发鸿蒙新版，补使用教程和更新日志。

官方文档：[场景与约束](https://developer.huawei.com/consumer/cn/doc/doccenter-capabilities/liveview-introduction)、[推送实况窗消息](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/push-update-liveview)、[请求体参数](https://developer.huawei.com/consumer/cn/doc/harmonyos-references/push-scenariozed-api-request-param)、[服务账号鉴权](https://developer.huawei.com/consumer/cn/doc/harmonyos-guides/push-jwt-token)、[申请正式权限](https://developer.huawei.com/consumer/cn/doc/doccenter-capabilities/liveview-formal-authority)。

## 检查

- 时间线、端侧模型、云端推进、计划校验、PS256 签名有单元测试。
- HarmonyOS 7 手机模拟器上看过：胶囊、通知中心、锁屏，即将上课、上课中、课间自动切换，被替换时立即消失，重启 App 不重复创建。
- 没有做的：真机显示、HarmonyOS 6 上的样子、Push Kit 真实收发（模拟器拿不到 Push Token）、系统深色下的卡片、平板和折叠屏。
