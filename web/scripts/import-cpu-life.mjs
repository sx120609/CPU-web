// 把「药大人生」作者发来的单文件 index.html 拆成站内静态页面，写进 web/public/games/cpu-life/。
//
//   node web/scripts/import-cpu-life.mjs <作者的 index.html>
//
// 做三件事：
// 1. 内嵌的图片、音乐和卷页改成带内容哈希的独立文件，走 CDN，用到才下载；脚本也拆成文件，好用严格的 CSP。
// 2. 存取本机存储改走 host.js 的 HostStore，由外层页面（CpuLife.vue）分账号保存并同步云端。
// 3. 去掉站内不该有的内容和入口，见 HIDDEN_PAPERS 和 PATCHES。
// 每一处替换都要求正好命中指定次数。作者改了那段代码时脚本会直接报错，按新代码调整后再导入。
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/games/cpu-life");
const BASE = "/games/cpu-life/";

/** 不上站的往年卷。改这里后重新导入即可。 */
const HIDDEN_PAPERS = {
  q0: "作者自己已经隐藏的手拍卷",
  q50: "带其他搜题软件的水印",
  q61: "点名写了任课老师",
  q63: "点名评价老师",
  q74: "页眉标了教研室版权",
  q75: "页眉标了教研室版权",
  q76: "点名评价老师",
  q100: "点名评价老师",
};

const source = process.argv[2];
if (!source) {
  console.error("用法：node web/scripts/import-cpu-life.mjs <index.html>");
  process.exit(1);
}
let html = readFileSync(source, "utf8").replace(/\r\n/gu, "\n");

const files = new Map();
function emit(folder, extension, content) {
  const hash = createHash("sha256").update(content).digest("hex").slice(0, 16);
  const name = `${folder}/${hash}.${extension}`;
  files.set(name, content);
  return BASE + name;
}

function replace(from, to, times = 1) {
  const count = html.split(from).length - 1;
  if (count !== times) throw new Error(`要替换 ${times} 处，实际找到 ${count} 处：${from.slice(0, 120)}`);
  html = html.split(from).join(to);
}

// ---------- 卷页 ----------

const lut = new Uint8Array(128);
for (let i = 33, k = 0; i < 127; i += 1) if (i !== 60 && i !== 34 && i !== 92) lut[i] = k++;
/** 作者自己的 base91 图片格式，和页面里的 Packed43.url 相同。 */
function unpack(text) {
  const start = text.indexOf("|");
  const bytes = Buffer.alloc(Number(text.slice(1, start)));
  let word = 0;
  let bits = 0;
  let at = 0;
  for (let i = start + 1; i < text.length; i += 2) {
    word |= (lut[text.charCodeAt(i)] + 91 * lut[text.charCodeAt(i + 1)]) << bits;
    bits += 13;
    while (bits >= 8 && at < bytes.length) {
      bytes[at++] = word & 255;
      word >>>= 8;
      bits -= 8;
    }
  }
  return { extension: text[0] === "j" ? "jpg" : "webp", bytes };
}

const scanStart = html.indexOf("const scans=[") + "const scans=".length;
const scanEnd = html.indexOf("],all=scans", scanStart) + 1;
const scans = JSON.parse(html.slice(scanStart, scanEnd));
const shown = scans.filter((item) => !HIDDEN_PAPERS[item.id]);
const hidden = scans.filter((item) => HIDDEN_PAPERS[item.id]);
html = html.slice(0, scanStart) + JSON.stringify(shown) + html.slice(scanEnd);
const hiddenParts = new Set(hidden.flatMap((item) => (item.pages ?? []).flatMap((page) => page.parts.map(([key]) => key))));

const scanUrls = {};
html = html.replace(/<script type="application\/octet-stream" id="scan_([^"]+)">([^<]+)<\/script>\n?/gu, (_, key, text) => {
  if (!hiddenParts.has(key)) {
    const { extension, bytes } = unpack(text.trim());
    scanUrls[key] = emit("papers", extension, bytes);
  }
  return "";
});
for (const page of shown.flatMap((item) => item.pages ?? [])) {
  for (const [key] of page.parts) if (!scanUrls[key]) throw new Error(`卷页 ${key} 没有图片`);
}
replace("if(!$('scan_'+r.pages[0].parts[0][0])){", "if(!scanUrls[r.pages[0].parts[0][0]]){");
replace("function scanBytes410(key){return Packed43.url($('scan_'+key).textContent)}", `const scanUrls=${JSON.stringify(scanUrls)};\n function scanBytes410(key){return scanUrls[key]}`);
if (html.includes("'scan_'")) throw new Error("还有代码在找页面里的卷页标签");

// 每份卷还有一份文字版，键名和图片一样，跟着一起删。
{
  const start = html.indexOf("clearPages=") + "clearPages=".length;
  let depth = 0;
  let quoted = false;
  let end = start;
  for (; end < html.length; end += 1) {
    const char = html[end];
    if (quoted) {
      if (char === "\\") end += 1;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth += 1;
    else if (char === "}" && --depth === 0) break;
  }
  const pages = JSON.parse(html.slice(start, end + 1));
  for (const key of Object.keys(pages)) if (hiddenParts.has(key)) delete pages[key];
  html = html.slice(0, start) + JSON.stringify(pages).replaceAll("<", "\\u003c") + html.slice(end + 1);
}

// ---------- 图片和音乐 ----------

html = html.replace(/data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/=]{200,})/gu, (_, type, data) =>
  emit("assets", type === "jpeg" ? "jpg" : type, Buffer.from(data, "base64")));
