// 应用外壳：标签栏 + 工具页 + 离线页。
// 站点内容与学习通跑在各自的 WebContentsView 里，永远盖在本页之上，
// 所以工具页不是浮层 —— 切到工具标签时主进程会把视图藏起来，本页才露出来。

const shell = window.cpuShell;

const el = (id) => document.querySelector(`#${id}`);
const tabsBar = el("tabs");
const workspace = el("workspace");
const browser = el("browser");
const offline = el("offline");
const statusLine = el("status-line");

let tabState = { tabs: [], activeId: "" };
let scriptConfig = {};
let pendingReload = false;
let runtimePlatform = "";
let learningCredentialState = [];

// 标签栏要给系统窗口按钮让位，平台必须在第一次绘制前就定下来
if (shell?.platform) document.documentElement.dataset.platform = shell.platform;

const AUTOMATION = [
  ["autoVideo", "自动播放视频与音频", "视频任务点自动播放并等待完成"],
  ["autoJump", "自动切换到下一章", "一章做完后自动往下走；关掉就停在原地等你"],
  ["autoSubmit", "自动提交章节测验", "仅在全部题目都已获得答案时提交"],
  ["autoExam", "考试自动翻下一题", "只作用于考试页面"]
];

// 脚本在标签打开时对配置做快照，这些项改了要重开标签
const RELOAD_KEYS = [
  "autoVideo", "autoJump", "autoSubmit", "autoExam",
  "answerIntervalMin", "answerIntervalMax"
];

const NUMBER_KEYS = [
  "answerIntervalMin", "answerIntervalMax"
];

// 平台标记：一个字加一种板块色，标签页图标、平台入口与账号列表共用
const PLATFORM_MARKS = {
  chaoxing: ["超", "orange"],
  zhihuishu: ["智", "blue"],
  icve: ["职", "violet"],
  zjy: ["云", "amber"],
  icourse: ["慕", "green"],
  yuketang: ["雨", "brand"],
  weban: ["微", "rose"]
};

const SVG_NS = "http://www.w3.org/2000/svg";

const icon = (name, className = "icon") => {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
};

const platformMark = (platformId, fallbackName = "", className = "row-mark") => {
  const [char, hue] = PLATFORM_MARKS[platformId] || [fallbackName.slice(0, 1) || "课", "brand"];
  const mark = document.createElement("span");
  mark.className = className;
  mark.dataset.hue = hue;
  mark.textContent = char;
  return mark;
};

let toastTimer = 0;
const say = (message, error = false) => {
  window.clearTimeout(toastTimer);
  statusLine.textContent = message;
  statusLine.dataset.error = String(error);
  statusLine.hidden = !message;
  if (message) toastTimer = window.setTimeout(() => { statusLine.hidden = true; }, error ? 6000 : 3200);
};

const errorText = (error, fallback) => (error instanceof Error && error.message ? error.message : fallback);
const formatDate = (value) => (typeof value === "number" && Number.isFinite(value)
  ? new Date(value).toLocaleString("zh-CN", { dateStyle: "medium", timeStyle: "short" })
  : "—");
const formatTime = (at) => new Date(at).toLocaleTimeString("zh-CN", { hour12: false });

/* ------------------------------------------------------------- 标签栏 */

const tabIcon = (tab) => {
  const holder = document.createElement("span");
  holder.className = "tab-icon";
  if (tab.loading) {
    const spin = document.createElement("span");
    spin.className = "tab-spin";
    holder.append(spin);
    return holder;
  }
  if (tab.kind === "site") {
    const logo = document.createElement("img");
    logo.src = "./logo.png";
    logo.alt = "";
    holder.append(logo);
    return holder;
  }
  if (tab.kind === "tools") {
    holder.append(icon("tools"));
    return holder;
  }
  if (tab.kind === "resources") {
    holder.append(icon("book"));
    return holder;
  }
  if (tab.kind === "assistant") {
    holder.append(icon("spark"));
    return holder;
  }
  if (tab.kind === "agent") {
    holder.append(icon("globe"));
    return holder;
  }
  const platformId = tab.kind === "workbench" ? "zhihuishu" : tab.platformId;
  return platformMark(platformId, tab.title, "tab-icon");
};

const renderTabs = () => {
  tabsBar.textContent = "";
  tabsBar.setAttribute("role", "tablist");
  for (const tab of tabState.tabs) {
    const active = tab.id === tabState.activeId;
    const item = document.createElement("div");
    item.className = "tab";
    item.tabIndex = 0;
    item.setAttribute("role", "tab");
    item.setAttribute("aria-selected", String(active));
    item.dataset.active = String(active);
    item.dataset.kind = tab.kind;
    if (tab.kind === "agent") item.dataset.busy = String(Boolean(tab.busy));
    item.title = tab.kind === "agent" && tab.busy ? `${tab.title} · 拾间AI 正在操作` : tab.title;

    item.append(tabIcon(tab));
    const title = document.createElement("span");
    title.className = "tab-title";
    title.textContent = tab.title;
    item.append(title);

    const activate = () => void shell.tabs.activate(tab.id);
    item.addEventListener("click", activate);
    item.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate();
      }
    });

    if (tab.kind === "learning") {
      const mute = document.createElement("button");
      mute.type = "button";
      mute.className = "tab-mute";
      mute.dataset.muted = String(Boolean(tab.muted));
      mute.title = tab.muted ? "恢复此标签声音" : "静音此标签";
      mute.setAttribute("aria-label", mute.title);
      mute.append(icon(tab.muted ? "volume-off" : "volume"));
      mute.addEventListener("click", (event) => {
        event.stopPropagation();
        void shell.tabs.setMuted(tab.id, !tab.muted);
      });
      item.append(mute);
    }

    if (tab.closable) {
      const close = document.createElement("button");
      close.type = "button";
      close.className = "tab-close";
      close.title = "关闭标签";
      close.setAttribute("aria-label", "关闭标签");
      close.append(icon("close"));
      close.addEventListener("click", (event) => {
        event.stopPropagation();
        void shell.tabs.close(tab.id);
      });
      item.append(close);
      // 中键关闭，与浏览器习惯一致
      item.addEventListener("auxclick", (event) => {
        if (event.button === 1) void shell.tabs.close(tab.id);
      });
    }
    tabsBar.append(item);
  }

  // 工具标签没有内容视图，激活它就等于显示本页
  const active = tabState.tabs.find((tab) => tab.id === tabState.activeId);
  const onTools = active?.kind === "tools";
  workspace.hidden = !onTools;
  // 离线页只在主站标签且主站没加载成功时显示
  if (!onTools) offline.hidden = !(active?.kind === "site" && offline.dataset.armed === "1");
  else offline.hidden = true;

  const onAgent = active?.kind === "agent";
  browser.hidden = !onAgent;
  if (onAgent) renderBrowser(active);

  const navigable = ["learning", "site", "assistant", "agent"].includes(active?.kind);
  el("chip-reload").disabled = !navigable;
  el("chip-back").disabled = !active?.canGoBack;
};

/* ------------------------------------------------------------ AI 浏览器 */

let browserError = "";

/** 地址栏里给人看的写法：中文不显示成一串百分号。点进去编辑时换回原样。 */
const readableUrl = (url) => {
  if (!url) return "";
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
};

