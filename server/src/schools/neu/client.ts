import crypto from "node:crypto";
import { PathCookieJar as CookieJar, type PathCookieJarJson } from "../njmu/cookies";
import {
  deleteEphemeralValue,
  getEphemeralValue,
  jwxtPendingKey,
  jwxtSessionKey,
  runWithDistributedLock,
  setEphemeralValue,
} from "../../services/cache";
import { decryptJwxtSensitiveJson, encryptJwxtSensitiveJson } from "../../services/jwxtSessionCrypto";
import { Errors, HttpError } from "../../utils/response";

/**
 * 东北大学：教务（jwxt.neu.edu.cn，金智 EMAP）只在校内网，外网经 WebVPN（webvpn.neu.edu.cn，WRD wengine）访问。
 * WebVPN 把内网地址写成 /http/<IV 十六进制><AES-128-CFB 加密的主机名>/路径；登录 WebVPN 要先过统一身份认证
 * （pass.neu.edu.cn，同样经 WebVPN 打开）。登录后 WebVPN 在它那边替我们保存各内网站点的 cookie，
 * 这里只需要保存 webvpn.neu.edu.cn 自己的 cookie；进教务时统一认证在 WebVPN 那边已登录，换票自动完成。
 */

export const NEU_TOKEN_PREFIX = "neu_";
const VPN_HOST = "webvpn.neu.edu.cn";
const VPN_ORIGIN = `https://${VPN_HOST}`;
/** wengine 的主机名加密：密钥和 IV 相同，写在 WebVPN 页面脚本里。 */
const VPN_KEY = Buffer.from("b0A58a69394ce73@", "utf8");
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const REQUEST_TIMEOUT_MS = 20_000;

/** 统一认证页面里写死的公钥（tpass/comm/neu/js/login_neu_new.js），用 JSEncrypt 加密「学号+密码」。 */
const PASS_PUBLIC_KEY = "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAnjA28DLKXZzxbKmo9/1WkVLf1mr+wtLXLXt6sC4WiBCtsbzF5ewm7ARZeAdS3iZtqlYPn6IcUoOw42H8nAK/tfFcIb6dZ1K0atn0U39oWCGPzYuKtLJeMuNZiDXVuAXtojrckOjLW9B3gUnaNGLuIx0fYe66l0o9WjU2cGLNZQfiIxs2h00z1EA9IdSnVxiVQWSD+lsP3JZXh2TT287la4Y4603SQNKTK/QvXfcmccwTEd1IW6HwGxD6QrkInBiHisKWxmveN7UDSaQRZ/J97G0YC32pD38WT53izXeK0p/kU/X37VP555um1wVWFvPIuc9I7gMP1+hq5a+X6c++tQIDAQAB";

const PENDING_TTL_MS = 15 * 60_000;
/** WebVPN 会话闲置一段时间就失效；过期后由网站的静默恢复重新登录。 */
const SESSION_TTL_MS = 24 * 60 * 60_000;

export function isNeuToken(token: string | null | undefined) {
  return typeof token === "string" && token.startsWith(NEU_TOKEN_PREFIX);
}

function newId() {
  return `${NEU_TOKEN_PREFIX}${crypto.randomBytes(24).toString("hex")}`;
}

// ============ WebVPN 地址 ============

/** 内网主机名（可带端口）加密成 WebVPN 路径里的那一段。 */
export function encryptVpnHost(host: string) {
  const [name, port] = host.split(":");
  const cipher = crypto.createCipheriv("aes-128-cfb", VPN_KEY, VPN_KEY);
  const encrypted = Buffer.concat([cipher.update(name, "utf8"), cipher.final()]).toString("hex");
  return `${VPN_KEY.toString("hex")}${encrypted}${port ? `-${port}` : ""}`;
}

export function decryptVpnHost(segment: string) {
  const match = segment.match(/^([0-9a-f]{32})([0-9a-f]+)(?:-(\d+))?$/u);
  if (!match || match[1] !== VPN_KEY.toString("hex")) return "";
  const decipher = crypto.createDecipheriv("aes-128-cfb", VPN_KEY, VPN_KEY);
  const host = Buffer.concat([decipher.update(Buffer.from(match[2], "hex")), decipher.final()]).toString("utf8");
  return match[3] ? `${host}:${match[3]}` : host;
}

