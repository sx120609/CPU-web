import { app, BrowserWindow, dialog, session, shell } from "electron";
import { randomUUID } from "node:crypto";
import { lstat, mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { createNodeClient, NODE_PROTOCOL_VERSION, NodeActionError, NodeClient, NodeStatus } from "./personal-node-client";
import {
  checkNodeUrl,
  clampInt,
  isNodeRequestAllowed,
  isPrivateAddress,
  nextFreeFileName,
  NODE_FILE_EXTENSIONS,
  NODE_MAX_FILE_CHARS,
  safeNodeFileName,
  slicePage,
  tidyLinks,
  tidyPageText
} from "./personal-node-policy";
import { readPreferences, writePreferences } from "./preferences";

// 拾间节点：桌面端里的一个小后端，开启后只主动连主站，替本人的拾间AI 任务做两类事 ——
// 在一个独立的浏览器窗口里打开并读取网页，往工作文件夹里读写文本文件。
//
// 这个浏览器和主站、网课标签都不共用登录状态（单独的 partition），没有预加载脚本、
// 没有任何特权桥。它只跳转和读取：不点按钮、不填表、不下载文件。用户想让任务读到
// 登录后才有的内容，就自己在这个窗口里把网站登上。

const PARTITION = "persist:cpu-agent-browser";
const FEATURES = ["browser.read", "files"];
const LOAD_TIMEOUT_MS = 30_000;
const MAX_READ_BYTES = 2 * 1024 * 1024;

export type PersonalNodeActivity = { at: number; text: string; ok: boolean };

export type PersonalNodeState = {
  enabled: boolean;
  phase: NodeStatus["phase"];
  message: string;
  workspace: string;
  usingDefaultWorkspace: boolean;
  deviceName: string;
  recent: PersonalNodeActivity[];
};

export type PersonalNodeDeps = {
  origin: string;
  siteHost: string;
  getToken: () => Promise<string | null>;
  onUnauthorized: () => Promise<void>;
  onChange: (state: PersonalNodeState) => void;
  parentWindow: () => BrowserWindow | undefined;
};

export type PersonalNodeService = {
  start: () => Promise<void>;
  getState: () => Promise<PersonalNodeState>;
  setEnabled: (enabled: boolean) => Promise<PersonalNodeState>;
  chooseWorkspace: () => Promise<PersonalNodeState>;
  resetWorkspace: () => Promise<PersonalNodeState>;
  openWorkspace: () => Promise<void>;
  openBrowser: (url?: unknown) => Promise<{ ok: boolean; message: string }>;
  clearBrowserData: () => Promise<void>;
  reconnect: () => void;
  /** 桌面端登录、退出登录之后调用：换了人或没了令牌，旧连接不能留着。 */
  authChanged: () => void;
  /** 主进程的导航守卫问：这个 webContents 是不是节点浏览器的，这次跳转放不放。 */
  judgeNavigation: (contentsId: number, url: string) => "allow" | "deny" | undefined;
  /** 节点浏览器里的网页想开新窗口：不开，改成在原窗口里跳。 */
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

const WELCOME_PAGE = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><meta charset="utf-8"><title>拾间节点浏览器</title>
<body style="margin:0;display:grid;place-items:center;height:100vh;font:14px/1.7 system-ui,'Microsoft YaHei',sans-serif;color:#334155;background:#f8fafc">
<div style="max-width:440px;padding:24px"><h1 style="font-size:18px;margin:0 0 8px;color:#0f172a">拾间节点浏览器</h1>
<p style="margin:0 0 8px">拾间AI 做任务时在这个窗口里打开网页、读内容。它只看不动：不点按钮、不填表、不下载。</p>
<p style="margin:0">想让任务读到登录后才有的内容，回到「拾间节点」页填上网址打开，在这里自己登录一次就行。这里的登录状态和主站、网课互不相通。</p></div></body>`)}`;

const ACTION_TEXT: Record<string, string> = {
  "browser.open": "打开网页",
  "browser.read": "接着读网页",
  "browser.links": "看页面上的链接",
  "files.write": "保存文件",
  "files.read": "读取文件",
  "files.list": "查看工作文件夹"
};

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const withTimeout = <T>(task: Promise<T>, ms: number, fallback: T): Promise<T> =>
  Promise.race([task, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);

export const createPersonalNode = (deps: PersonalNodeDeps): PersonalNodeService => {
  let browser: BrowserWindow | undefined;
  let browserContentsId = -1;
  let sessionReady = false;
  let quitting = false;
  let snapshot: { url: string; title: string; text: string } | undefined;
  let blockedDuringLoad = false;
  let queue: Promise<unknown> = Promise.resolve();
  const recent: PersonalNodeActivity[] = [];
  let status: NodeStatus = { phase: "off", message: "", since: Date.now() };

  const defaultWorkspace = (): string => path.join(app.getPath("documents"), "拾间AI");
  const workspaceOf = (stored: string): string => (stored ? stored : defaultWorkspace());

  const buildState = async (): Promise<PersonalNodeState> => {
    const { personalNode } = await readPreferences();
    return {
      enabled: personalNode.enabled,
      phase: personalNode.enabled ? status.phase : "off",
      message: personalNode.enabled ? status.message : "",
      workspace: workspaceOf(personalNode.workspace),
      usingDefaultWorkspace: !personalNode.workspace,
      deviceName: os.hostname().slice(0, 60),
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
    target.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !isNodeRequestAllowed(details.url) }));
    target.on("will-download", (event) => event.preventDefault());
    return target;
  };

  const ensureBrowser = (): BrowserWindow => {
    if (browser && !browser.isDestroyed()) return browser;
    const target = prepareSession();
    const created = new BrowserWindow({
      width: 1120,
      height: 780,
      show: false,
      title: "拾间节点浏览器",
      backgroundColor: "#f8fafc",
      autoHideMenuBar: true,
      webPreferences: {
        session: target,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        webviewTag: false
      }
    });
    browser = created;
    browserContentsId = created.webContents.id;
    created.webContents.setAudioMuted(true);
    created.removeMenu();
    // 关窗只是收起来：任务随时可能要用，登录状态也在里面
    created.on("close", (event) => {
      if (quitting) return;
      event.preventDefault();
      created.hide();
    });
    created.on("closed", () => {
      if (browser === created) {
        browser = undefined;
        browserContentsId = -1;
        snapshot = undefined;
      }
    });
    created.on("page-title-updated", (event) => event.preventDefault());
    return created;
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
    const contents = ensureBrowser().webContents;
    snapshot = undefined;
    await loadPage(contents, checked.url, signal);
    const page = await capture(contents);
    return { url: page.url, title: page.title, ...slicePage(page.text, 0, input.maxChars) };
  };

  const currentContents = (): Electron.WebContents => {
    if (!browser || browser.isDestroyed() || !/^https?:/iu.test(browser.webContents.getURL())) {
      throw new NodeActionError("NO_PAGE", "节点浏览器里还没有打开网页，先打开一个");
    }
    return browser.webContents;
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

  /* ---------------------------------------------------------------- 文件 */

  const workspace = async (): Promise<string> => workspaceOf((await readPreferences()).personalNode.workspace);

  const filePathOf = async (name: unknown): Promise<{ dir: string; name: string; full: string }> => {
    const safe = safeNodeFileName(name);
    if (!safe) {
      throw new NodeActionError("BAD_FILE_NAME", `文件名不行：不能带路径，扩展名只能是 ${NODE_FILE_EXTENSIONS.join("、")}`);
    }
    const dir = await workspace();
    return { dir, name: safe, full: path.join(dir, safe) };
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

  const filesRead = async (input: { name?: unknown; maxChars?: unknown }): Promise<unknown> => {
    const target = await filePathOf(input.name);
    let info;
    try {
      info = await lstat(target.full);
    } catch {
      throw new NodeActionError("FILE_NOT_FOUND", "工作文件夹里没有这个文件");
    }
    // 不跟着快捷方式、符号链接走到文件夹外面去
    if (!info.isFile()) throw new NodeActionError("FILE_NOT_FOUND", "工作文件夹里没有这个文件");
    if (info.size > MAX_READ_BYTES) throw new NodeActionError("FILE_TOO_LARGE", "这个文件太大，读不了");
    const content = await readFile(target.full, "utf8");
    const limit = clampInt(input.maxChars, 20_000, 200, 100_000);
    return { name: target.name, content: content.slice(0, limit), truncated: content.length > limit };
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
      if (!safeNodeFileName(entry)) continue;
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

  /* ---------------------------------------------------------------- 调度 */

  const describe = (action: string, input: Record<string, unknown>): string => {
    const base = ACTION_TEXT[action] ?? action;
    if (action === "browser.open") {
      try { return `${base} ${new URL(String(input.url)).hostname}`; } catch { return base; }
    }
    if (action === "files.write" || action === "files.read") return `${base} ${String(input.name ?? "").slice(0, 40)}`;
    return base;
  };

  const run = async (action: string, input: Record<string, unknown>, signal: AbortSignal): Promise<unknown> => {
    if (signal.aborted) throw new NodeActionError("NODE_CANCELLED", "已取消");
    switch (action) {
      case "browser.open": return browserOpen(input, signal);
      case "browser.read": return browserRead(input);
      case "browser.links": return browserLinks(input);
      case "files.write": return filesWrite(input);
      case "files.read": return filesRead(input);
      case "files.list": return filesList();
      default: throw new NodeActionError("NODE_UNSUPPORTED", "这个版本的桌面端还不会这个操作，请更新");
    }
  };

  // 浏览器只有一个，指令一条一条来
  const execute = (action: string, rawInput: unknown, signal: AbortSignal): Promise<unknown> => {
    const input = (rawInput && typeof rawInput === "object" ? rawInput : {}) as Record<string, unknown>;
    const task = queue.then(async () => {
      try {
        const output = await run(action, input, signal);
        note(describe(action, input), true);
        return output;
      } catch (error) {
        note(describe(action, input), false);
        throw error;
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
      features: FEATURES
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
    if (personalNode.enabled) {
      await ensureNodeId();
      client.start();
    } else {
      client.stop();
      if (browser && !browser.isDestroyed()) browser.hide();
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
      const typed = typeof url === "string" ? url.trim() : "";
      let target = "";
      if (typed) {
        const checked = checkNodeUrl(/^[a-z][a-z\d+.-]*:\/\//iu.test(typed) ? typed : `https://${typed}`, [deps.siteHost]);
        if (!checked.ok) return { ok: false, message: checked.message };
        target = checked.url;
      }
      const window = ensureBrowser();
      if (target) {
        snapshot = undefined;
        window.webContents.loadURL(target).catch(() => undefined);
      } else if (!window.webContents.getURL()) {
        window.webContents.loadURL(WELCOME_PAGE).catch(() => undefined);
      }
      window.show();
      window.focus();
      return { ok: true, message: "" };
    },
    clearBrowserData: async () => {
      const target = prepareSession();
      await target.clearStorageData();
      await target.clearCache();
      snapshot = undefined;
      if (browser && !browser.isDestroyed()) browser.webContents.loadURL(WELCOME_PAGE).catch(() => undefined);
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
      if (contentsId !== browserContentsId) return undefined;
      if (allowed(url)) return "allow";
      blockedDuringLoad = true;
      return "deny";
    },
    handleWindowOpen: (contentsId, url) => {
      if (contentsId !== browserContentsId) return false;
      if (allowed(url) && browser && !browser.isDestroyed()) {
        snapshot = undefined;
        browser.webContents.loadURL(url).catch(() => undefined);
      }
      return true;
    },
    shutdown: () => {
      quitting = true;
      client.stop();
      if (browser && !browser.isDestroyed()) browser.destroy();
    }
  };
};