const renderBrowser = (tab) => {
  const input = el("browser-url");
  // 正在打字时不替用户改地址栏
  if (document.activeElement !== input) input.value = readableUrl(tab.url);
  el("browser-address-icon").setAttribute("href", (tab.url || "").startsWith("https://") ? "#i-lock" : "#i-globe");
  el("browser-back").disabled = !tab.canGoBack;
  el("browser-forward").disabled = !tab.canGoForward;
  const reload = el("browser-reload");
  reload.disabled = !tab.loading && !tab.url;
  reload.title = tab.loading ? "停止加载" : "重新加载";
  reload.setAttribute("aria-label", reload.title);
  el("browser-reload-icon").setAttribute("href", tab.loading ? "#i-close" : "#i-reload");
  el("browser-external").disabled = !tab.url;
  el("browser-progress").hidden = !tab.loading;
  browser.dataset.busy = String(Boolean(tab.busy));
  el("browser-activity").hidden = !tab.busy;
  el("browser-activity-text").textContent = tab.activity ? `拾间AI 正在${tab.activity}` : "拾间AI 正在操作";
  el("browser-start").hidden = !tab.blank;
  const error = tab.error || "";
  el("browser-error").hidden = !(tab.blank && error);
  el("browser-error").textContent = error ? `刚才那个网页没打开（${error}）。检查一下网址，或者换个说法再搜。` : "";
  // 页面盖着起始页时看不到那行字，用底部提示说一声；同一个错误只说一次
  if (error && error !== browserError && !tab.blank) say(`这个网页没打开（${error}）`, true);
  browserError = error;
};

const bindBrowser = () => {
  const activeId = () => tabState.activeId;
  const go = async (field) => {
    const text = field.value.trim();
    if (!text) return;
    try {
      const result = await shell.personalNode.openBrowser(text);
      if (result && !result.ok) {
        say(result.message || "这个网址打不开。", true);
        return;
      }
      field.blur();
      if (field.id === "browser-start-url") field.value = "";
    } catch (error) {
      say(errorText(error, "这个网址打不开。"), true);
    }
  };
  el("browser-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void go(el("browser-url"));
  });
  el("browser-start-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void go(el("browser-start-url"));
  });
  el("browser-url").addEventListener("focus", () => {
    const tab = tabState.tabs.find((item) => item.id === activeId());
    el("browser-url").value = tab?.url || "";
    el("browser-url").select();
  });
  el("browser-url").addEventListener("blur", () => {
    const tab = tabState.tabs.find((item) => item.id === activeId());
    // 没改就离开：换回给人看的写法
    if (tab && el("browser-url").value === (tab.url || "")) el("browser-url").value = readableUrl(tab.url);
  });
  el("browser-url").addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const tab = tabState.tabs.find((item) => item.id === activeId());
    el("browser-url").value = tab?.url || "";
    el("browser-url").blur();
  });
  el("browser-back").addEventListener("click", () => void shell.tabs.goBack(activeId()));
  el("browser-forward").addEventListener("click", () => void shell.tabs.goForward(activeId()));
  el("browser-reload").addEventListener("click", () => {
    const tab = tabState.tabs.find((item) => item.id === activeId());
    if (tab?.loading) void shell.tabs.stop(tab.id);
    else void shell.tabs.reload(activeId());
  });
  el("browser-external").addEventListener("click", () => {
    const tab = tabState.tabs.find((item) => item.id === activeId());
    if (tab?.url) void shell.openExternal(tab.url);
  });
  el("browser-node-settings").addEventListener("click", () => openTools("node"));
};

/* ------------------------------------------------------------ 工具页分区 */

const PANES = ["overview", "assistant", "node", "campus", "account", "general", "about"];
const PANE_KEY = "cpu-desktop:tools-pane";

const readStoredPane = () => {
  try {
    const stored = localStorage.getItem(PANE_KEY);
    return PANES.includes(stored) ? stored : "overview";
  } catch {
    return "overview";
  }
};

let currentPane = readStoredPane();

const showPane = (name) => {
  if (!PANES.includes(name)) return;
  currentPane = name;
  for (const pane of document.querySelectorAll("[data-pane]")) pane.hidden = pane.dataset.pane !== name;
  for (const link of document.querySelectorAll(".side-item[data-pane-link]")) {
    link.dataset.active = String(link.dataset.paneLink === name);
  }
  el("content").scrollTop = 0;
  try {
    localStorage.setItem(PANE_KEY, name);
  } catch { /* 存不了就算了，下次从概览开始 */ }
};

/* --------------------------------------------------------------- 账号 */

let currentAuthStatus = null;
let authRefreshInFlight = null;

const setAvatar = (id, name) => {
  const avatar = el(id);
  const text = typeof name === "string" ? name.trim() : "";
  avatar.textContent = text ? Array.from(text)[0] : "?";
  avatar.dataset.empty = String(!text);
};

const renderAuthSyncing = () => {
  el("auth-pill").textContent = "同步中";
  el("auth-pill").dataset.state = "";
  el("auth-fields").hidden = true;
  el("auth-howto").hidden = true;
  el("auth-sponsor").hidden = true;
  el("auth-login").hidden = true;
  el("auth-logout").hidden = true;
  el("auth-hint").hidden = false;
  el("auth-hint").textContent = "正在同步「首页 · 药大拾间」的登录状态…";
  el("quota-text").textContent = "同步中";
  el("ov-quota").textContent = "正在同步登录状态…";
};