/** 校内地址只放行学校自己的域名和 IP 段，别让跳转把请求带到别处。 */
function isCampusHost(host: string) {
  const name = host.split(":")[0];
  return name === "neu.edu.cn" || name.endsWith(".neu.edu.cn") || /^(219\.216|202\.118|210\.30)\.\d+\.\d+$/u.test(name);
}

/** 校内网址 → 经 WebVPN 访问的网址。 */
export function vpnUrl(innerUrl: string) {
  const url = new URL(innerUrl);
  if (url.host === VPN_HOST) return url.toString();
  if (!isCampusHost(url.host)) throw Errors.badGateway("东北大学 WebVPN 跳到了未知地址");
  const scheme = url.protocol.replace(":", "");
  return `${VPN_ORIGIN}/${scheme}/${encryptVpnHost(url.host)}${url.pathname}${url.search}`;
}

/** WebVPN 网址里的内网主机名和路径；不是经 WebVPN 的内网地址时为 null。 */
export function innerTarget(url: URL): { host: string; path: string } | null {
  if (url.host !== VPN_HOST) return null;
  const match = url.pathname.match(/^\/(https?)\/([0-9a-f]+(?:-\d+)?)(\/.*)?$/u);
  if (!match) return null;
  const host = decryptVpnHost(match[2]);
  return host ? { host, path: match[3] || "/" } : null;
}

const JW_HOST = "jwxt.neu.edu.cn";
const PASS_HOST = "pass.neu.edu.cn";
const VPN_LOGIN = `${VPN_ORIGIN}/login`;
const JW_BASE = `${VPN_ORIGIN}/http/${encryptVpnHost(JW_HOST)}/jwapp/sys`;
/** 教务首页：进这一页时教务找统一认证换票。 */
const JW_HOME = `${JW_BASE}/homeapp/home/index.html?av=&contextPath=/jwapp`;

// ============ 带 cookie 的请求 ============

type Hop = { status: number; url: URL; location: string; body: string; contentType: string };

type RequestInit = {
  form?: Record<string, string>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
};

async function request(jar: CookieJar, url: string, init: RequestInit = {}): Promise<Hop> {
  const target = new URL(vpnUrl(url));
  const headers = new Headers(init.headers);
  headers.set("User-Agent", UA);
  if (!headers.has("Accept")) headers.set("Accept", "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8");
  headers.set("Accept-Language", "zh-CN,zh;q=0.9");
  const cookie = jar.serializeFor(target);
  if (cookie) headers.set("Cookie", cookie);
  let body: string | undefined;
  if (init.form) {
    headers.set("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
    body = new URLSearchParams(init.form).toString();
  }
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(target, {
      method: body !== undefined ? "POST" : "GET",
      headers,
      body,
      redirect: "manual",
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    throw Errors.badGateway("东北大学 WebVPN 暂时连不上，请稍后重试");
  }
  jar.ingest(res.headers.getSetCookie?.() ?? res.headers.get("set-cookie"), target.host, target.pathname);
  const location = res.headers.get("location") || "";
  const text = await res.text();
  if (res.status >= 502) throw Errors.badGateway("东北大学教务暂时不可用，请稍后重试");
  return {
    status: res.status,
    url: target,
    location: location ? new URL(location, target).toString() : "",
    body: text,
    contentType: res.headers.get("content-type") || "",
  };
}

async function follow(jar: CookieJar, first: Hop, signal?: AbortSignal, max = 12): Promise<Hop> {
  let hop = first;
  for (let i = 0; i < max && hop.status >= 300 && hop.status < 400 && hop.location; i++) {
    hop = await request(jar, hop.location, { signal });
  }
  return hop;
}

async function getPage(jar: CookieJar, url: string, signal?: AbortSignal) {
  return follow(jar, await request(jar, url, { signal }), signal);
}

function decodeHtml(value: string) {
  return value.replace(/&amp;/gu, "&").replace(/&quot;/gu, "\"").replace(/&#39;/gu, "'").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">");
}

// ============ 统一认证 ============

export type PassLoginForm = { action: string; lt: string; execution: string };

/** 统一认证登录页（经 WebVPN）里的账号密码表单 loginForm。 */
export function parsePassLoginForm(html: string): PassLoginForm | null {
  const action = html.match(/<form[^>]*id="loginForm"[^>]*action="([^"]+)"/u)?.[1]
    ?? html.match(/<form[^>]*action="([^"]+)"[^>]*id="loginForm"/u)?.[1];
  const lt = html.match(/name="lt"[^>]*value="([^"]*)"/u)?.[1] ?? html.match(/id="lt"[^>]*value="([^"]*)"/u)?.[1];
  const execution = html.match(/name="execution"[^>]*value="([^"]*)"/u)?.[1];
  if (!action || !lt || !execution) return null;
  return { action: decodeHtml(action), lt: decodeHtml(lt), execution: decodeHtml(execution) };
}

