import { personalNodeSupports, requestPersonalNode } from "../personalNode/hub";
import { scheduleWidgetSessions } from "../scheduleWidgetSession";

/** 同一个人隔这么久才让电脑续一次教务登录，免得连着登录让学校要验证码。 */
const NODE_RECOVER_GAP_MS = 30 * 60_000;
const nodeRecoverAt = new Map<number, number>();

/**
 * 学校登录过期时，让本人电脑上的拾间节点在主站标签里用本机保存的教务账号续一次（桌面端 0.3.36 起）。
 * 续上后服务端记下新的教务会话，接着就能读到最新的课表和考试；电脑不在线、没保存账号就算了。
 */
export async function recoverJwxtViaNode(userId: number, now = new Date()): Promise<boolean> {
  if (!personalNodeSupports(userId, "jwxt.recover")) return false;
  if (now.getTime() - (nodeRecoverAt.get(userId) ?? 0) < NODE_RECOVER_GAP_MS) return false;
  nodeRecoverAt.set(userId, now.getTime());
  try {
    const output = await requestPersonalNode(userId, "jwxt.recover", {});
    return Boolean(output?.recovered);
  } catch {
    return false;
  }
}

/** 续上以后服务端记着的最新教务会话（任务里接着读用）。 */
export async function latestJwxtToken(userId: number) {
  return (await scheduleWidgetSessions.latest(userId).catch(() => null))?.token ?? null;
}