const renderAuth = (session) => {
  currentAuthStatus = session;
  const loggedIn = Boolean(session?.loggedIn);
  const guestUnlimited = quotaRules?.learningAssistant?.accessMode === "guest-unlimited";
  const user = session?.user || {};
  el("auth-pill").textContent = loggedIn ? "已登录" : guestUnlimited ? "限时开放" : session?.expired ? "已过期" : "未登录";
  el("auth-pill").dataset.state = loggedIn || guestUnlimited ? "ok" : session?.expired ? "warn" : "";
  el("auth-fields").hidden = !loggedIn;
  el("auth-login").hidden = loggedIn || guestUnlimited;
  el("auth-logout").hidden = !loggedIn;
  el("auth-hint").hidden = loggedIn;
  if (!loggedIn) {
    el("auth-howto").hidden = true;
    el("auth-sponsor").hidden = true;
    el("auth-name").textContent = "未登录";
    setAvatar("auth-avatar", "");
    setAvatar("side-avatar", "");
    el("side-name").textContent = "未登录";
    if (guestUnlimited) {
      el("auth-level").textContent = "新生限时开放，无需登录";
      el("side-sub").textContent = "限时免登录开放中";
      el("auth-hint").textContent = "新生限时开放中：安装客户端即可使用学习通助手，AI 刷题暂不限次数，无需药大拾间账号。";
      el("quota-text").textContent = "限时无限";
      el("ov-quota").textContent = "新生限时开放，暂不限次数";
      return;
    }
    el("auth-level").textContent = "在首页登录后自动同步";
    el("side-sub").textContent = "在首页登录后自动同步";
    // 到期本来会自动续（主站还登着就静默换新的），走到这里说明主站也退了
    el("auth-hint").textContent = session?.expired
      ? "登录状态已失效。在「首页 · 药大拾间」里登录一次即可，这里会自动同步。"
      : "在「首页 · 药大拾间」登录后，这里会自动同步，无需再登录一次。";
    el("quota-text").textContent = "未登录";
    el("ov-quota").textContent = "登录后按每日免费额度与 AI 点数使用";
    return;
  }
  const name = user.user || user.nickname || user.name || user.username || user.sub || "已登录用户";
  el("auth-name").textContent = name;
  el("side-name").textContent = name;
  setAvatar("auth-avatar", name);
  setAvatar("side-avatar", name);

  // 数值为 0 是有效信息，不能显示成"—"，所以一律判类型而不是判真值
  const num = (value) => (typeof value === "number" ? value : null);
  const show = (id, value, suffix = "") => {
    el(id).textContent = value === null ? "—" : `${value}${suffix}`;
  };

  const levelText = user.levelName ? `Lv.${user.level ?? "?"} ${user.levelName}` : "";
  el("auth-level").textContent = levelText || "已登录";
  el("side-sub").textContent = levelText || "已登录";

  const reputation = num(user.reputation);
  el("auth-reputation").textContent = reputation === null
    ? "—"
    : num(user.nextLevelNeed) !== null && user.nextLevelName
      ? `${reputation} 分 · 再得 ${user.nextLevelNeed} 分升到「${user.nextLevelName}」`
      : `${reputation} 分`;

  // 日额度与点数是两回事：日额度每天重置，点数不过期，日额度用完才动点数
  const quota = num(user.dailyQuota);
  const dailyRemaining = num(user.dailyRemaining);
  el("auth-usage").textContent = quota === null
    ? "—"
    : dailyRemaining === null
      ? `已用 ${user.usedToday || 0} / ${quota}`
      : `${dailyRemaining} / ${quota}`;

  const points = num(user.assistantPoints);
  show("auth-points", points);

  const balance = num(user.aiBalance);
  el("auth-balance").textContent = balance === null ? "—" : `${balance} 次`;
  el("auth-expires").textContent = formatDate(session.expiresAt);
  el("quota-text").textContent = guestUnlimited
    ? "限时无限"
    : balance === null ? "—" : `剩 ${balance}`;

  const quotaSummary = [
    quota === null ? "" : dailyRemaining === null ? `今日已用 ${user.usedToday || 0} / ${quota} 次` : `今日免费剩 ${dailyRemaining} / ${quota} 次`,
    points === null ? "" : `点数 ${points}`
  ].filter(Boolean).join(" · ");
  el("ov-quota").textContent = guestUnlimited ? "新生限时开放，暂不限次数" : quotaSummary || "—";

  if (guestUnlimited) {
    el("auth-usage").textContent = "不限";
    el("auth-balance").textContent = "不限";
    el("auth-howto").hidden = true;
    el("auth-sponsor").hidden = true;
  } else {
    renderHowTo(user);
    renderSponsorEntry();
  }
};

/* -------------------------------------------------- 怎么提升免费额度 */
// 档位与系数都能被站点后台改，所以一个数字都不写死在这里 ——
// 全部来自 /api/site/ai-quota-rules 下发的当前配置。

let quotaRules = null;

const QUOTA_RULES_CACHE_KEY = "cpu-web:last-ai-quota-rules";
// 首次启动且完全离线时没有任何服务端缓存可读，只能展示一份保守的内置基线。
// 一旦成功联网，后台下发值会立即覆盖这里并持久缓存；最高档默认关闭，避免离线首开误导用户。
const FALLBACK_ANSWER_MODES = [
  { key: "low", label: "快速判断", pointMultiplier: 1, available: true },
  { key: "high", label: "深入分析", pointMultiplier: 1.5, available: true },
  { key: "max", label: "挑战难题", pointMultiplier: 5, available: false }
];

const cachedQuotaRules = () => {
  try {
    const cached = JSON.parse(localStorage.getItem(QUOTA_RULES_CACHE_KEY) || "null");
    return cached?.learningAssistant?.answerModes?.length ? cached : null;
  } catch {
    return null;
  }
};

const currentAnswerModes = () => {
  const modes = quotaRules?.learningAssistant?.answerModes;
  return Array.isArray(modes) && modes.length ? modes : FALLBACK_ANSWER_MODES;
};

const renderAnswerModes = () => {
  const select = el("cfg-answerDepth");
  if (!select) return "low";
  const requested = ["low", "high", "max"].includes(scriptConfig.answerDepth) ? scriptConfig.answerDepth : "low";
  const modes = currentAnswerModes();
  select.textContent = "";
  for (const mode of modes) {
    const option = document.createElement("option");
    const cost = Number(mode.pointMultiplier);
    const costText = Number.isFinite(cost) ? `${cost} 点` : "按后台配置扣点";
    option.value = mode.key;
    option.disabled = mode.available === false;
    option.textContent = mode.available === false
      ? `${mode.label} · 限免未开放（${costText}）`
      : `${mode.label} · ${costText}`;
    select.append(option);
  }
  const selected = modes.some((mode) => mode.key === requested && mode.available !== false)
    ? requested
    : modes.find((mode) => mode.available !== false)?.key || "low";
  select.value = selected;
  return selected;
};

const renderLearningAssistantPolicy = () => {
  const copy = el("ai-policy-copy");
  if (!copy) return;
  copy.textContent = quotaRules?.learningAssistant?.unlimited
    ? "只发送当前题干、选项与题目图片，不携带站内知识库或用户资料；当前为新生限时免登录、不限次数"
    : "只发送当前题干、选项与题目图片，不携带站内知识库或用户资料；登录后按每日额度与 AI 点数使用";
};

const refreshQuotaRules = async () => {
  // 先同步画出缓存或离线基线，网络请求只能做后台增强，不能阻塞工具页首开。
  quotaRules = cachedQuotaRules();
  renderLearningAssistantPolicy();
  if (Object.keys(scriptConfig).length) renderScriptConfig();
  else renderAnswerModes();
  if (currentAuthStatus) renderAuth(currentAuthStatus);

  try {
    const remote = await shell.auth.getQuotaRules();
    if (!remote?.learningAssistant?.answerModes?.length) throw new Error("quota rules unavailable");
    quotaRules = remote;
    localStorage.setItem(QUOTA_RULES_CACHE_KEY, JSON.stringify(remote));
  } catch {
    quotaRules = cachedQuotaRules();
  }
  renderLearningAssistantPolicy();
  if (Object.keys(scriptConfig).length) renderScriptConfig();
  else renderAnswerModes();
  if (currentAuthStatus) renderAuth(currentAuthStatus);
  return quotaRules;
};

