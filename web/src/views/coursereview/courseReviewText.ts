import type { CourseReviewRatings, CourseStats } from "@/api/course";

export type RatingKey = keyof CourseReviewRatings;

/** 四项评分的名称和 1–5 分各自的意思；难度越低越轻松，给分越高越松。每个词不超过三个字，手机上一行放得下五个。 */
export const RATING_FIELDS: Array<{ key: RatingKey; label: string; hint: string; levels: string[] }> = [
  { key: "recommend", label: "推荐", hint: "会推荐给后面的同学吗", levels: ["不推荐", "不太行", "一般", "推荐", "强推"] },
  { key: "reward", label: "收获", hint: "学到的东西多不多", levels: ["很少", "较少", "一般", "较多", "很多"] },
  { key: "difficulty", label: "难度", hint: "听课、作业和考试的压力", levels: ["很轻松", "较轻松", "适中", "较难", "很难"] },
  { key: "givingScore", label: "给分", hint: "最后的成绩给得怎么样", levels: ["很严", "偏严", "正常", "偏松", "很松"] },
];

const STAT_KEY: Record<RatingKey, keyof CourseStats> = {
  recommend: "recommend",
  reward: "reward",
  difficulty: "difficulty",
  givingScore: "grading",
};

export function ratingWord(key: RatingKey, value: number) {
  const field = RATING_FIELDS.find((f) => f.key === key)!;
  const index = Math.min(5, Math.max(1, Math.round(value))) - 1;
  return field.levels[index];
}

export function statValue(stats: CourseStats, key: RatingKey) {
  return Number(stats[STAT_KEY[key]] || 0);
}

/** “难度适中”“很轻松”“给分偏松”“收获较多”：单独拿出来也读得懂的说法。 */
export function ratingPhrase(key: RatingKey, value: number) {
  const word = ratingWord(key, value);
  if (key === "recommend") return word;
  if (key === "difficulty") return word === "适中" ? "难度适中" : word;
  return `${key === "reward" ? "收获" : "给分"}${word}`;
}

/** 列表里的一行简评：“给分偏松 · 难度适中”。 */
export function statSummary(stats: CourseStats) {
  if (!stats.count) return "";
  return [ratingPhrase("givingScore", stats.grading), ratingPhrase("difficulty", stats.difficulty)].join(" · ");
}

/** 推荐分的颜色，和 ratingWord 四舍五入的口径一致：推荐、强推绿，一般黄，再低橙。 */
export function scoreHue(value: number) {
  if (value >= 3.5) return "green";
  return value >= 2.5 ? "amber" : "orange";
}

export function scoreText(value: number) {
  return value ? value.toFixed(1) : "—";
}

export function courseMetaLine(course: { code: string; credits: number | null; category: string | null; college?: string | null }, withCollege = false) {
  return [
    course.code,
    course.credits ? `${course.credits} 学分` : "",
    course.category ?? "",
    withCollege ? course.college ?? "" : "",
  ].filter(Boolean).join(" · ");
}

export function syncedAgo(iso: string | null | undefined) {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return "";
  const day = 24 * 60 * 60 * 1000;
  if (diff < 60 * 60 * 1000) return "刚刚更新";
  if (diff < day) return `${Math.floor(diff / (60 * 60 * 1000))} 小时前更新`;
  return `${Math.floor(diff / day)} 天前更新`;
}

/** 超过这么久没导入过，进页面时在后台自动更新一次。 */
export const AUTO_SYNC_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

/** 学期下拉：从当前学期往前十个，写成教务的格式“2026-2027-1”。8 月起算第一学期，2 月起算第二学期。 */
export function recentSemesters(now = new Date(), count = 10) {
  const month = now.getMonth() + 1;
  let year = month >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  let term = month >= 2 && month < 8 ? 2 : 1;
  const list: string[] = [];
  while (list.length < count) {
    list.push(`${year}-${year + 1}-${term}`);
    if (term === 2) term = 1;
    else { term = 2; year -= 1; }
  }
  return list;
}

/** “2026-2027-1” → “2026–2027 第一学期”；认不出的原样返回。 */
export function semesterLabel(value: string) {
  const match = /^(\d{4})-(\d{4})-([123])$/u.exec(value.trim());
  return match ? `${match[1]}–${match[2]} 第${"一二三"[Number(match[3]) - 1]}学期` : value;
}

/** 自动生成的标题：“课程 · 老师”“课程点评”；合并前写的“体育（一） · 老师”也算。 */
export function isAutoTitle(title: string, courseName: string) {
  return title.startsWith(courseName) && /^(?:[（(][一二三四五六七八\d][）)])?(?: · .*|点评)?$/u.test(title.slice(courseName.length));
}

export function reviewTitle(courseName: string, teacherName: string) {
  const title = [courseName, teacherName].filter(Boolean).join(" · ").slice(0, 60);
  return title.length >= 2 ? title : `${title}点评`;
}