/** 登录失败时统一认证把提示写在 span#errormsghide 里（span#errormsg 是写死的模板，不算）。 */
export function parsePassError(html: string) {
  const raw = html.match(/id="errormsghide"[^>]*>([\s\S]*?)<\/span>/u)?.[1] ?? "";
  return decodeHtml(raw.replace(/<[^>]+>/gu, " ")).replace(/\s+/gu, " ").trim();
}

/** 统一认证页面的 JSEncrypt：RSA PKCS#1 v1.5，结果 base64。 */
export function encryptPassCredentials(username: string, password: string) {
  return crypto.publicEncrypt(
    { key: `-----BEGIN PUBLIC KEY-----\n${PASS_PUBLIC_KEY}\n-----END PUBLIC KEY-----`, padding: crypto.constants.RSA_PKCS1_PADDING },
    Buffer.from(`${username}${password}`, "utf8"),
  ).toString("base64");
}

function isPassLoginPage(hop: Hop) {
  return innerTarget(hop.url)?.host === PASS_HOST && /id="loginForm"/u.test(hop.body);
}

/** 落在教务的页面上（不是统一认证、不是 WebVPN 自己的登录页）。 */
function isOnJwxt(hop: Hop) {
  return innerTarget(hop.url)?.host === JW_HOST && hop.status === 200;
}

// ============ 待完成的登录、已登录的会话 ============

type PendingLogin = { jar: PathCookieJarJson; form: PassLoginForm };

type Session = {
  username: string;
  jar: PathCookieJarJson;
  /** 打开过的 EMAP 应用：每个应用第一次调接口前要先打开它的首页，教务才认这个应用的权限。 */
  apps: string[];
  createdAt: number;
};

async function savePending(id: string, pending: PendingLogin) {
  await setEphemeralValue(jwxtPendingKey(id), encryptJwxtSensitiveJson("neu-pending", id, pending), PENDING_TTL_MS);
}

async function loadPending(id: string): Promise<PendingLogin | null> {
  if (!isNeuToken(id)) return null;
  const raw = await getEphemeralValue(jwxtPendingKey(id));
  if (!raw) return null;
  try {
    return decryptJwxtSensitiveJson<PendingLogin>("neu-pending", id, raw).value;
  } catch {
    return null;
  }
}

async function saveSession(token: string, session: Session) {
  await setEphemeralValue(jwxtSessionKey(token), encryptJwxtSensitiveJson("neu-session", token, session), SESSION_TTL_MS);
}

export async function loadSession(token: string | null | undefined): Promise<Session | null> {
  if (!token || !isNeuToken(token)) return null;
  const raw = await getEphemeralValue(jwxtSessionKey(token));
  if (!raw) return null;
  try {
    return decryptJwxtSensitiveJson<Session>("neu-session", token, raw).value;
  } catch {
    return null;
  }
}

// ============ 登录 ============

export type NeuLoginAttempt = {
  ok: boolean;
  token?: string;
  authenticatedUsername?: string;
  error?: string;
  needCaptcha?: boolean;
};

async function openLoginPage(jar: CookieJar, signal?: AbortSignal) {
  const page = await getPage(jar, VPN_LOGIN, signal);
  const form = parsePassLoginForm(page.body);
  if (!form) throw Errors.badGateway("东北大学统一认证登录页无法识别，请稍后重试");
  return form;
}

export async function beginLogin(signal?: AbortSignal) {
  const jar = new CookieJar();
  const form = await openLoginPage(jar, signal);
  const pendingId = newId();
  await savePending(pendingId, { jar: jar.toJson(), form });
  return { pendingId, needCaptcha: false };
}

/** WebVPN 已登录之后进教务：打开教务首页，统一认证在 WebVPN 那边已有登录，换票自动完成。 */
async function enterJwxt(jar: CookieJar, signal?: AbortSignal) {
  const landed = await getPage(jar, JW_HOME, signal);
  if (isOnJwxt(landed)) return true;
  const inner = innerTarget(landed.url);
  console.warn(`[neu] 进教务失败：停在 ${inner ? `${inner.host}${inner.path.split("?")[0]}` : landed.url.pathname}（${landed.status}）`);
  return false;
}

