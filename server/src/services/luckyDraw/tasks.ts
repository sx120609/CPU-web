// 抽奖活动里的任务：每件事做一次领一个码。完成与否全部由服务端判定：
// 有接口痕迹的（打开课表、看考试、问拾间AI）在请求成功结束时记下，见 taskForRequest；
// 有数据可查的（加日程、绑定服务号）查库确认，见 service.ts。
import type { AcademicView } from "../../schools/registry";

export type LuckyDrawTaskKey = "join" | "schedule" | "exams" | "assistant" | "agenda" | "wechat";

export type LuckyDrawTaskDefinition = {
  key: LuckyDrawTaskKey;
  title: string;
  detail: string;
  /** 站内去完成的地址；为空表示打开活动页就算完成。 */
  link: string | null;
  /** 本校教务页没有这个视图时不显示这项任务。 */
  requiresAcademicView?: AcademicView;
};

export const LUCKY_DRAW_TASKS: readonly LuckyDrawTaskDefinition[] = [
  { key: "join", title: "登录拾间报个到", detail: "打开这个活动页就算", link: null },
  { key: "schedule", title: "打开课表看一眼", detail: "网页、App 里打开都行", link: "/schedule", requiresAcademicView: "schedule" },
  { key: "exams", title: "看看考试安排", detail: "教务页的「考试」标签", link: "/jwxt?tab=exams", requiresAcademicView: "exams" },
  { key: "assistant", title: "问拾间AI 一个问题", detail: "比如“明天有什么课”", link: "/search" },
  { key: "agenda", title: "在课表里加一条日程", detail: "考试、作业、约饭都行", link: "/schedule?agenda=1" },
  { key: "wechat", title: "绑定服务号提醒", detail: "上课、考试提醒发到微信", link: "/messages?tab=settings" },
];

export const LUCKY_DRAW_TASK_KEYS = LUCKY_DRAW_TASKS.map((task) => task.key) as readonly LuckyDrawTaskKey[];

export function isLuckyDrawTaskKey(value: unknown): value is LuckyDrawTaskKey {
  return typeof value === "string" && (LUCKY_DRAW_TASK_KEYS as readonly string[]).includes(value);
}

/** 这所学校能做的任务（按活动开启的顺序不变，沿用 LUCKY_DRAW_TASKS 的顺序）。 */
export function tasksForSchool(enabled: readonly string[], academicViews: readonly string[] | null) {
  return LUCKY_DRAW_TASKS.filter((task) =>
    enabled.includes(task.key)
    && (!task.requiresAcademicView || academicViews === null || academicViews.includes(task.requiresAcademicView)));
}

const ASSISTANT_ASK_PATHS = new Set([
  "/search/assistant",
  "/search/assistant/stream",
  "/search/assistant/agent/stream",
  "/search/assistant/personal/stream",
]);

/**
 * 一个成功的接口请求算哪项任务。path 是去掉 /api 前缀和查询串的路径。
 * agenda 只表示“可能加了日程”，还要查库确认是活动开始后新加的。
 */
export function taskForRequest(method: string, path: string): LuckyDrawTaskKey | null {
  const verb = method.toUpperCase();
  const clean = path.replace(/\/+$/u, "") || "/";
  if (verb === "GET" && (clean === "/jwxt/schedule" || clean === "/jwxt/schedule-edits")) return "schedule";
  if (verb === "GET" && (clean === "/jwxt/exams" || clean === "/jwxt/exams/classes")) return "exams";
  if (verb === "POST" && ASSISTANT_ASK_PATHS.has(clean)) return "assistant";
  if (verb === "POST" && clean === "/next-sync") return "agenda";
  return null;
}

/** 抽奖码来源的说明文字。 */
export function ticketSourceLabel(source: string, checkpointNames: ReadonlyMap<number, string>) {
  if (source.startsWith("task:")) {
    const task = LUCKY_DRAW_TASKS.find((item) => item.key === source.slice(5));
    return task ? task.title : "活动任务";
  }
  if (source.startsWith("spot:")) {
    const name = checkpointNames.get(Number(source.slice(5)));
    return name ? `打卡：${name}` : "线下打卡";
  }
  if (source === "bonus:spots") return "集齐打卡点奖励";
  return "抽奖码";
}
