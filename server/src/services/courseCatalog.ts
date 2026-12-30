import { rankingScore, summarizeRatings, type CourseStats, type RatingRow } from "./courseReviews";
import { cleanTeacherName, courseDisplayName, courseGroupKey, isTermSeries, normalizeCourseText } from "./courseNames";

/** 搜索时括号可有可无：“体育一”也能找到“体育（一）”。 */
const normalize = (text: string) => normalizeCourseText(text).replace(/[()]/gu, "");

/**
 * 课程点评的目录。
 *
 * 教务按专业和年级给同一门课开好几个代码（“药物化学”有 7 个），同学只认课程名，
 * 所以同校同名的课合并成一门来看，体育（一）到（四）这类按学期拆开的也合成一门；老师也按去掉职称的姓名合并。
 * 合并只发生在读取时：Course、CourseTeacher、CourseRating 各行照旧，链接里用任何一个代码的 id 都能打开。
 */

export type CatalogRow = {
  id: number;
  code: string;
  name: string;
  credits: number | null;
  category: string | null;
  college: string | null;
  teachers: Array<{ id: number; name: string; courseTeacherId: number }>;
};

export type CatalogRating = RatingRow & { createdAt: Date | string };

export type CatalogTeacher = {
  /** Teacher.id，合并后取第一位 */
  id: number;
  name: string;
  /** 这位老师的代表关联 id，筛选点评时用；同一人的其他关联在 courseTeacherIds 里 */
  courseTeacherId: number;
  courseTeacherIds: number[];
  stats: CourseStats;
};

export type CatalogCourse = {
  /** 代表课程的 id：点评最多的那个代码，其次最早收录的 */
  id: number;
  ids: number[];
  code: string;
  codes: string[];
  name: string;
  /** 合进来的各个原名，搜“体育（二）”也要找得到 */
  names: string[];
  /** 体育这类跟着老师走的课：每位老师可以各写一篇 */
  perTeacher: boolean;
  credits: number | null;
  category: string | null;
  categories: string[];
  college: string | null;
  /** 有点评的在前，再按姓名 */
  teachers: CatalogTeacher[];
  stats: CourseStats;
  lastReviewAt: number | null;
};

export type CourseSort = "hot" | "recommend" | "recent" | "easy" | "code";

export const COURSE_SORTS: CourseSort[] = ["hot", "recommend", "recent", "easy", "code"];

export function compareTeachers(a: Pick<CatalogTeacher, "name" | "stats">, b: Pick<CatalogTeacher, "name" | "stats">) {
  return b.stats.count - a.stats.count
    || rankingScore(b.stats) - rankingScore(a.stats)
    || a.name.localeCompare(b.name, "zh-CN");
}

function groupTeachers(rows: CatalogRow[], ratings: CatalogRating[]) {
  const byName = new Map<string, Omit<CatalogTeacher, "stats">>();
  for (const row of rows) {
    for (const teacher of row.teachers) {
      const name = cleanTeacherName(teacher.name);
      const current = byName.get(name);
      if (current) current.courseTeacherIds.push(teacher.courseTeacherId);
      else byName.set(name, { id: teacher.id, name, courseTeacherId: teacher.courseTeacherId, courseTeacherIds: [teacher.courseTeacherId] });
    }
  }
  const byLink = new Map<number, CatalogRating[]>();
  for (const rating of ratings) {
    if (!rating.courseTeacherId) continue;
    const list = byLink.get(rating.courseTeacherId) ?? [];
    list.push(rating);
    byLink.set(rating.courseTeacherId, list);
  }
  return [...byName.values()]
    .map((teacher) => ({ ...teacher, stats: summarizeRatings(teacher.courseTeacherIds.flatMap((id) => byLink.get(id) ?? [])) }))
    .sort(compareTeachers);
}

function mostCommon(values: Array<string | null>) {
  const counts = new Map<string, number>();
  for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value]) => value);
}