html = html.replace(/"([wj]\d+\|[^"\\<]+)"/gu, (_, text) => {
  const { extension, bytes } = unpack(text);
  return JSON.stringify(emit("assets", extension, bytes));
});
{
  const found = [...html.matchAll(/Uint8Array\.from\(atob\('([A-Za-z0-9+/=]{1000,})'\),x=>x\.charCodeAt\(0\)\)/gu)];
  if (found.length !== 1) throw new Error(`背景音乐应有 1 段，实际 ${found.length} 段`);
  const url = emit("assets", "mp3", Buffer.from(found[0][1], "base64"));
  replace(found[0][0], `new Uint8Array(await (await fetch(${JSON.stringify(url)})).arrayBuffer())`);
}

// ---------- 站内改动 ----------

const PATCHES = [
  // 变量里的图片地址按用到它的样式文件解析，样式在 CDN 上，所以要写带域名的完整地址。
  ["setProperty('--books','url('+ASSETS.rooms[2]+')')", "setProperty('--books','url('+location.origin+ASSETS.rooms[2]+')')"],
  // 分享链接指向站内页面，不指向 iframe 里的地址。
  ["location.origin+location.pathname+'#visit='", "HostPage+'#visit='"],
  ["location.origin+location.pathname+'#cpu='", "HostPage+'#cpu='"],
  // 成绩进全校排行，所以不提供能改数值的存档文件；换设备靠云端存档。
  ["function packLinks(){return '<div class=\"pairs nav50\">'+B('f5Export','整包备份','','primary')+B('import','恢复备份')+'</div>'}", "function packLinks(){return ''}"],
  ["+button('export','导出存档文件')+button('import','从文件导入')", ""],
  ["进度保存在本机浏览器。更换设备前可用「整包备份」带走当前进度、题签和批注。单独导出存档只保存游戏进度。", "登录后进度会自动存到云端，换设备可以接着玩。题签、卷面批注和下面的手动存档只保存在当前浏览器。"],
  ["在设置里整包备份，进度、题签和卷面批注一起带走。", "登录后进度自动存云端，题签和卷面批注留在当前浏览器。"],
  ["自动存档不可用，请导出备份", "浏览器不让保存进度"],
  ["存档不可用，请导出备份。", "浏览器不让保存进度。", 2],
  ["本机保存失败，离开前请从设置导出存档。", "浏览器不让保存进度，关掉页面会丢失。"],
  ["进度未保存到本机，请在退出前导出存档。", "浏览器不让保存进度，关掉页面会丢失。"],
  ["无法保存到本机，请导出存档", "浏览器不让保存进度"],
  ["浏览器没有保存题签，请先导出整包备份。", "浏览器不让保存题签，关掉页面会丢失。"],
  ["能直接翻看往年卷和自编讲义，断网也能看。", "能直接翻看往年卷和自编讲义。"],
  ["<span class=\"rxSeal\">离线可读</span>", ""],
];
for (const [from, to, times] of PATCHES) replace(from, to, times);
html = html.replaceAll("localStorage.", "HostStore.");
if (/\blocalStorage\b|\bsessionStorage\b|document\.cookie|\beval\(|new Function|XMLHttpRequest|sendBeacon|EventSource|WebSocket|\bparent\.|window\.top|\bopener\b/u.test(html)) {
  throw new Error("出现了没审过的存储、联网或跨页面调用，先看清楚再导入");
}
if (html.split("setProperty(").length !== 2 || /--[\w-]+:\s*url\(/u.test(html)) {
  throw new Error("样式变量里出现了新的图片地址，要改成带域名的完整地址");
}
const requests = html.match(/\bfetch\(/gu)?.length ?? 0;
if (requests !== 1) throw new Error(`只应有加载音乐这 1 处 fetch，实际 ${requests} 处`);

// ---------- 拆样式和脚本 ----------

const styles = [];
html = html.replace(/<style>([\s\S]*?)<\/style>/gu, (_, css) => {
  styles.push(css);
  return "";
});
const scripts = [];
html = html.replace(/<script>([\s\S]*?)<\/script>\n?/gu, (_, js) => {
  scripts.push(js.trim() + "\n");
  return "";
});
if (/<script/u.test(html)) throw new Error("还有没拆出来的脚本");
// 样式文件由 CDN 返回，里面以 / 开头的地址会指到 CDN 的根目录，所以写成相对样式文件的地址。
const css = emit("js", "css", styles.join("\n").replaceAll(BASE, "../"));
if (/url\(["']?\//u.test(files.get(css.slice(BASE.length)))) throw new Error("样式里还有以 / 开头的地址");
const tags = scripts.map((js) => `<script defer src="${emit("js", "js", js)}"></script>`).join("\n");
const host = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "cpu-life-host.js"), "utf8").replace(/\r\n/gu, "\n");
html = html
  .replace("</head>", `<link rel="stylesheet" href="${css}">\n<script src="${emit("js", "js", host)}"></script>\n${tags}\n</head>`)
  .replace(/<meta name="viewport"[^>]*>/u, '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex">');

rmSync(root, { recursive: true, force: true });
files.set("index.html", html);
for (const [name, content] of files) {
  mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
  writeFileSync(path.join(root, name), content);
}
const size = [...files.values()].reduce((sum, content) => sum + Buffer.byteLength(content), 0);
console.log(`写入 ${files.size} 个文件，共 ${(size / 1024 / 1024).toFixed(1)} MB；脚本 ${scripts.length} 段；往年资料 ${shown.length} 份，略去 ${hidden.map((item) => item.id).join("、")}`);
