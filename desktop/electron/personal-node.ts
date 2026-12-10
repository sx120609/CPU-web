import { app, dialog, net, session, shell } from "electron";
import type { BrowserWindow } from "electron";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createNodeClient, NODE_PROTOCOL_VERSION, NodeActionError, NodeClient, NodeStatus } from "./personal-node-client";
import {
  addressFromTyped,
  checkNodeUrl,
  checkRedirectHop,
  clampInt,
  cleanMime,
  deriveDownloadName,
  fetchKindOf,
  isNodeRef,
  isNodeRequestAllowed,
  isPrivateAddress,
  mimeOfExtension,
  nextFreeFileName,
  NODE_ACTION_TEXT_CHARS,
  NODE_BINARY_EXTENSIONS,
  NODE_FILE_EXTENSIONS,
  NODE_MAX_BINARY_BYTES,
  NODE_MAX_NAVIGATION_URL_CHARS,
  NODE_MAX_DOWNLOAD_BYTES,
  NODE_MAX_FILE_CHARS,
  NODE_MAX_TYPE_CHARS,
  NODE_WORKSPACE_EXTENSIONS,
  nodeFeatures,
  refererFor,
  safeNodeFileName,
  sensitiveFieldReason,
  slicePage,
  tidyLinks,
  tidyPageText,
  tidySnapshot,
  typingModeOf
} from "./personal-node-policy";
import { systemList, systemRead, systemRun, systemWrite } from "./personal-node-system";
import { applyPatch } from "./personal-node-patch";
import { createBackgroundJobs } from "./personal-node-background";
import { createMcpManager, MCP_CONFIG_EXAMPLE } from "./personal-node-mcp";
import { readPreferences, writePreferences } from "./preferences";

// 拾间节点：桌面端里的一个小后端，开启后只主动连主站，替本人的拾间AI 任务做几类事 ——
// 在主窗口的“AI 浏览器”标签里打开、读取、操作网页，把文件下载到工作文件夹，在那里读写文件。
//
// 这个标签和主站、网课标签都不共用登录状态（单独的 partition），没有预加载脚本、
// 没有任何特权桥。它能点、能填、能下载（点和填可以由用户关掉），但密码、验证码、
// 支付信息和文件选择框不代填；网页自己发起的下载一律取消，下载只走 files.download。
// 用户想让任务读到登录后才有的内容，就自己在这个标签里把网站登上；任务操作时用户
// 随时可以接手。标签本身由 tabs.ts 管，这里通过 browserHost 拿它的页面。
//
// 用户另外打开“完全权限”（默认关）之后，任务还可以在这台电脑上运行命令、读写任意位置的
// 文件（personal-node-system.ts）。网页上的那几条不变：密码、验证码、支付信息照样不代填。

const PARTITION = "persist:cpu-agent-browser";
const LOAD_TIMEOUT_MS = 30_000;
const MAX_READ_BYTES = 2 * 1024 * 1024;
/** 点击、回车之后等页面安静下来，最多等这么久。 */
const SETTLE_CAP_MS = 8000;
/** 操作网页的脚本跑在单独的隔离环境里：网页改不了它用到的函数，也看不到它的变量。 */
const ACT_WORLD = 1207;
/** 这几类请求没回来，就算页面还没安静。图片、统计上报这些不等。 */
const SETTLE_RESOURCES = new Set(["mainFrame", "subFrame", "xhr", "script", "stylesheet"]);

export type PersonalNodeActivity = { at: number; text: string; ok: boolean };

export type PersonalNodeState = {
  enabled: boolean;
  /** 用户是否允许任务在网页上点击、填写。 */
  interactive: boolean;
  /** 用户是否允许任务运行命令、读写工作文件夹以外的文件。 */
  fullAccess: boolean;
  /** mcp.json 里配了几个 MCP 服务器，写错时的原因。 */
  mcpCount: number;
  mcpError: string;
  /** 正在后台跑的命令数。 */
  backgroundRunning: number;
  phase: NodeStatus["phase"];
  message: string;
  workspace: string;
  usingDefaultWorkspace: boolean;
  deviceName: string;
  /** 任务此刻正在用浏览器，以及在做哪一步。 */
  browsing: boolean;
  activity: string;
  recent: PersonalNodeActivity[];
};

/** AI 浏览器标签。标签在主窗口里，由主进程交给节点用。 */
export type NodeBrowserHost = {
  /** 取标签里的页面；没有标签就开一个（不切过去）。 */
  ensure: (target: Electron.Session) => Promise<Electron.WebContents>;
  current: () => Electron.WebContents | undefined;
  /** 把标签切到前台给用户看。 */
  reveal: () => void;
  /** 任务开始、结束操作浏览器时告诉外壳，标签上和地址栏里有提示。 */
  setActivity: (busy: boolean, text: string) => void;
};

export type PersonalNodeDeps = {
  origin: string;
  siteHost: string;
  getToken: () => Promise<string | null>;
  onUnauthorized: () => Promise<void>;
  onChange: (state: PersonalNodeState) => void;
  parentWindow: () => BrowserWindow | undefined;
  browserHost: NodeBrowserHost;
  /** 让已打开的主站页面用本机保存的教务账号静默续上学校登录；续上返回 true。 */
  recoverJwxt: () => Promise<boolean>;
};

export type PersonalNodeService = {
  start: () => Promise<void>;
  getState: () => Promise<PersonalNodeState>;
  setEnabled: (enabled: boolean) => Promise<PersonalNodeState>;
  /** “允许操作网页”开关。改了要重新跟主站报一次自己会什么。 */
  setInteractive: (enabled: boolean) => Promise<PersonalNodeState>;
  /** “完全权限”开关。同样要重新报一次本领。 */
  setFullAccess: (enabled: boolean) => Promise<PersonalNodeState>;
  chooseWorkspace: () => Promise<PersonalNodeState>;
  resetWorkspace: () => Promise<PersonalNodeState>;
  openWorkspace: () => Promise<void>;
  openBrowser: (url?: unknown) => Promise<{ ok: boolean; message: string }>;
  clearBrowserData: () => Promise<void>;
  /** 用系统的文本编辑器打开 mcp.json（没有就先写一份示例）。 */
  openMcpConfig: () => Promise<void>;
  /** 重新读 mcp.json，跑着的 MCP 服务器全部停掉，重新跟主站报本领。 */
  reloadMcp: () => Promise<PersonalNodeState>;
  reconnect: () => void;
  /** 桌面端登录、退出登录之后调用：换了人或没了令牌，旧连接不能留着。 */
  authChanged: () => void;
  /** 主进程的导航守卫问：这个 webContents 是不是 AI 浏览器的，这次跳转放不放。 */
  judgeNavigation: (contentsId: number, url: string) => "allow" | "deny" | undefined;
  /** AI 浏览器里的网页想开新窗口：不开，改成在原标签里跳。 */
  handleWindowOpen: (contentsId: number, url: string) => boolean;
  partition: string;
  shutdown: () => void;
};

const EXTRACT_PAGE = `(() => {
  const body = document.body;
  const whole = body ? String(body.innerText || "") : "";
  let text = whole;
  for (const selector of ["article", "main", "[role=main]"]) {
    const node = document.querySelector(selector);
    const inner = node ? String(node.innerText || "") : "";
    if (inner.length > 600 && inner.length > whole.length * 0.35) { text = inner; break; }
  }
  // 有的页面（比如第一次打开的搜索结果页）内容在、但被样式藏着，innerText 读不到，退回去读节点文本
  if (body && whole.trim().length < 200) {
    const copy = body.cloneNode(true);
    copy.querySelectorAll("script,style,noscript,template,svg,iframe").forEach((node) => node.remove());
    copy.querySelectorAll("p,div,li,h1,h2,h3,h4,tr,br,section,article").forEach((node) => node.append("\\n"));
    const plain = String(copy.textContent || "");
    if (plain.trim().length > whole.trim().length * 3) text = plain;
  }
  return {
    title: String(document.title || "").slice(0, 200),
    text: text.slice(0, 2000000),
    type: String(document.contentType || "")
  };
})()`;

const EXTRACT_LINKS = `(() => Array.from(document.querySelectorAll("a[href]")).slice(0, 3000).map((a) => ({
  text: String(a.innerText || a.getAttribute("title") || a.getAttribute("aria-label") || "").slice(0, 300),
  url: String(a.href || "")
})))()`;

/* 下面这些脚本都在隔离环境（ACT_WORLD）里跑，每个都是一个收参数的函数，由 inPage 套上参数执行。
   它们只碰用得着的那几个元素，密码框的值从头到尾不读。 */

/** 几个脚本共用的开头：按编号找元素；装一次监听，记下真实的鼠标键盘事件到没到，并拦住文件选择框。 */
const PAGE_HELPERS = `
  const ATTR = "data-sjn-ref";
  const lower = (value) => String(value || "").toLowerCase();
  const find = (ref) => {
    const node = document.querySelector("[" + ATTR + '="' + ref + '"]');
    return node && node.isConnected ? node : null;
  };
  const box = globalThis.__sjn || (globalThis.__sjn = { input: 0, guardUntil: 0, armed: false });
  if (!box.armed) {
    box.armed = true;
    const seen = (event) => { if (event.isTrusted) box.input = Date.now(); };
    for (const name of ["pointerdown", "mousedown", "click", "keydown"]) window.addEventListener(name, seen, true);
    // 文件选择框会在用户屏幕上弹出系统对话框，任务点出来的一律拦掉
    window.addEventListener("click", (event) => {
      const target = event.target;
      if (Date.now() < box.guardUntil && target && target.tagName === "INPUT" && lower(target.type) === "file") event.preventDefault();
    }, true);
  }
`;

