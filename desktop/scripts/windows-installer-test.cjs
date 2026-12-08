#!/usr/bin/env node
// Windows 安装包的配置检查：一键 NSIS 安装包、与旧版同一落点、旧自装器痕迹的清理、
// 自动更新的启动参数，以及任务栏图标与开机自启的约定。

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const packageJson = JSON.parse(read("package.json"));
const build = packageJson.build;
const nshSource = read("build", "installer.nsh.source");
const nsh = read("build", "installer.nsh");
const autoUpdate = read("electron", "auto-update.ts");
const config = read("electron", "config.ts");
const main = read("electron", "main.ts");
const preferences = read("electron", "preferences.ts");

// 打包目标：标准 NSIS 安装包，不再是解压到临时目录再自己复制文件的 portable 壳
assert.deepEqual(build.win.target, ["nsis"], "Windows 必须打成 NSIS 安装包");
assert.equal(build.portable, undefined, "portable 配置应已移除");
assert.equal(build.nsis.oneClick, true, "一键安装：双击即装，没有多步向导");
assert.equal(build.nsis.perMachine, false, "按用户安装，不弹 UAC");
assert.equal(build.nsis.allowElevation, false, "不请求管理员权限");
assert.equal(build.nsis.runAfterFinish, true, "装完自动打开");
assert.equal(build.nsis.deleteAppDataOnUninstall, true, "卸载要清掉存着校园网密码与登录凭据的用户数据");
assert.equal(build.nsis.shortcutName, "药大拾间", "快捷方式名沿用旧自装器的「药大拾间」，覆盖升级不会多出一个");
assert.equal(build.nsis.include, "build/installer.nsh");
assert.match(build.nsis.artifactName, /安装版\.\$\{ext\}$/, "文件名保持「…安装版.exe」，企业盘和下载接口按它识别版本");
assert.ok(!build.files.includes("src/installer/**"), "自装界面不再打进包里");

// 落点：一键按用户安装时 electron-builder 用 package.json 的 name 作目录名，
// 与旧自装器的 %LOCALAPPDATA%\Programs\cpu-web-desktop 一致，老用户才是就地升级
assert.equal(packageJson.name, "cpu-web-desktop", "安装目录名来自 name，改了会让老用户装出第二份");

// 旧痕迹清理
assert.ok(nsh.startsWith("﻿"), "installer.nsh 必须带 BOM，否则中文按系统代码页解读成乱码");
// 换行符随检出平台变（macOS runner 上是 LF），只比内容；打包时 prepare-nsis 会再统一成 CRLF
const lines = (text) => text.replace(/^﻿/, "").replace(/\r\n/g, "\n");
assert.equal(lines(nsh), lines(nshSource), "installer.nsh 要由 prepare-nsis 从源文件重新生成");
for (const macro of ["customInstall", "customUnInstall"]) {
  const body = nshSource.split(`!macro ${macro}`)[1]?.split("!macroend")[0] ?? "";
  assert.match(body, /DeleteRegKey HKCU "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\cpu-web-desktop"/, `${macro} 要删掉旧自装器的卸载项`);
  assert.match(body, /\$SMPROGRAMS\\药大拾间桌面端\.lnk/, `${macro} 要删掉旧名字的开始菜单快捷方式`);
}
assert.ok(!fs.existsSync(path.join(root, "electron", "self-install.ts")), "自装器代码应已移除");
assert.doesNotMatch(main, /PORTABLE_EXECUTABLE|--uninstall|openInstallerWindow/, "主进程不再有安装态与卸载态");
assert.match(main, /sweepReplacedFiles\(\)/, "启动时仍要清掉旧自装器改名留下的 *.old-* 文件");

// 自动更新：0.3.33 及以前的客户端会带 --auto-update 运行新安装包，NSIS 会忽略它照常安装；
// 新客户端带 --updated，安装包据此不经询问关掉旧版
assert.match(autoUpdate, /spawn\(state\.readyPath, \["--updated"\]/, "自动更新要以 --updated 运行安装包");

// 任务栏图标：正式版在建窗口和读写开机自启之前就定下 AppUserModelId；NSIS 的快捷方式带 build.appId。
const appUserModelId = config.match(/appUserModelId: "([^"]+)"/)?.[1];
assert.equal(appUserModelId, build.appId, "AppUserModelId 必须与 build.appId 一致，快捷方式和任务栏才认得是同一个应用");
const setAumid = main.indexOf("app.setAppUserModelId(branding.appUserModelId)");
assert.ok(setAumid > 0, "正式版必须显式设置 AppUserModelId");
assert.ok(setAumid < main.indexOf("app.requestSingleInstanceLock()"), "AppUserModelId 必须在单实例锁、建窗口与开机自启之前设置");
assert.match(preferences, /name: branding\.loginItemName/, "开机自启沿用旧的注册表值名，已开启的用户才关得掉");
assert.match(config, /loginItemName: "electron\.app\.药大拾间桌面端"/, "开机自启值名必须是旧版 Electron 默认 ID");

console.log("Windows 安装包检查通过：一键 NSIS、原落点升级、旧痕迹清理、自动更新参数与任务栏 ID 均已覆盖。");
