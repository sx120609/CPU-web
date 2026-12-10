import type { AssistantToday } from "../../api/search";
import { useAuthStore } from "../../stores/auth";
import { useJwxtStore } from "../../stores/jwxt";

/**
 * 拾小间读到学校登录过期时，在这个页面里用本机保存的教务账号静默续一次。
 * 续上返回 true，调用方再带 refresh 重查一次“今天”；没保存账号、刚试过失败都返回 false，不打扰用户。
 */
export async function recoverJwxtForToday(today: AssistantToday | null): Promise<boolean> {
  const state = today?.snapshot?.jwxt;
  if (!today?.watch.enabled || today.watch.refreshing || (state !== "expired" && state !== "stale")) return false;
  const auth = useAuthStore();
  if (!auth.isLoggedIn || auth.user?.studentSso === false) return false;
  const jwxt = useJwxtStore();
  jwxt.hydrate();
  return jwxt.recoverSession().catch(() => false);
}
