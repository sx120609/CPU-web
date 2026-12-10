import { prisma } from "../../prisma";
import { resolveForumAccess } from "../forumAccess";
import {
  PERSONAL_AGENT_SCOPE_KEYS,
  personalAgentStore,
  type PersonalAgentScopeKey,
} from "../personalAgent/store";
import type { PersonalAgentToolContext } from "../personalAgent/types";
import { scheduleWidgetSessions } from "../scheduleWidgetSession";

/**
 * 后台替本人读站内数据用的上下文（任务、主动找我的事件检查共用）。
 * 本人为自己办事：站内数据全开，不看个人模式的分项授权；后台没法弹窗恢复教务登录，当作已经重试过。
 */
export async function buildAgentPersonalContext(userId: number, schoolIdFallback: string, signal: AbortSignal) {
  const [user, permissions, session] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { username: true, nickname: true, studentSso: true, role: true, schoolId: true } }),
    personalAgentStore.getPermissions(userId),
    scheduleWidgetSessions.latest(userId).catch(() => null),
  ]);
  if (!user) return null;
  const effective = { ...permissions, ...Object.fromEntries(PERSONAL_AGENT_SCOPE_KEYS.map((key) => [key, true])), memory: true };
  const schoolId = user.schoolId || schoolIdFallback;
  const personal: PersonalAgentToolContext = {
    userId,
    username: user.username,
    nickname: user.nickname,
    studentSso: user.studentSso,
    role: user.role,
    schoolId,
    forumAccessEnabled: await resolveForumAccess(userId, user.role),
    permissions: effective as typeof permissions,
    jwxtToken: session?.token || null,
    retriedAfterRecover: true,
    blockedScopes: new Set<PersonalAgentScopeKey>(),
    needsManualJwxtReauth: false,
    academicFallback: true,
    signal,
    now: new Date(),
  };
  return { user, schoolId, personal };
}
