import { request, type RequestOptions } from "./request";
import type { Topic } from "./topic";

export interface CourseTeacherInfo {
  /** Teacher.id */
  id: number;
  name: string;
  /** 按老师筛选点评时用；同一位老师在几个课程代码下只取一个代表 */
  courseTeacherId: number;
}

/** 可见点评的平均分（1–5）；count 为 0 时其余都是 0。 */
export interface CourseStats {
  count: number;
  recommend: number;
  reward: number;
  difficulty: number;
  /** 给分 */
  grading: number;
}

export type CourseSource = "grade" | "schedule" | "pyfa";

export interface OwnCourseReview {
  topicId: number;
  pending: boolean;
  recommend: number;
  teacherName: string | null;
}

export interface CourseMine {
  /** 我实际修的那个课程代码，写点评时用 */
  courseId: number;
  /** grade 修过 / schedule 本学期在修 / pyfa 培养方案里 */
  source: CourseSource;
  semester: string | null;
  score: string | null;
  /** 教务课表里的任课老师 */
  teacherNames: string[];
  review: OwnCourseReview | null;
  /** 每个学期各跟的哪位老师 */
  terms: Array<{ courseId: number; semester: string | null; teacherNames: string[] }>;
}

export interface CourseTeacherDetail extends CourseTeacherInfo {
  stats: CourseStats;
  /** 搜索词点到的老师 */
  matched?: boolean;
}

/** 同名不同代码的课合成一门。 */
export interface Course {
  id: number;
  code: string;
  codeCount: number;
  /** 只在课程详情里有 */
  codes?: string[];
  name: string;
  /** 体育这类跟着老师走的课：各学期合成一门，每位老师可以各写一篇 */
  perTeacher: boolean;
  credits: number | null;
  category: string | null;
  college: string | null;
  /** 列表里只有前几位，完整名单看详情 */
  teachers: CourseTeacherDetail[];
  teacherCount: number;
  stats: CourseStats;
  lastReviewAt: number | null;
  mine?: CourseMine | null;
}

export interface CourseDetail {
  course: Course;
  /** 推荐度 1–5 分各有几人 */
  distribution: number[];
  teachers: CourseTeacherDetail[];
  /** 没写老师的点评数 */
  unassignedCount: number;
  mine: CourseMine | null;
  myReview: OwnCourseReview | null;
  /** 体育这类课每位老师可以各写一篇，这里是全部 */
  myReviews: OwnCourseReview[];
}

export interface CourseReviewRatings {
  difficulty: number;
  reward: number;
  recommend: number;
  givingScore: number;
}

export interface CourseReviewItem {
  topic: Topic;
  /** 我赞过 */
  liked: boolean;
  rating: CourseReviewRatings & {
    semester: string | null;
    courseTeacherId: number | null;
    teacherName: string | null;
  };
}

export interface CourseOverview {
  courseCount: number;
  reviewedCourseCount: number;
  reviewCount: number;
  categories: string[];
  mine: {
    total: number;
    taken: number;
    current: number;
    planned: number;
    reviewed: number;
    todo: number;
    syncedAt: string | null;
  };
}

export type CourseSort = "hot" | "recommend" | "recent" | "easy" | "code";
export type CourseScope = "all" | "mine" | "todo";

export interface CourseListQuery {
  q?: string;
  scope?: CourseScope;
  sort?: CourseSort;
  category?: string;
  reviewed?: boolean;
  page?: number;
  size?: number;
}

export interface CourseSyncResult {
  examined: number;
  taken: number;
  current: number;
  planned: number;
  coursesCreated: number;
  teachersLinked: number;
  /** 成绩或培养方案有一项没拉到 */
  partial: boolean;
  syncedAt: string;
}

export interface CourseListResult {
  page: number;
  size: number;
  total: number;
  /** 只看有点评的课时：符合条件但还没人评的课有几门 */
  unreviewed: number;
  items: Course[];
}

/** 课评帖 metadata 里的字段 */
export interface CourseReviewMetadata {
  courseId: number;
  courseTeacherId?: number;
  teacherName?: string;
  semester?: string;
  ratings: CourseReviewRatings;
}

export const courseApi = {
  overview: (options?: RequestOptions) => request.get<CourseOverview>("/courses/overview", undefined, options),
  list: (query: CourseListQuery = {}, options?: RequestOptions) =>
    request.get<CourseListResult>("/courses", {
      ...(query.q ? { q: query.q } : {}),
      ...(query.scope && query.scope !== "all" ? { scope: query.scope } : {}),
      ...(query.sort ? { sort: query.sort } : {}),
      ...(query.category ? { category: query.category } : {}),
      ...(query.reviewed ? { reviewed: 1 } : {}),
      ...(query.page && query.page > 1 ? { page: query.page } : {}),
      ...(query.size ? { size: query.size } : {}),
    }, options),
  detail: (id: number, options?: RequestOptions) => request.get<CourseDetail>(`/courses/${id}`, undefined, options),
  reviews: (id: number, query: { teacher?: number; sort?: "new" | "hot"; page?: number; size?: number } = {}, options?: RequestOptions) =>
    request.get<{ page: number; size: number; total: number; list: CourseReviewItem[] }>(`/courses/${id}/reviews`, {
      ...(query.teacher ? { teacher: query.teacher } : {}),
      ...(query.sort && query.sort !== "new" ? { sort: query.sort } : {}),
      ...(query.page && query.page > 1 ? { page: query.page } : {}),
      ...(query.size ? { size: query.size } : {}),
    }, options),
  /** 用 HttpOnly 浏览器会话里的教务身份导入课程；授权失效时返回 409 + 4011。 */
  sync: (options?: RequestOptions) => request.post<CourseSyncResult>("/courses/sync", undefined, options),
};

export const COURSE_SOURCE_LABEL: Record<CourseSource, string> = {
  grade: "修过",
  schedule: "在修",
  pyfa: "培养方案",
};
