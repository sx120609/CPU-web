import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { prisma } from "../prisma";

/**
 * 华为 Push Kit（v3）：用服务账号密钥签 JWT，发实况窗消息（push-type 7）。密钥文件放在服务器上，
 * 后台只存路径。文档：developer.huawei.com 的「基于服务账号生成鉴权令牌」「推送实况窗消息」。
 */
export type HarmonyLiveViewMode = "off" | "admin" | "on";
export type HarmonyLiveViewConfig = {
  /** Who is offered the live view: nobody, administrators and testers (before Huawei's formal approval), everyone. */
  mode: HarmonyLiveViewMode;
  /** Accounts offered it like administrators: whoever tests on a borrowed phone. */
  testers: number[];
  /** The service account key file on this server. Empty: the app keeps its live view up to date itself. */
  keyPath: string;
  /** Sends messages marked as test ones, all Huawei allows before the formal approval. */
  testMessage: boolean;
  configured: boolean;
};
export type HarmonyServiceAccount = { projectId: string; keyId: string; subAccount: string; privateKey: string };
export type HarmonyPushResult = { ok: boolean; retry: boolean; tokenInvalid: boolean; unknown: boolean; detail: string };

const KEYS = { mode: "harmonyLiveView.mode", keyPath: "harmonyLiveView.keyPath", testMessage: "harmonyLiveView.testMessage", testers: "harmonyLiveView.testers" } as const;
const TOKEN_AUDIENCE = "https://oauth-login.cloud.huawei.com/oauth2/v3/token";
const TOKEN_LIFE_S = 3600;

function testersOf(value: unknown): number[] {
  try {
    const list = JSON.parse(String(value ?? "[]")) as unknown;
    return Array.isArray(list) ? list.filter((id): id is number => Number.isSafeInteger(id) && (id as number) > 0) : [];
  } catch { return []; }
}

function modeOf(value: unknown): HarmonyLiveViewMode {
  return value === "on" || value === "admin" ? value : "off";
}

export async function getHarmonyLiveViewConfig(): Promise<HarmonyLiveViewConfig> {
  const rows = await prisma.siteSetting.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const keyPath = String(values.get(KEYS.keyPath) ?? process.env.HUAWEI_PUSH_KEY_PATH ?? "").trim();
  return {
    mode: modeOf(values.get(KEYS.mode) ?? process.env.HARMONY_LIVE_VIEW_MODE),
    testers: testersOf(values.get(KEYS.testers)),
    keyPath,
    testMessage: (values.get(KEYS.testMessage) ?? "true") === "true",
    configured: Boolean(keyPath),
  };
}

export function parseServiceAccount(raw: string): HarmonyServiceAccount {
  let value: Record<string, unknown>;
  try { value = JSON.parse(raw) as Record<string, unknown>; } catch { throw new Error("服务账号密钥文件不是 JSON"); }
  const text = (key: string) => (typeof value[key] === "string" ? (value[key] as string).trim() : "");
  const account = { projectId: text("project_id"), keyId: text("key_id"), subAccount: text("sub_account"), privateKey: text("private_key") };
  if (!account.projectId || !account.keyId || !account.subAccount || !account.privateKey) throw new Error("服务账号密钥文件缺少字段");
  if (!/^\d{1,40}$/.test(account.projectId)) throw new Error("服务账号密钥文件的 project_id 无效");
  let key: crypto.KeyObject;
  try { key = crypto.createPrivateKey(account.privateKey); } catch { throw new Error("服务账号私钥无法读取"); }
  if (key.asymmetricKeyType !== "rsa") throw new Error("服务账号私钥必须是 RSA");
  return account;
}

/**
 * Testers as the administrator writes them: login names (学号), or #id. Each must be an account;
 * a login name used at two schools stands for both.
 */
export async function resolveTesters(entries: string[]) {
  const ids = new Set<number>();
  for (const raw of entries) {
    const entry = raw.trim();
    if (!entry) continue;
    const byId = /^#(\d{1,10})$/.exec(entry);
    const users = byId
      ? await prisma.user.findMany({ where: { id: Number(byId[1]) }, select: { id: true } })
      : await prisma.user.findMany({ where: { username: entry }, select: { id: true } });
    if (!users.length) throw new Error(`找不到账号 ${entry}`);
    for (const user of users) ids.add(user.id);
  }
  if (ids.size > 50) throw new Error("测试账号最多 50 个");
  return [...ids].sort((a, b) => a - b);
}

