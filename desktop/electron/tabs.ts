import { BrowserWindow, Menu, WebContentsView } from "electron";
import path from "node:path";
import { branding, type LearningPlatformId } from "./config";

// 单窗口标签页。整个应用只有一个窗口，学习通不再另开窗口。
//
// 有一条硬约束决定了整体设计：WebContentsView 永远盖在窗口自身页面内容之上，
// 外壳页面画的浮层会被内容视图压住。所以"工具"不做浮层，而是做成一个常驻标签 ——
// 切到它时把所有内容视图藏起来，露出外壳自己的页面。顺带它也就不像个外挂插件了。

export const CHROME_HEIGHT = 40;
/** AI 浏览器标签在标签栏下面多一条地址栏，由外壳页面画，内容视图让出这一段。 */
export const BROWSER_BAR_HEIGHT = 44;

// 学习通标签里的地址判断。允许 http 是因为超星登录链路中间有一跳是明文的；
// 这只影响要不要留在标签里显示，注入与特权桥另有更严的判断。
const isWebUrl = (value: string): boolean => {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
};

// site：主站；assistant：拾间AI（同一个站点，单独一个标签，页面按“应用模式”渲染）；
// tools：外壳自己的工具页；resources：红色资源的常驻入口，没有自己的视图，点了在主站标签里打开；agent：拾间AI 做任务时用的浏览器，登录状态独立，没有任何桥。
export type TabKind = "site" | "assistant" | "tools" | "resources" | "learning" | "workbench" | "agent";

export type TabState = {
  id: string;
  kind: TabKind;
  title: string;
  url: string;
  loading: boolean;
  closable: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  muted: boolean;
  platformId?: LearningPlatformId;
  /** 只有 AI 浏览器标签有：还没打开网页 / 任务正在操作 / 正在做哪一步 / 上一次没打开的原因。 */
  blank?: boolean;
  busy?: boolean;
  activity?: string;
  error?: string;
};

type Tab = {
  id: string;
  kind: TabKind;
  title: string;
  url: string;
  loading: boolean;
  closable: boolean;
  view?: WebContentsView;
  platformId?: LearningPlatformId;
  /** 拾间AI 标签第一次切过去才建视图、才加载，不占启动时间和内存。 */
  loader?: (contents: Electron.WebContents) => Promise<void>;
  blank?: boolean;
  busy?: boolean;
  activity?: string;
  error?: string;
  blankTimer?: NodeJS.Timeout;
};

export type TabHooks = {
  /** 透传给内容视图的应用版本，主站靠它识别桌面端 */
  appVersion: string;
  /** 决定一个地址该不该留在应用里；返回 false 表示交给系统浏览器 */
  isNavigable: (url: string) => boolean;
  /** 记录 webContents 属于哪种标签，供导航策略区分对待 */
  registerKind: (webContentsId: number, kind: TabKind, platformId?: LearningPlatformId) => void;
  /** 交给系统浏览器 */
  openExternally: (url: string) => void;
  /** 页面加载完成，用于注入用户脚本 */
  onDidFinishLoad: (contents: Electron.WebContents) => void;
  /** 主框架地址变化（含 SPA 路由），用于识别主站刚完成登录 */
  onNavigation: (contents: Electron.WebContents) => void;
  /** 当前文档内部的 SPA 路由变化；用于让网课助手重新判定课程/作业场景 */
  onInPageNavigation?: (contents: Electron.WebContents) => void;
  /** 页面想开新窗口。返回 true 表示已经处理（比如拾间AI 标签里点了站内链接，改到主站标签打开）。 */
  onWindowOpen?: (kind: TabKind, url: string) => boolean;
  /** 给弹窗做中转的隐藏窗口，导航策略不要再替它另开标签。 */
  registerPopupBridge?: (webContentsId: number) => void;
  /** 标签状态变化，推给外壳渲染 */
  onChange: (tabs: TabState[], activeId: string) => void;
};

const PRELOAD = {
  site: "site-preload.js",
  assistant: "site-preload.js",
  learning: "learning-preload.js",
  workbench: "zhihuishu-preload.js"
} as const;

