/**
 * 节点浏览器能去哪：只有公网的 http(s) 网页。本机、局域网地址和主站自己不行——
 * 被网页里的文字带偏的模型不该摸到用户的路由器后台、本机服务，站内数据另有带授权的工具。
 * 桌面端里有一份同样的检查（desktop/electron/personal-node-policy.ts），这里先拦一道。
 */

const PRIVATE_V4 = [
  /^0\./u, /^10\./u, /^127\./u, /^169\.254\./u, /^192\.168\./u,
  /^172\.(?:1[6-9]|2\d|3[01])\./u, /^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./u,
];

export function isPrivateHostname(hostname: string) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/gu, "").replace(/\.$/u, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/u.test(host)) return PRIVATE_V4.some((pattern) => pattern.test(host));
  // 纯数字、十六进制写法的地址浏览器也认，一律不放
  if (/^(?:0x[\da-f]+|\d+)$/iu.test(host)) return true;
  if (host.includes(":")) {
    return host === "::" || host === "::1" || /^f[cd]/u.test(host) || /^fe[89ab]/u.test(host) || host.startsWith("::ffff:");
  }
  return !host.includes(".");
}

export type NodeUrlCheck = { ok: true; url: string } | { ok: false; message: string };

export function checkNodeBrowserUrl(input: string, options: { siteHosts?: string[] } = {}): NodeUrlCheck {
  let url: URL;
  try {
    url = new URL(String(input || "").trim());
  } catch {
    return { ok: false, message: "网址格式不对，要写完整的 https:// 开头的地址" };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, message: "只能打开 http 或 https 网页" };
  if (url.username || url.password) return { ok: false, message: "网址里不能带账号密码" };
  if (isPrivateHostname(url.hostname)) return { ok: false, message: "不能打开本机或局域网里的地址" };
  const host = url.hostname.toLowerCase();
  if ((options.siteHosts ?? []).some((site) => site && (host === site || host.endsWith(`.${site}`)))) {
    return { ok: false, message: "站内的内容请用站内工具查，不用打开网页" };
  }
  if (url.href.length > 2_000) return { ok: false, message: "网址太长" };
  return { ok: true, url: url.href };
}