const renderHowTo = (user) => {
  const box = el("auth-howto");
  if (!quotaRules || quotaRules.learningAssistant?.unlimited) { box.hidden = true; return; }
  box.hidden = false;

  const rep = quotaRules.reputation;
  el("howto-intro").textContent =
    "每天的免费次数由等级决定，等级由信誉值决定。信誉值这样累积（括号内是这一项的上限）：";

  const gained = {
    post: typeof user.postPoints === "number" ? user.postPoints : null,
    reply: typeof user.replyPoints === "number" ? user.replyPoints : null,
    age: typeof user.agePoints === "number" ? user.agePoints : null
  };
  const got = (value, cap) => (value === null ? `上限 ${cap}` : `已得 ${value} / ${cap}`);

  const items = [
    `发主题帖：每篇 +${rep.postPointsPerTopic} 分（${got(gained.post, rep.postPointsCap)}）`,
    `发回复：每条 +${rep.replyPointsPerReply} 分（${got(gained.reply, rep.replyPointsCap)}）`,
    `注册时长：每满 ${rep.accountAgeDaysPerStep} 天 +${rep.accountAgePointsPerStep} 分（${got(gained.age, rep.accountAgePointsCap)}）`
  ];
  const list = el("howto-list");
  list.textContent = "";
  for (const text of items) {
    const li = document.createElement("li");
    li.textContent = text;
    list.append(li);
  }

  el("howto-tiers").textContent = `各等级每日免费次数：${
    quotaRules.dailyQuotas.map((t) => `Lv.${t.level} ${t.quota} 次`).join(" · ")
  }。日额度北京时间 00:00 重置，不累积到第二天。`;

  // 点赞和浏览量不加分 —— 这点必须说，否则用户会去刷没用的东西
  el("howto-points").textContent = quotaRules.assistantPointsPerYuan > 0
    ? `注意：点赞与浏览量不计入信誉值，帖子被删除或隐藏会扣回对应分数。日额度用完后可消耗 AI 点数，1 点抵 1 次；点数不过期，赞助每 1 元可得 ${quotaRules.assistantPointsPerYuan} 点。`
    : "注意：点赞与浏览量不计入信誉值，帖子被删除或隐藏会扣回对应分数。日额度用完后可消耗 AI 点数，1 点抵 1 次，点数不过期。";
};

const renderSponsorEntry = () => {
  const rate = Number(quotaRules?.assistantPointsPerYuan);
  const visible = Number.isFinite(rate) && rate > 0;
  el("auth-sponsor").hidden = !visible;
  if (visible) {
    el("auth-sponsor-rate").textContent = `每赞助 ¥1 可获得 ${rate} 个 AI 点数，支付到账后自动加入当前账号`;
  }
};

const refreshAuth = (options = {}) => {
  if (authRefreshInFlight) return authRefreshInFlight;
  const syncing = options.sync === true;
  if (syncing && !currentAuthStatus?.loggedIn) renderAuthSyncing();
  const request = syncing ? shell.auth.sync(options.force === true) : shell.auth.getStatus();
  const task = request
    .then((status) => {
      renderAuth(status);
      return status;
    })
    .catch(() => {
      const status = { loggedIn: false };
      renderAuth(status);
      return status;
    })
    .finally(() => {
      if (authRefreshInFlight === task) authRefreshInFlight = null;
    });
  authRefreshInFlight = task;
  return task;
};

const renderSiteFooter = async () => {
  try {
    const config = await shell.getSiteConfig();
    const filing = el("site-filing");
    const text = typeof config?.siteFilingNumber === "string" ? config.siteFilingNumber.trim() : "";
    filing.textContent = text;
    filing.hidden = !text;
  } catch {
    el("site-filing").hidden = true;
  }
};

/* ------------------------------------------------------------- 校园网 */

const CAMPUS_DOT = { online: "online", offline: "offline", "off-campus": "", authenticating: "offline", paused: "paused", unknown: "", disabled: "" };
const CAMPUS_PILL = { online: "ok", offline: "warn", paused: "bad", authenticating: "warn" };

const renderCampusState = (state) => {
  if (!state) return;
  const disabled = state.status === "disabled";
  el("campus-pill").textContent = state.message || "—";
  el("campus-pill").dataset.state = CAMPUS_PILL[state.status] || "";
  el("campus-dot").dataset.state = CAMPUS_DOT[state.status] ?? "";
  el("ov-campus-dot").dataset.state = CAMPUS_DOT[state.status] ?? "";
  el("campus-text").textContent = disabled ? "校园网" : state.message || "校园网";
  el("ov-campus").textContent = disabled ? "未启用后台自动连接" : state.message || "—";
  if (!el("campus-student").value) el("campus-student").value = state.studentId || "";
  el("campus-hint").textContent = state.hasCredential
    ? `已保存学号 ${state.studentId}。密码经系统安全存储加密，不会回传到界面。`
    : "密码用系统安全存储加密，只在发起认证时于后台解密。";
  el("campus-login").disabled = !state.hasCredential;
  el("campus-clear").disabled = !state.hasCredential;
};

const renderCampusSettings = (settings) => {
  if (!settings) return;
  el("campus-enabled").checked = Boolean(settings.enabled);
  el("campus-body").hidden = !settings.enabled;
  el("campus-mode").value = settings.mode || "auto";
  el("campus-carrier").value = settings.carrier || "";
  el("campus-interval").value = String(settings.intervalSec ?? 15);
  // 运营商后缀只在宽带模式下拼进账号
  el("campus-carrier-field").hidden = settings.mode === "campus";
};

const pushCampusSettings = async (patch) => {
  try {
    renderCampusSettings(await shell.campusNet.updateSettings(patch));
    say("校园网设置已保存。");
  } catch (error) {
    say(errorText(error, "校园网设置保存失败。"), true);
  }
};

const renderCampusLogs = (entries) => {
  // 空着不写字的话，一条空灰条看起来就像功能坏了
  el("campus-logs").textContent = entries.length
    ? entries.map((entry) => `${formatTime(entry.at)}  ${entry.message}`).join("\n")
    : "还没有记录。开启后台自动连接后，这里会显示每次检测与认证的结果。";
};

/* --------------------------------------------- 网课平台与登录凭据 */

const openPlatform = async (platform, trigger) => {
  trigger.disabled = true;
  try {
    await shell.tabs.openLearning(platform.id);
    pendingReload = false;
    renderScriptConfig();
    say(`已打开${platform.name}。`);
  } catch (error) {
    say(errorText(error, `无法打开${platform.name}。`), true);
  } finally {
    trigger.disabled = platform.enabled === false;
  }
};

const renderPlatformGrid = (state) => {
  const grid = el("platform-grid");
  grid.textContent = "";
  for (const platform of state) {
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "platform-tile";
    tile.disabled = platform.enabled === false;
    const copy = document.createElement("span");
    copy.className = "platform-copy";
    const name = document.createElement("span");
    name.className = "platform-name";
    name.textContent = platform.name;
    const description = document.createElement("span");
    description.className = "platform-description";
    description.textContent = platform.enabled === false ? "管理员已暂时停用" : platform.description;
    copy.append(name, description);
    tile.append(platformMark(platform.id, platform.short || platform.name), copy);
    tile.addEventListener("click", () => void openPlatform(platform, tile));
    grid.append(tile);
  }
};

