import type { Course, CourseOverview } from "@/api/course";

type ListSnapshot = {
  items: Course[];
  total: number;
  unreviewed: number;
  page: number;
  overview: CourseOverview | null;
};

/** 离开列表几分钟内返回算“接着看”；更久就重新取。 */
const KEEP_MS = 5 * 60_000;

let last: { key: string; savedAt: number; data: ListSnapshot } | null = null;

export function saveListSnapshot(key: string, data: ListSnapshot) {
  last = { key, savedAt: Date.now(), data };
}

export function listSnapshot(key: string) {
  return last && last.key === key && Date.now() - last.savedAt < KEEP_MS ? last.data : null;
}

/** 发布、修改点评或重新导入之后，旧列表的评分和状态都不对了。 */
export function dropListSnapshot() {
  last = null;
}