const AGENT_TITLE = "AI 浏览器";
const ASSISTANT_TITLE = "拾间AI";

/** 两个地址是不是同一个页面（只比路径和查询，锚点不算）。 */
const sameDocument = (current: string, target: string): boolean => {
  try {
    const a = new URL(current);
    const b = new URL(target);
    return a.origin === b.origin && a.pathname === b.pathname && a.search === b.search;
  } catch {
    return false;
  }
};

export class TabManager {
  private tabs: Tab[] = [];
  private activeId = "";
  private counter = 0;

  constructor(private window: BrowserWindow, private hooks: TabHooks) {
    this.window.on("resize", () => this.layout());
  }

  /* --------------------------------------------------------------- 查询 */

  getState(): { tabs: TabState[]; activeId: string } {
    return {
      tabs: this.tabs.map((tab) => ({
        id: tab.id,
        kind: tab.kind,
        title: tab.title,
        url: tab.url,
        loading: tab.loading,
        closable: tab.closable,
        canGoBack: tab.view ? this.canGoBack(tab) : false,
        canGoForward: tab.view ? this.canGoForward(tab) : false,
        muted: tab.view?.webContents.isAudioMuted() ?? false,
        ...(tab.platformId ? { platformId: tab.platformId } : {}),
        ...(tab.kind === "agent"
          ? { blank: tab.blank !== false, busy: tab.busy === true, activity: tab.activity ?? "", error: tab.error ?? "" }
          : {})
      })),
      activeId: this.activeId
    };
  }

  private emit(): void {
    const { tabs, activeId } = this.getState();
    this.hooks.onChange(tabs, activeId);
  }

  private find(id: string): Tab | undefined {
    return this.tabs.find((tab) => tab.id === id);
  }

  activeContents(): Electron.WebContents | undefined {
    return this.find(this.activeId)?.view?.webContents;
  }

  contentsOfKind(kind: TabKind): Electron.WebContents[] {
    return this.tabs.filter((tab) => tab.kind === kind && tab.view).map((tab) => tab.view!.webContents);
  }

  hasKind(kind: TabKind): boolean {
    return this.tabs.some((tab) => tab.kind === kind);
  }

  /* --------------------------------------------------------------- 布局 */

  private contentBounds(): Electron.Rectangle {
    const [width, height] = this.window.getContentSize();
    return { x: 0, y: CHROME_HEIGHT, width, height: Math.max(0, height - CHROME_HEIGHT) };
  }

  /** AI 浏览器的历史里夹着“打开新网页前先回到的空白页”，只有往回还有真网页才算能后退。 */
  private canGoBack(tab: Tab): boolean {
    const history = tab.view!.webContents.navigationHistory;
    if (tab.kind !== "agent") return history.canGoBack();
    return this.agentHistoryTarget(history, -1) >= 0;
  }

  private canGoForward(tab: Tab): boolean {
    const history = tab.view!.webContents.navigationHistory;
    if (tab.kind !== "agent") return history.canGoForward();
    return this.agentHistoryTarget(history, 1) >= 0;
  }

  private agentHistoryTarget(history: Electron.NavigationHistory, step: 1 | -1): number {
    for (let index = history.getActiveIndex() + step; index >= 0 && index < history.length(); index += step) {
      if (/^https?:/iu.test(history.getEntryAtIndex(index)?.url ?? "")) return index;
    }
    return -1;
  }

  private agentBounds(): Electron.Rectangle {
    const [width, height] = this.window.getContentSize();
    // 大小只跟着窗口走。任务操作时的提示画在地址栏上，不去动页面的尺寸：
    // 页面一缩一放会重新排版，任务刚量好的元素位置就不准了。
    const top = CHROME_HEIGHT + BROWSER_BAR_HEIGHT;
    return { x: 0, y: top, width, height: Math.max(0, height - top) };
  }