export function buildCatalog(rows: CatalogRow[], ratings: CatalogRating[]): CatalogCourse[] {
  const ratingsByCourse = new Map<number, CatalogRating[]>();
  for (const rating of ratings) {
    const list = ratingsByCourse.get(rating.courseId) ?? [];
    list.push(rating);
    ratingsByCourse.set(rating.courseId, list);
  }
  const groups = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    const key = courseGroupKey(row.name) || `#${row.id}`;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return [...groups.values()].map((members) => {
    const ordered = [...members].sort((a, b) => (
      (ratingsByCourse.get(b.id)?.length ?? 0) - (ratingsByCourse.get(a.id)?.length ?? 0) || a.id - b.id
    ));
    const main = ordered[0];
    const own = ordered.flatMap((row) => ratingsByCourse.get(row.id) ?? []);
    const categories = mostCommon(ordered.map((row) => row.category));
    const perTeacher = isTermSeries(main.name);
    const credits = [...new Set(ordered.map((row) => row.credits).filter((value): value is number => Boolean(value)))];
    return {
      id: main.id,
      ids: ordered.map((row) => row.id),
      code: main.code,
      codes: ordered.map((row) => row.code),
      name: courseDisplayName(main.name),
      names: [...new Set(ordered.map((row) => row.name))],
      perTeacher,
      // 各学期学分不一样时不写，免得让人以为整门课只有这么多。
      credits: perTeacher && credits.length > 1 ? null : main.credits ?? credits[0] ?? null,
      category: main.category ?? categories[0] ?? null,
      categories,
      college: main.college ?? ordered.find((row) => row.college)?.college ?? null,
      teachers: groupTeachers(ordered, own),
      stats: summarizeRatings(own),
      lastReviewAt: own.length ? Math.max(...own.map((r) => new Date(r.createdAt).getTime())) : null,
    };
  });
}

function queryTokens(q: string) {
  return q.split(/\s+/u).map(normalize).filter(Boolean);
}

/** 空格分开的每个词都要命中（课程名、任一课程代码或老师）。 */
export function matchesCourseQuery(course: CatalogCourse, q: string) {
  const tokens = queryTokens(q);
  if (!tokens.length) return true;
  const text = [course.name, ...course.names, ...course.codes, ...course.teachers.map((t) => t.name)].map(normalize).join("\n");
  return tokens.every((token) => text.includes(token) || text.includes(cleanTeacherName(token)));
}

/** 搜索词里点到的老师：搜“王辉”时，每门课都直接给出王辉的评分。 */
export function matchedTeachers(course: CatalogCourse, q: string) {
  const names = [course.name, ...course.names].map(normalize);
  const tokens = queryTokens(q).filter((token) => !names.some((name) => name.includes(token))).map(cleanTeacherName);
  if (!tokens.length) return [];
  return course.teachers.filter((teacher) => tokens.some((token) => normalize(teacher.name).includes(token)));
}

/** 搜索时：代码或课程名完全一致 > 开头一致 > 课程名包含 > 只命中老师。 */
function relevance(course: CatalogCourse, q: string) {
  const needle = normalize(q);
  if (!needle) return 0;
  const codes = course.codes.map(normalize);
  const name = normalize(course.name);
  if (codes.includes(needle)) return 4;
  if (name === needle || course.names.some((own) => normalize(own) === needle)) return 3.5;
  if (name.startsWith(needle) || codes.some((code) => code.startsWith(needle))) return 3;
  if (name.includes(needle)) return 2;
  return 1;
}

export function compareCourses(sort: CourseSort, q = "") {
  // 只命中老师的课，按这位老师在这门课上的点评数排。
  const teacherHits = new Map<number, number>();
  const hits = (course: CatalogCourse) => {
    let value = teacherHits.get(course.id);
    if (value === undefined) {
      value = matchedTeachers(course, q).reduce((sum, t) => sum + t.stats.count, 0);
      teacherHits.set(course.id, value);
    }
    return value;
  };
  return (a: CatalogCourse, b: CatalogCourse) => {
    if (q) {
      const diff = relevance(b, q) - relevance(a, q) || hits(b) - hits(a);
      if (diff) return diff;
    }
    switch (sort) {
      case "recommend": {
        const diff = rankingScore(b.stats) - rankingScore(a.stats);
        if (diff) return diff;
        break;
      }
      case "recent": {
        const diff = (b.lastReviewAt ?? 0) - (a.lastReviewAt ?? 0);
        if (diff) return diff;
        break;
      }
      case "easy": {
        // 没有评价的课排在后面；难度低、给分高的在前。
        if (!a.stats.count !== !b.stats.count) return a.stats.count ? -1 : 1;
        const diff = (a.stats.difficulty - a.stats.grading) - (b.stats.difficulty - b.stats.grading);
        if (diff) return diff;
        break;
      }
      case "code":
        return a.code.localeCompare(b.code);
      default:
        break;
    }
    const byCount = b.stats.count - a.stats.count;
    if (byCount) return byCount;
    const byRecent = (b.lastReviewAt ?? 0) - (a.lastReviewAt ?? 0);
    if (byRecent) return byRecent;
    return a.code.localeCompare(b.code);
  };
}

