// 拾间节点能碰什么：这里全是纯函数，不依赖 Electron，scripts/personal-node-test.cjs 直接测。
//
// 节点替拾间AI 的任务打开网页、往工作文件夹里存文件。指令来自主站，但主站那头的模型读的是
// 不可信的网页内容，所以这台电脑上还要自己再把一道关：
//   - 浏览器只去公网的 http(s) 网页，不碰本机、局域网和主站自己；
//   - 文件只在工作文件夹这一层，只有几种文本格式，重名不覆盖。
// 主站有一份同样的网址检查（server/src/services/personalNode/urlPolicy.ts），两边要一起改。

const PRIVATE_V4 = [
  /^0\./u, /^10\./u, /^127\./u, /^169\.254\./u, /^192\.168\./u,
  /^172\.(?:1[6-9]|2\d|3[01])\./u, /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./u
];

/** 解析出来的 IP 是否落在本机、局域网、链路本地这些段里。 */
export const isPrivateAddress = (address: string): boolean => {
  const value = address.toLowerCase().replace(/^\[|\]$/gu, "");
  if (/^\d+\.\d+\.\d+\.\d+$/u.test(value)) return PRIVATE_V4.some((pattern) => pattern.test(value));
  if (value.includes(":")) {
    if (value === "::" || value === "::1") return true;
    if (/^f[cd]/u.test(value) || /^fe[89ab]/u.test(value)) return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/u.exec(value);
    if (mapped) return PRIVATE_V4.some((pattern) => pattern.test(mapped[1]));
    return value.startsWith("::ffff:");
  }
  return false;
};

export const isPrivateHostname = (hostname: string): boolean => {
  const host = hostname.toLowerCase().replace(/^\[|\]$/gu, "").replace(/\.$/u, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")
    || host.endsWith(".internal") || host.endsWith(".lan")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/u.test(host)) return isPrivateAddress(host);
  // 纯数字、十六进制写法的地址浏览器也认，一律不放
  if (/^(?:0x[\da-f]+|\d+)$/iu.test(host)) return true;
  if (host.includes(":")) return isPrivateAddress(host);
  return !host.includes(".");
};

export type NodeUrlCheck = { ok: true; url: string } | { ok: false; message: string };

export const checkNodeUrl = (input: unknown, siteHosts: readonly string[] = []): NodeUrlCheck => {
  let url: URL;
  try {
    url = new URL(String(input ?? "").trim());
  } catch {
    return { ok: false, message: "网址格式不对，要写完整的 https:// 开头的地址" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, message: "只能打开 http 或 https 网页" };
  if (url.username || url.password) return { ok: false, message: "网址里不能带账号密码" };
  if (isPrivateHostname(url.hostname)) return { ok: false, message: "不能打开本机或局域网里的地址" };
  const host = url.hostname.toLowerCase();
  if (siteHosts.some((site) => site && (host === site || host.endsWith(`.${site}`)))) {
    return { ok: false, message: "站内的内容请用站内工具查，不用打开网页" };
  }
  if (url.href.length > 2000) return { ok: false, message: "网址太长" };
  return { ok: true, url: url.href };
};

/** 节点浏览器里发出的每一个请求（含图片、脚本、接口）都过这一道：公网网页不该去够内网。 */
export const isNodeRequestAllowed = (requestUrl: string): boolean => {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return false;
  }
  if (["http:", "https:", "ws:", "wss:"].includes(url.protocol)) return !isPrivateHostname(url.hostname);
  return url.protocol !== "file:";
};

export const NODE_FILE_EXTENSIONS = ["md", "txt", "csv", "html", "json"] as const;
export const NODE_MAX_FILE_CHARS = 400_000;
const WINDOWS_RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)$/iu;

/** 文件名只能是工作文件夹里的一个普通文本文件：不带路径、不带盘符、扩展名在白名单里。 */
export const safeNodeFileName = (input: unknown): string | null => {
  const name = String(input ?? "").trim();
  if (!name || name.length > 80) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\/:*?"<>|\u0000-\u001f]/u.test(name)) return null;
  if (name.startsWith(".") || name.endsWith(".") || name.endsWith(" ")) return null;
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  const base = name.slice(0, dot);
  const extension = name.slice(dot + 1).toLowerCase();
  if (!(NODE_FILE_EXTENSIONS as readonly string[]).includes(extension)) return null;
  if (WINDOWS_RESERVED.test(base.split(".")[0])) return null;
  return `${base}.${extension}`;
};

