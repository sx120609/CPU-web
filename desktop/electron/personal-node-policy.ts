// 拾间节点能碰什么：这里全是纯函数，不依赖 Electron，scripts/personal-node-test.cjs 直接测。
//
// 节点替拾间AI 的任务打开网页、操作网页、往工作文件夹里存文件。指令来自主站，但主站那头的
// 模型读的是不可信的网页内容，所以这台电脑上还要自己再把一道关：
//   - 浏览器只去公网的 http(s) 网页，不碰本机、局域网和主站自己；下载和取文档每跳一次都再查；
//   - 文件只在工作文件夹这一层，只有白名单里的文本和文档格式，不收程序和脚本，重名不覆盖；
//   - 密码、验证码、支付信息和文件选择框不代填。
// 主站有一份同样的网址检查（server/src/services/personalNode/urlPolicy.ts），两边要一起改。
//
// 用户另外打开“完全权限”时，任务还能运行命令、读写任意位置的文件，见文件末尾那一节。

import path from "node:path";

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

/** 任务给的网址最长这么多。 */
export const NODE_MAX_URL_CHARS = 2000;
/** 网页自己跳转去的地址放宽：统一认证、第三方登录的地址带着一长串参数。 */
export const NODE_MAX_NAVIGATION_URL_CHARS = 20_000;

export const checkNodeUrl = (
  input: unknown, siteHosts: readonly string[] = [], maxLength = NODE_MAX_URL_CHARS
): NodeUrlCheck => {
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
  if (url.href.length > maxLength) return { ok: false, message: "网址太长" };
  return { ok: true, url: url.href };
};

/**
 * 用户在 AI 浏览器地址栏里打的字：像网址的补上 https://，不像的拿去搜。
 * 只负责把字变成地址，放不放行仍由 checkNodeUrl 定。
 */
