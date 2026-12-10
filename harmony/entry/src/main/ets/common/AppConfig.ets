export const APP_NAME = '药大拾间';
export const APP_URL = 'https://cputime.cn/home?client=harmony-app&appVersionCode=37&appVersionName=3.5.0';
export const APP_HOST = 'cputime.cn';
/** The site without the `/home` start path and client query: what a link sent to someone else is built on. */
export const APP_ORIGIN = 'https://cputime.cn';
export const VERSION_CODE = 37;
export const VERSION_NAME = '3.5.0';
export const USER_AGENT_SUFFIX = `CPUWebHarmonyApp/${VERSION_CODE} CPUWebHarmonyAppVersion/${VERSION_NAME}`;
const PAYMENT_HOST = 'pay.kaipay.cn';

function protocolOf(input: string): string {
  const trimmed = input.trim().toLowerCase();
  const schemeEnd = trimmed.indexOf('://');
  return schemeEnd > 0 ? trimmed.substring(0, schemeEnd + 1) : '';
}

function hostOf(input: string): string {
  const trimmed = input.trim();
  const schemeEnd = trimmed.indexOf('://');
  if (schemeEnd <= 0) return '';
  const rest = trimmed.substring(schemeEnd + 3);
  let end = rest.length;
  const slash = rest.indexOf('/');
  const query = rest.indexOf('?');
  const hash = rest.indexOf('#');
  if (slash >= 0 && slash < end) end = slash;
  if (query >= 0 && query < end) end = query;
  if (hash >= 0 && hash < end) end = hash;
  const authority = rest.substring(0, end);
  if (authority.includes('@')) return '';
  const parts = authority.split(':');
  if (parts.length > 2 || (parts.length === 2 && parts[1] !== '443')) return '';
  return parts[0].toLowerCase();
}

export function isInternalUrl(url: string): boolean {
  const host = hostOf(url);
  return protocolOf(url) === 'https:' && (host === APP_HOST || host === PAYMENT_HOST);
}

export function isAppOrigin(url: string): boolean {
  return protocolOf(url) === 'https:' && hostOf(url) === APP_HOST;
}

export function isHttpUrl(url: string): boolean {
  const protocol = protocolOf(url);
  return protocol === 'http:' || protocol === 'https:';
}

export function isSupportedExternalUrl(url: string): boolean {
  if (isHttpUrl(url)) return true;
  const normalized = (url ?? '').trim().toLowerCase();
  return normalized.startsWith('tel:') || normalized.startsWith('mailto:') || normalized.startsWith('sms:');
}

function queryValue(input: string, name: string): string {
  const question = input.indexOf('?');
  if (question < 0) return '';
  const hash = input.indexOf('#', question);
  const query = input.substring(question + 1, hash >= 0 ? hash : input.length);
  const pairs = query.split('&');
  for (let index = 0; index < pairs.length; index += 1) {
    const pair = pairs[index];
    const equals = pair.indexOf('=');
    let key = '';
    try {
      key = decodeURIComponent(equals >= 0 ? pair.substring(0, equals) : pair);
    } catch (_) {
      continue;
    }
    if (key !== name) continue;
    try {
      return decodeURIComponent(equals >= 0 ? pair.substring(equals + 1) : '');
    } catch (_) {
      return '';
    }
  }
  return '';
}

export function destinationUrlForDeepLink(uri?: string): string {
  const raw = (uri ?? '').trim();
  if (protocolOf(raw) !== 'cpuweb:' || hostOf(raw) !== 'schedule') return '';

  let target = APP_URL;
  target += '&source=widget&week=current';
  const semester = queryValue(raw, 'widgetSemester').trim();
  if (/^\d{4}-\d{4}-[12]$/.test(semester)) {
    target += `&widgetSemester=${encodeURIComponent(semester)}`;
  }
  const week = Number(queryValue(raw, 'widgetWeek'));
  if (Number.isInteger(week) && week >= 1 && week <= 64) {
    target += `&widgetWeek=${week}`;
  }
  return target;
}

// 在 App 中打开：站内链接分享到 App 外打开时，网页用 `cpuweb://open?path=/forum/topic/1` 唤起 App。
// 只接受站内路径；登录、注册页和接口不打开。
export function sharedPagePathForDeepLink(uri?: string): string {
  const raw = (uri ?? '').trim();
  if (protocolOf(raw) !== 'cpuweb:' || hostOf(raw) !== 'open') return '';
  const path = queryValue(raw, 'path').trim();
  if (!path.startsWith('/') || path.startsWith('//') || path.indexOf('\\') >= 0 || path.length > 1024) return '';
  for (let index = 0; index < path.length; index += 1) {
    const code = path.charCodeAt(index);
    if (code < 0x20 || code === 0x7f) return '';
  }
  let pathname = path;
  const query = pathname.indexOf('?');
  if (query >= 0) pathname = pathname.substring(0, query);
  const hash = pathname.indexOf('#');
  if (hash >= 0) pathname = pathname.substring(0, hash);
  const blocked: string[] = ['/login', '/register', '/api'];
  if (blocked.some((prefix: string) => pathname === prefix || pathname.startsWith(prefix + '/'))) return '';
  return path;
}

// Pages that own their navigation: the shell hides its top bar and tab bar for them, as the
// Android (`PageChrome`) and iOS (`NativePageChrome`) shells do. 药苑之声 is a separate app
// with its own header and a 返回主站 button.
const PAGE_NAVIGATION_PREFIXES: string[] = ['/services/tools/voicehub', '/voicehub'];

export function pageOwnsNavigation(urlOrPath: string): boolean {
  let path = urlOrPath.trim();
  const schemeEnd = path.indexOf('://');
  if (schemeEnd > 0) {
    if (!isAppOrigin(path)) return false;
    const rest = path.substring(schemeEnd + 3);
    const slash = rest.indexOf('/');
    path = slash >= 0 ? rest.substring(slash) : '/';
  }
  const query = path.indexOf('?');
  if (query >= 0) path = path.substring(0, query);
  const hash = path.indexOf('#');
  if (hash >= 0) path = path.substring(0, hash);
  return PAGE_NAVIGATION_PREFIXES.some((prefix: string) => path === prefix || path.startsWith(prefix + '/'));
}