const SNAPSHOT_PAGE = `(args) => {
  const ATTR = "data-sjn-ref";
  const STRICT = "a[href],button,input:not([type=hidden]),textarea,select,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=textbox],[contenteditable]:not([contenteditable=false]),[onclick]";
  // 很多页面的“按钮”只是挂了点击事件的普通元素，标签上看不出来，只能看鼠标指上去是不是小手
  const LOOSE = "div,span,li,td,img,svg,i,p,h1,h2,h3,h4,h5,a:not([href])";
  const ROLES = ["button", "link", "tab", "menuitem", "checkbox", "radio", "switch", "combobox", "textbox"];
  const lower = (value) => String(value || "").toLowerCase();
  const squash = (value) => String(value || "").replace(/\\s+/g, " ").trim();
  const textOf = (node) => squash(node ? node.innerText || node.textContent : "");
  // label 把控件包在里面时，控件自己的文字（下拉框的全部选项）不算进名字
  const labelText = (label) => {
    if (!label.querySelector("select,textarea,button")) return textOf(label);
    const copy = label.cloneNode(true);
    copy.querySelectorAll("select,textarea,button,script,style").forEach((node) => node.remove());
    return squash(copy.textContent);
  };
  const shown = (el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    const style = getComputedStyle(el);
    return style.display !== "none" && style.visibility !== "hidden" && style.visibility !== "collapse";
  };
  const visible = (el) => {
    if (shown(el)) return true;
    // 自己画的勾选框常把真正的 input 藏起来，只露出旁边的 label
    return el.tagName === "INPUT" && /^(checkbox|radio)$/.test(lower(el.type)) && Boolean(el.labels) && Array.from(el.labels).some(shown);
  };
  const roleOf = (el, tag, type, editable) => {
    const explicit = lower(el.getAttribute("role"));
    if (ROLES.includes(explicit)) return explicit;
    if (tag === "A") return "link";
    if (tag === "SELECT") return "combobox";
    if (tag === "TEXTAREA" || editable) return "textbox";
    if (tag !== "INPUT") return "button";
    if (type === "checkbox" || type === "radio") return type;
    return /^(button|submit|reset|image|file)$/.test(type) ? "button" : "textbox";
  };
  const nameOf = (el, tag, type, editable) => {
    let name = squash(el.getAttribute("aria-label"));
    if (!name) {
      const ids = squash(el.getAttribute("aria-labelledby"));
      if (ids) name = squash(ids.split(" ").map((id) => textOf(document.getElementById(id))).join(" "));
    }
    if (!name && el.labels && el.labels.length) name = squash(Array.from(el.labels).map(labelText).join(" "));
    if (!name) name = squash(el.getAttribute("placeholder"));
    if (!name && tag === "INPUT" && /^(button|submit|reset)$/.test(type)) name = squash(el.value);
    if (!name && !editable && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") name = textOf(el);
    if (!name) name = squash(el.getAttribute("title"));
    if (!name) name = squash(el.getAttribute("alt"));
    if (!name) {
      const inner = el.querySelector("img[alt],[aria-label],[title]");
      if (inner) name = squash(inner.getAttribute("alt") || inner.getAttribute("aria-label") || inner.getAttribute("title"));
    }
    if (!name) name = squash(el.getAttribute("name"));
    return name.slice(0, 80);
  };

  document.querySelectorAll("[" + ATTR + "]").forEach((node) => node.removeAttribute(ATTR));
  const elements = [];
  let more = false;
  let scanned = 0;
  for (const el of document.querySelectorAll(STRICT + "," + LOOSE)) {
    scanned += 1;
    if (scanned > 20000) { more = true; break; }
    if (!el.matches(STRICT)) {
      if (getComputedStyle(el).cursor !== "pointer") continue;
      const parent = el.parentElement;
      if (parent && getComputedStyle(parent).cursor === "pointer") continue;
      if (el.closest(STRICT) || el.querySelector(STRICT)) continue;
    }
    if (!visible(el)) continue;
    if (elements.length >= args.limit) { more = true; break; }
    const tag = el.tagName;
    const editable = Boolean(el.isContentEditable) && tag !== "INPUT" && tag !== "TEXTAREA";
    let type = tag === "INPUT" ? lower(el.type || "text") : "";
    const autocomplete = lower(el.getAttribute("autocomplete"));
    if (tag === "INPUT" || tag === "TEXTAREA") {
      // 有的站用普通输入框加圆点样式当密码框
      const mask = getComputedStyle(el).webkitTextSecurity;
      if (mask && mask !== "none") type = "password";
    }
    const item = { ref: "e" + (elements.length + 1), role: roleOf(el, tag, type, editable), name: nameOf(el, tag, type, editable) };
    el.setAttribute(ATTR, item.ref);
    if (type) item.type = type;
    if (autocomplete) item.autocomplete = autocomplete.slice(0, 60);
    if (tag === "INPUT") {
      if (type === "checkbox" || type === "radio") item.checked = Boolean(el.checked);
      else if (!/^(password|file|button|submit|reset|image)$/.test(type) && !/password|cc-|one-time-code/.test(autocomplete)) {
        item.value = String(el.value || "").slice(0, 200);
      }
    } else if (tag === "TEXTAREA") {
      if (type !== "password") item.value = String(el.value || "").slice(0, 200);
    } else if (tag === "SELECT") {
      const chosen = el.selectedOptions && el.selectedOptions[0];
      item.value = chosen ? squash(chosen.label || chosen.text).slice(0, 80) : "";
      item.options = Array.from(el.options).slice(0, 30).map((option) => squash(option.label || option.text).slice(0, 60));
    } else if (editable) {
      item.value = textOf(el).slice(0, 200);
    }
    if (tag === "A") item.href = String(el.href || "").slice(0, 500);
    if (el.disabled === true || el.getAttribute("aria-disabled") === "true") item.disabled = true;
    const ariaChecked = el.getAttribute("aria-checked");
    if (ariaChecked === "true" || ariaChecked === "false") item.checked = ariaChecked === "true";
    elements.push(item);
  }
  return { elements, more };
}`;

/**
 * 任务点击、填写期间，网页弹的提示框不拿到用户屏幕上去（窗口多半收着，弹出来会把这一步卡死）：
 * 文字记下来交回任务，确认框一律按“取消”。用户自己用这个窗口时照常弹。
 * 跑在网页自己的环境里，只接触提示框这三个函数。
 */
const DIALOG_GUARD_PAGE = `(on) => {
  const box = window.__sjnDialogs || (window.__sjnDialogs = { on: false, seen: [], native: null });
  if (!box.native) {
    box.native = { alert: window.alert, confirm: window.confirm, prompt: window.prompt };
    const note = (kind, message) => {
      if (box.seen.length < 5) box.seen.push(kind + "：" + String(message == null ? "" : message).slice(0, 200));
    };
    window.alert = function (message) { if (!box.on) return box.native.alert.call(window, message); note("提示", message); };
    window.confirm = function (message) { if (!box.on) return box.native.confirm.call(window, message); note("确认框", message); return false; };
    window.prompt = function (message, value) { if (!box.on) return box.native.prompt.call(window, message, value); note("输入框", message); return null; };
  }
  box.on = on;
  return box.seen.splice(0);
}`;
/** 点击前：把元素滚到眼前，算出它中心的坐标，并确认那个点上露出来的确实是它。 */
const LOCATE_PAGE = `(args) => {
  ${PAGE_HELPERS}
  const el = find(args.ref);
  if (!el) return { state: "gone" };
  if (el.tagName === "INPUT" && lower(el.type) === "file") return { state: "file" };
  if (el.disabled === true) return { state: "disabled" };
  box.input = 0;
  box.guardUntil = Date.now() + 6000;
  el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
  const rects = el.getClientRects();
  const rect = rects.length ? rects[0] : el.getBoundingClientRect();
  const x = Math.round(rect.left + rect.width / 2);
  const y = Math.round(rect.top + rect.height / 2);
  let usable = rect.width >= 1 && rect.height >= 1 && x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
  if (usable) {
    const hit = document.elementFromPoint(x, y);
    usable = Boolean(hit) && (hit === el || el.contains(hit));
  }
  return { state: "ok", usable, x, y };
}`;

/** 真实的鼠标键盘事件到了没有。页面已经换了（没有记录）返回 null。 */
/**
 * 任务要点、要填哪个元素，先在它外面画一圈，再放一个光点。纯提示：不拦鼠标、没有文字、
 * 挂在 <html> 上而不是 <body> 里，读网页正文时读不到它，一秒内自己消失。
 */