const renderPlatformCredentials = (state) => {
  const list = el("platform-credentials");
  list.textContent = "";
  for (const platform of state) {
    const row = document.createElement("div");
    row.className = "row";

    const text = document.createElement("span");
    text.className = "row-text";
    const name = document.createElement("strong");
    name.textContent = platform.name;
    const saved = document.createElement("small");
    saved.textContent = platform.enabled === false
      ? "该平台恢复开放后可继续使用已保存凭据"
      : platform.remember
        ? (platform.hasCredential ? `已保存账号 ${platform.account}` : "登录时会自动保存账号密码")
        : "不保存密码";
    text.append(name, saved);
    row.append(platformMark(platform.id, platform.short || platform.name), text);

    if (platform.hasCredential) {
      const clear = document.createElement("button");
      clear.type = "button";
      clear.className = "btn btn-quiet btn-danger";
      clear.textContent = "清除";
      clear.addEventListener("click", async () => {
        try {
          renderLearningPlatforms(await shell.learningCredentials.clear(platform.id));
          say(`已清除${platform.name}凭据。`);
        } catch (error) {
          say(errorText(error, "删除失败。"), true);
        }
      });
      row.append(clear);
    }

    const toggle = document.createElement("label");
    toggle.className = "switch";
    toggle.title = "记住此平台账号密码";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = Boolean(platform.remember);
    checkbox.disabled = platform.enabled === false;
    checkbox.setAttribute("aria-label", `记住${platform.name}账号密码`);
    const track = document.createElement("span");
    track.className = "switch-track";
    const thumb = document.createElement("span");
    thumb.className = "switch-thumb";
    track.append(thumb);
    toggle.append(checkbox, track);
    checkbox.addEventListener("change", async () => {
      const previous = !checkbox.checked;
      checkbox.disabled = true;
      try {
        renderLearningPlatforms(await shell.learningCredentials.setRemember(platform.id, checkbox.checked));
        say(checkbox.checked ? `已开启${platform.name}密码保存。` : `已关闭并删除${platform.name}已存凭据。`);
      } catch (error) {
        checkbox.checked = previous;
        checkbox.disabled = false;
        say(errorText(error, "设置保存失败。"), true);
      }
    });
    row.append(toggle);
    list.append(row);
  }
};

const renderLearningPlatforms = (state) => {
  if (!Array.isArray(state)) return;
  learningCredentialState = state;
  renderPlatformGrid(state);
  renderPlatformCredentials(state);
};

/* --------------------------------------------------------------- 刷题 */

const renderScriptSwitches = () => {
  const host = el("script-switches");
  host.textContent = "";
  for (const [key, label, hint] of AUTOMATION) {
    const wrap = document.createElement("label");
    wrap.className = "row switch";
    const text = document.createElement("span");
    text.className = "row-text";
    const strong = document.createElement("strong");
    strong.textContent = label;
    const small = document.createElement("small");
    small.textContent = hint;
    text.append(strong, small);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(scriptConfig[key]);
    input.addEventListener("change", () => void pushScriptConfig(key, input.checked));
    const track = document.createElement("span");
    track.className = "switch-track";
    const thumb = document.createElement("span");
    thumb.className = "switch-thumb";
    track.append(thumb);
    wrap.append(text, input, track);
    host.append(wrap);
  }
};

const renderScriptConfig = () => {
  renderScriptSwitches();
  for (const key of NUMBER_KEYS) {
    const input = el(`cfg-${key}`);
    if (input) input.value = String(scriptConfig[key] ?? "");
  }
  el("cfg-aiEnabled").checked = Boolean(scriptConfig.aiEnabled);
  const requestedDepth = ["low", "high", "max"].includes(scriptConfig.answerDepth) ? scriptConfig.answerDepth : "low";
  const effectiveDepth = renderAnswerModes();
  if (scriptConfig.answerDepth && effectiveDepth !== requestedDepth) {
    void shell.script.setConfig({ answerDepth: effectiveDepth }).then((updated) => {
      scriptConfig = updated;
      renderScriptConfig();
    }).catch(() => {});
  }
  el("reload-hint").hidden = !pendingReload;
};

async function pushScriptConfig(key, value) {
  try {
    scriptConfig = await shell.script.setConfig({ [key]: value });
    if (RELOAD_KEYS.includes(key)) pendingReload = true;
    renderScriptConfig();
    say("已保存。");
  } catch (error) {
    say(errorText(error, "保存失败。"), true);
  }
}

const renderScriptActivity = (activity) => {
  if (!activity) return;
  el("script-pill").hidden = !activity.running;
  if (activity.status) {
    el("script-status").textContent = activity.status;
    el("ov-script").textContent = activity.status;
  }
  const entries = activity.entries || [];
  el("script-logs").textContent = entries.length
    ? entries.slice(-60).map((entry) => `${formatTime(entry.at)}  ${entry.text}`).join("\n")
    : "还没有记录。在网课标签里开始做任务后，这里会实时显示进度与答题结果。";
};

/* --------------------------------------------------------------- 绑定 */

const bindChrome = () => {
  el("brand-home").addEventListener("click", () => void shell.tabs.openHome());
  el("chip-campus").addEventListener("click", () => openTools("campus"));
  el("chip-quota").addEventListener("click", () => openTools("account"));
  el("chip-reload").addEventListener("click", () => void shell.tabs.reload(tabState.activeId));
  el("chip-back").addEventListener("click", () => void shell.tabs.goBack(tabState.activeId));
  document.querySelectorAll("[data-external]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      void shell.openExternal(link.href);
    });
  });
  document.querySelectorAll("[data-pane-link]").forEach((link) => {
    link.addEventListener("click", () => showPane(link.dataset.paneLink));
  });
  shell.window?.onFullscreenChange?.((fullscreen) => {
    document.documentElement.dataset.fullscreen = String(Boolean(fullscreen));
  });
};

const renderScriptUpdateState = (state, kind = "chaoxing") => {
  if (!state) return;
  const targetId = kind === "multiplatform"
    ? "multiplatform-script-version"
    : kind === "weban"
      ? "weban-script-version"
      : "script-version";
  const label = kind === "multiplatform"
    ? "多平台助手"
    : kind === "weban"
      ? "安全微伴助手"
      : "学习通助手";
  const version = state.activeVersion ? `v${state.activeVersion}` : "内置版本";
  const source = state.source === "cloud"
    ? "刚从云端更新"
    : state.source === "cache"
      ? "云端缓存"
      : "安装包内置";
  el(targetId).textContent = state.stage === "checking"
    ? `${version} · 正在检查${label}云端更新…`
    : `${version} · ${source} · ${state.message || "可用"}`;
};

const renderScriptUpdateStates = (states) => {
  if (!states) return;
  renderScriptUpdateState(states.chaoxing, "chaoxing");
  renderScriptUpdateState(states.multiplatform, "multiplatform");
  renderScriptUpdateState(states.weban, "weban");
};

// 点状态按钮就切到工具标签里对应的分区
const openTools = (pane) => {
  if (pane) showPane(pane);
  const tools = tabState.tabs.find((tab) => tab.kind === "tools");
  if (tools) void shell.tabs.activate(tools.id);
};

const bindAuth = () => {
  el("auth-login").addEventListener("click", async () => {
    const button = el("auth-login");
    button.disabled = true;
    const status = await refreshAuth({ sync: true, force: true });
    if (status.loggedIn) {
      say("已从首页同步登录状态。");
    } else {
      const site = tabState.tabs.find((tab) => tab.kind === "site");
      if (site) void shell.tabs.activate(site.id);
      say("请在首页登录，完成后客户端会自动同步。");
    }
    button.disabled = false;
  });
  el("auth-logout").addEventListener("click", async () => {
    try {
      await shell.auth.logout();
      renderAuth({ loggedIn: false });
      say("已退出登录，授权已撤销。");
    } catch (error) {
      say(errorText(error, "退出登录失败。"), true);
    }
  });
  el("auth-sponsor-go").addEventListener("click", async () => {
    const button = el("auth-sponsor-go");
    button.disabled = true;
    try {
      await shell.tabs.openSponsor();
      say("已打开赞助页面，支付到账后返回工具页即可看到新点数。");
    } catch (error) {
      say(errorText(error, "无法打开赞助页面。"), true);
    } finally {
      button.disabled = false;
    }
  });
};

