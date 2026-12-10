import { prisma } from "../../prisma";
import { getEphemeralValue, setEphemeralValue } from "../cache";
import { classifyJwxtError, JWXT_AUTH_EXPIRED_CODE } from "../jwxtErrors";
import { decryptJwxtSensitiveJson, encryptJwxtSensitiveJson } from "../jwxtSessionCrypto";
import { buildRedisKey } from "../redis";
import { HttpError } from "../../utils/response";

/**
 * 学校登录过期时，后台（拾小间、任务）用最近一次读到的教务数据。
 *
 * 学校统一认证的登录隔一阵就会过期，只有用户打开 App 时浏览器才能用保存的账号静默续上；
 * 拾小间早上在后台查的时候多半正好过期。课表、考试一学期里很少变，用上一次读到的足够提醒，
 * 不必为此去找用户。只替开着拾小间的人存，加密，30 天。
 */
export type AcademicFallbackKind = "schedule" | "exams";

const FALLBACK_TTL_MS = 30 * 86_400_000;
const PURPOSE = "agent-academic-fallback";

type Stored<T> = { savedAt: number; value: T };

function fallbackKey(kind: AcademicFallbackKind, userId: number) {
  return buildRedisKey("agent", "academic-fallback", kind, String(userId));
}

function isAuthExpired(error: unknown) {
  const classified = classifyJwxtError(error);
  return classified instanceof HttpError && classified.code === JWXT_AUTH_EXPIRED_CODE;
}

async function watchEnabled(userId: number) {
  const row = await prisma.agentWatch.findUnique({ where: { userId }, select: { enabled: true } }).catch(() => null);
  return Boolean(row?.enabled);
}

/** 读到了就记下（只替开着拾小间的人记）；失败不影响调用方。 */
export async function rememberAcademic(kind: AcademicFallbackKind, userId: number | null | undefined, value: unknown, now = Date.now()) {
  if (!userId || !Number.isSafeInteger(userId) || userId <= 0 || value == null) return;
  try {
    if (!(await watchEnabled(userId))) return;
    const context = `${kind}:${userId}`;
    await setEphemeralValue(fallbackKey(kind, userId), encryptJwxtSensitiveJson(PURPOSE, context, { savedAt: now, value }), FALLBACK_TTL_MS);
  } catch {
    // 记不下来只是少一份备用数据
  }
}

export async function recallAcademic<T>(kind: AcademicFallbackKind, userId: number): Promise<Stored<T> | null> {
  try {
    const raw = await getEphemeralValue(fallbackKey(kind, userId));
    if (!raw) return null;
    const { value } = decryptJwxtSensitiveJson<Stored<T>>(PURPOSE, `${kind}:${userId}`, raw);
    return value && Number.isFinite(value.savedAt) && value.value != null ? value : null;
  } catch {
    return null;
  }
}

export type AcademicFallbackContext = {
  userId: number;
  /** 后台读（没人能当场续登录）时为真：学校登录过期就改用上一次读到的。 */
  academicFallback?: boolean;
  /** 用了备用数据时，记下各项数据是什么时候读到的。 */
  academicDataAsOf?: { schedule?: number; exams?: number };
};

/**
 * 读教务数据：成功就顺手记下；后台读时学校登录过期，改用上一次读到的。
 * 前台（用户在用）照旧抛出过期，交给客户端静默恢复。
 */
export async function readAcademicWithFallback<T>(kind: AcademicFallbackKind, ctx: AcademicFallbackContext, load: () => Promise<T>): Promise<T> {
  try {
    const value = await load();
    void rememberAcademic(kind, ctx.userId, value);
    return value;
  } catch (error) {
    if (!ctx.academicFallback || !isAuthExpired(error)) throw error;
    const stored = await recallAcademic<T>(kind, ctx.userId);
    if (!stored) throw error;
    ctx.academicDataAsOf = { ...ctx.academicDataAsOf, [kind]: stored.savedAt };
    return stored.value;
  }
}