const SPOTLIGHT_PAGE = `(args) => {
  ${PAGE_HELPERS}
  const el = find(args.ref);
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  const make = (styles) => {
    const node = document.createElement("div");
    node.setAttribute("aria-hidden", "true");
    for (const key of Object.keys(styles)) node.style.setProperty(key, styles[key], "important");
    // 透明度不能带 important：带了就压过动画，圈永远是透明的
    node.style.opacity = "0";
    return node;
  };
  const pad = 4;
  const ring = make({
    position: "fixed", "z-index": "2147483647", "pointer-events": "none", "box-sizing": "border-box",
    left: (rect.left - pad) + "px", top: (rect.top - pad) + "px",
    width: (rect.width + pad * 2) + "px", height: (rect.height + pad * 2) + "px",
    border: "2px solid #12b886", "border-radius": "8px",
    "box-shadow": "0 0 0 4px rgba(18,184,134,0.22), 0 0 18px rgba(18,184,134,0.45)",
    background: "rgba(18,184,134,0.08)", margin: "0", padding: "0"
  });
  const dot = make({
    position: "fixed", "z-index": "2147483647", "pointer-events": "none",
    left: (rect.left + rect.width / 2 - 7) + "px", top: (rect.top + rect.height / 2 - 7) + "px",
    width: "14px", height: "14px", "border-radius": "50%", background: "#12b886",
    "box-shadow": "0 0 0 3px rgba(255,255,255,0.9), 0 2px 8px rgba(0,0,0,0.3)", margin: "0", padding: "0"
  });
  const host = document.documentElement;
  host.append(ring, dot);
  // 整段匀速走：前 150 毫秒落下来，停住大半秒让人看清点的是哪儿，最后淡出
  const life = 1100;
  try {
    ring.animate([{ opacity: 0, transform: "scale(1.12)" }, { opacity: 1, transform: "scale(1)", offset: 0.14 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }], { duration: life, easing: "linear" });
    dot.animate([{ opacity: 0, transform: "scale(2.2)" }, { opacity: 1, transform: "scale(1)", offset: 0.14 }, { opacity: 1, transform: "scale(0.82)", offset: 0.3 }, { opacity: 1, transform: "scale(1)", offset: 0.78 }, { opacity: 0, transform: "scale(1.5)" }], { duration: life, easing: "linear" });
  } catch (error) { /* 页面禁了动画就不画 */ }
  setTimeout(() => { ring.remove(); dot.remove(); }, life);
  return true;
}`;

const INPUT_ARRIVED_PAGE = `() => {
  const box = globalThis.__sjn;
  return box ? box.input > 0 : null;
}`;

/** 坐标用不了、或者真实点击没送到时的退路。 */
const CLICK_FALLBACK_PAGE = `(args) => {
  ${PAGE_HELPERS}
  if (box.input > 0) return "arrived";
  const el = find(args.ref);
  if (!el) return "gone";
  box.guardUntil = Date.now() + 6000;
  if (typeof el.click === "function") el.click();
  else el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window }));
  return "clicked";
}`;

const INSPECT_FIELD_PAGE = `(args) => {
  ${PAGE_HELPERS}
  const el = find(args.ref);
  if (!el) return { state: "gone" };
  const tag = el.tagName;
  let type = tag === "INPUT" ? lower(el.type || "text") : "";
  if (tag === "INPUT" || tag === "TEXTAREA") {
    const mask = getComputedStyle(el).webkitTextSecurity;
    if (mask && mask !== "none") type = "password";
  }
  return {
    state: "ok",
    tag,
    type,
    autocomplete: lower(el.getAttribute("autocomplete")),
    editable: Boolean(el.isContentEditable),
    locked: Boolean(el.disabled || el.readOnly)
  };
}`;

/** 填字。mode 由主进程按元素类型定好：typed 走真实输入的那条路，direct 直接写值。 */
const TYPE_PAGE = `(args) => {
  ${PAGE_HELPERS}
  const el = find(args.ref);
  if (!el) return { state: "gone" };
  box.input = 0;
  el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
  el.focus({ preventScroll: true });
  const field = el.tagName === "INPUT" || el.tagName === "TEXTAREA";
  const read = () => (field ? String(el.value) : String(el.innerText || ""));
  const notify = (inputType, data) => el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType, data }));
  if (args.mode === "direct") {
    // 日期、数字这类控件插不进字，只能直接写值，再照输入的样子发事件
    const append = !args.clear && /^(email|number)$/.test(lower(el.type));
    el.value = (append ? String(el.value) : "") + args.text;
    if (args.text && el.value === "") return { state: "rejected" };
    notify("insertReplacementText", args.text);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return { state: "ok", value: read().slice(0, 200) };
  }
  if (field) {
    if (args.clear && el.value !== "") {
      el.select();
      document.execCommand("delete");
      if (el.value !== "") { el.value = ""; notify("deleteContentBackward", null); }
    } else {
      try { const end = el.value.length; el.setSelectionRange(end, end); } catch (error) { /* 这种输入框不让设光标 */ }
    }
  } else {
    const range = document.createRange();
    range.selectNodeContents(el);
    if (!args.clear) range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    if (args.clear && read().trim()) document.execCommand("delete");
  }
  if (args.text) {
    const before = read();
    document.execCommand("insertText", false, args.text);
    if (read() === before) {
      // 真实输入的办法没进去，退一步直接写值
      if (field) el.value = before + args.text;
      else el.textContent = before + args.text;
      notify("insertText", args.text);
    }
  }
  if (field) el.dispatchEvent(new Event("change", { bubbles: true }));
  return { state: "ok", value: read().slice(0, 200) };
}`;

/** 回车没送到时的退路：有表单就按正常流程提交，没有就补发按键事件。 */
const SUBMIT_FALLBACK_PAGE = `(args) => {
  ${PAGE_HELPERS}
  if (box.input > 0) return "arrived";
  const el = find(args.ref);
  if (!el) return "gone";
  if (el.form && typeof el.form.requestSubmit === "function") {
    el.form.requestSubmit();
    return "submitted";
  }
  for (const name of ["keydown", "keypress", "keyup"]) {
    el.dispatchEvent(new KeyboardEvent(name, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
  }
  return "keys";
}`;

const SELECT_PAGE = `(args) => {
  ${PAGE_HELPERS}
  const el = find(args.ref);
  if (!el) return { state: "gone" };
  if (el.tagName !== "SELECT") return { state: "wrong" };
  if (el.disabled === true) return { state: "disabled" };
  const squash = (value) => String(value || "").replace(/\\s+/g, " ").trim();
  const labelOf = (option) => squash(option.label || option.text);
  const options = Array.from(el.options).filter((option) => !option.disabled);
  const wanted = String(args.value);
  const option = options.find((item) => item.value === wanted)
    || options.find((item) => labelOf(item) === squash(wanted))
    || options.find((item) => labelOf(item).toLowerCase() === squash(wanted).toLowerCase());
  if (!option) return { state: "missing", options: options.slice(0, 30).map((item) => labelOf(item).slice(0, 60)) };
  el.focus({ preventScroll: true });
  option.selected = true;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  return { state: "ok", value: String(option.value).slice(0, 200), label: labelOf(option).slice(0, 80) };
}`;

const ACTION_TEXT: Record<string, string> = {
  "browser.open": "打开网页",
  "browser.read": "接着读网页",
  "browser.links": "看页面上的链接",
  "browser.snapshot": "看页面上能操作的地方",
  "browser.click": "点击网页",
  "browser.type": "填写网页",
  "browser.select": "选择下拉项",
  "browser.back": "返回上一页",
  "browser.fetch": "读取文档",
  "files.write": "保存文件",
  "files.read": "读取文件",
  "files.readBinary": "读取文档",
  "files.download": "下载文件",
  "files.list": "查看工作文件夹",
  "system.run": "运行命令",
  "system.read": "读取文件",
  "system.write": "写入文件",
  "system.list": "查看文件夹",
  "files.patch": "按补丁改文件",
  "system.start": "后台运行命令",
  "system.poll": "看后台命令输出",
  "system.stop": "停掉后台命令",
  "mcp.list": "看 MCP 工具",
  "mcp.call": "调用 MCP 工具",
  "jwxt.recover": "续上学校登录"
};

const cancelled = (): NodeActionError => new NodeActionError("NODE_CANCELLED", "已取消");

/** 操作期间网页弹过的提示框，拼成一句交回去。 */
const dialogField = (dialogs: string[]): { dialog?: string } =>
  (dialogs.length ? { dialog: dialogs.join("；").slice(0, 600) } : {});

/** 页面脚本回报的元素状态不是 ok 时，换成给模型看的错误。 */
const ensureElement = (state: unknown): void => {
  if (state === "ok") return;
  if (state === "gone") throw new NodeActionError("ELEMENT_NOT_FOUND", "找不到这个元素，页面可能变了，重新看一遍页面上能操作的地方");
  if (state === "disabled") throw new NodeActionError("NODE_ACTION_FAILED", "这个元素现在是禁用的，操作不了");
  if (state === "file") throw new NodeActionError("NODE_ACTION_REFUSED", "任务不能替用户选这台电脑上的文件");
  throw new NodeActionError("NODE_ACTION_FAILED", "网页没有响应，这一步没做成");
};

const headerOf = (headers: Record<string, string | string[]>, name: string): string => {
  const value = headers[name];
  return Array.isArray(value) ? String(value[0] ?? "") : String(value ?? "");
};

/** 下载、取文档时已经拿到响应头的那条连接。 */
type RemoteFile = { url: string; response: Electron.IncomingMessage; abort: () => void };