const bindCampus = () => {
  el("campus-enabled").addEventListener("change", () => {
    el("campus-body").hidden = !el("campus-enabled").checked;
    void pushCampusSettings({ enabled: el("campus-enabled").checked });
  });
  el("campus-mode").addEventListener("change", () => {
    el("campus-carrier-field").hidden = el("campus-mode").value === "campus";
    void pushCampusSettings({ mode: el("campus-mode").value });
  });
  el("campus-carrier").addEventListener("change", () => void pushCampusSettings({ carrier: el("campus-carrier").value }));
  el("campus-interval").addEventListener("change", () => void pushCampusSettings({ intervalSec: Number(el("campus-interval").value) }));

  el("campus-save").addEventListener("click", async () => {
    try {
      renderCampusState(await shell.campusNet.saveCredential(el("campus-student").value, el("campus-password").value));
      el("campus-password").value = "";
      say("校园网凭据已保存。");
    } catch (error) {
      say(errorText(error, "保存失败。"), true);
    }
  });
  el("campus-login").addEventListener("click", async () => {
    const button = el("campus-login");
    button.disabled = true;
    say("正在认证校园网…");
    try {
      const state = await shell.campusNet.loginNow();
      renderCampusState(state);
      say(state.message, state.status !== "online");
    } catch (error) {
      say(errorText(error, "认证失败。"), true);
    } finally {
      button.disabled = false;
    }
  });
  el("campus-clear").addEventListener("click", async () => {
    try {
      renderCampusState(await shell.campusNet.clearCredential());
      el("campus-student").value = "";
      say("校园网凭据已清除。");
    } catch (error) {
      say(errorText(error, "清除失败。"), true);
    }
  });
};

/* ------------------------------------------------------------ 拾间节点 */

const NODE_PHASE = {
  off: ["未开启", ""],
  "signed-out": ["等待登录", "warn"],
  connecting: ["正在连接", "warn"],
  online: ["已连接", "ok"],
  unavailable: ["暂未开放", "bad"],
  outdated: ["需要更新", "bad"],
  replaced: ["已让给另一台电脑", "warn"],
  retrying: ["正在重连", "warn"]
};
const NODE_HINT = {
  online: "现在可以在拾间AI 里发起任务了",
  "signed-out": "在首页登录后会自动连接"
};

const renderNodeState = (state) => {
  if (!state) return;
  const [label, tone] = NODE_PHASE[state.phase] || NODE_PHASE.off;
  el("node-enabled").checked = Boolean(state.enabled);
  el("node-body").hidden = !state.enabled;
  el("node-pill").textContent = label;
  el("node-pill").dataset.state = tone;
  el("node-hint").textContent = state.enabled ? state.message || NODE_HINT[state.phase] || "" : "";
  el("node-reconnect").hidden = state.phase !== "replaced";
  el("node-open-assistant").hidden = !(state.enabled && state.phase === "online");
  // AI 浏览器起始页底下那一行
  el("browser-node-dot").dataset.state = !state.enabled ? "" : state.phase === "online" ? "online" : "offline";
  el("browser-node-text").textContent = !state.enabled
    ? "拾间节点未开启，任务还用不了这个浏览器"
    : state.phase === "online"
      ? "拾间节点已连接，任务可以用这个浏览器"
      : `拾间节点${label}${state.message ? `：${state.message}` : ""}`;
  el("node-workspace").textContent = state.workspace || "—";
  el("node-workspace-reset").hidden = Boolean(state.usingDefaultWorkspace);
  el("node-interactive").checked = state.interactive !== false;
  const full = state.fullAccess === true;
  el("node-full-access").checked = full;
  el("node-full-hint").textContent = full
    ? "已开启：任务可以在这台电脑上运行命令、读写任何你能打开的文件"
    : "关着时，任务只能用 AI 浏览器和下面的工作文件夹";
  el("node-workspace-hint").textContent = full
    ? "任务存文件、运行命令默认在这个文件夹里；开着完全权限时，别处的文件它也能读写"
    : "任务只能在这个文件夹里读写文本、存放下载的文档，不会覆盖已有的文件";
  const mcpCount = Number(state.mcpCount) || 0;
  el("node-mcp-title").textContent = state.mcpError ? "配置有错" : mcpCount ? `已配置 ${mcpCount} 个` : "还没有配置";
  el("node-mcp-hint").textContent = state.mcpError
    || (mcpCount
      ? "任务要用时才启动它们；改了 mcp.json 点“重新载入”。每次调用默认先问你，可以在拾间AI 的设置里改"
      : "在 mcp.json 里写上你要用的 MCP 服务器（写法和 Claude Desktop、Cursor 一样），任务就能调用它们的工具；每次调用默认先问你");
  const recent = Array.isArray(state.recent) ? state.recent : [];
  el("node-recent").textContent = recent.length
    ? recent.map((entry) => `${new Date(entry.at).toLocaleTimeString("zh-CN", { hour12: false })}  ${entry.ok ? "" : "没成功：" }${entry.text}`).join("\n")
    : "还没有任务用过这台电脑。";
};

const bindNode = () => {
  const act = (id, run, failure) => el(id).addEventListener("click", async () => {
    try {
      await run();
    } catch (error) {
      say(errorText(error, failure), true);
    }
  });
  el("node-enabled").addEventListener("change", async () => {
    const enabled = el("node-enabled").checked;
    el("node-body").hidden = !enabled;
    try {
      renderNodeState(await shell.personalNode.setEnabled(enabled));
      say(enabled ? "拾间节点已开启。" : "拾间节点已关闭。");
    } catch (error) {
      el("node-enabled").checked = !enabled;
      say(errorText(error, "没改成，请再试一次。"), true);
    }
  });
  el("node-interactive").addEventListener("change", async () => {
    const enabled = el("node-interactive").checked;
    try {
      renderNodeState(await shell.personalNode.setInteractive(enabled));
      say(enabled ? "已允许任务操作网页。" : "任务不能再操作网页，只能打开、读取和下载。");
    } catch (error) {
      el("node-interactive").checked = !enabled;
      say(errorText(error, "没改成，请再试一次。"), true);
    }
  });
  el("node-full-access").addEventListener("change", async () => {
    const enabled = el("node-full-access").checked;
    try {
      // 打开要过系统确认框；用户点了取消，回来的状态里还是关着
      const state = await shell.personalNode.setFullAccess(enabled);
      renderNodeState(state);
      if (enabled && !state.fullAccess) return;
      say(enabled ? "完全权限已开启。" : "完全权限已关闭，任务回到只用浏览器和工作文件夹。");
    } catch (error) {
      el("node-full-access").checked = !enabled;
      say(errorText(error, "没改成，请再试一次。"), true);
    }
  });
  act("node-reconnect", async () => { await shell.personalNode.reconnect(); }, "没连上，请再试一次。");
  act("node-open-assistant", () => shell.tabs.openAssistant(), "拾间AI 打不开。");
  act("node-workspace-choose", async () => renderNodeState(await shell.personalNode.chooseWorkspace()), "没换成，请再试一次。");
  act("node-workspace-reset", async () => renderNodeState(await shell.personalNode.resetWorkspace()), "没改成，请再试一次。");
  act("node-workspace-open", () => shell.personalNode.openWorkspace(), "文件夹打不开。");
  act("node-mcp-edit", () => shell.personalNode.openMcpConfig(), "mcp.json 打不开。");
  act("node-mcp-reload", async () => {
    const state = await shell.personalNode.reloadMcp();
    renderNodeState(state);
    say(state.mcpError ? state.mcpError : `载入了 ${Number(state.mcpCount) || 0} 个 MCP 服务器。`, Boolean(state.mcpError));
  }, "没载入成，请再试一次。");
  const openBrowser = async (url) => {
    const result = await shell.personalNode.openBrowser(url);
    if (result && !result.ok) say(result.message || "这个网址打不开。", true);
  };
  act("node-browser-open", () => openBrowser(el("node-url").value), "浏览器打不开。");
  act("node-browser-show", () => openBrowser(""), "浏览器打不开。");
  el("node-url").addEventListener("keydown", (event) => {
    if (event.key === "Enter") el("node-browser-open").click();
  });
  act("node-browser-clear", async () => {
    await shell.personalNode.clearBrowserData();
    say("AI 浏览器里的登录都已退出。");
  }, "没清掉，请再试一次。");
};