export const addressFromTyped = (input: unknown): string => {
  const text = String(input ?? "").trim().slice(0, 1000);
  if (!text) return "";
  if (/^https?:\/\//iu.test(text)) return text;
  const looksLikeHost = !/\s/u.test(text)
    && /^(?:[a-z\d\u00a1-\uffff](?:[a-z\d\u00a1-\uffff-]*[a-z\d\u00a1-\uffff])?\.)+[a-z\u00a1-\uffff]{2,}(?::\d{1,5})?(?:[/?#].*)?$/iu.test(text);
  // 数字地址和 localhost 也当网址：让网址检查去说“不能打开本机或局域网里的地址”，而不是拿去搜
  const looksLikeAddress = /^(?:(?:\d{1,3}\.){3}\d{1,3}|localhost|\[[\da-f:]+\])(?::\d{1,5})?(?:[/?#]\S*)?$/iu.test(text);
  if (looksLikeHost || looksLikeAddress) return `https://${text}`;
  // 带别的协议头的（javascript:、file:、ftp:…）不去猜，原样交给检查去拒绝
  if (/^[a-z][a-z\d+.-]*:(?!\d)/iu.test(text) && !/\s/u.test(text)) return text;
  return `https://cn.bing.com/search?q=${encodeURIComponent(text)}`;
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

/**
 * 文件名只能是工作文件夹里的一个普通文件：不带路径、不带盘符、扩展名在白名单里。
 * 不传白名单就是文本文件那几种。
 */
export const safeNodeFileName = (input: unknown, extensions: readonly string[] = NODE_FILE_EXTENSIONS): string | null => {
  const name = String(input ?? "").trim();
  if (!name || name.length > 80) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\/:*?"<>|\u0000-\u001f]/u.test(name)) return null;
  if (name.startsWith(".") || name.endsWith(".") || name.endsWith(" ")) return null;
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  const base = name.slice(0, dot);
  const extension = name.slice(dot + 1).toLowerCase();
  if (!extensions.includes(extension)) return null;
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

/* ------------------------------------------------------------ 下载和文档 */

/** files.download 收哪些文件。程序、脚本、不认识的类型一律不收。 */
export const NODE_DOWNLOAD_EXTENSIONS = [
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "csv", "txt", "md", "json", "html",
  "png", "jpg", "jpeg", "gif", "webp", "zip"
] as const;
/** files.readBinary 交给主站提取文字的几种文档。 */
export const NODE_BINARY_EXTENSIONS = ["pdf", "docx", "pptx", "xlsx", "txt", "md", "csv", "json"] as const;
/** browser.fetch 肯取回来的几种文档。 */
export const NODE_FETCH_EXTENSIONS = ["pdf", "docx", "pptx", "xlsx", "txt", "md", "csv", "json"] as const;
/** 工作文件夹里任务看得见的全部类型（files.list 用）。 */
export const NODE_WORKSPACE_EXTENSIONS: readonly string[] =
  Array.from(new Set<string>([...NODE_FILE_EXTENSIONS, ...NODE_DOWNLOAD_EXTENSIONS]));
export const NODE_MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024;
export const NODE_MAX_BINARY_BYTES = 8 * 1024 * 1024;
export const NODE_MAX_REDIRECTS = 5;

const EXECUTABLE_EXTENSIONS = new Set([
  "exe", "msi", "msix", "appx", "bat", "cmd", "com", "scr", "pif", "cpl", "ps1", "psm1", "vbs", "vbe", "js", "jse",
  "mjs", "wsf", "wsh", "hta", "jar", "lnk", "url", "reg", "dll", "sys", "sh", "bash", "py", "pl", "rb", "apk", "dmg",
  "pkg", "app", "deb", "rpm", "iso", "chm", "scf", "inf", "gadget"
]);

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
  md: "text/markdown",
  json: "application/json",
  html: "text/html",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  zip: "application/zip"
};

const EXTENSION_BY_MIME: Record<string, string> = {
  "application/pdf": "pdf",
  "application/x-pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "text/csv": "csv",
  "application/csv": "csv",
  "text/plain": "txt",
  "text/markdown": "md",
  "text/x-markdown": "md",
  "application/json": "json",
  "text/json": "json",
  "text/html": "html",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "application/zip": "zip",
  "application/x-zip-compressed": "zip"
};

/** 服务器没说清类型时常用的几种写法：这时候才看扩展名。 */
const GENERIC_MIMES = new Set([
  "", "application/octet-stream", "binary/octet-stream", "application/x-download", "application/download",
  "application/force-download", "application/unknown", "application/zip", "application/x-zip-compressed"
]);

/** Content-Type 去掉参数、转小写。 */
export const cleanMime = (header: unknown): string => String(header ?? "").split(";")[0].trim().toLowerCase();

export const mimeOfExtension = (extension: string): string =>
  MIME_BY_EXTENSION[extension.toLowerCase()] ?? "application/octet-stream";

export const extensionOfMime = (mime: unknown): string => EXTENSION_BY_MIME[cleanMime(mime)] ?? "";

const extensionOf = (name: string): string => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
};

/** 从 Content-Disposition 里取文件名（认 filename*=、带引号和不带引号的 filename=）。取不到返回空串。 */
export const fileNameFromContentDisposition = (header: unknown): string => {
  const value = String(header ?? "");
  const extended = /filename\*\s*=\s*([\w-]*)'[^']*'([^;]+)/iu.exec(value);
  if (extended && (!extended[1] || /^utf-?8$/iu.test(extended[1]))) {
    try {
      return decodeURIComponent(extended[2].trim().replace(/^"|"$/gu, ""));
    } catch {
      // 编码坏了，往下看普通的 filename=
    }
  }
  const quoted = /filename\s*=\s*"((?:[^"\\]|\\.)*)"/iu.exec(value);
  let name = quoted ? quoted[1].replace(/\\(.)/gu, "$1") : (/filename\s*=\s*([^;]+)/iu.exec(value)?.[1] ?? "").trim();
  if (/%[\da-f]{2}/iu.test(name)) {
    try {
      name = decodeURIComponent(name);
    } catch {
      // 不是百分号编码，原样用
    }
  } else if (/[\u0080-ÿ]/u.test(name) && !/[Ā-￿]/u.test(name)) {
    // 不少站点直接把 UTF-8 的中文名塞进响应头，读出来成了一串单字节字符，按原字节还原
    const restored = Buffer.from(name, "latin1").toString("utf8");
    if (!restored.includes("�")) name = restored;
  }
  return name;
};

const urlBaseName = (input: unknown): string => {
  try {
    const segment = new URL(String(input ?? "")).pathname.split("/").filter(Boolean).pop() ?? "";
    try {
      return decodeURIComponent(segment);
    } catch {
      return segment;
    }
  } catch {
    return "";
  }
};

/** 对方给的文件名只取最后一段，不合规矩的字符换掉。 */
const tidyRemoteName = (raw: string): string =>
  (raw.split(/[\\/]/u).pop() ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[:*?"<>|\u0000-\u001f]/gu, "_")
    .replace(/\s+/gu, " ")
    .replace(/^[. ]+|[. ]+$/gu, "");

export type NodeNameResult = { ok: true; name: string } | { ok: false; code: string; message: string };

/**
 * 下载下来存成什么名字。类型先看对方给的文件名（Content-Disposition，没有就看网址），
 * 认不出再看 Content-Type；程序、脚本和不认识的类型不收。名字优先用任务指定的。
 */
export const deriveDownloadName = (source: {
  name?: unknown; contentDisposition?: unknown; url?: unknown; mime?: unknown;
}): NodeNameResult => {
  const allowed = NODE_DOWNLOAD_EXTENSIONS as readonly string[];
  const remote = tidyRemoteName(fileNameFromContentDisposition(source.contentDisposition) || urlBaseName(source.url));
  const remoteExtension = extensionOf(remote);
  const mime = cleanMime(source.mime);
  let extension = "";
  if (allowed.includes(remoteExtension)) {
    extension = remoteExtension;
  } else if (EXECUTABLE_EXTENSIONS.has(remoteExtension)) {
    return { ok: false, code: "NODE_ACTION_REFUSED", message: "不下载程序和脚本" };
  } else if (allowed.includes(extensionOfMime(mime))) {
    extension = extensionOfMime(mime);
  } else {
    return { ok: false, code: "NODE_ACTION_REFUSED", message: `只能下载这些类型的文件：${allowed.join("、")}` };
  }
  if (mime === "text/html" && extension !== "html") {
    return { ok: false, code: "NODE_ACTION_FAILED", message: "这个地址给的是网页不是文件，可能要先在节点浏览器里登录" };
  }
  const requested = String(source.name ?? "").trim();
  if (requested) {
    const wanted = allowed.includes(extensionOf(requested)) ? requested : `${requested}.${extension}`;
    const safe = safeNodeFileName(wanted, allowed);
    return safe ? { ok: true, name: safe } : { ok: false, code: "BAD_FILE_NAME", message: "文件名不行：不能带路径和特殊符号，也不能太长" };
  }
  const stem = (remoteExtension ? remote.slice(0, remote.length - remoteExtension.length - 1) : remote)
    .slice(0, 70)
    .replace(/[. ]+$/u, "");
  return { ok: true, name: safeNodeFileName(`${stem || "下载"}.${extension}`, allowed) ?? `下载.${extension}` };
};

export type NodeFetchKind = { ok: true; extension: string; mime: string } | { ok: false; message: string };

/**
 * browser.fetch 取回来的东西算哪种文档。以 Content-Type 为准；服务器只说“是个文件”时才看扩展名。
 * 返回的 mime 是按认定的类型给的标准写法，主站据此挑提取办法。
 */
export const fetchKindOf = (source: { mime?: unknown; contentDisposition?: unknown; url?: unknown }): NodeFetchKind => {
  const allowed = NODE_FETCH_EXTENSIONS as readonly string[];
  const mime = cleanMime(source.mime);
  const named = extensionOf(tidyRemoteName(fileNameFromContentDisposition(source.contentDisposition) || urlBaseName(source.url)));
  let extension = "";
  if (GENERIC_MIMES.has(mime)) extension = named;
  else extension = extensionOfMime(mime);
  // text/plain 下面常常其实是 md、csv
  if (extension === "txt" && ["md", "csv", "json"].includes(named)) extension = named;
  if (mime === "text/html" || mime === "application/xhtml+xml") {
    return { ok: false, message: "这个地址是网页不是文档，网页直接打开来读" };
  }
  if (!allowed.includes(extension)) {
    return { ok: false, message: "这个地址不是能读的文档，只支持 PDF、Word（docx）、PPT（pptx）、Excel（xlsx）和文本" };
  }
  return { ok: true, extension, mime: mimeOfExtension(extension) };
};

export type NodeHopCheck = { ok: true; url: string } | { ok: false; code: string; message: string };

/** 下载、取文档途中的每一次跳转都过一遍网址检查。hop 从 1 数起。 */
export const checkRedirectHop = (
  currentUrl: string, location: unknown, hop: number, siteHosts: readonly string[] = []
): NodeHopCheck => {
  if (hop > NODE_MAX_REDIRECTS) return { ok: false, code: "NODE_ACTION_FAILED", message: "这个地址跳转的次数太多" };
  let next: URL;
  try {
    next = new URL(String(location ?? ""), currentUrl);
  } catch {
    return { ok: false, code: "NODE_ACTION_FAILED", message: "这个地址跳到了一个看不懂的地方" };
  }
  const checked = checkNodeUrl(next.href, siteHosts);
  if (!checked.ok) return { ok: false, code: "URL_NOT_ALLOWED", message: `这个地址跳到了不允许去的地方：${checked.message}` };
  return { ok: true, url: checked.url };
};

/** 取文件时带的来源页：同站带完整地址，跨站只带域名，从 https 到 http 不带 —— 和浏览器点链接时一样。 */
export const refererFor = (pageUrl: string, targetUrl: string): string => {
  try {
    const page = new URL(pageUrl);
    const target = new URL(targetUrl);
    if (page.protocol !== "https:" && page.protocol !== "http:") return "";
    if (page.protocol === "https:" && target.protocol !== "https:") return "";
    return page.origin === target.origin ? `${page.origin}${page.pathname}${page.search}` : `${page.origin}/`;
  } catch {
    return "";
  }
};

/* ------------------------------------------------------------ 操作网页 */

export const NODE_MAX_TYPE_CHARS = 4000;
/** 点击、返回之后顺手带回去的那一小段正文。 */
export const NODE_ACTION_TEXT_CHARS = 1500;

/**
 * 节点跟主站报自己会什么。用户关了“允许操作网页”就不报 browser.act；
 * 开了“完全权限”报 system，没开报 system.available（会，但用户没让用），主站好告诉用户去哪开。
 */
export const nodeFeatures = (interactive: boolean, fullAccess = false, mcp = false): string[] => [
  "browser.read", "files", ...(interactive ? ["browser.act"] : []), "files.download", "files.binary",
  fullAccess ? "system" : "system.available",
  // 0.3.35 起：补丁改文件（工作文件夹里不要完全权限）、后台命令（要完全权限）、MCP（配了才报）
  "files.patch",
  ...(fullAccess ? ["system.bg"] : []),
  ...(mcp ? ["mcp"] : []),
  // 0.3.36 起：学校登录过期时在主站标签里静默续上
  "jwxt"
];

/** browser.snapshot 给元素编的号：e1、e2…… */
export const isNodeRef = (ref: unknown): ref is string => typeof ref === "string" && /^e[1-9]\d{0,3}$/u.test(ref);

/**
 * 这个输入框任务能不能填。密码、验证码、支付信息和文件选择框不代填，返回给模型看的原因；
 * 能填返回 null。
 */
export const sensitiveFieldReason = (field: { type?: unknown; autocomplete?: unknown }): string | null => {
  const type = String(field.type ?? "").trim().toLowerCase();
  const autocomplete = String(field.autocomplete ?? "").toLowerCase();
  if (type === "password" || /(?:current|new)-password/u.test(autocomplete)) {
    return "这是密码框，任务不代填，请用户自己在节点浏览器里填";
  }
  if (type === "file") return "任务不能替用户选这台电脑上的文件";
  if (autocomplete.includes("cc-")) return "这是支付信息，任务不代填，请用户自己在节点浏览器里填";
  if (autocomplete.includes("one-time-code")) return "这是验证码，任务不代填，请用户自己在节点浏览器里填";
  return null;
};

const TYPED_INPUTS = new Set(["", "text", "search", "url", "tel"]);
const DIRECT_INPUTS = new Set(["email", "number", "date", "datetime-local", "month", "week", "time", "color", "range"]);

/**
 * 这个元素怎么填字：typed 按真实输入的办法插进去，direct 是日期、数字这类只能直接写值的控件，
 * null 表示它根本不是填字的地方（按钮、勾选框、下拉框）。
 */
export const typingModeOf = (field: { tag?: unknown; type?: unknown; editable?: unknown }): "typed" | "direct" | null => {
  const tag = String(field.tag ?? "").toUpperCase();
  if (tag === "TEXTAREA") return "typed";
  if (tag === "INPUT") {
    const type = String(field.type ?? "").trim().toLowerCase();
    if (TYPED_INPUTS.has(type)) return "typed";
    return DIRECT_INPUTS.has(type) ? "direct" : null;
  }
  if (tag === "SELECT") return null;
  return field.editable === true ? "typed" : null;
};

export type NodeSnapshotElement = {
  ref: string;
  role: string;
  name: string;
  value?: string;
  type?: string;
  href?: string;
  /** 勾选框、单选、开关现在是不是选中。 */
  checked?: boolean;
  /** 只在禁用时出现。 */
  disabled?: boolean;
  /** 下拉框的可选项（显示出来的文字）。 */
  options?: string[];
};

const SNAPSHOT_ROLES = new Set(["link", "button", "textbox", "combobox", "checkbox", "radio", "switch", "tab", "menuitem"]);
const squash = (value: unknown, max: number): string => String(value ?? "").replace(/\s+/gu, " ").trim().slice(0, max);

/**
 * 页面脚本交上来的可操作元素清单再收拾一遍：页面内容不可信，逐项核对类型、裁长度、限个数，
 * 密码这类字段就算页面交了值也不往外带。
 */
export const tidySnapshot = (raw: unknown, limit: unknown): { elements: NodeSnapshotElement[]; truncated: boolean } => {
  const max = clampInt(limit, 80, 1, 200);
  const source = (raw && typeof raw === "object" ? raw : {}) as { elements?: unknown; more?: unknown };
  const seen = new Set<string>();
  const elements: NodeSnapshotElement[] = [];
  let truncated = source.more === true;
  for (const item of Array.isArray(source.elements) ? source.elements : []) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    if (!isNodeRef(entry.ref) || seen.has(entry.ref)) continue;
    if (elements.length >= max) {
      truncated = true;
      break;
    }
    seen.add(entry.ref);
    const role = String(entry.role ?? "").toLowerCase();
    const element: NodeSnapshotElement = {
      ref: entry.ref,
      role: SNAPSHOT_ROLES.has(role) ? role : "button",
      name: squash(entry.name, 80)
    };
    const type = String(entry.type ?? "").toLowerCase();
    if (/^[a-z-]{1,20}$/u.test(type)) element.type = type;
    const secret = sensitiveFieldReason({ type, autocomplete: entry.autocomplete }) !== null;
    if (typeof entry.value === "string" && !secret) element.value = entry.value.slice(0, 200);
    if (typeof entry.href === "string" && /^https?:\/\//iu.test(entry.href)) element.href = entry.href.slice(0, 500);
    if (typeof entry.checked === "boolean") element.checked = entry.checked;
    if (entry.disabled === true) element.disabled = true;
    if (Array.isArray(entry.options)) {
      element.options = entry.options.slice(0, 30).map((option) => squash(option, 60)).filter(Boolean);
    }
    elements.push(element);
  }
  return { elements, truncated };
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

/* ------------------------------------------------------------ 完全权限 */

// 用户在这台电脑上打开“完全权限”之后，任务可以运行命令、读写任意位置的文件（personal-node-system.ts）。
// 那以后上面“只在工作文件夹里”的那几条就不再是边界了，所以它默认关着，开的时候要过一道系统确认框。

export const NODE_RUN_DEFAULT_TIMEOUT_SEC = 120;
export const NODE_RUN_MAX_TIMEOUT_SEC = 900;
export const NODE_RUN_MAX_COMMAND_CHARS = 8000;
/** 一条命令的输出最多交回这么多字，多的掐掉中间。 */
export const NODE_RUN_OUTPUT_CHARS = 24_000;
export const NODE_SYSTEM_MAX_READ_BYTES = 4 * 1024 * 1024;
export const NODE_SYSTEM_MAX_WRITE_CHARS = 1_000_000;
export const NODE_SYSTEM_LIST_LIMIT = 300;

/**
 * 把模型给的路径落成这台电脑上的绝对路径：~ 是用户主目录，相对路径相对工作文件夹。
 * 写得不像路径（空的、带换行）返回 undefined。
 */
export const resolveSystemPath = (
  raw: unknown, workspace: string, home: string, platform: string = process.platform
): string | undefined => {
  const text = typeof raw === "string" ? raw.trim().replace(/^"(.*)"$/u, "$1") : "";
  if (!text || text.length > 1000 || /[\0\r\n]/u.test(text)) return undefined;
  const tool = platform === "win32" ? path.win32 : path.posix;
  const expanded = text === "~" || /^~[\\/]/u.test(text) ? tool.join(home, text.slice(1)) : text;
  return tool.isAbsolute(expanded) ? tool.normalize(expanded) : tool.resolve(workspace, expanded);
};

/** 输出太长时留开头和结尾（结尾更要紧：报错一般在最后），中间掐掉。 */
export const clipOutput = (text: string, maxChars: number): { text: string; truncated: boolean } => {
  if (text.length <= maxChars) return { text, truncated: false };
  const head = Math.floor(maxChars * 0.35);
  const tail = maxChars - head;
  return {
    text: `${text.slice(0, head)}\n…（省略了中间 ${text.length - maxChars} 字）…\n${text.slice(text.length - tail)}`,
    truncated: true
  };
};

/** 删东西的命令指向这些位置时不执行：整块盘、系统目录、整个用户目录。 */
const WIPE_TARGET = new RegExp([
  "^[a-z]:[\\\\/]?\\*?$",
  "^[a-z]:[\\\\/](?:windows|users|program files(?: \\(x86\\))?|programdata)[\\\\/]?\\*?$",
  "^[\\\\/]\\*?$",
  "^[\\\\/](?:bin|boot|dev|etc|home|lib|lib64|opt|proc|root|sbin|sys|usr|var|system|library|applications|users)[\\\\/]?\\*?$",
  "^~[\\\\/]?\\*?$",
  "^\\$(?:home|env:userprofile|env:systemdrive|env:systemroot|env:homepath)[\\\\/]?\\*?$",
  "^%(?:userprofile|systemdrive|systemroot|homepath|windir)%[\\\\/]?\\*?$"
].join("|"), "iu");

const DELETE_COMMAND = /^(?:rm|rmdir|rd|del|erase|remove-item|ri)$/u;
const POWER_COMMAND = /^(?:shutdown|restart-computer|stop-computer|reboot|poweroff|halt|logoff)$/u;
const DISK_COMMAND = /^(?:format-volume|clear-disk|initialize-disk|remove-partition|diskpart|mkfs(?:\.\w+)?)$/u;
/** 这些命令的引号里装的还是命令，要拆开接着看。 */
const SHELL_COMMAND = /^(?:cmd|powershell|pwsh|sh|bash|zsh|wsl|invoke-expression|iex)$/u;
const COMMAND_PREFIX = /^(?:sudo|doas|nohup|time|call|start|&)$/u;

const refusal = (what: string): string => `这条命令会${what}，完全权限下也不执行。确实需要的话请用户自己来`;

/** 按空白拆词，引号里的算一个词（引号去掉）。 */
const wordsOf = (statement: string): string[] =>
  (statement.match(/"[^"]*"|'[^']*'|\S+/gu) ?? []).map((word) => word.replace(/^(["'])(.*)\1$/u, "$2"));

/**
 * 完全权限下也不执行的命令：一条就能毁掉系统或整块盘的那几种，返回不执行的原因，能执行返回空。
 * 防的是模型犯浑或被网页带偏时的手滑，不是一道安全边界 —— 换个写法总能绕过去。
 */
export const dangerousCommandReason = (command: string, depth = 0): string => {
  if (/:\s*\(\s*\)\s*\{[^}]*\|[^}]*&[^}]*\}/u.test(command)) return refusal("耗尽系统资源");
  // 引号里的分号、管道符不算分句
  const statements = command.match(/(?:"[^"]*"|'[^']*'|[^;&|\n])+/gu) ?? [];
  for (const statement of statements) {
    const words = wordsOf(statement);
    while (words.length && COMMAND_PREFIX.test(words[0].toLowerCase())) words.shift();
    if (!words.length) continue;
    const verb = words[0].toLowerCase().replace(/^.*[\\/]/u, "").replace(/\.(?:exe|com|cmd|bat)$/u, "");
    const rest = words.slice(1);
    const lower = rest.map((word) => word.toLowerCase());
    if (POWER_COMMAND.test(verb)) return refusal("关机、重启或注销（任务自己也会被打断）");
    if (DISK_COMMAND.test(verb)) return refusal("格式化或重新分区磁盘");
    if (verb === "format" && lower.some((word) => /^[a-z]:[\\/]?$/u.test(word))) return refusal("格式化磁盘");
    if (verb === "dd" && lower.some((word) => word.startsWith("of=/dev/"))) return refusal("直接改写磁盘");
    if (verb === "bcdedit"
      || ((verb === "vssadmin" || verb === "wbadmin") && lower.includes("delete"))
      || (verb === "cipher" && lower.some((word) => word.startsWith("/w")))) {
      return refusal("改动启动配置或清除系统备份");
    }
    if (DELETE_COMMAND.test(verb) && rest.some((word) => WIPE_TARGET.test(word))) {
      return "这条命令会删掉整块盘、系统目录或整个用户目录，完全权限下也不执行。要删就指明具体的文件夹";
    }
    if (SHELL_COMMAND.test(verb) && depth < 3) {
      for (const word of rest) {
        if (!/\s/u.test(word)) continue;
        const inner = dangerousCommandReason(word, depth + 1);
        if (inner) return inner;
      }
    }
  }
  return "";
};