export async function submitLogin(args: { pendingId: string; username: string; password: string; captcha?: string }, signal?: AbortSignal): Promise<NeuLoginAttempt> {
  const pending = await loadPending(args.pendingId);
  if (!pending) return { ok: false, error: "登录会话已过期，请刷新页面重试" };
  const username = String(args.username || "").trim();
  const password = String(args.password || "");
  const jar = CookieJar.fromJson(pending.jar);
  const form: Record<string, string> = {
    rsa: encryptPassCredentials(username, password),
    ul: String(username.length),
    pl: String(password.length),
    lt: pending.form.lt,
    execution: pending.form.execution,
    _eventId: "submit",
    t_un: "",
    t_pd: "",
    t_c: "",
  };
  const action = new URL(pending.form.action, VPN_ORIGIN).toString();
  const posted = await request(jar, action, { form, headers: { Referer: action, Origin: VPN_ORIGIN }, signal });
  if (posted.status >= 300 && posted.status < 400 && posted.location) {
    await deleteEphemeralValue(jwxtPendingKey(args.pendingId)).catch(() => undefined);
    const landed = await follow(jar, posted, signal);
    if (isPassLoginPage(landed)) return { ok: false, error: parsePassError(landed.body) || "东北大学统一认证没有通过，请重试" };
    if (!await enterJwxt(jar, signal)) return { ok: false, error: "已通过统一认证，但进入东北大学教务失败，请稍后重试" };
    const token = newId();
    await saveSession(token, { username, jar: jar.toJson(), apps: [], createdAt: Date.now() });
    return { ok: true, token, authenticatedUsername: username };
  }
  // 失败时回到登录页，lt 和 execution 都换了新的。
  const next = parsePassLoginForm(posted.body);
  const message = parsePassError(posted.body);
  if (!next) {
    // 不是登录页：可能是新设备要短信二次认证，这一步还没接。
    console.warn(`[neu] 统一认证返回了未识别的页面（${posted.status}，${posted.body.length} 字节）`);
    return { ok: false, error: /二次认证|验证码/u.test(posted.body) ? "东北大学统一认证要求短信二次认证，暂不支持，请稍后重试" : "东北大学统一认证返回了无法识别的页面，请稍后重试" };
  }
  await savePending(args.pendingId, { jar: jar.toJson(), form: next });
  return { ok: false, error: message || "学号或密码错误" };
}

export async function logout(token: string) {
  if (!isNeuToken(token)) return false;
  await deleteEphemeralValue(jwxtSessionKey(token));
  return true;
}

// ============ 已登录后访问教务 ============

function expired(): HttpError {
  return Errors.unauthorized("东北大学教务登录已过期，请重新登录");
}

/** 教务会话没了但 WebVPN 和统一认证还活着：重新进一次教务首页换票。 */
async function renew(token: string, signal?: AbortSignal) {
  const lockId = crypto.createHash("sha256").update(token).digest("hex");
  const locked = await runWithDistributedLock(`neu-session:${lockId}`, 30_000, async () => {
    const session = await loadSession(token);
    if (!session) return false;
    const jar = CookieJar.fromJson(session.jar);
    const okay = await enterJwxt(jar, signal);
    if (okay) await saveSession(token, { ...session, jar: jar.toJson(), apps: [] });
    return okay;
  });
  return locked.acquired ? Boolean(locked.result) : true;
}

/** 被送去登录：WebVPN 自己的登录、统一认证，或教务的 401。 */
function needsLogin(hop: Hop) {
  if (hop.status === 401) return true;
  if (hop.status >= 300 && hop.status < 400) return true;
  const inner = innerTarget(hop.url);
  return !inner || inner.host !== JW_HOST;
}