const renderAssistantState = (state) => {
  const labels = {chaoxing:"学习通",multiplatform:"多平台",weban:"安全微伴",zhihuishu:"智慧树"};
  el("assistant-update-status").textContent = `${labels[state.kind] || "助手"} · ${state.message}`;
  if (el("assistant-open-status")) el("assistant-open-status").textContent = el("assistant-update-status").textContent;
  if (state.kind === "zhihuishu") el("zhihuishu-component-version").textContent = `v${state.version} · ${state.message}`;
};
const bindScript = () => {
  shell.assistants?.onState(renderAssistantState);
  el("zhihuishu-check-update").addEventListener("click", async () => {
    const button = el("zhihuishu-check-update"); button.disabled = true;
    try { renderAssistantState({kind:"zhihuishu", ...await shell.assistants.check("zhihuishu")}); }
    finally { button.disabled = false; }
  });
  el("script-open").addEventListener("click", () => {
    showPane("overview");
    el("platform-grid").scrollIntoView({ block: "center" });
  });
  for (const key of NUMBER_KEYS) {
    el(`cfg-${key}`)?.addEventListener("change", (event) => void pushScriptConfig(key, Number(event.target.value)));
  }
  el("cfg-aiEnabled").addEventListener("change", (event) => void pushScriptConfig("aiEnabled", event.target.checked));
  el("cfg-answerDepth").addEventListener("change", (event) => void pushScriptConfig("answerDepth", event.target.value));

  const bindUpdateButton = (buttonId, targetId, kind, label) => {
    el(buttonId).addEventListener("click", async () => {
      const button = el(buttonId);
      button.disabled = true;
      el(targetId).textContent = `正在检查${label}云端更新…`;
      try {
        const state = await shell.script.checkUpdate(kind);
        renderScriptUpdateState(state, kind);
      } catch (error) {
        el(targetId).textContent = errorText(error, `无法检查${label}更新。`);
      } finally {
        button.disabled = false;
      }
    });
  };
  bindUpdateButton("script-check-update", "script-version", "chaoxing", "学习通助手");
  bindUpdateButton(
    "multiplatform-script-check-update",
    "multiplatform-script-version",
    "multiplatform",
    "多平台助手",
  );
  bindUpdateButton("weban-script-check-update", "weban-script-version", "weban", "安全微伴助手");
};

const setAboutUpdateStatus = (message, error = false) => {
  const status = el("about-update-status");
  status.textContent = message;
  status.dataset.error = String(error);
};

const bindManualUpdate = () => {
  el("about-check-update").addEventListener("click", async () => {
    const button = el("about-check-update");
    button.disabled = true;
    setAboutUpdateStatus("正在检查客户端更新…");
    try {
      const existing = await shell.update.getState();
      renderUpdateState(existing);
      if (existing?.stage === "downloading") {
        setAboutUpdateStatus(`正在下载 v${existing.latest}，无需重复检查`);
        return;
      }
      if (existing?.stage === "ready") {
        setAboutUpdateStatus(`v${existing.latest} 已下载，重启即可更新`);
        return;
      }

      const info = await shell.update.check();
      if (!info?.latest) {
        setAboutUpdateStatus("暂时无法取得最新版本信息，请稍后重试", true);
        return;
      }
      if (!info.hasUpdate) {
        setAboutUpdateStatus(`当前 v${info.current} 已是最新版本`);
        return;
      }

      showUpdate(info);
      if (runtimePlatform === "darwin") {
        setAboutUpdateStatus(`发现 v${info.latest}，请点击上方“去下载”获取新版 DMG`);
        return;
      }

      const state = await shell.update.checkNow();
      renderUpdateState(state);
      setAboutUpdateStatus(
        state?.stage === "error"
          ? `发现 v${info.latest}，自动下载失败，可点击上方“去下载”`
          : `发现 v${info.latest}，${state?.message || "已开始后台下载"}`,
        state?.stage === "error",
      );
    } catch (error) {
      setAboutUpdateStatus(errorText(error, "检查更新失败，请稍后重试"), true);
    } finally {
      button.disabled = false;
    }
  });
};

const bindPreferences = async () => {
  let preferences;
  try {
    preferences = await shell.preferences.get();
  } catch {
    return;
  }
  for (const key of ["launchOnLogin", "startMinimized", "closeToTray"]) {
    const input = el(`pref-${key}`);
    input.checked = Boolean(preferences[key]);
    input.addEventListener("change", async () => {
      const previous = !input.checked;
      try {
        const next = await shell.preferences.set({ [key]: input.checked });
        input.checked = Boolean(next[key]);
        say("设置已保存。");
      } catch (error) {
        input.checked = previous;
        say(errorText(error, "设置保存失败。"), true);
      }
    });
  }
};

const bindOffline = () => {
  el("offline-retry").addEventListener("click", async () => {
    const button = el("offline-retry");
    button.disabled = true;
    say("正在重新连接…");
    try {
      const result = await shell.retrySite();
      if (result?.siteLoaded) {
        offline.dataset.armed = "0";
        renderTabs();
        say("");
      } else {
        say("仍然连不上，请先确认校园网已认证。", true);
      }
    } catch (error) {
      say(errorText(error, "重新连接失败。"), true);
    } finally {
      button.disabled = false;
    }
  });
  el("offline-tools").addEventListener("click", () => openTools("campus"));
};

/* ------------------------------------------------------------- 首启引导 */

const OB_STEPS = 3;
let obStep = 0;

const renderOnboarding = () => {
  for (const step of document.querySelectorAll(".ob-step")) {
    if (Number(step.dataset.step) === obStep) step.setAttribute("data-active", "");
    else step.removeAttribute("data-active");
  }
  const pager = el("ob-pager");
  pager.textContent = "";
  for (let index = 0; index < OB_STEPS; index += 1) {
    const dot = document.createElement("i");
    if (index === obStep) dot.setAttribute("data-active", "");
    pager.append(dot);
  }
};