export function queryCatalog(catalog: CatalogCourse[], options: {
  q?: string;
  sort?: CourseSort;
  category?: string;
  reviewedOnly?: boolean;
}) {
  const q = (options.q ?? "").trim().slice(0, 60);
  const sort = options.sort ?? "hot";
  return catalog
    .filter((course) => !options.category || course.categories.includes(options.category))
    .filter((course) => !options.reviewedOnly || course.stats.count > 0)
    .filter((course) => matchesCourseQuery(course, q))
    .sort(compareCourses(sort, q));
}

/** 筛选栏里的课程性质，按出现次数排，最多 8 个。 */
export function catalogCategories(catalog: CatalogCourse[]) {
  const counts = new Map<string, number>();
  for (const course of catalog) for (const name of course.categories) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name]) => name);
}

const LIST_TEACHERS = 3;
const LIST_MATCHED_TEACHERS = 5;

/** 列表里的一门课：老师只带几位（搜到的在前，其余按点评数），完整名单在课程页。 */
export function catalogListItem(course: CatalogCourse, q = "") {
  const matched = matchedTeachers(course, q);
  const size = Math.max(LIST_TEACHERS, Math.min(matched.length, LIST_MATCHED_TEACHERS));
  const picked = [...matched, ...course.teachers.filter((t) => !matched.includes(t))].slice(0, size);
  return {
    id: course.id,
    code: course.code,
    codeCount: course.codes.length,
    name: course.name,
    perTeacher: course.perTeacher,
    credits: course.credits,
    category: course.category,
    college: course.college,
    teachers: picked.map((t) => ({ id: t.id, name: t.name, courseTeacherId: t.courseTeacherId, stats: t.stats, matched: matched.includes(t) })),
    teacherCount: course.teachers.length,
    stats: course.stats,
    lastReviewAt: course.lastReviewAt,
  };
}

export type CourseSource = "grade" | "schedule" | "pyfa";

export type OwnReview = { topicId: number; pending: boolean; recommend: number; teacherName: string | null };

export type MineLink = {
  /** 我实际修的那个代码，写点评时用 */
  courseId: number;
  source: CourseSource;
  semester: string | null;
  score: string | null;
  teacherNames: string[];
};

export type MineInfo = MineLink & {
  review: OwnReview | null;
  /** 每个学期各跟的哪位老师，写点评时按选的老师对上学期 */
  terms: Array<Pick<MineLink, "courseId" | "semester" | "teacherNames">>;
};

const MINE_ORDER: Record<CourseSource, number> = { schedule: 0, grade: 1, pyfa: 2 };

/** 我对这门课（任一代码）写过的点评，公开的在前，新的在前。 */
export function findGroupReviews(course: Pick<CatalogCourse, "ids">, reviews: Map<number, OwnReview[]>) {
  return course.ids.flatMap((id) => reviews.get(id) ?? [])
    .sort((a, b) => Number(a.pending) - Number(b.pending) || b.topicId - a.topicId);
}

/** 把我名下同一门课的多条记录（形势与政策每学期一条）合成一条：在修优先，其次最近修过的。 */
export function mergeMine(course: Pick<CatalogCourse, "ids">, links: Map<number, MineLink>, reviews: Map<number, OwnReview[]>): MineInfo | null {
  const own = course.ids.map((id) => links.get(id)).filter((link): link is MineLink => Boolean(link));
  if (!own.length) return null;
  own.sort((a, b) => MINE_ORDER[a.source] - MINE_ORDER[b.source] || (b.semester ?? "").localeCompare(a.semester ?? ""));
  return {
    ...own[0],
    teacherNames: [...new Set(own.flatMap((link) => link.teacherNames))],
    review: findGroupReviews(course, reviews)[0] ?? null,
    terms: own.map(({ courseId, semester, teacherNames }) => ({ courseId, semester, teacherNames })),
  };
}

/** 我的课：在修 → 修过（新学期在前）→ 培养方案，同一学期按课程名。 */
export function compareMine(a: { mine: MineInfo; name: string }, b: { mine: MineInfo; name: string }) {
  return MINE_ORDER[a.mine.source] - MINE_ORDER[b.mine.source]
    || (b.mine.semester ?? "").localeCompare(a.mine.semester ?? "")
    || a.name.localeCompare(b.name, "zh-CN", { numeric: true });
}