function parseJson(hop: Hop): unknown | undefined {
  if (hop.status !== 200) return undefined;
  const text = hop.body.trim();
  if (!text.startsWith("{") && !text.startsWith("[")) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** EMAP 的错误：{ code: "非 0", msg }。 */
function emapError(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const { code, msg } = value as { code?: unknown; msg?: unknown };
  if (code === undefined || code === null || String(code) === "0") return "";
  return String(msg || "").trim() || `错误 ${String(code)}`;
}

const AJAX_HEADERS = { Accept: "application/json, text/javascript, */*; q=0.01", "X-Requested-With": "XMLHttpRequest" };

/** 应用页面里 _JW_INIT_CONFIG 的 appId（例如 kbapp 的 6883517876394898）。 */
export function parseEmapAppId(html: string) {
  return html.match(/"appId"\s*:\s*"(\d+)"/u)?.[1] ?? "";
}

/**
 * 打开一个 EMAP 应用：只打开页面时接口一律 403，要像页面脚本那样再取一次应用配置
 * （funauthapp/api/getAppConfig/{app}-{appId}.do），教务才在会话里记下这个应用的权限。
 */
async function openApp(jar: CookieJar, app: string, signal?: AbortSignal) {
  const page = await getPage(jar, `${JW_BASE}/${app}/*default/index.do`, signal);
  if (!isOnJwxt(page)) return false;
  const appId = parseEmapAppId(page.body);
  if (!appId) {
    console.warn(`[neu] 应用 ${app} 的页面里没有 appId`);
    return false;
  }
  const headers = { ...AJAX_HEADERS, Referer: `${JW_BASE}/${app}/*default/index.do` };
  const config = await request(jar, `${JW_BASE}/funauthapp/api/getAppConfig/${app}-${appId}.do?v=${Math.random()}`, { headers, signal });
  if (parseJson(config) === undefined) return false;
  // 页面随后设置公共服务（jwpubapp）用的角色，学期表这类公共接口要它。
  await request(jar, `${JW_BASE}/jwpubapp/pub/setJwCommonAppRole.do`, { form: {}, headers, signal }).catch(() => undefined);
  return true;
}

export type EmapCall = {
  /** 接口所在的应用：/jwapp/sys/{app}/{path}。 */
  app: string;
  path: string;
  form?: Record<string, string>;
  /** 调用前要打开的应用页面；公共服务（jwpubapp、kbbpapp）没有自己的页面，借用调它的那个应用。默认就是 app。 */
  via?: string;
};

/**
 * 以已登录身份调用 EMAP 接口，返回解析好的 JSON。
 * 应用页面没打开过先打开一次；会话过期先静默换票再试，还不行就是登录过期。
 */
export async function emapPost<T = unknown>(token: string, call: EmapCall, signal?: AbortSignal): Promise<T> {
  const via = call.via ?? call.app;
  for (let attempt = 0; attempt < 3; attempt++) {
    const session = await loadSession(token);
    if (!session) throw expired();
    const jar = CookieJar.fromJson(session.jar);
    let apps = session.apps ?? [];
    if (!apps.includes(via)) {
      if (!await openApp(jar, via, signal)) {
        if (attempt === 0 && await renew(token, signal)) continue;
        throw expired();
      }
      apps = [...apps, via];
    }
    const hop = await request(jar, `${JW_BASE}/${call.app}/${call.path}`, {
      form: call.form ?? {},
      headers: { ...AJAX_HEADERS, Referer: `${JW_BASE}/${via}/*default/index.do` },
      signal,
    });
    const json = parseJson(hop);
    if (json !== undefined) {
      await saveSession(token, { ...session, jar: jar.toJson(), apps });
      const error = emapError(json);
      if (error) throw Errors.badGateway(`东北大学教务：${error}`);
      return json as T;
    }
    if (hop.status >= 400 && hop.status !== 401 && hop.status !== 403) throw Errors.badGateway("东北大学教务暂时不可用，请稍后重试");
    // 返回了网页而不是数据：多半是应用权限没建立或会话过期，重开应用、必要时换票后再试。
    if (!needsLogin(hop) && attempt === 0) {
      await saveSession(token, { ...session, jar: jar.toJson(), apps: apps.filter((item) => item !== via) });
      continue;
    }
    if (attempt < 2 && await renew(token, signal)) continue;
    throw expired();
  }
  throw expired();
}

/** EMAP 列表接口：datas.{name}.rows。 */
export function emapRows(value: unknown, name: string): Array<Record<string, unknown>> {
  const datas = (value as { datas?: Record<string, unknown> } | null)?.datas;
  const block = datas?.[name];
  const list = Array.isArray(block) ? block : (block as { rows?: unknown } | undefined)?.rows;
  return Array.isArray(list) ? list.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item)) : [];
}

/** EMAP 接口：datas.{name}（对象）。 */
export function emapData<T = Record<string, unknown>>(value: unknown, name: string): T | undefined {
  const datas = (value as { datas?: Record<string, unknown> } | null)?.datas;
  return datas?.[name] as T | undefined;
}
