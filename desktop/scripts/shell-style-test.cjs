#!/usr/bin/env node
// 外壳没有 CSS 构建步骤，类名冲突会直接进入安装包。这里守住开关与更新进度条
// 的命名边界，避免通用的 .track/.fill 再次把所有开关压扁或裁掉滑块。

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "src", "shell", "index.html"), "utf8");
const renderer = fs.readFileSync(path.join(root, "src", "shell", "renderer.js"), "utf8");
const css = fs.readFileSync(path.join(root, "src", "shell", "style.css"), "utf8");
const main = fs.readFileSync(path.join(root, "electron", "main.ts"), "utf8");
const tabs = fs.readFileSync(path.join(root, "electron", "tabs.ts"), "utf8");
const preload = fs.readFileSync(path.join(root, "electron", "shell-preload.ts"), "utf8");

assert.doesNotMatch(renderer, /\u5f00\u901a\u8bba\u575b/, "论坛默认开放后不应再显示开通论坛信誉奖励");

assert.match(html, /class="switch-track"/, "静态开关必须使用专属 switch-track 类名");
assert.match(renderer, /className = "switch-track"/, "动态开关必须使用专属 switch-track 类名");
assert.match(html, /class="update-track"/, "更新进度条必须使用专属 update-track 类名");
assert.match(css, /\.switch-track\s*\{[\s\S]*?height:\s*22px/, "开关轨道高度应保持为 22px");
assert.match(css, /\.update-track\s*\{[\s\S]*?height:\s*5px/, "更新进度条高度应保持为 5px");
assert.match(html, /© 2026 药大拾间客户端 · 校园互助与服务平台/, "客户端页脚应复用主站版权文案");
assert.match(html, /Mom0ka27/, "关于区域应标注客户端初版贡献者");
assert.match(html, /SoraNoNeko\/cpu_net/, "关于区域应保留校园网连接模块的上游来源");
assert.match(html, /shushoujiu/, "关于区域应保留学习通辅助脚本原作者署名");
assert.match(renderer, /about-version[\s\S]*info\.version/, "关于区域应展示当前客户端版本");
assert.match(renderer, /about-product[\s\S]*info\?\.platform === "darwin"/, "关于区域应按平台展示客户端名称");
assert.match(css, /\.about-title\s*\{[\s\S]*?display:\s*grid;/, "关于标题与客户端名称必须纵向分行");
assert.match(css, /\.about-product\s*\{[^}]*margin:\s*0;/, "关于副标题不得再用负边距挤进标题");
assert.doesNotMatch(css, /\.about-product\s*\{[\s\S]*?margin-top:\s*-\d+px/, "关于副标题不得通过负边距与标题重叠");
assert.match(main, /process\.platform !== "darwin"[\s\S]*?Menu\.setApplicationMenu\(null\);[\s\S]*?return;/, "Windows 必须彻底移除会被 Alt 唤出的传统菜单栏");
assert.match(main, /replace\(\/ Electron\\\/\[\\d\.\]\+\/,\s*''\)/, "桌面 UA 必须摘掉 Electron 标记，避免部分平台 WAF 误判");
assert.match(html, /id="auth-login"[^>]*>去首页登录</, "未登录入口应回到首页这一套登录状态");
assert.match(renderer, /shell\.auth\.sync\(/, "账号卡片应先静默同步首页登录状态");
assert.match(html, /id="auth-sponsor-go"[^>]*>前往赞助</, "账号卡片应提供赞助获取 AI 点数入口");
assert.match(renderer, /assistantPointsPerYuan[\s\S]*auth-sponsor-rate/, "赞助入口应展示服务端下发的实时兑换比例");
assert.match(renderer, /shell\.tabs\.openSponsor\(\)/, "赞助入口应在客户端主站标签中打开赞助页面");
assert.match(html, /id="brand-home"[^>]*aria-label="返回药大拾间首页"/, "标签栏必须有可访问的首页按钮");
assert.match(renderer, /brand-home[\s\S]*shell\.tabs\.openHome\(\)/, "点击首页按钮必须调用首页导航");
assert.match(css, /\.tab\[data-kind="site"\]\s*\{\s*flex:\s*none;\s*width:\s*\d+px;/, "首页标签必须保持固定宽度，标题随路由变化不挤动其他标签");
assert.match(css, /\.tab\[data-kind="tools"\]\s*\{\s*flex:\s*none;/, "工具标签不得随标签栏伸缩");
assert.match(css, /\.tab\[data-kind="resources"\]\s*\{\s*flex:\s*none;/, "红色资源入口与工具标签同级，保持可见");
assert.match(html, /id="i-book"/, "红色资源入口使用的书本图标必须存在");
assert.match(main, /addResourcesEntry\(new URL\("\/services\/red-resources", oauthConfig\.origin\)/, "红色资源只打开当前主站的固定目录");
assert.doesNotMatch(css, /\.tab\[data-active="true"\]\s*\{[^}]*font-weight/, "激活标签不得改字重，否则标签会变宽把旁边的标签推开");

// 主窗口隐藏系统标题栏，标签栏兼任标题栏：高度两端一致、能拖动窗口、给系统窗口按钮让位
const chromeHeight = Number(tabs.match(/export const CHROME_HEIGHT = (\d+);/)?.[1]);
assert.ok(chromeHeight > 0, "应能读到 CHROME_HEIGHT");
assert.match(css, new RegExp(`--chrome-height:\\s*${chromeHeight}px;`), "外壳 --chrome-height 必须与 tabs.ts 的 CHROME_HEIGHT 一致");
assert.match(main, /titleBarStyle:\s*"hidden"/, "主窗口应隐藏系统标题栏，由外壳标签栏代替");

// AI 浏览器的地址栏由外壳画、内容视图让位，两边高度必须一致；拾间AI 标签不随标签栏伸缩
const browserBarHeight = Number(tabs.match(/export const BROWSER_BAR_HEIGHT = (\d+);/)?.[1]);
assert.ok(browserBarHeight > 0, "应能读到 BROWSER_BAR_HEIGHT");
assert.match(css, new RegExp(`--browser-bar-height:\\s*${browserBarHeight}px;`), "外壳 --browser-bar-height 必须与 tabs.ts 的 BROWSER_BAR_HEIGHT 一致");
assert.match(css, /\.browser-bar\s*\{[\s\S]*?height:\s*var\(--browser-bar-height\)/, "地址栏高度必须取 --browser-bar-height");
assert.match(tabs, /private agentBounds\(\): Electron\.Rectangle/, "AI 浏览器的页面大小只跟窗口走：任务操作时不得缩放页面，否则量好的元素位置会失效");
assert.match(css, /\.tab\[data-kind="assistant"\]\s*\{\s*flex:\s*none;/, "拾间AI 标签不得随标签栏伸缩");
assert.match(html, /id="browser-url"/, "AI 浏览器必须有地址栏");
assert.match(renderer, /shell\.personalNode\.openBrowser\(text\)/, "地址栏里输入的网址必须交给主进程按节点的网址规则检查后再打开");
assert.doesNotMatch(main, /new BrowserWindow\([^)]*拾间节点浏览器/, "AI 浏览器不再另开窗口");
assert.match(main, /isMac[\s\S]*?trafficLightPosition[\s\S]*?titleBarOverlay: titleBarOverlay\(\)/, "macOS 把红绿灯放进标签栏，Windows 用系统窗口按钮覆盖层");
assert.match(main, /setTitleBarOverlay\(titleBarOverlay\(\)\)[\s\S]*?nativeTheme\.on\("updated", applyTheme\)/,"系统切换深浅色时窗口按钮颜色要跟着换");
assert.match(main, /shell:boot[\s\S]*?platform: process\.platform/, "启动信息必须带平台，关于页据此区分 Windows 与 macOS");
assert.match(preload, /platform: process\.platform/, "外壳桥应同步给出平台，首帧就能给窗口按钮让位");
assert.match(renderer, /document\.documentElement\.dataset\.platform = shell\.platform/, "渲染侧应在首帧前写入平台");
assert.match(css, /\.chrome\s*\{[\s\S]*?-webkit-app-region:\s*drag;/, "标签栏空白处必须能拖动窗口");
assert.match(css, /\.tab\s*\{[\s\S]*?-webkit-app-region:\s*no-drag;/, "标签本身不能参与拖动，否则点不动");
assert.match(css, /\.chrome-tools\s*\{[\s\S]*?-webkit-app-region:\s*no-drag;/, "标签栏右侧按钮不能参与拖动");
assert.match(css, /:root\[data-platform="darwin"\]\s*\{\s*--chrome-inset-left:/, "macOS 标签栏左侧要给红绿灯让位");
assert.match(css, /:root\[data-platform="win32"\][\s\S]*?env\(titlebar-area-width/, "Windows 标签栏右侧按系统窗口控件区让位");
assert.match(main, /tabs:open-home[\s\S]*navigateSite\(new URL\("\/", oauthConfig\.origin\)\.href\)/, "首页按钮必须导航到主站根地址，而非只切换标签");
assert.match(html, /id="script-version"/, "学习通助手区域应展示独立脚本版本与更新状态");
assert.match(renderer, /shell\.script\.getUpdateStates\(\)/, "助手区域应同时读取三套独立云端更新状态");
assert.match(html, /id="script-check-update"/, "学习通助手区域应提供手动检查更新按钮");
assert.match(html, /id="multiplatform-script-check-update"/, "多平台助手区域应提供同款手动检查更新按钮");
assert.match(html, /id="weban-script-check-update"/, "安全微伴助手区域应提供同款手动检查更新按钮");
assert.match(renderer, /shell\.script\.checkUpdate\(kind\)/, "三套助手手动更新应调用各自的独立云端检查");
assert.doesNotMatch(renderer, /OCS v4\.15\.3 随客户端更新/, "多平台 OCS 不得继续显示为随客户端更新");
assert.doesNotMatch(html, /cfg-(?:interval|minAccuracy|submitDelayMin|submitDelayMax)/, "工具页不应继续暴露无意义的正确率、切章和提交等待设置");
assert.doesNotMatch(renderer, /"(?:interval|minAccuracy|submitDelayMin|submitDelayMax)"/, "已删除的节奏设置不应继续绑定到界面");
assert.match(renderer, /仅在全部题目都已获得答案时提交/, "自动提交说明应准确描述答案完整性条件");
const scriptBinding = renderer.slice(renderer.indexOf("const bindScript"), renderer.indexOf("const setAboutUpdateStatus"));
const scriptUpdateBinding = scriptBinding.match(/el\("script-check-update"\)[\s\S]*?\n  \}\);/)?.[0] ?? "";
assert.ok(scriptUpdateBinding || /bindUpdateButton\("script-check-update"/.test(scriptBinding), "应找到助手手动更新事件");
assert.doesNotMatch(scriptUpdateBinding, /\bsay\(/, "助手更新状态必须留在助手卡片内，不应写到页面底部通用状态栏");
assert.match(html, /id="about-check-update"/, "关于区域应提供手动检查客户端更新按钮");
assert.match(renderer, /shell\.update\.check\(\)/, "手动检查客户端更新应调用跨平台版本检查");
assert.match(renderer, /runtimePlatform === "darwin"[\s\S]*新版 DMG/, "macOS 手动检查发现新版后应引导下载 DMG");

const htmlClassNames = [...html.matchAll(/\bclass=["']([^"']*)["']/g)]
  .flatMap((match) => match[1].split(/\s+/))
  .filter(Boolean);

for (const generic of ["track", "thumb", "fill"]) {
  const cssSelector = new RegExp(`(^|[},])\\\\s*\\\\.${generic}(?=[\\\\s.{:#>,+~\\\\[])`, "m");
  assert.ok(!htmlClassNames.includes(generic), `HTML 不应再使用通用 .${generic} 类名`);
  assert.doesNotMatch(renderer, new RegExp(`className\\\\s*=\\\\s*["']${generic}["']`), `动态节点不应再使用通用 .${generic} 类名`);
  assert.doesNotMatch(css, cssSelector, `CSS 不应再声明通用 .${generic} 选择器`);
}

console.log("外壳样式命名检查通过：开关与更新进度条已隔离。");