/** 重名时在扩展名前加序号，不覆盖已有文件。taken 里放小写文件名。 */
export const nextFreeFileName = (name: string, taken: ReadonlySet<string>): string => {
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const base = name.slice(0, dot);
  const extension = name.slice(dot);
  for (let index = 2; index < 1000; index += 1) {
    const candidate = `${base} (${index})${extension}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} (${Date.now()})${extension}`;
};

export const clampInt = (value: unknown, fallback: number, min: number, max: number): number => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.trunc(parsed), min), max);
};

/** 把网页正文收拾成适合交给模型的样子：去掉多余空白，空行最多留一行。 */
export const tidyPageText = (raw: unknown): string =>
  String(raw ?? "")
    .replace(/\r\n?/gu, "\n")
    .replace(/[\t\f\v 　 ]+/gu, " ")
    .replace(/ *\n */gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();

export const slicePage = (text: string, offset: unknown, maxChars: unknown): { text: string; offset: number; totalChars: number } => {
  const start = clampInt(offset, 0, 0, text.length);
  const size = clampInt(maxChars, 6000, 200, 20_000);
  return { text: text.slice(start, start + size), offset: start, totalChars: text.length };
};

/**
 * 必应的结果链接常常包在自家的跳转地址里（/ck/a?...&u=a1<base64>），拆出真正的目标地址。
 * 拆不出来就原样返回。
 */
export const unwrapSearchRedirect = (href: string): string => {
  try {
    const url = new URL(href);
    if (!/(?:^|\.)bing\.com$/iu.test(url.hostname) || !url.pathname.startsWith("/ck/a")) return href;
    const packed = url.searchParams.get("u") ?? "";
    if (!packed.startsWith("a1")) return href;
    const decoded = Buffer.from(packed.slice(2).replace(/-/gu, "+").replace(/_/gu, "/"), "base64").toString("utf8");
    return /^https?:\/\//iu.test(decoded) ? new URL(decoded).href : href;
  } catch {
    return href;
  }
};

export type NodeLink = { text: string; url: string };

/** 页面上抓来的链接：只留 http(s)、去重、按关键词筛、限个数。 */
export const tidyLinks = (raw: unknown, filter: unknown, limit: unknown): NodeLink[] => {
  const keyword = String(filter ?? "").trim().toLowerCase().slice(0, 60);
  const max = clampInt(limit, 40, 1, 150);
  const seen = new Set<string>();
  const links: NodeLink[] = [];
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== "object") continue;
    const source = item as { text?: unknown; url?: unknown };
    const url = unwrapSearchRedirect(String(source.url ?? "").slice(0, 2000));
    if (!/^https?:\/\//iu.test(url)) continue;
    const key = url.replace(/#.*$/u, "");
    if (seen.has(key)) continue;
    const text = String(source.text ?? "").replace(/\s+/gu, " ").trim().slice(0, 160);
    if (!text) continue;
    if (keyword && !text.toLowerCase().includes(keyword) && !url.toLowerCase().includes(keyword)) continue;
    seen.add(key);
    links.push({ text, url });
    if (links.length >= max) break;
  }
  return links;
};

/* ------------------------------------------------------------ 事件流解析 */

export type NodeStreamEvent = { event: string; data: unknown };

/** 把分块到达的 SSE 文本拆成事件。返回一个喂数据的函数，每凑齐一条就回调一次。 */
export const createEventStreamParser = (onEvent: (event: NodeStreamEvent) => void): ((chunk: string) => void) => {
  let buffer = "";
  return (chunk) => {
    buffer += chunk.replace(/\r\n?/gu, "\n");
    for (;;) {
      const end = buffer.indexOf("\n\n");
      if (end < 0) break;
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      let event = "message";
      const data: string[] = [];
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /u, ""));
      }
      if (!data.length) continue;
      try {
        onEvent({ event, data: JSON.parse(data.join("\n")) });
      } catch {
        // 一条坏数据不该断掉整条连接
      }
    }
    // 对端不发分隔符只灌数据时别让缓冲无限长
    if (buffer.length > 2_000_000) buffer = "";
  };
};

/** 断线重连的等待时间：1 秒起，逐次翻倍到 60 秒，带一点随机量免得一批客户端同时涌回来。 */
export const reconnectDelayMs = (attempt: number, random: () => number = Math.random): number => {
  const base = Math.min(60_000, 1000 * 2 ** Math.min(Math.max(attempt, 0), 6));
  return Math.round(base * (0.75 + random() * 0.5));
};