/** 一次点击、填写期间留意的几件事：有没有换页、有没有想开新窗口、有没有想下载。 */
type ActionWatch = { popupUrl: string; downloadUrl: string; navigated: boolean };

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const withTimeout = <T>(task: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([task, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

export const createPersonalNode = (deps: PersonalNodeDeps): PersonalNodeService => {
  /** 上一次用的是哪个页面。标签被关掉重开以后是新的页面，旧的快照不能接着用。 */
  let lastPageId = -1;
  let sessionReady = false;
  /** 任务正在用浏览器时不为空；停手几秒后清掉。 */
  let busyText = "";
  let idleTimer: NodeJS.Timeout | undefined;
  let snapshot: { url: string; title: string; text: string } | undefined;
  let blockedDuringLoad = false;
  /** 有任务正在点击、填写时不为空。 */
  let watch: ActionWatch | undefined;
  /** 操作之后发出去还没回来的请求，用来判断页面安静了没有。 */
  const pendingRequests = new Set<number>();
  /** 跟主站报本领时要用，hello 是同步的，所以在这里留一份。 */
  let interactive = true;
  let fullAccess = false;
  const background = createBackgroundJobs();
  const mcpConfigPath = (): string => path.join(app.getPath("userData"), "mcp.json");
  const mcp = createMcpManager({ configPath: mcpConfigPath(), version: app.getVersion() });
  let mcpLoaded = false;
  const ensureMcpLoaded = async (): Promise<void> => {
    if (mcpLoaded) return;
    mcpLoaded = true;
    await mcp.reload();
  };
  let queue: Promise<unknown> = Promise.resolve();
  const recent: PersonalNodeActivity[] = [];
  let status: NodeStatus = { phase: "off", message: "", since: Date.now() };

  const defaultWorkspace = (): string => path.join(app.getPath("documents"), "拾间AI");
  const workspaceOf = (stored: string): string => (stored ? stored : defaultWorkspace());

  const buildState = async (): Promise<PersonalNodeState> => {
    const { personalNode } = await readPreferences();
    return {
      enabled: personalNode.enabled,
      interactive: personalNode.interactive,
      fullAccess: personalNode.fullAccess,
      mcpCount: mcp.status().count,
      mcpError: mcp.status().error,
      backgroundRunning: background.list().filter((job) => job.running).length,
      phase: personalNode.enabled ? status.phase : "off",
      message: personalNode.enabled ? status.message : "",
      workspace: workspaceOf(personalNode.workspace),
      usingDefaultWorkspace: !personalNode.workspace,
      deviceName: os.hostname().slice(0, 60),
      browsing: personalNode.enabled && Boolean(busyText),
      activity: personalNode.enabled ? busyText : "",
      recent: [...recent]
    };
  };

  const publish = (): void => {
    void buildState().then(deps.onChange).catch(() => undefined);
  };

  const note = (text: string, ok: boolean): void => {
    recent.unshift({ at: Date.now(), text: text.slice(0, 80), ok });
    recent.length = Math.min(recent.length, 8);
    publish();
  };

  /* -------------------------------------------------------------- 浏览器 */

  const prepareSession = (): Electron.Session => {
    const target = session.fromPartition(PARTITION);
    if (sessionReady) return target;
    sessionReady = true;
    // 看起来就是一个普通的 Chrome：不带 Electron 和应用自己的标记，也不带主站识别桌面端用的那一段
    target.setUserAgent(
      target.getUserAgent().replace(/ Electron\/[\d.]+/u, "").replace(/(like Gecko\) ).*?(Chrome\/)/u, "$1$2")
    );
    target.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    target.setPermissionCheckHandler(() => false);
    // 页面里的每个请求都过一道：公网网页不该借这个浏览器去够本机和局域网
    target.webRequest.onBeforeRequest((details, callback) => {
      const pass = isNodeRequestAllowed(details.url);
      if (pass && watch && details.webContentsId === pageId() && SETTLE_RESOURCES.has(details.resourceType)) {
        pendingRequests.add(details.id);
      }
      callback({ cancel: !pass });
    });
    target.webRequest.onCompleted((details) => { pendingRequests.delete(details.id); });
    target.webRequest.onErrorOccurred((details) => { pendingRequests.delete(details.id); });
    // 网页自己发起的下载一律取消；下载只走 files.download，那边有类型和大小的限制。
    // 任务点出来的下载把地址记下，回报时带上，好让它改用 files.download。
    target.on("will-download", (event, item) => {
      event.preventDefault();
      if (!watch) return;
      const url = item.getURL();
      if (allowed(url)) watch.downloadUrl = url;
    });
    return target;
  };

  const livePage = (): Electron.WebContents | undefined => {
    const contents = deps.browserHost.current();
    return contents && !contents.isDestroyed() ? contents : undefined;
  };

  const pageId = (): number => livePage()?.id ?? -1;

  const ensurePage = async (): Promise<Electron.WebContents> => {
    const contents = await deps.browserHost.ensure(prepareSession());
    if (contents.id !== lastPageId) {
      lastPageId = contents.id;
      snapshot = undefined;
      contents.setAudioMuted(true);
      // 标签是刚开的：外壳还不知道任务正在用它
      if (busyText) deps.browserHost.setActivity(true, busyText);
    }
    return contents;
  };

  const markBusy = (text: string): void => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = undefined;
    if (busyText === text) return;
    busyText = text;
    deps.browserHost.setActivity(true, text);
    publish();
  };

  /** 两步之间模型要想一会儿，隔几秒没有下一步才算停手，免得提示一闪一闪。 */
  const markIdleSoon = (): void => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      idleTimer = undefined;
      if (!busyText) return;
      busyText = "";
      deps.browserHost.setActivity(false, "");
      publish();
    }, 8000);
  };

  const allowed = (url: string): boolean => checkNodeUrl(url, [deps.siteHost]).ok;

  /** 域名解析出来要是落在内网段，同样不去 —— 拦的是“公网域名指向内网地址”这种绕法。 */
  const assertPublicHost = async (hostname: string): Promise<void> => {
    let addresses: string[] = [];
    try {
      const resolved = await withTimeout(prepareSession().resolveHost(hostname), 8000, undefined);
      addresses = (resolved?.endpoints ?? []).map((endpoint) => endpoint.address);
    } catch {
      throw new NodeActionError("PAGE_LOAD_FAILED", "网页打不开（域名解析失败）");
    }
    if (addresses.some(isPrivateAddress)) {
      throw new NodeActionError("URL_NOT_ALLOWED", "不能打开本机或局域网里的地址");
    }
  };

  /**
   * 先把上一页清掉再去新地址。上一页的脚本可能正要自己跳转（搜索结果页第一次打开时就会），
   * 那次跳转会把我们的加载顶掉，或者让我们把它跳去的页面当成目标页来读。
   */
  const leavePage = async (contents: Electron.WebContents): Promise<void> => {
    for (let attempt = 0; attempt < 4 && !contents.isDestroyed(); attempt += 1) {
      contents.stop();
      await contents.loadURL("about:blank").catch(() => undefined);
      if (contents.isDestroyed() || contents.getURL() === "about:blank") return;
      await wait(250);
    }
  };

  const loadPage = async (contents: Electron.WebContents, url: string, signal: AbortSignal): Promise<void> => {
    await leavePage(contents);
    if (signal.aborted) throw new NodeActionError("NODE_CANCELLED", "已取消");
    await new Promise<void>((resolve, reject) => {
      let navigated = false;
      let settled = false;
      const onNavigate = (): void => { navigated = true; };
      const finish = (error?: Error): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal.removeEventListener("abort", onAbort);
        contents.removeListener("did-navigate", onNavigate);
        if (error) reject(error);
        else if (blockedDuringLoad) reject(new NodeActionError("URL_NOT_ALLOWED", "这个网页跳到了不允许打开的地址"));
        else if (!navigated) reject(new NodeActionError("PAGE_LOAD_FAILED", "这个地址不是网页（可能是文件下载）"));
        else resolve();
      };
      const onAbort = (): void => {
        if (!contents.isDestroyed()) contents.stop();
        finish(new NodeActionError("NODE_CANCELLED", "已取消"));
      };
      // 到点还没加载完就停下，有多少读多少：很多页面的正文早就出来了，只是统计脚本还挂着
      const timer = setTimeout(() => {
        if (!contents.isDestroyed()) contents.stop();
        finish();
      }, LOAD_TIMEOUT_MS);
      blockedDuringLoad = false;
      contents.on("did-navigate", onNavigate);
      signal.addEventListener("abort", onAbort, { once: true });
      contents.loadURL(url).then(() => finish(), (error: { code?: string; errno?: number; message?: string }) => {
        // 页面自己又跳走、或者上面主动 stop()，都以 ERR_ABORTED 收尾，不算失败
        if (error?.code === "ERR_ABORTED" || error?.errno === -3) finish();
        else finish(new NodeActionError("PAGE_LOAD_FAILED", `网页打不开（${error?.code || "加载失败"}）`));
      });
    });
  };

  const capture = async (contents: Electron.WebContents): Promise<{ url: string; title: string; text: string }> => {
    const read = async (): Promise<{ title: string; text: string; type: string }> => {
      const raw = await withTimeout(
        contents.executeJavaScript(EXTRACT_PAGE).catch(() => null) as Promise<Record<string, unknown> | null>,
        8000,
        null
      );
      return {
        title: String(raw?.title ?? "").slice(0, 200),
        text: tidyPageText(raw?.text),
        type: String(raw?.type ?? "")
      };
    };
    await wait(700);
    let page = await read();
    // 靠脚本渲染的页面刚加载完时还是空壳，再等一下
    if (page.text.length < 200 && !contents.isDestroyed()) {
      await wait(1800);
      page = await read();
    }
    if (!page.text && /pdf|octet-stream|image\//iu.test(page.type)) {
      throw new NodeActionError("PAGE_NOT_TEXT", "这个地址不是普通网页（可能是 PDF 或图片），读不了正文");
    }
    snapshot = { url: contents.getURL(), title: page.title, text: page.text };
    return snapshot;
  };

  const browserOpen = async (input: { url?: unknown; maxChars?: unknown }, signal: AbortSignal): Promise<unknown> => {
    const checked = checkNodeUrl(input.url, [deps.siteHost]);
    if (!checked.ok) throw new NodeActionError("URL_NOT_ALLOWED", checked.message);
    await assertPublicHost(new URL(checked.url).hostname);
    const contents = await ensurePage();
    snapshot = undefined;
    await loadPage(contents, checked.url, signal);
    const page = await capture(contents);
    return { url: page.url, title: page.title, ...slicePage(page.text, 0, input.maxChars) };
  };

  const currentContents = (): Electron.WebContents => {
    const contents = livePage();
    if (!contents || !/^https?:/iu.test(contents.getURL())) {
      throw new NodeActionError("NO_PAGE", "浏览器里还没有打开网页，先打开一个");
    }
    if (contents.id !== lastPageId) {
      lastPageId = contents.id;
      snapshot = undefined;
    }
    return contents;
  };

  const browserRead = async (input: { offset?: unknown; maxChars?: unknown }): Promise<unknown> => {
    const contents = currentContents();
    // 用户可能在窗口里自己点到了别的页面；地址对不上就重新读
    const page = snapshot && snapshot.url === contents.getURL() ? snapshot : await capture(contents);
    return { url: page.url, title: page.title, ...slicePage(page.text, input.offset, input.maxChars) };
  };

  const browserLinks = async (input: { filter?: unknown; limit?: unknown }): Promise<unknown> => {
    const contents = currentContents();
    const raw = await withTimeout(contents.executeJavaScript(EXTRACT_LINKS).catch(() => []), 8000, []);
    return {
      url: contents.getURL(),
      title: contents.getTitle().slice(0, 200),
      links: tidyLinks(raw, input.filter, input.limit)
    };
  };

  /* ------------------------------------------------------------ 操作网页 */

  const requireInteractive = async (): Promise<void> => {
    if (!(await readPreferences()).personalNode.interactive) {
      throw new NodeActionError("NODE_ACTION_DISABLED", "用户没有允许操作网页");
    }
  };

  const refOf = (ref: unknown): string => {
    if (!isNodeRef(ref)) throw new NodeActionError("ELEMENT_NOT_FOUND", "元素编号不对，先看一遍页面上能操作的地方");
    return ref;
  };

  /** 在隔离环境里跑一段页面脚本。页面卡住、正在换页时拿不到结果，返回 fallback。 */
  const inPage = <T>(contents: Electron.WebContents, body: string, args: Record<string, unknown>, fallback: T): Promise<T> =>
    withTimeout(
      (contents.executeJavaScriptInIsolatedWorld(ACT_WORLD, [{ code: `(${body})(${JSON.stringify(args)})` }]) as Promise<T>)
        .catch(() => fallback),
      8000,
      fallback
    );

  /** 在要操作的元素上画一圈提示，停一下再动手，用户看着的时候跟得上。 */
  const spotlight = async (contents: Electron.WebContents, ref: string): Promise<void> => {
    const drawn = await inPage<boolean>(contents, SPOTLIGHT_PAGE, { ref }, false);
    if (drawn) await wait(220);
  };

  /** 刚发出去的真实鼠标、键盘事件，页面收到了没有。页面已经换掉也算收到。 */
  const inputArrived = async (contents: Electron.WebContents): Promise<boolean> => {
    for (let attempt = 0; attempt < 14 && !contents.isDestroyed(); attempt += 1) {
      await wait(70);
      const arrived = await inPage<boolean | null>(contents, INPUT_ARRIVED_PAGE, {}, null);
      if (arrived !== false) return true;
    }
    return false;
  };

  /** 等页面安静下来：主文档不在加载、操作之后发出的请求都回来了，并且持续了一小会儿。 */
  const settle = async (contents: Electron.WebContents, signal: AbortSignal, current: ActionWatch, capMs: number): Promise<void> => {
    const deadline = Date.now() + capMs;
    let quietSince = 0;
    await wait(250);
    while (Date.now() < deadline && !contents.isDestroyed()) {
      if (signal.aborted) throw cancelled();
      if (current.popupUrl || current.downloadUrl) return;
      if (contents.isLoadingMainFrame() || pendingRequests.size > 0) quietSince = 0;
      else if (!quietSince) quietSince = Date.now();
      else if (Date.now() - quietSince >= 400) return;
      await wait(80);
    }
  };

  /** 开关提示框的接管，顺便取走期间弹过的文字。页面正在换、卡住时拿不到，当作没有。 */
  const guardDialogs = (contents: Electron.WebContents, on: boolean): Promise<string[]> => {
    if (contents.isDestroyed()) return Promise.resolve([]);
    return withTimeout(
      (contents.executeJavaScript(`(${DIALOG_GUARD_PAGE})(${on ? "true" : "false"})`) as Promise<unknown>)
        .then((seen) => (Array.isArray(seen) ? seen.map((item) => String(item).slice(0, 220)) : []))
        .catch(() => [] as string[]),
      3000,
      [] as string[]
    );
  };

  /**
   * 做一步会让页面变化的操作，然后等它安静。期间页面想开新窗口的，改在这个窗口里按正常的
   * 打开流程去；想去不允许的地址的，报错。
   */
  const act = async (
    contents: Electron.WebContents, signal: AbortSignal, capMs: number, perform: () => Promise<void>
  ): Promise<{ navigated: boolean; downloadUrl: string; dialogs: string[] }> => {
    const before = contents.getURL();
    const current: ActionWatch = { popupUrl: "", downloadUrl: "", navigated: false };
    const onNavigate = (): void => { current.navigated = true; };
    const dialogs: string[] = [];
    // 换了页面，新页面上也要先把提示框接住
    const onDomReady = (): void => { void guardDialogs(contents, true).then((seen) => { dialogs.push(...seen); }); };
    pendingRequests.clear();
    blockedDuringLoad = false;
    snapshot = undefined;
    watch = current;
    contents.on("did-navigate", onNavigate);
    contents.on("dom-ready", onDomReady);
    try {
      await guardDialogs(contents, true);
      await perform();
      await settle(contents, signal, current, capMs);
      dialogs.push(...await guardDialogs(contents, false));
      if (current.popupUrl) {
        watch = undefined;
        await assertPublicHost(new URL(current.popupUrl).hostname);
        await loadPage(contents, current.popupUrl, signal);
        current.navigated = true;
      } else if (blockedDuringLoad) {
        throw new NodeActionError("URL_NOT_ALLOWED", "这一步要去的地址不允许打开，页面没有跳过去");
      }
      return { navigated: current.navigated || contents.getURL() !== before, downloadUrl: current.downloadUrl, dialogs: dialogs.slice(0, 5) };
    } finally {
      watch = undefined;
      pendingRequests.clear();
      if (!contents.isDestroyed()) {
        contents.removeListener("did-navigate", onNavigate);
        contents.removeListener("dom-ready", onDomReady);
        void guardDialogs(contents, false);
      }
    }
  };

  /** 操作完之后页面的样子：地址、标题和开头一小段正文。 */
  const pageAfter = async (
    contents: Electron.WebContents
  ): Promise<{ url: string; title: string; text: string; notText: boolean }> => {
    try {
      const page = await capture(contents);
      return { url: page.url, title: page.title, text: page.text.slice(0, NODE_ACTION_TEXT_CHARS), notText: false };
    } catch (error) {
      // 到了 PDF、图片这类不是网页的地址：不算失败，正文留空
      if (error instanceof NodeActionError && error.code === "PAGE_NOT_TEXT") {
        return { url: contents.getURL(), title: contents.getTitle().slice(0, 200), text: "", notText: true };
      }
      throw error;
    }
  };

  const browserSnapshot = async (input: { limit?: unknown }): Promise<unknown> => {
    const contents = currentContents();
    const limit = clampInt(input.limit, 80, 1, 200);
    const raw = await inPage<unknown>(contents, SNAPSHOT_PAGE, { limit }, null);
    if (!raw) throw new NodeActionError("NODE_ACTION_FAILED", "网页没有响应，没看成");
    return { url: contents.getURL(), title: contents.getTitle().slice(0, 200), ...tidySnapshot(raw, limit) };
  };

  const browserClick = async (input: { ref?: unknown }, signal: AbortSignal): Promise<unknown> => {
    await requireInteractive();
    const contents = currentContents();
    const ref = refOf(input.ref);
    const outcome = await act(contents, signal, SETTLE_CAP_MS, async () => {
      const spot = await inPage<{ state: string; usable?: boolean; x?: number; y?: number }>(
        contents, LOCATE_PAGE, { ref }, { state: "failed" }
      );
      ensureElement(spot.state);
      await spotlight(contents, ref);
      let arrived = false;
      if (spot.usable) {
        // 按真实的鼠标操作来点：页面分辨不出和人点的区别，悬停、按下、抬起的事件都有
        const zoom = contents.getZoomFactor() || 1;
        const x = Math.round(Number(spot.x) * zoom);
        const y = Math.round(Number(spot.y) * zoom);
        contents.sendInputEvent({ type: "mouseMove", x, y });
        contents.sendInputEvent({ type: "mouseDown", x, y, button: "left", clickCount: 1 });
        contents.sendInputEvent({ type: "mouseUp", x, y, button: "left", clickCount: 1 });
        arrived = await inputArrived(contents);
      }
      if (!arrived) await inPage(contents, CLICK_FALLBACK_PAGE, { ref }, "failed");
    });
    const page = await pageAfter(contents);
    // 点到的是个文件：网页自己的下载已经取消，或者页面读不出正文，把地址交回去改用 files.download
    const downloadUrl = outcome.downloadUrl || (page.notText && allowed(page.url) ? page.url : "");
    return {
      url: page.url,
      title: page.title,
      navigated: outcome.navigated,
      text: page.text,
      ...(downloadUrl ? { downloadUrl } : {}),
      ...dialogField(outcome.dialogs)
    };
  };

  const browserType = async (
    input: { ref?: unknown; text?: unknown; submit?: unknown; clear?: unknown }, signal: AbortSignal
  ): Promise<unknown> => {
    await requireInteractive();
    const contents = currentContents();
    const ref = refOf(input.ref);
    const raw = typeof input.text === "string" ? input.text : "";
    const submit = input.submit === true;
    const clear = input.clear === true;
    if (raw.length > NODE_MAX_TYPE_CHARS) throw new NodeActionError("NODE_TOO_LARGE", `一次最多填 ${NODE_MAX_TYPE_CHARS} 个字`);
    if (!raw && !clear && !submit) throw new NodeActionError("NODE_ACTION_FAILED", "没有要填的内容");
    let value = "";
    const outcome = await act(contents, signal, submit ? SETTLE_CAP_MS : 1200, async () => {
      const field = await inPage<{ state: string; tag?: string; type?: string; autocomplete?: string; editable?: boolean; locked?: boolean }>(
        contents, INSPECT_FIELD_PAGE, { ref }, { state: "failed" }
      );
      ensureElement(field.state);
      const refusal = sensitiveFieldReason(field);
      if (refusal) throw new NodeActionError("NODE_ACTION_REFUSED", refusal);
      const mode = typingModeOf(field);
      if (!mode) {
        throw new NodeActionError("NODE_ACTION_FAILED", field.tag === "SELECT" ? "这是下拉框，要用选择下拉项来选" : "这个元素不是填字的地方");
      }
      if (field.locked) throw new NodeActionError("NODE_ACTION_FAILED", "这个输入框现在是只读或禁用的，填不了");
      await spotlight(contents, ref);
      // 单行输入框里没有换行
      const text = field.tag === "INPUT" ? raw.replace(/[\r\n]+/gu, " ") : raw;
      const typed = await inPage<{ state: string; value?: string }>(contents, TYPE_PAGE, { ref, text, clear, mode }, { state: "failed" });
      if (typed.state === "rejected") {
        throw new NodeActionError("NODE_ACTION_FAILED", "这个输入框不收这样的内容（日期要写成 2026-01-31 这样，数字框只能填数字）");
      }
      ensureElement(typed.state);
      value = String(typed.value ?? "").slice(0, 200);
      if (!submit) return;
      contents.sendInputEvent({ type: "keyDown", keyCode: "Enter" });
      contents.sendInputEvent({ type: "char", keyCode: "Enter" });
      contents.sendInputEvent({ type: "keyUp", keyCode: "Enter" });
      if (!(await inputArrived(contents))) await inPage(contents, SUBMIT_FALLBACK_PAGE, { ref }, "failed");
    });
    return { url: contents.getURL(), title: contents.getTitle().slice(0, 200), navigated: outcome.navigated, value, ...dialogField(outcome.dialogs) };
  };

  const browserSelect = async (input: { ref?: unknown; value?: unknown }, signal: AbortSignal): Promise<unknown> => {
    await requireInteractive();
    const contents = currentContents();
    const ref = refOf(input.ref);
    const wanted = typeof input.value === "string" || typeof input.value === "number" ? String(input.value).slice(0, 200) : "";
    if (!wanted.trim()) throw new NodeActionError("NODE_ACTION_FAILED", "没说要选哪一项");
    let chosen = { value: "", label: "" };
    await act(contents, signal, 3000, async () => {
      await spotlight(contents, ref);
      const picked = await inPage<{ state: string; value?: string; label?: string; options?: unknown }>(
        contents, SELECT_PAGE, { ref, value: wanted }, { state: "failed" }
      );
      if (picked.state === "wrong") throw new NodeActionError("NODE_ACTION_FAILED", "这个元素不是下拉框，用点击来操作");
      if (picked.state === "missing") {
        const options = (Array.isArray(picked.options) ? picked.options : []).map((option) => String(option).slice(0, 60)).filter(Boolean);
        throw new NodeActionError("NODE_ACTION_FAILED", `下拉框里没有这一项，可选的有：${options.join("、").slice(0, 200) || "（空）"}`);
      }
      ensureElement(picked.state);
      chosen = { value: String(picked.value ?? "").slice(0, 200), label: String(picked.label ?? "").slice(0, 80) };
    });
    return { url: contents.getURL(), title: contents.getTitle().slice(0, 200), ...chosen };
  };

  const browserBack = async (signal: AbortSignal): Promise<unknown> => {
    const contents = livePage();
    if (!contents) throw new NodeActionError("NO_PAGE", "浏览器里还没有打开网页，先打开一个");
    const history = contents.navigationHistory;
    // 每次打开网页前都先回到空白页，历史里夹着空白页，往回找最近的一个真网页
    let target = -1;
    for (let index = history.getActiveIndex() - 1; index >= 0; index -= 1) {
      if (allowed(history.getEntryAtIndex(index)?.url ?? "")) {
        target = index;
        break;
      }
    }
    if (target < 0) throw new NodeActionError("NODE_ACTION_FAILED", "没有上一页可以回");
    await assertPublicHost(new URL(history.getEntryAtIndex(target).url).hostname);
    await act(contents, signal, SETTLE_CAP_MS, async () => { history.goToIndex(target); });
    const page = await pageAfter(contents);
    return { url: page.url, title: page.title, text: page.text };
  };

  /* -------------------------------------------------------- 下载和取文档 */

  /** 发一次请求，不跟着跳转：要么拿到响应头，要么拿到下一跳的地址。 */
  const requestOnce = (
    url: string, referer: string, signal: AbortSignal
  ): Promise<{ redirect: string } | { response: Electron.IncomingMessage; abort: () => void }> =>
    new Promise((resolve, reject) => {
      // 走 AI 浏览器的会话：用户在那里登录过的网站，这里带着同一份登录状态
      const request = net.request({ method: "GET", url, session: prepareSession(), redirect: "manual", useSessionCookies: true });
      let settled = false;
      const finish = (run: () => void): void => {
        if (settled) return;
        settled = true;
        signal.removeEventListener("abort", onAbort);
        run();
      };
      const onAbort = (): void => {
        request.abort();
        finish(() => reject(cancelled()));
      };
      signal.addEventListener("abort", onAbort, { once: true });
      if (referer) request.setHeader("Referer", referer);
      request.on("redirect", (_status, _method, redirectUrl) => {
        // 停在这里：下一跳的地址查过了再另发一次请求
        request.abort();
        finish(() => resolve({ redirect: redirectUrl }));
      });
      request.on("response", (response) => finish(() => resolve({ response, abort: () => request.abort() })));
      request.on("error", (error) => finish(() => reject(
        new NodeActionError("NODE_ACTION_FAILED", `连不上这个地址（${String(error?.message || "网络错误").slice(0, 80)}）`)
      )));
      request.end();
    });

  /** 一跳一跳地走到真正给内容的那个地址，每一跳都过网址检查和域名解析检查。 */
  const openRemote = async (rawUrl: unknown, signal: AbortSignal): Promise<RemoteFile> => {
    const checked = checkNodeUrl(rawUrl, [deps.siteHost]);
    if (!checked.ok) throw new NodeActionError("URL_NOT_ALLOWED", checked.message);
    const page = livePage()?.getURL() ?? "";
    let url = checked.url;
    for (let hop = 1; ; hop += 1) {
      await assertPublicHost(new URL(url).hostname);
      if (signal.aborted) throw cancelled();
      const step = await requestOnce(url, refererFor(page, url), signal);
      if ("response" in step) {
        const status = step.response.statusCode;
        if (status < 200 || status >= 300) {
          step.abort();
          throw new NodeActionError(
            "NODE_ACTION_FAILED",
            status === 401 || status === 403
              ? `这个地址不让取（HTTP ${status}），可能要用户先在 AI 浏览器标签里登录这个网站`
              : `这个地址取不到东西（HTTP ${status}）`
          );
        }
        return { url, response: step.response, abort: step.abort };
      }
      const next = checkRedirectHop(url, step.redirect, hop, [deps.siteHost]);
      if (!next.ok) throw new NodeActionError(next.code, next.message);
      url = next.url;
    }
  };

  /** 把内容一块一块读出来交给 onChunk；超过上限就掐断。返回总字节数。 */
  const drain = async (
    remote: RemoteFile, signal: AbortSignal, limit: number, onChunk: (chunk: Buffer) => Promise<void> | void
  ): Promise<number> => {
    const tooLarge = (): NodeActionError =>
      new NodeActionError("NODE_TOO_LARGE", `文件超过 ${Math.round(limit / 1024 / 1024)} MB，不取了`);
    const declared = Number(headerOf(remote.response.headers, "content-length"));
    if (Number.isFinite(declared) && declared > limit) {
      remote.abort();
      throw tooLarge();
    }
    let bytes = 0;
    const onAbort = (): void => remote.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      if (signal.aborted) throw cancelled();
      for await (const chunk of remote.response as unknown as AsyncIterable<Buffer>) {
        bytes += chunk.length;
        if (bytes > limit) throw tooLarge();
        await onChunk(chunk);
      }
    } catch (error) {
      remote.abort();
      if (signal.aborted) throw cancelled();
      if (error instanceof NodeActionError) throw error;
      throw new NodeActionError("NODE_ACTION_FAILED", "传到一半断了，没取完");
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
    if (signal.aborted) throw cancelled();
    return bytes;
  };

  const browserFetch = async (input: { url?: unknown; maxBytes?: unknown }, signal: AbortSignal): Promise<unknown> => {
    const limit = clampInt(input.maxBytes, NODE_MAX_BINARY_BYTES, 1024, NODE_MAX_BINARY_BYTES);
    const remote = await openRemote(input.url, signal);
    try {
      const kind = fetchKindOf({
        mime: headerOf(remote.response.headers, "content-type"),
        contentDisposition: headerOf(remote.response.headers, "content-disposition"),
        url: remote.url
      });
      if (!kind.ok) throw new NodeActionError("NODE_ACTION_REFUSED", kind.message);
      const chunks: Buffer[] = [];
      const bytes = await drain(remote, signal, limit, (chunk) => { chunks.push(chunk); });
      return { url: remote.url, mime: kind.mime, bytes, base64: Buffer.concat(chunks).toString("base64") };
    } catch (error) {
      remote.abort();
      throw error;
    }
  };

  /* ---------------------------------------------------------------- 文件 */

  const workspace = async (): Promise<string> => workspaceOf((await readPreferences()).personalNode.workspace);

  const filePathOf = async (
    name: unknown, extensions: readonly string[] = NODE_FILE_EXTENSIONS
  ): Promise<{ dir: string; name: string; full: string }> => {
    const safe = safeNodeFileName(name, extensions);
    if (!safe) {
      throw new NodeActionError("BAD_FILE_NAME", `文件名不行：不能带路径，扩展名只能是 ${extensions.join("、")}`);
    }
    const dir = await workspace();
    return { dir, name: safe, full: path.join(dir, safe) };
  };

  const filesDownload = async (input: { url?: unknown; name?: unknown }, signal: AbortSignal): Promise<unknown> => {
    const remote = await openRemote(input.url, signal);
    let full = "";
    let created = false;
    let handle: Awaited<ReturnType<typeof open>> | undefined;
    try {
      const named = deriveDownloadName({
        name: input.name,
        contentDisposition: headerOf(remote.response.headers, "content-disposition"),
        url: remote.url,
        mime: cleanMime(headerOf(remote.response.headers, "content-type"))
      });
      if (!named.ok) throw new NodeActionError(named.code, named.message);
      const dir = await workspace();
      await mkdir(dir, { recursive: true });
      const taken = new Set((await readdir(dir)).map((entry) => entry.toLowerCase()));
      const name = nextFreeFileName(named.name, taken);
      full = path.join(dir, name);
      // wx：万一这一瞬间有同名文件冒出来，宁可失败也不覆盖
      const file = await open(full, "wx");
      handle = file;
      created = true;
      const bytes = await drain(remote, signal, NODE_MAX_DOWNLOAD_BYTES, async (chunk) => { await file.writeFile(chunk); });
      if (!bytes) throw new NodeActionError("NODE_ACTION_FAILED", "下载到的文件是空的");
      await file.close();
      handle = undefined;
      return { name, bytes, mime: mimeOfExtension(name.slice(name.lastIndexOf(".") + 1)) };
    } catch (error) {
      remote.abort();
      if (handle) await handle.close().catch(() => undefined);
      // 没下完的半截文件不留
      if (created) await unlink(full).catch(() => undefined);
      throw error;
    }
  };

  const filesWrite = async (input: { name?: unknown; content?: unknown }): Promise<unknown> => {
    const target = await filePathOf(input.name);
    const content = typeof input.content === "string" ? input.content : "";
    if (!content) throw new NodeActionError("EMPTY_FILE", "文件内容是空的");
    if (content.length > NODE_MAX_FILE_CHARS) throw new NodeActionError("FILE_TOO_LARGE", "文件太大，分成几个文件存");
    await mkdir(target.dir, { recursive: true });
    const taken = new Set((await readdir(target.dir)).map((entry) => entry.toLowerCase()));
    const name = nextFreeFileName(target.name, taken);
    // wx：万一这一瞬间有同名文件冒出来，宁可失败也不覆盖
    await writeFile(path.join(target.dir, name), content, { encoding: "utf8", flag: "wx" });
    return { name, bytes: Buffer.byteLength(content, "utf8") };
  };

  /** 工作文件夹里现成的一个普通文件有多大。不跟着快捷方式、符号链接走到文件夹外面去。 */
  const sizeOfExisting = async (full: string): Promise<number> => {
    let info;
    try {
      info = await lstat(full);
    } catch {
      throw new NodeActionError("FILE_NOT_FOUND", "工作文件夹里没有这个文件");
    }
    if (!info.isFile()) throw new NodeActionError("FILE_NOT_FOUND", "工作文件夹里没有这个文件");
    return info.size;
  };

  const filesRead = async (input: { name?: unknown; maxChars?: unknown }): Promise<unknown> => {
    const target = await filePathOf(input.name);
    if ((await sizeOfExisting(target.full)) > MAX_READ_BYTES) throw new NodeActionError("FILE_TOO_LARGE", "这个文件太大，读不了");
    const content = await readFile(target.full, "utf8");
    const limit = clampInt(input.maxChars, 20_000, 200, 100_000);
    return { name: target.name, content: content.slice(0, limit), truncated: content.length > limit };
  };

  /** 下载下来的文档原样交给主站去提取文字。 */
  const filesReadBinary = async (input: { name?: unknown }): Promise<unknown> => {
    const target = await filePathOf(input.name, NODE_BINARY_EXTENSIONS);
    if ((await sizeOfExisting(target.full)) > NODE_MAX_BINARY_BYTES) {
      throw new NodeActionError("NODE_TOO_LARGE", `这个文件超过 ${Math.round(NODE_MAX_BINARY_BYTES / 1024 / 1024)} MB，读不了`);
    }
    const data = await readFile(target.full);
    // 量大小和读之间文件可能又变了，按读到的再卡一次
    if (data.length > NODE_MAX_BINARY_BYTES) {
      throw new NodeActionError("NODE_TOO_LARGE", `这个文件超过 ${Math.round(NODE_MAX_BINARY_BYTES / 1024 / 1024)} MB，读不了`);
    }
    return {
      name: target.name,
      mime: mimeOfExtension(target.name.slice(target.name.lastIndexOf(".") + 1)),
      bytes: data.length,
      base64: data.toString("base64")
    };
  };

  const filesList = async (): Promise<unknown> => {
    const dir = await workspace();
    let entries: string[] = [];
    try {
      entries = await readdir(dir);
    } catch {
      return { files: [] };
    }
    const files: Array<{ name: string; bytes: number; modifiedAt: string }> = [];
    for (const entry of entries) {
      if (!safeNodeFileName(entry, NODE_WORKSPACE_EXTENSIONS)) continue;
      try {
        const info = await lstat(path.join(dir, entry));
        if (info.isFile()) files.push({ name: entry, bytes: info.size, modifiedAt: info.mtime.toISOString() });
      } catch {
        // 列的时候被删了，跳过
      }
    }
    files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
    return { files: files.slice(0, 200) };
  };

  /* ------------------------------------------------------------ 完全权限 */

  /** 完全权限的动作每次都再看一眼开关：用户刚关掉、连接还没重报本领的那一下也不能做。 */
  const systemWorkspace = async (): Promise<string> => {
    const { personalNode } = await readPreferences();
    if (!personalNode.fullAccess) {
      throw new NodeActionError("NODE_UNSUPPORTED", "这台电脑没有开“完全权限”，不能运行命令，也不能读写工作文件夹以外的文件");
    }
    return workspaceOf(personalNode.workspace);
  };

  /* ---------------------------------------------------------------- 调度 */

  const describe = (action: string, input: Record<string, unknown>): string => {
    const base = ACTION_TEXT[action] ?? action;
    if (action === "browser.open" || action === "browser.fetch" || action === "files.download") {
      try { return `${base} ${new URL(String(input.url)).hostname}`; } catch { return base; }
    }
    if (action === "files.write" || action === "files.read" || action === "files.readBinary") {
      return `${base} ${String(input.name ?? "").slice(0, 40)}`;
    }
    if (action === "system.run" || action === "system.start") return `${base} ${String(input.command ?? "").replace(/\s+/gu, " ").slice(0, 60)}`;
    if (action === "mcp.call") return `${base} ${String(input.server ?? "")}/${String(input.tool ?? "")}`.slice(0, 80);
    if (action === "files.patch") return base;
    if (action === "system.poll" || action === "system.stop") return `${base} ${String(input.id ?? "")}`;
    if (action.startsWith("system.")) return `${base} ${String(input.path ?? "").slice(-48)}`;
    return base;
  };

  const run = async (action: string, input: Record<string, unknown>, signal: AbortSignal): Promise<unknown> => {
    if (signal.aborted) throw new NodeActionError("NODE_CANCELLED", "已取消");
    switch (action) {
      case "browser.open": return browserOpen(input, signal);
      case "browser.read": return browserRead(input);
      case "browser.links": return browserLinks(input);
      case "browser.snapshot": return browserSnapshot(input);
      case "browser.click": return browserClick(input, signal);
      case "browser.type": return browserType(input, signal);
      case "browser.select": return browserSelect(input, signal);
      case "browser.back": return browserBack(signal);
      case "browser.fetch": return browserFetch(input, signal);
      case "files.write": return filesWrite(input);
      case "files.read": return filesRead(input);
      case "files.readBinary": return filesReadBinary(input);
      case "files.download": return filesDownload(input, signal);
      case "files.list": return filesList();
      case "system.run": return systemRun(input, { workspace: await systemWorkspace(), signal });
      case "system.read": return systemRead(input, { workspace: await systemWorkspace() });
      case "system.write": return systemWrite(input, { workspace: await systemWorkspace() });
      case "system.list": return systemList(input, { workspace: await systemWorkspace() });
      case "files.patch": {
        const { personalNode } = await readPreferences();
        return applyPatch(input, { workspace: workspaceOf(personalNode.workspace), fullAccess: personalNode.fullAccess });
      }
      case "system.start": {
        const result = await background.start(input, { workspace: await systemWorkspace() });
        publish();
        return result;
      }
      case "system.poll": await systemWorkspace(); return background.poll(input);
      case "system.stop": {
        await systemWorkspace();
        const result = background.stop(input);
        publish();
        return result;
      }
      case "mcp.list": await ensureMcpLoaded(); return mcp.list();
      case "mcp.call": await ensureMcpLoaded(); return mcp.call(input);
      case "jwxt.recover": return { recovered: await deps.recoverJwxt() };
      default: throw new NodeActionError("NODE_UNSUPPORTED", "这个版本的桌面端还不会这个操作，请更新");
    }
  };

  // 浏览器只有一个，指令一条一条来
  const execute = (action: string, rawInput: unknown, signal: AbortSignal): Promise<unknown> => {
    const input = (rawInput && typeof rawInput === "object" ? rawInput : {}) as Record<string, unknown>;
    // 续学校登录不碰 AI 浏览器，也不用排在任务的长命令后面
    if (action === "jwxt.recover") {
      return run(action, input, signal).then(
        (output) => { note(describe(action, input), true); return output; },
        (error: unknown) => { note(describe(action, input), false); throw error; }
      );
    }
    const usesBrowser = action.startsWith("browser.");
    const task = queue.then(async () => {
      if (usesBrowser) markBusy(describe(action, input));
      try {
        const output = await run(action, input, signal);
        note(describe(action, input), true);
        return output;
      } catch (error) {
        note(describe(action, input), false);
        throw error;
      } finally {
        if (usesBrowser) markIdleSoon();
      }
    });
    queue = task.catch(() => undefined);
    return task;
  };

  let nodeId = "";
  const client: NodeClient = createNodeClient({
    origin: deps.origin,
    getToken: deps.getToken,
    onUnauthorized: deps.onUnauthorized,
    hello: () => ({
      protocol: NODE_PROTOCOL_VERSION,
      nodeId,
      deviceName: os.hostname().slice(0, 60),
      platform: process.platform,
      appVersion: app.getVersion(),
      features: nodeFeatures(interactive, fullAccess, mcp.configured())
    }),
    execute,
    onStatus: (next) => {
      status = next;
      publish();
    }
  });

  const ensureNodeId = async (): Promise<void> => {
    const { personalNode } = await readPreferences();
    nodeId = personalNode.nodeId;
    if (nodeId) return;
    nodeId = randomUUID();
    await writePreferences({ personalNode: { ...personalNode, nodeId } });
  };

  const apply = async (): Promise<PersonalNodeState> => {
    const { personalNode } = await readPreferences();
    interactive = personalNode.interactive;
    fullAccess = personalNode.fullAccess;
    // 连上主站前先读一次 mcp.json，报本领时才知道有没有 MCP
    await ensureMcpLoaded().catch(() => undefined);
    if (personalNode.enabled) {
      await ensureNodeId();
      client.start();
    } else {
      client.stop();
      background.stopAll();
      mcp.stopAll();
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = undefined;
      if (busyText) {
        busyText = "";
        deps.browserHost.setActivity(false, "");
      }
    }
    const state = await buildState();
    deps.onChange(state);
    return state;
  };

  return {
    partition: PARTITION,
    start: async () => { await apply(); },
    getState: buildState,
    setEnabled: async (enabled) => {
      const { personalNode } = await readPreferences();
      await writePreferences({ personalNode: { ...personalNode, enabled } });
      if (enabled) await mkdir(workspaceOf(personalNode.workspace), { recursive: true }).catch(() => undefined);
      return apply();
    },
    setInteractive: async (enabled) => {
      const { personalNode } = await readPreferences();
      if (personalNode.interactive !== enabled) {
        await writePreferences({ personalNode: { ...personalNode, interactive: enabled } });
        interactive = enabled;
        // 主站按连接时报的本领派活，改了就断开重连，重新报一次
        if (personalNode.enabled) {
          client.stop();
          client.start();
        }
      }
      const state = await buildState();
      deps.onChange(state);
      return state;
    },
    setFullAccess: async (enabled) => {
      const { personalNode } = await readPreferences();
      if (personalNode.fullAccess !== enabled) {
        await writePreferences({ personalNode: { ...personalNode, fullAccess: enabled } });
        fullAccess = enabled;
        if (!enabled) background.stopAll();
        note(enabled ? "打开了完全权限" : "关掉了完全权限", true);
        if (personalNode.enabled) {
          client.stop();
          client.start();
        }
      }
      const state = await buildState();
      deps.onChange(state);
      return state;
    },
    chooseWorkspace: async () => {
      const { personalNode } = await readPreferences();
      const parent = deps.parentWindow();
      const options: Electron.OpenDialogOptions = {
        title: "选择拾间AI 的工作文件夹",
        defaultPath: workspaceOf(personalNode.workspace),
        properties: ["openDirectory", "createDirectory"]
      };
      const picked = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
      if (!picked.canceled && picked.filePaths[0]) {
        const info = await stat(picked.filePaths[0]).catch(() => undefined);
        if (info?.isDirectory()) await writePreferences({ personalNode: { ...personalNode, workspace: picked.filePaths[0] } });
      }
      const state = await buildState();
      deps.onChange(state);
      return state;
    },
    resetWorkspace: async () => {
      const { personalNode } = await readPreferences();
      await writePreferences({ personalNode: { ...personalNode, workspace: "" } });
      const state = await buildState();
      deps.onChange(state);
      return state;
    },
    openWorkspace: async () => {
      const dir = await workspace();
      await mkdir(dir, { recursive: true }).catch(() => undefined);
      await shell.openPath(dir);
    },
    openBrowser: async (url) => {
      const typed = addressFromTyped(url);
      let target = "";
      if (typed) {
        const checked = checkNodeUrl(typed, [deps.siteHost]);
        if (!checked.ok) {
          // 那句“用站内工具查”是说给任务听的，人在地址栏里输站内地址时换个说法
          let host = "";
          try { host = new URL(typed).hostname.toLowerCase(); } catch { /* 不是网址 */ }
          const onSite = host === deps.siteHost || host.endsWith(`.${deps.siteHost}`);
          return { ok: false, message: onSite ? "站内页面在“药大拾间”标签里看，这里是给任务上网用的" : checked.message };
        }
        target = checked.url;
      }
      const contents = await ensurePage();
      if (target) {
        snapshot = undefined;
        contents.loadURL(target).catch(() => undefined);
      }
      deps.browserHost.reveal();
      return { ok: true, message: "" };
    },
    clearBrowserData: async () => {
      const target = prepareSession();
      await target.clearStorageData();
      await target.clearCache();
      snapshot = undefined;
      // 回到起始页：登录状态没了，停在原来的页面上会让人以为还登着
      const contents = livePage();
      if (contents) {
        contents.navigationHistory.clear();
        contents.loadURL("about:blank").catch(() => undefined);
      }
    },
    openMcpConfig: async () => {
      const file = mcpConfigPath();
      const present = await stat(file).then(() => true, () => false);
      if (!present) {
        await mkdir(path.dirname(file), { recursive: true }).catch(() => undefined);
        await writeFile(file, MCP_CONFIG_EXAMPLE, "utf8");
      }
      await shell.openPath(file);
    },
    reloadMcp: async () => {
      mcpLoaded = true;
      const result = await mcp.reload();
      note(result.error ? "MCP 配置有错" : `载入了 ${result.count} 个 MCP 服务器`, !result.error);
      const { personalNode } = await readPreferences();
      if (personalNode.enabled) {
        client.stop();
        client.start();
      }
      const state = await buildState();
      deps.onChange(state);
      return state;
    },
    reconnect: () => client.poke(),
    authChanged: () => {
      void readPreferences().then(({ personalNode }) => {
        if (!personalNode.enabled) return;
        client.stop();
        client.start();
      });
    },
    judgeNavigation: (contentsId, url) => {
      if (contentsId !== pageId()) return undefined;
      // 起始页就是空白页；任务打开新网页前也会先回到这里
      if (url === "about:blank") return "allow";
      // 网页自己跳的地址（统一认证、第三方登录）常常很长，长度只卡任务给的网址
      if (checkNodeUrl(url, [deps.siteHost], NODE_MAX_NAVIGATION_URL_CHARS).ok) return "allow";
      blockedDuringLoad = true;
      return "deny";
    },
    handleWindowOpen: (contentsId, url) => {
      if (contentsId !== pageId()) return false;
      const contents = livePage();
      if (watch) {
        // 任务点出来的新窗口：地址交给那条指令，由它按正常的打开流程去
        if (allowed(url)) watch.popupUrl = url;
        else blockedDuringLoad = true;
      } else if (allowed(url) && contents) {
        snapshot = undefined;
        contents.loadURL(url).catch(() => undefined);
      }
      return true;
    },
    shutdown: () => {
      if (idleTimer) clearTimeout(idleTimer);
      background.stopAll();
      mcp.stopAll();
      client.stop();
    }
  };
};