const startOnboarding = () => {
  document.body.dataset.onboarding = "1";
  el("onboard").hidden = false;
  renderOnboarding();

  for (const button of document.querySelectorAll("[data-next]")) {
    button.addEventListener("click", () => {
      obStep = Math.min(obStep + 1, OB_STEPS - 1);
      renderOnboarding();
    });
  }
  for (const button of document.querySelectorAll("[data-prev]")) {
    button.addEventListener("click", () => {
      obStep = Math.max(obStep - 1, 0);
      renderOnboarding();
    });
  }

  el("ob-done").addEventListener("click", async () => {
    const button = el("ob-done");
    button.disabled = true;
    try {
      await shell.completeOnboarding({
        launchOnLogin: el("ob-launch").checked,
        campusNetEnabled: el("ob-campus").checked
      });
      // 主进程这时才创建标签，退场动画放完再撤掉引导层
      el("onboard").style.transition = "opacity .3s ease";
      el("onboard").style.opacity = "0";
      window.setTimeout(() => {
        el("onboard").hidden = true;
        delete document.body.dataset.onboarding;
      }, 300);
      await afterOnboarding();
    } catch (error) {
      button.disabled = false;
      say(errorText(error, "初始化失败，请重试。"), true);
    }
  });
};

// 引导走完才需要拉这些：之前拉了也没地方显示
const afterOnboarding = async () => {
  try {
    tabState = await shell.tabs.getState();
    renderTabs();
  } catch { /* 忽略 */ }
  // 规则使用本地缓存/内置基线立即渲染，远端刷新不能阻塞离线首开。
  void refreshQuotaRules();
  void renderSiteFooter();
  // 不先画一个假的“未登录”：让隐藏授权跑完后直接落到最终状态
  void refreshAuth({ sync: true });
  void bindPreferences();
  try {
    renderCampusSettings(await shell.campusNet.getSettings());
    renderCampusState(await shell.campusNet.getState());
    renderCampusLogs(await shell.campusNet.getLogs(120));
  } catch { /* 忽略 */ }
  try {
    renderNodeState(await shell.personalNode.getState());
  } catch { /* 忽略 */ }
  try {
    scriptConfig = await shell.script.getConfig();
    renderScriptConfig();
    renderScriptActivity(await shell.script.getActivity(80));
    renderScriptUpdateStates(await shell.script.getUpdateStates());
  } catch { /* 忽略 */ }
  try {
    renderLearningPlatforms(await shell.learningCredentials.getState());
  } catch { /* 忽略 */ }
  try {
    // 先看自动更新走到哪了；它已经在下或已下好，就不必再显示"去下载"
    renderUpdateState(await shell.update.getState());
    if (updateStage === "idle" || updateStage === "error") showUpdate(await shell.update.check());
  } catch { /* 忽略 */ }
};

/* --------------------------------------------------------------- 启动 */

const boot = async () => {
  showPane(currentPane);
  bindChrome();
  bindAuth();
  bindCampus();
  bindNode();
  bindBrowser();
  bindScript();
  bindManualUpdate();
  bindOffline();

  shell.tabs.onChange((state) => {
    const previousActive = tabState.activeId;
    tabState = state;
    renderTabs();
    const active = tabState.tabs.find((tab) => tab.id === tabState.activeId);
    if (active?.kind === "tools" && previousActive !== tabState.activeId) {
      void refreshQuotaRules().finally(() => refreshAuth({ sync: true }));
    }
    // 刚切到还没打开网页的 AI 浏览器：光标直接放进输入框
    if (active?.kind === "agent" && active.blank && previousActive !== tabState.activeId) el("browser-start-url").focus();
  });
  // 主站页面里点了“去设置”：切到工具页对应的分区
  shell.tools?.onShowPane?.((pane) => { if (PANES.includes(pane)) showPane(pane); });
  shell.campusNet.onState(renderCampusState);
  shell.personalNode.onState(renderNodeState);
  // 主站登录后会静默换到新 token，这里不用轮询，等推送即可
  shell.auth.onChange?.(renderAuth);
  shell.learningCredentials.onState(renderLearningPlatforms);
  shell.campusNet.onLog(() => void shell.campusNet.getLogs(120).then(renderCampusLogs));
  shell.script.onActivity(() => void shell.script.getActivity(80).then(renderScriptActivity));
  shell.script.onUpdateState?.(renderScriptUpdateState);
  shell.script.onUpdateStates?.(renderScriptUpdateStates);
  shell.update.onAvailable(showUpdate);
  shell.update.onState?.(renderUpdateState);

  let info;
  try {
    info = await shell.getBootInfo();
    runtimePlatform = info?.platform || shell.platform || "";
    if (runtimePlatform) document.documentElement.dataset.platform = runtimePlatform;
    if (info?.version) el("about-version").textContent = `v${info.version}`;
    el("about-product").textContent = info?.platform === "darwin"
      ? "药大拾间 macOS 客户端"
      : "药大拾间 Windows 客户端";
    offline.dataset.armed = info.siteLoaded ? "0" : "1";
    if (!info.siteLoaded && info.siteError) el("offline-reason").textContent = `无法加载主站：${info.siteError}`;
  } catch { /* 主进程还没就绪 */ }

  // 首次运行先走引导。主进程在引导完成前不会创建任何内容视图，
  // 所以引导页不会被压住；剩下的初始化留到引导结束后再做。
  if (info && !info.onboarded) {
    startOnboarding();
    return;
  }
  await afterOnboarding();
};

const syncUpdateBadge = () => {
  el("side-update-badge").hidden = el("update-card").hidden;
};

function showUpdate(info) {
  if (!info?.hasUpdate) return;
  // 自动更新接管后这条只在"没能自动下载"时才有意义，所以给手动下载的入口
  if (updateStage === "downloading" || updateStage === "ready") return;
  el("update-card").hidden = false;
  el("update-title").textContent = `有新版本 v${info.latest}`;
  el("update-note").textContent = "网课平台改版后旧版助手可能失效，建议更新。";
  el("update-go").hidden = false;
  el("update-go").onclick = () => void shell.update.open(info.url);
  syncUpdateBadge();
}

// 自动更新：下载全程静默，界面只在这里如实反映它到哪一步了
let updateStage = "idle";

const formatMB = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

function renderUpdateState(state) {
  if (!state) return;
  updateStage = state.stage;
  const card = el("update-card");
  const track = el("update-track");

  if (state.stage === "downloading") {
    card.hidden = false;
    el("update-title").textContent = `正在下载 v${state.latest}`;
    el("update-note").textContent = state.totalBytes
      ? `${formatMB(state.receivedBytes)} / ${formatMB(state.totalBytes)}，下好后重启即可更新`
      : "下好后重启即可更新";
    el("update-go").hidden = true;
    el("update-restart").hidden = true;
    track.hidden = false;
    el("update-fill").style.width = `${state.percent}%`;
    syncUpdateBadge();
    return;
  }

  if (state.stage === "ready") {
    card.hidden = false;
    el("update-title").textContent = `v${state.latest} 已下载完成`;
    el("update-note").textContent = "退出应用时会自动装上，也可以现在就重启更新。";
    el("update-go").hidden = true;
    el("update-restart").hidden = false;
    track.hidden = true;
    el("update-restart").onclick = async () => {
      el("update-restart").disabled = true;
      say("正在重启并更新…");
      try {
        await shell.update.installNow();
      } catch (error) {
        el("update-restart").disabled = false;
        say(errorText(error, "更新启动失败。"), true);
      }
    };
    syncUpdateBadge();
    return;
  }

  if (state.stage === "error") {
    // 更新失败不该把卡片一直挂在那里吓人，下一轮会自己重试
    track.hidden = true;
    return;
  }

  track.hidden = true;
}

if (!shell) {
  document.body.textContent = "外壳桥未注入，请通过药大拾间桌面端打开。";
} else {
  void boot();
}
