import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import * as cheerio from "cheerio";
import { checkNodeBrowserUrl, isPrivateHostname } from "../personalNode/urlPolicy";

/**
 * 用户的电脑不在线时，由服务器代为搜索和读公开网页，任务不至于什么都查不了。
 * 只去公网：每次连接前解析域名，解析到本机、局域网、保留地址的一律不连（跳转也逐跳检查），
 * 不带任何 Cookie 和登录状态，所以要登录才能看的内容这里读不到，那种还得等电脑上线。
 */

export class ServerWebError extends Error {
  constructor(public code: "URL_NOT_ALLOWED" | "FETCH_FAILED" | "TOO_LARGE" | "NOT_TEXT", message: string) {
    super(message);
  }
}

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 15_000;
const PAGE_MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED_PORTS = new Set(["", "80", "443", "8080", "8443"]);

/** 解析出来的地址是不是公网的。 */
export function isPublicIp(address: string) {
  const ip = address.replace(/^::ffff:/iu, "");
  const family = net.isIP(ip);
  if (family === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || b === 0)) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return false;
    // 唯一本地、链路本地、组播、文档用、NAT64 / 6to4 这类能绕回内网的都不放
    return !/^(?:f[c-f]|ff|2001:db8|64:ff9b|2002:)/u.test(lower);
  }
  return false;
}

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void;

export function publicLookup(hostname: string, options: dns.LookupOptions, callback: LookupCallback) {
  dns.lookup(hostname, { all: true, family: options.family ?? 0 }, (error, addresses) => {
    if (error) return callback(error, "");
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some((item) => !isPublicIp(item.address))) {
      const blocked = Object.assign(new Error("不能连接本机或局域网里的地址"), { code: "EPRIVATE" });
      return callback(blocked, "");
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

export interface ServerFetchResult {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
}

function checkTarget(raw: string, siteHosts: string[]) {
  const checked = checkNodeBrowserUrl(raw, { siteHosts });
  if (!checked.ok) throw new ServerWebError("URL_NOT_ALLOWED", checked.message);
  const url = new URL(checked.url);
  if (!ALLOWED_PORTS.has(url.port)) throw new ServerWebError("URL_NOT_ALLOWED", "只能打开常用端口上的网页");
  if (net.isIP(url.hostname.replace(/^\[|\]$/gu, "")) && !isPublicIp(url.hostname.replace(/^\[|\]$/gu, ""))) {
    throw new ServerWebError("URL_NOT_ALLOWED", "不能打开本机或局域网里的地址");
  }
  return url;
}

function decompress(body: Buffer, encoding: string, maxBytes: number) {
  const options = { maxOutputLength: maxBytes };
  try {
    if (encoding === "gzip" || encoding === "x-gzip") return zlib.gunzipSync(body, options);
    if (encoding === "deflate") {
      try { return zlib.inflateSync(body, options); } catch { return zlib.inflateRawSync(body, options); }
    }
    if (encoding === "br") return zlib.brotliDecompressSync(body, options);
  } catch (error) {
    if ((error as { code?: string }).code === "ERR_BUFFER_TOO_LARGE") throw new ServerWebError("TOO_LARGE", "这个文件太大了");
    throw new ServerWebError("FETCH_FAILED", "网页内容解不开");
  }
  return body;
}

function requestOnce(url: URL, options: { signal?: AbortSignal; maxBytes: number; headers?: Record<string, string> }) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.request(url, {
      method: "GET",
      lookup: publicLookup as unknown as typeof dns.lookup,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.6",
        "Accept-Encoding": "gzip, deflate, br",
        ...options.headers,
      },
      timeout: TIMEOUT_MS,
      signal: options.signal,
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > options.maxBytes) {
          request.destroy(new ServerWebError("TOO_LARGE", "这个文件太大了"));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }));
      response.on("error", reject);
    });
    request.on("timeout", () => request.destroy(new ServerWebError("FETCH_FAILED", "网页太久没有响应")));
    request.on("error", (error) => {
      if (error instanceof ServerWebError) return reject(error);
      if ((error as { code?: string }).code === "EPRIVATE") return reject(new ServerWebError("URL_NOT_ALLOWED", "不能打开本机或局域网里的地址"));
      reject(new ServerWebError("FETCH_FAILED", "网页打不开（网站没响应或拒绝了访问）"));
    });
    request.end();
  });
}