/** The testers as the admin pane lists them. */
export async function describeTesters(ids: number[]) {
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, nickname: true } }) : [];
  return users.map((user) => ({ id: user.id, username: user.username, nickname: user.nickname }));
}

export async function saveHarmonyLiveViewConfig(input: { mode: HarmonyLiveViewMode; keyPath: string; testMessage: boolean; testers?: string[] }) {
  const keyPath = input.keyPath.trim();
  if (keyPath) {
    let raw: string;
    try { raw = await readFile(keyPath, "utf8"); } catch { throw new Error("服务器上读不到这个密钥文件"); }
    parseServiceAccount(raw);
  }
  const entries: Array<[string, string]> = [[KEYS.mode, modeOf(input.mode)], [KEYS.keyPath, keyPath], [KEYS.testMessage, String(input.testMessage)]];
  if (input.testers) entries.push([KEYS.testers, JSON.stringify(await resolveTesters(input.testers))]);
  await prisma.$transaction(entries.map(([key, value]) => prisma.siteSetting.upsert({ where: { key }, create: { key, value }, update: { value } })));
  accountCache = undefined;
  return getHarmonyLiveViewConfig();
}

let accountCache: { path: string; account: HarmonyServiceAccount } | undefined;
async function serviceAccount(path: string) {
  if (accountCache?.path === path) return accountCache.account;
  const account = parseServiceAccount(await readFile(path, "utf8"));
  accountCache = { path, account };
  return account;
}

export function signPushToken(account: HarmonyServiceAccount, nowSeconds: number) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
  const body = `${part({ kid: account.keyId, typ: "JWT", alg: "PS256" })}.${part({
    aud: TOKEN_AUDIENCE, iss: account.subAccount, iat: nowSeconds, exp: nowSeconds + TOKEN_LIFE_S })}`;
  const signature = crypto.sign("sha256", Buffer.from(body, "utf8"), {
    key: account.privateKey, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 });
  return `${body}.${signature.toString("base64url")}`;
}

let tokenCache: { keyId: string; token: string; until: number } | undefined;
function pushToken(account: HarmonyServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  if (tokenCache?.keyId === account.keyId && tokenCache.until > now) return tokenCache.token;
  const token = signPushToken(account, now);
  tokenCache = { keyId: account.keyId, token, until: now + TOKEN_LIFE_S - 600 };
  return token;
}

/** What Push Kit's answer means for the sender. */
export function pushOutcome(status: number, body: unknown): HarmonyPushResult {
  const value = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const code = String(value.code ?? "");
  const detail = `${status} ${code} ${String(value.msg ?? "")}`.trim().slice(0, 300);
  const result = (ok: boolean, retry = false, tokenInvalid = false): HarmonyPushResult => ({ ok, retry, tokenInvalid, unknown: false, detail });
  if (status === 200 && code === "80000000") return result(true);
  // One token a message, so a partial success is that token refused.
  if (code === "80300007" || (code === "80100000" && /token/i.test(detail))) return result(false, false, true);
  if (code === "80200005") return result(false, true);
  return result(false, status === 429 || status >= 500 || code === "81000001");
}

export async function sendLiveViewMessage(config: HarmonyLiveViewConfig, token: string, payload: unknown, ttlSeconds: number): Promise<HarmonyPushResult> {
  const account = await serviceAccount(config.keyPath);
  let response: Response;
  try {
    response = await fetch(`https://push-api.cloud.huawei.com/v3/${account.projectId}/messages:send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${pushToken(account)}`, "push-type": "7" },
      body: JSON.stringify({
        payload, target: { token: [token] },
        pushOptions: { ttl: Math.max(60, Math.min(86_400, Math.floor(ttlSeconds))), ...(config.testMessage ? { testMessage: true } : {}) },
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    // The request may have arrived: the sender must not assume either way.
    return { ok: false, retry: true, tokenInvalid: false, unknown: true, detail: String((error as Error)?.message ?? error).slice(0, 300) };
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.status === 401) tokenCache = undefined;
  return pushOutcome(response.status, body);
}
