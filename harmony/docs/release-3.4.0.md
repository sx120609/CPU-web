# 鸿蒙 3.4.0（36）

状态：2026-12-01 打包、签名并上传 AGC（合法性已达标），智能预检通过，当天提交审核，提交后为「预审中」。审核通过后立即上架；结果以 AppGallery 控制台为准。

## 内容

- 上课实况窗（[说明](../../docs/harmony-live-view.md)）。后台设为「仅管理员」，普通用户看不到入口。
- 状态栏沉浸：课表背景、弹层遮罩铺到状态栏下面，网页标签的顶栏和状态栏取网页底色。
- 修复添加日程时改了开始、结束时间却不显示。

## 来源与验证

- 源码提交 `4c0aa946b939fb10049e7b628302ba04a816fe32`，`git archive` 导出后独立构建。
- DevEco Studio 26.0.0.865 执行 release `assembleApp` 成功：`buildMode=release`、`debug=false`，随包桥与源码一致，只含 `pages/Index`。
- 用原发布证书和 2026-12-01 新建的 Profile「药大拾间发布Profile-实况窗」签名。三次 `verify-app` 均为 `verify-app success`，导出的 Profile 都含 `com.huawei.service.liveView.entry` 和 `com.huawei.service.screenlock.form`。新 Profile 还带上了账号里已开的 `com.huawei.service.iap`，代码没有用它。
- 鸿蒙回归测试 264 项通过。
- 签名包冒烟（HarmonyOS 7 模拟器，API 26）：新装成功；访客冷启动、热启动和冷启动课表深链都显示原生登录页。没有测覆盖安装。
- 未验证：真机、HarmonyOS 6、已登录账号下的签名包、Push Kit 真实收发、平板。

| 文件 | 字节数 | SHA-256 |
| --- | ---: | --- |
| `cpuweb-harmony-3.4.0-v36-release.app` | 907458 | `f9a5f14e86d5bf91a046d50dc3cd22525fcbb072343578d08895a44b5d262641` |
| `cpuweb-harmony-3.4.0-v36-release.hap` | 2038209 | `52ae631bd893f85a8e3904c0da13dac10712c2c9a0dddca5d284b213a10431d1` |

安装包和日志在 `output/harmony-3.4.0/`，脚本在 `output/harmony-3.4.0-scripts/`，不纳入 Git。