/** 取一个公网地址，自己跟跳转（每一跳都重新检查），返回解压后的内容。 */
export async function serverFetch(rawUrl: string, options: { siteHosts?: string[]; signal?: AbortSignal; maxBytes?: number; headers?: Record<string, string> } = {}): Promise<ServerFetchResult> {
  const siteHosts = options.siteHosts ?? [];
  const maxBytes = options.maxBytes ?? PAGE_MAX_BYTES;
  let url = checkTarget(rawUrl, siteHosts);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await requestOnce(url, { signal: options.signal, maxBytes, headers: options.headers });
    const location = response.headers.location;
    if (response.status >= 300 && response.status < 400 && location) {
      url = checkTarget(new URL(String(location), url).href, siteHosts);
      continue;
    }
    if (response.status >= 400) throw new ServerWebError("FETCH_FAILED", `网站回了 ${response.status}，没能打开`);
    const encoding = String(response.headers["content-encoding"] || "").toLowerCase().trim();
    return {
      url: url.href,
      status: response.status,
      contentType: String(response.headers["content-type"] || "").toLowerCase(),
      body: decompress(response.body, encoding, maxBytes),
    };
  }
  throw new ServerWebError("FETCH_FAILED", "网页跳转次数太多");
}

function charsetOf(contentType: string, body: Buffer) {
  const fromHeader = /charset=["']?([\w-]+)/iu.exec(contentType)?.[1];
  if (fromHeader) return fromHeader;
  const head = body.subarray(0, 4_096).toString("latin1");
  return /<meta[^>]+charset=["']?([\w-]+)/iu.exec(head)?.[1] || "utf-8";
}

export function decodeText(body: Buffer, contentType: string) {
  const charset = charsetOf(contentType, body).toLowerCase();
  try {
    return new TextDecoder(charset === "gb2312" ? "gbk" : charset).decode(body);
  } catch {
    return new TextDecoder("utf-8").decode(body);
  }
}

const BLOCK_TAGS = "p,div,li,h1,h2,h3,h4,h5,h6,tr,section,article,table,ul,ol,dt,dd,blockquote,pre,header,footer,form,figure,figcaption,main,aside,nav";

export interface ServerPage {
  url: string;
  title: string;
  text: string;
  links: Array<{ text: string; url: string }>;
  /** 网页让浏览器自己跳过去的地址（百度的跳转页就是这样）。 */
  redirect?: string;
}

/** 网页 → 标题、正文、链接。 */
export function parseHtmlPage(html: string, pageUrl: string): ServerPage {
  const $ = cheerio.load(html);
  const refresh = $('meta[http-equiv="refresh" i]').attr("content") || "";
  const scriptJump = /(?:location\.replace|location\.href\s*=|window\.location\s*=)\s*\(?\s*["']([^"']+)["']/u.exec(html)?.[1] || "";
  const jump = /url\s*=\s*['"]?([^'";]+)/iu.exec(refresh)?.[1] || scriptJump;
  const links: ServerPage["links"] = [];
  const seen = new Set<string>();
  $("a[href]").each((_index, element) => {
    if (links.length >= 300) return;
    const href = $(element).attr("href") || "";
    let absolute: URL;
    try { absolute = new URL(href, pageUrl); } catch { return; }
    if (absolute.protocol !== "https:" && absolute.protocol !== "http:") return;
    absolute.hash = "";
    const text = $(element).text().replace(/\s+/gu, " ").trim();
    if (!text || seen.has(absolute.href)) return;
    seen.add(absolute.href);
    links.push({ text: text.slice(0, 120), url: absolute.href });
  });
  const title = $("title").first().text().replace(/\s+/gu, " ").trim().slice(0, 200);
  $("script,style,noscript,svg,iframe,template,canvas").remove();
  $("br").replaceWith("\n");
  $(BLOCK_TAGS).each((_index, element) => { $(element).append("\n"); });
  const pick = () => {
    for (const selector of ["article", "main", "#content", ".content", ".article", "body"]) {
      const text = $(selector).first().text();
      if (text.replace(/\s+/gu, "").length >= 200 || selector === "body") return text;
    }
    return $.root().text();
  };
  const text = pick()
    .split("\n")
    .map((line) => line.replace(/[\t  　]+/gu, " ").trim())
    .filter(Boolean)
    .filter((line, index, lines) => line !== lines[index - 1])
    .join("\n");
  let redirect: string | undefined;
  if (jump && text.length < 400) {
    try { redirect = new URL(jump, pageUrl).href; } catch { /* 跳不过去就算了 */ }
  }
  return { url: pageUrl, title, text, links, ...(redirect ? { redirect } : {}) };
}

/** 打开一个网页；遇到“请稍候正在跳转”这种页面跟着跳一次。 */
export async function serverOpenPage(rawUrl: string, options: { siteHosts?: string[]; signal?: AbortSignal } = {}): Promise<ServerPage> {
  let target = rawUrl;
  for (let jump = 0; jump < 2; jump += 1) {
    const fetched = await serverFetch(target, options);
    if (!/html|xml|text\/plain|^$/u.test(fetched.contentType)) {
      throw new ServerWebError("NOT_TEXT", "这个网址是文档或文件，不是网页；读内容用 doc_read");
    }
    const raw = decodeText(fetched.body, fetched.contentType);
    if (fetched.contentType.includes("text/plain")) return { url: fetched.url, title: "", text: raw.trim(), links: [] };
    const page = parseHtmlPage(raw, fetched.url);
    if (!page.redirect || page.redirect === fetched.url) return page;
    target = page.redirect;
  }
  return parseHtmlPage("", target);
}

/** 必应把结果地址包在 /ck/a?u=a1<base64url> 里，拆出真实网址。 */
export function unwrapBingUrl(raw: string) {
  try {
    const url = new URL(raw);
    if (!/(?:^|\.)bing\.com$/iu.test(url.hostname) || !url.pathname.startsWith("/ck/")) return raw;
    const encoded = url.searchParams.get("u") || "";
    if (!encoded.startsWith("a1")) return raw;
    const decoded = Buffer.from(encoded.slice(2).replace(/-/gu, "+").replace(/_/gu, "/"), "base64").toString("utf8");
    return /^https?:\/\//u.test(decoded) ? decoded : raw;
  } catch {
    return raw;
  }
}

export interface ServerSearchResult { title: string; url: string; snippet: string }

export function parseBingResults(html: string): ServerSearchResult[] {
  const $ = cheerio.load(html);
  const results: ServerSearchResult[] = [];
  $("li.b_algo").each((_index, element) => {
    const anchor = $(element).find("h2 a").first();
    const href = unwrapBingUrl(anchor.attr("href") || "");
    const title = anchor.text().replace(/\s+/gu, " ").trim();
    if (!/^https?:\/\//u.test(href) || !title) return;
    const snippet = $(element).find(".b_caption p, .b_lineclamp2, .b_lineclamp3, .b_lineclamp4").first().text().replace(/\s+/gu, " ").trim();
    results.push({ title: title.slice(0, 120), url: href, snippet: snippet.slice(0, 240) });
  });
  return results;
}

export function parseBaiduResults(html: string): ServerSearchResult[] {
  const $ = cheerio.load(html);
  const results: ServerSearchResult[] = [];
  $("div.result, div.c-container").each((_index, element) => {
    const anchor = $(element).find("h3 a").first();
    const href = anchor.attr("href") || "";
    const title = anchor.text().replace(/\s+/gu, " ").trim();
    if (!/^https?:\/\//u.test(href) || !title || results.some((item) => item.url === href)) return;
    const snippet = $(element).find(".c-abstract, [class*='content-right'], .c-span-last").first().text().replace(/\s+/gu, " ").trim();
    results.push({ title: title.slice(0, 120), url: href, snippet: snippet.slice(0, 240) });
  });
  return results;
}

/** 先必应，结果太少再百度。 */
export async function serverSearch(query: string, options: { signal?: AbortSignal } = {}): Promise<ServerSearchResult[]> {
  const engines: Array<{ url: string; parse: (html: string) => ServerSearchResult[] }> = [
    { url: `https://cn.bing.com/search?q=${encodeURIComponent(query)}&ensearch=0`, parse: parseBingResults },
    { url: `https://www.baidu.com/s?wd=${encodeURIComponent(query)}`, parse: parseBaiduResults },
  ];
  let best: ServerSearchResult[] = [];
  for (const engine of engines) {
    try {
      const fetched = await serverFetch(engine.url, { signal: options.signal });
      const results = engine.parse(decodeText(fetched.body, fetched.contentType))
        .filter((item) => { try { return !isPrivateHostname(new URL(item.url).hostname); } catch { return false; } })
        .slice(0, 10);
      if (results.length > best.length) best = results;
      if (best.length >= 3) break;
    } catch (error) {
      if (options.signal?.aborted) throw error;
    }
  }
  return best;
}