  private layout(): void {
    const bounds = this.contentBounds();
    for (const tab of this.tabs) {
      if (!tab.view) continue;
      if (tab.kind === "agent") {
        // 不在前台（或者还没打开网页、要露出外壳画的起始页）时，大小不变，整个挪到窗口右下角外面，
        // 只留一个像素在窗口里。任务要按元素在页面上的位置去点，所以页面得一直是真实大小、
        // 一直算“看得见”：隐藏的、或者完全挪出窗口的视图，页面会变成零尺寸，懒加载和动画也会停。
        const bounds = this.agentBounds();
        const shown = tab.id === this.activeId && tab.blank === false;
        const [windowWidth, windowHeight] = this.window.getContentSize();
        tab.view.setBounds(shown ? bounds : { ...bounds, x: windowWidth - 1, y: windowHeight - 1 });
        continue;
      }
      const visible = tab.id === this.activeId;
      tab.view.setBounds(visible ? bounds : { x: 0, y: bounds.y, width: 0, height: 0 });
      // setVisible 在部分版本上没有，用零尺寸兜底
      tab.view.setVisible?.(visible);
    }
  }

  /* --------------------------------------------------------------- 创建 */

  private createView(kind: "site" | "assistant" | "learning" | "workbench"): WebContentsView {
    const view = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, PRELOAD[kind]),
        ...(kind === "workbench" ? { partition: "persist:cpu-zhihuishu-workbench" } : {}),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
        // 学习通里的视频、音频和答题队列需要在窗口最小化、切到其他桌面后继续运行。
        // 只为学习标签关闭 Chromium 后台节流，主站和工具页仍保持默认节能行为。
        backgroundThrottling: kind !== "learning" && kind !== "workbench",
        additionalArguments: [
          `--cpu-desktop-version=${this.hooks.appVersion}`,
          // 主站页面靠它知道自己在哪个标签里：拾间AI 标签里不画站点顶栏
          ...(kind === "site" || kind === "assistant" ? [`--cpu-desktop-surface=${kind}`] : [])
        ]
      }
    });
    this.window.contentView.addChildView(view);
    return view;
  }

  /** AI 浏览器的视图：独立的登录状态，没有预加载脚本，页面拿不到客户端的任何东西。 */
  private createAgentView(target: Electron.Session): WebContentsView {
    const view = new WebContentsView({
      webPreferences: {
        session: target,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
        // 标签不在前台时页面里的定时器不能被压到一秒一跳，不然任务点完按钮页面迟迟不动
        backgroundThrottling: false
      }
    });
    view.setBackgroundColor("#ffffff");
    this.window.contentView.addChildView(view);
    return view;
  }

  private wireAgent(tab: Tab): void {
    const contents = tab.view!.webContents;
    this.hooks.registerKind(contents.id, tab.kind);
    const isPage = (url: string): boolean => /^https?:/iu.test(url);
    const settleBlank = (): void => {
      if (tab.blankTimer) clearTimeout(tab.blankTimer);
      tab.blankTimer = undefined;
      const url = contents.isDestroyed() ? "" : contents.getURL();
      if (isPage(url)) {
        if (tab.blank !== false) { tab.blank = false; this.layout(); }
        return;
      }
      // 任务每次打开新网页前都会先回一下空白页，那一下不算“没有网页”；停住了才算
      tab.blankTimer = setTimeout(() => {
        tab.blankTimer = undefined;
        if (contents.isDestroyed() || contents.isLoadingMainFrame() || isPage(contents.getURL())) return;
        tab.blank = true;
        tab.title = AGENT_TITLE;
        tab.url = "";
        this.layout();
        this.emit();
      }, 900);
    };
    contents.on("page-title-updated", (_event, title) => {
      if (!isPage(contents.getURL())) return;
      tab.title = title.trim().slice(0, 40) || tab.title;
      this.emit();
    });
    contents.on("did-start-loading", () => { tab.loading = true; this.emit(); });
    contents.on("did-stop-loading", () => { tab.loading = false; settleBlank(); this.emit(); });
    contents.on("did-start-navigation", (_event, url, isInPlace, isMainFrame) => {
      if (isMainFrame && !isInPlace && isPage(url) && tab.error) { tab.error = ""; this.emit(); }
    });
    const onNavigate = (url: string): void => {
      if (isPage(url)) tab.url = url;
      settleBlank();
      this.emit();
    };
    contents.on("did-navigate", (_event, url) => onNavigate(url));
    contents.on("did-navigate-in-page", (_event, url, isMainFrame) => { if (isMainFrame) onNavigate(url); });
    contents.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
      // -3 是被新的跳转或停止按钮打断，不算打不开
      if (!isMainFrame || code === -3) return;
      tab.error = String(description || code).slice(0, 80);
      this.emit();
    });
    contents.once("destroyed", () => {
      if (tab.blankTimer) clearTimeout(tab.blankTimer);
      this.removeDestroyedTab(tab.id);
    });
    contents.on("context-menu", (_event, params) => {
      const items: Electron.MenuItemConstructorOptions[] = [];
      if (params.selectionText) items.push({ role: "copy", label: "复制" });
      if (params.isEditable) items.push({ role: "cut", label: "剪切" }, { role: "paste", label: "粘贴" });
      if (params.linkURL && isPage(params.linkURL)) {
        items.push({ label: "用系统浏览器打开链接", click: () => this.hooks.openExternally(params.linkURL) });
      }
      if (items.length > 0) Menu.buildFromTemplate(items).popup({ window: this.window });
    });
    // 新窗口怎么办由节点自己定（改在本标签里打开），这里不另设处理器
  }

  private wire(tab: Tab): void {
    const contents = tab.view!.webContents;
    this.hooks.registerKind(contents.id, tab.kind, tab.platformId);

    contents.on("page-title-updated", (_event, title) => {
      // 拾间AI 标签的名字固定，不跟着页面标题变
      if (tab.kind === "assistant") return;
      // 学习通的标题很长，截短好放进标签
      tab.title = title.trim().slice(0, 40) || tab.title;
      this.emit();
    });
    contents.on("did-start-loading", () => { tab.loading = true; this.emit(); });
    contents.on("did-stop-loading", () => { tab.loading = false; this.emit(); });
    contents.on("did-navigate", (_event, url) => {
      tab.url = url;
      this.hooks.onNavigation(contents);
      this.emit();
    });
    contents.on("did-navigate-in-page", (_event, url, isMainFrame) => {
      if (isMainFrame) {
        tab.url = url;
        this.hooks.onNavigation(contents);
        this.hooks.onInPageNavigation?.(contents);
        this.emit();
      }
    });
    contents.on("did-finish-load", () => this.hooks.onDidFinishLoad(contents));
    contents.once("destroyed", () => {
      // 拾间AI 标签是常驻的：页面没了（崩溃、加载失败后被收回）只退回“还没加载”，标签留着
      if (tab.kind === "assistant") {
        if (tab.view?.webContents === contents) this.dropAssistantView(tab);
        return;
      }
      this.removeDestroyedTab(tab.id);
    });

    // 答题要复制粘贴，标签里也得有右键菜单
    contents.on("context-menu", (_event, params) => {
      const items: Electron.MenuItemConstructorOptions[] = [];
      if (params.selectionText) items.push({ role: "copy", label: "复制" });
      if (params.isEditable) items.push({ role: "cut", label: "剪切" }, { role: "paste", label: "粘贴" });
      if (items.length > 0) Menu.buildFromTemplate(items).popup({ window: this.window });
    });

    // 一律开新标签而不是新窗口，也不丢给系统浏览器 —— 学习通的文档预览、
    // 主站里的外部链接都留在应用里。"不是通用浏览器"的边界靠没有地址栏来守。
    if (tab.kind === "workbench") {
      contents.on("will-navigate", event => event.preventDefault());
      contents.setWindowOpenHandler(({ url }) => {
        // 验证提示里的固定官网链接交给系统浏览器，工作台仍留在隔离的本地页面。
        // 不放行任意域名、路径或协议，也不创建带工作台 preload 的新窗口。
        if (url === "https://www.zhihuishu.com/") this.hooks.openExternally(url);
        return { action: "deny" };
      });
      return;
    }
    contents.setWindowOpenHandler(({ url }) => {
      if (this.hooks.onWindowOpen?.(tab.kind, url)) return { action: "deny" };
      // 智慧树会先 window.open("about:blank")，拿到子窗口后再写入真正的课程地址。
      // 过去先 deny 再异步新建标签，页面拿不到 WindowProxy，随后会执行自己的首页兜底，
      // 表现就是“点几下课程后突然退回智慧树首页”。直接把应用内标签的 webContents
      // 作为新窗口返回，既保留单窗口体验，也让平台原本的弹窗导航完整执行。
      if (url === "about:blank" || isWebUrl(url)) {
        return {
          action: "allow",
          createWindow: (options) => this.createLearningPopupBridge(options, tab.platformId),
        };
      }
      return { action: "deny" };
    });
  }

  private createLearningPopupBridge(
    options: Electron.BrowserWindowConstructorOptions,
    platformId?: LearningPlatformId,
  ): Electron.WebContents {
    // setWindowOpenHandler 的 createWindow 只能返回“由当前 options 创建”的
    // BrowserWindow.webContents，不能返回 BrowserView/WebContentsView 的内容，否则
    // Electron 会在主进程抛 Invalid webContents。这里建立一个永不显示的中转窗口，
    // 让站点拿到真实 WindowProxy；待 about:blank 被写入课程地址后，再把地址融合进
    // 客户端标签并销毁中转窗口。用户全程不会看到第二个原生窗口。
    const popup = new BrowserWindow({
      ...options,
      show: false,
      focusable: false,
      skipTaskbar: true,
      parent: this.window,
    });
    popup.webContents.setAudioMuted(true);
    // 这个窗口里的跳转（含重定向）只用来拿到最终要去的地址；不登记的话，
    // 全局导航策略会把重定向后的地址再开成一个标签，同一个链接就出来两个。
    this.hooks.registerPopupBridge?.(popup.webContents.id);

    let forwarded = false;
    let cleanupTimer: NodeJS.Timeout | undefined;
    const cleanup = (): void => {
      if (cleanupTimer) clearTimeout(cleanupTimer);
      cleanupTimer = undefined;
      if (!popup.isDestroyed()) popup.destroy();
    };
    const forward = (candidate: string): void => {
      if (forwarded || !isWebUrl(candidate)) return;
      forwarded = true;
      void this.openLearningTab(candidate, { trusted: true, platformId })
        .finally(() => {
          cleanupTimer = setTimeout(cleanup, 800);
        });
    };

    popup.webContents.on("did-start-navigation", (_event, url, _isInPlace, isMainFrame) => {
      if (isMainFrame) forward(url);
    });
    popup.webContents.on("did-navigate-in-page", (_event, url, isMainFrame) => {
      if (isMainFrame) forward(url);
    });
    popup.webContents.on("did-fail-load", (_event, _code, _description, url, isMainFrame) => {
      if (isMainFrame) forward(url);
    });
    cleanupTimer = setTimeout(cleanup, 20_000);
    return popup.webContents;
  }

  private removeDestroyedTab(id: string): void {
    const index = this.tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    const wasActive = this.activeId === id;
    this.tabs.splice(index, 1);
    if (wasActive) {
      const next = this.tabs[Math.min(index, this.tabs.length - 1)];
      this.activeId = next?.id ?? "";
    }
    this.layout();
    this.emit();
  }

  /** 常驻的主站标签。loader 由调用方提供，好让它自己决定失败时回落到启动台 */
  async openSiteTab(load: (contents: Electron.WebContents) => Promise<void>): Promise<void> {
    const existing = this.tabs.find((tab) => tab.kind === "site");
    if (existing) {
      this.activate(existing.id);
      return;
    }
    this.counter += 1;
    const tab: Tab = {
      id: `site-${this.counter}`,
      kind: "site",
      title: branding.windowTitle,
      url: "",
      loading: true,
      closable: false,
      view: this.createView("site")
    };
    this.tabs.unshift(tab);
    this.wire(tab);
    this.activeId = tab.id;
    this.layout();
    this.emit();
    await load(tab.view!.webContents);
    tab.loading = false;
    this.emit();
  }

  /**
   * 常驻的拾间AI 标签，排在主站后面。先只占个位置，第一次切过去才建视图并加载。
   */
  openAssistantTab(loader: (contents: Electron.WebContents) => Promise<void>): void {
    if (this.tabs.some((tab) => tab.kind === "assistant")) return;
    this.counter += 1;
    const tab: Tab = {
      id: `assistant-${this.counter}`,
      kind: "assistant",
      title: ASSISTANT_TITLE,
      url: "",
      loading: false,
      closable: false,
      loader
    };
    const siteIndex = this.tabs.findIndex((item) => item.kind === "site");
    this.tabs.splice(siteIndex + 1, 0, tab);
    this.emit();
  }

  private materializeAssistant(tab: Tab, target?: string): void {
    if (tab.view || tab.kind !== "assistant") return;
    tab.view = this.createView("assistant");
    tab.loading = true;
    this.wire(tab);
    const contents = tab.view.webContents;
    const load = target
      ? contents.loadURL(target).catch((error) => { console.error(`拾间AI 标签加载失败：${target}`, error); })
      : tab.loader?.(contents) ?? Promise.resolve();
    void load.finally(() => { tab.loading = false; this.emit(); });
  }

  private dropAssistantView(tab: Tab): void {
    const view = tab.view;
    if (!view) return;
    tab.view = undefined;
    tab.loading = false;
    tab.title = ASSISTANT_TITLE;
    tab.url = "";
    try {
      if (!this.window.isDestroyed()) this.window.contentView.removeChildView(view);
      if (!view.webContents.isDestroyed()) view.webContents.close();
    } catch {
      // 窗口正在销毁
    }
    this.emit();
  }

  /** 拾间AI 没加载出来：收回视图，下次切过去重新加载；人先回到主站标签（那里有离线提示）。 */
  resetAssistant(): void {
    const tab = this.tabs.find((item) => item.kind === "assistant");
    if (!tab) return;
    this.dropAssistantView(tab);
    if (this.activeId === tab.id) {
      const site = this.tabs.find((item) => item.kind === "site");
      if (site) this.activate(site.id);
    }
  }

  /** 切到拾间AI 标签。给了地址而且和现在停的不是同一页，就过去。 */
  showAssistant(target?: string): boolean {
    const tab = this.tabs.find((item) => item.kind === "assistant");
    if (!tab) return false;
    if (!tab.view) this.materializeAssistant(tab, target);
    else if (target && !sameDocument(tab.view.webContents.getURL(), target)) {
      void tab.view.webContents.loadURL(target).catch(() => undefined);
    }
    this.activate(tab.id);
    return true;
  }

  /* --------------------------------------------------------- AI 浏览器 */

  private agentTab(): Tab | undefined {
    return this.tabs.find((tab) => tab.kind === "agent" && tab.view);
  }

  agentContents(): Electron.WebContents | undefined {
    const contents = this.agentTab()?.view?.webContents;
    return contents && !contents.isDestroyed() ? contents : undefined;
  }

  /** 取 AI 浏览器的页面，没有就开一个标签。不切过去：任务在后台用它，不该打断用户正在看的页面。 */
  ensureAgentTab(target: Electron.Session): Electron.WebContents {
    const existing = this.agentContents();
    if (existing) return existing;
    this.counter += 1;
    const tab: Tab = {
      id: `agent-${this.counter}`,
      kind: "agent",
      title: AGENT_TITLE,
      url: "",
      loading: false,
      closable: true,
      blank: true,
      view: this.createAgentView(target)
    };
    // 排在常驻的几个标签后面、网课标签前面
    const pinned = this.tabs.reduce((last, item, index) => (item.closable ? last : index), -1);
    this.tabs.splice(pinned + 1, 0, tab);
    this.wireAgent(tab);
    tab.view!.webContents.setAudioMuted(true);
    this.layout();
    this.emit();
    return tab.view!.webContents;
  }

  revealAgentTab(): void {
    const tab = this.agentTab();
    if (tab) this.activate(tab.id);
  }

  setAgentActivity(busy: boolean, activity: string): void {
    const tab = this.agentTab();
    if (!tab || (tab.busy === busy && (tab.activity ?? "") === activity)) return;
    tab.busy = busy;
    tab.activity = activity;
    this.emit();
  }

  /** 常驻的工具标签。它没有内容视图，靠隐藏其它视图露出外壳页面 */
  openToolsTab(): void {
    const existing = this.tabs.find((tab) => tab.kind === "tools");
    if (existing) {
      this.activate(existing.id);
      return;
    }
    this.counter += 1;
    const tab: Tab = {
      id: `tools-${this.counter}`,
      kind: "tools",
      title: "工具",
      url: "",
      loading: false,
      closable: false
    };
    // 固定排在主站、拾间AI 之后
    const anchor = this.tabs.reduce((last, item, index) => (item.kind === "site" || item.kind === "assistant" ? index : last), -1);
    this.tabs.splice(anchor + 1, 0, tab);
    this.activate(tab.id);
  }

  /**
   * 红色资源的常驻入口，和工具并列。它不建视图：点击走已有的 activate，由主站标签打开固定的栏目地址。
   * 排在工具前面，保证最后一个常驻标签仍是工具——关掉末尾的网课标签时会退到那里。
   */
  addResourcesEntry(url: string): void {
    if (this.tabs.some((tab) => tab.kind === "resources")) return;
    this.counter += 1;
    const tab: Tab = {
      id: `resources-${this.counter}`,
      kind: "resources",
      title: "红色资源",
      url,
      loading: false,
      closable: false
    };
    const toolsIndex = this.tabs.findIndex((item) => item.kind === "tools");
    this.tabs.splice(toolsIndex < 0 ? this.tabs.length : toolsIndex, 0, tab);
    this.emit();
  }

  /** 主站已经在这个栏目里就只切过去，保留正在读的那一篇。 */
  private openResources(url: string): void {
    const site = this.tabs.find((tab) => tab.kind === "site" && tab.view);
    if (!site?.view) return;
    try {
      const current = new URL(site.view.webContents.getURL());
      const target = new URL(url);
      if (current.origin === target.origin && (current.pathname === target.pathname || current.pathname.startsWith(`${target.pathname}/`))) {
        this.activate(site.id);
        return;
      }
    } catch {
      // 主站还没有加载出地址，直接打开栏目
    }
    void this.navigateSite(url);
  }

  /**
   * trusted 表示这个地址来自已经在学习通标签里的页面（它自己的跳转或弹窗）。
   * 这类地址不再要求命中站点白名单 —— 超星登录与文档预览会跳到白名单外的域名，
   * 把它们踢去外部浏览器会直接把会话断在半路。
   * 脚本注入与特权桥不受影响，那两件事始终只看 injectableHosts。
   */
  async openLearningTab(url: string, options: { trusted?: boolean; platformId?: LearningPlatformId } = {}): Promise<void> {
    const allowed = options.trusted ? isWebUrl(url) : this.hooks.isNavigable(url);
    if (!allowed) {
      this.hooks.openExternally(url);
      return;
    }
    this.counter += 1;
    const tab: Tab = {
      id: `learning-${this.counter}`,
      kind: "learning",
      title: branding.learningTitle,
      url,
      loading: true,
      closable: true,
      platformId: options.platformId,
      view: this.createView("learning")
    };
    this.tabs.push(tab);
    this.wire(tab);
    // 网课标签默认静音。脚本即使因平台改版暂时没启动，也不会突然外放；
    // 用户仍可在标签上独立恢复声音，不影响主站或其他网课标签。
    tab.view!.webContents.setAudioMuted(true);
    this.activate(tab.id);
    try {
      await tab.view!.webContents.loadURL(url);
    } catch (error) {
      console.error(`标签加载失败：${url}`, error);
    }
  }

  async openZhihuishuTab(file: string): Promise<void> {
    const existing = this.tabs.find(tab => tab.kind === "workbench");
    if (existing) { this.activate(existing.id); return; }
    const tab: Tab = { id: `workbench-${++this.counter}`, kind: "workbench", title: "智慧树工作台", url: "", loading: true, closable: true, view: this.createView("workbench") };
    this.tabs.push(tab);
    this.wire(tab);
    this.activate(tab.id);
    await tab.view!.webContents.loadFile(file);
    // loadFile can succeed even when a component's JS fails to mount the UI.
    const healthy = await tab.view!.webContents.executeJavaScript("Boolean(document.querySelector('#app h1') && window.cpuZhihuishu?.request)");
    if (!healthy) throw new Error("智慧树组件页面未能加载");
  }

  /* --------------------------------------------------------------- 操作 */

  activate(id: string): void {
    const tab = this.find(id);
    if (!tab) return;
    if (tab.kind === "resources") {
      this.openResources(tab.url);
      return;
    }
    if (tab.kind === "assistant" && !tab.view) this.materializeAssistant(tab);
    this.activeId = id;
    this.layout();
    const contents = this.activeContents();
    // AI 浏览器还没打开网页时视图是藏着的，焦点留给外壳的地址栏
    if (contents && !(tab.kind === "agent" && tab.blank !== false)) contents.focus();
    this.emit();
  }

  close(id: string): void {
    const index = this.tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    const tab = this.tabs[index];
    if (!tab.closable) return;
    if (tab.view) {
      this.window.contentView.removeChildView(tab.view);
      if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
    }
    this.tabs.splice(index, 1);
    if (this.activeId === id) {
      const next = this.tabs[Math.min(index, this.tabs.length - 1)];
      this.activeId = next ? next.id : "";
    }
    this.layout();
    this.emit();
  }

  reload(id: string): void {
    this.find(id)?.view?.webContents.reload();
  }

  goBack(id: string): void {
    const tab = this.find(id);
    const contents = tab?.view?.webContents;
    if (!tab || !contents) return;
    if (tab.kind === "agent") {
      const target = this.agentHistoryTarget(contents.navigationHistory, -1);
      if (target >= 0) contents.navigationHistory.goToIndex(target);
      return;
    }
    if (contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack();
  }

  goForward(id: string): void {
    const tab = this.find(id);
    const contents = tab?.view?.webContents;
    if (!tab || !contents) return;
    if (tab.kind === "agent") {
      const target = this.agentHistoryTarget(contents.navigationHistory, 1);
      if (target >= 0) contents.navigationHistory.goToIndex(target);
      return;
    }
    if (contents.navigationHistory.canGoForward()) contents.navigationHistory.goForward();
  }

  stop(id: string): void {
    this.find(id)?.view?.webContents.stop();
  }

  /** 拾间AI 标签重新读一遍（主站那边登录、退出之后，这边的页面还停在旧状态）。 */
  reloadAssistant(): void {
    const contents = this.tabs.find((tab) => tab.kind === "assistant")?.view?.webContents;
    if (contents && !contents.isDestroyed()) contents.reload();
  }

  setMuted(id: string, muted: boolean): void {
    const contents = this.find(id)?.view?.webContents;
    if (!contents || contents.isDestroyed()) return;
    contents.setAudioMuted(muted);
    this.emit();
  }

  async navigateSite(url: string): Promise<boolean> {
    const tab = this.tabs.find((item) => item.kind === "site" && item.view);
    if (!tab?.view) return false;
    this.activate(tab.id);
    try {
      await tab.view.webContents.loadURL(url);
      return true;
    } catch (error) {
      console.error(`主站导航失败：${url}`, error);
      return false;
    }
  }

  closeAllLearningTabs(): void {
    for (const tab of [...this.tabs]) if (tab.kind === "learning" || tab.kind === "workbench") this.close(tab.id);
  }

  destroy(): void {
    // 这个方法会在主窗口 closed 之后被调用，那时 window 已经销毁，
    // 再碰 contentView 会抛 "Object has been destroyed"。
    const windowAlive = !this.window.isDestroyed();
    for (const tab of this.tabs) {
      if (!tab.view) continue;
      try {
        if (windowAlive) this.window.contentView.removeChildView(tab.view);
        if (!tab.view.webContents.isDestroyed()) tab.view.webContents.close();
      } catch {
        // 窗口连带视图一起销毁的情况，忽略即可
      }
    }
    this.tabs = [];
  }
}
