import { Router } from "express";
import type { Request } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { ok, Errors, HttpError } from "../utils/response";
import { withCache } from "../services/cache";
import { authRequired } from "../middleware/auth";
import { validate } from "../middleware/validate";
import { securityRateLimit } from "../middleware/securityRateLimit";
import { getGrades, getPyfa, getSchedule, schoolIdForJwxtToken } from "../services/jwxtTransport";
import type { GradeRow, PyfaCourse, ScheduleResult } from "../services/jwxtParser";
import { classifyJwxtError, JWXT_AUTH_EXPIRED_CODE } from "../services/jwxtErrors";
import { invalidateCourseCaches } from "../services/cacheInvalidation";
import { isFeatureOn } from "../services/siteSettings";
import { ensureForumAccessEnabled, forumAccessErrorMessage, resolveForumAccess } from "../services/forumAccess";
import { requestSchoolId } from "../schools/modules";
import { resolveSchoolId } from "../schools/registry";
import {
  ensureCourseTeacher,
  loadVisibleRatings,
  ratingDistribution,
} from "../services/courseReviews";
import {
  buildCatalog,
  catalogCategories,
  catalogListItem,
  compareMine,
  COURSE_SORTS,
  findGroupReviews,
  matchesCourseQuery,
  mergeMine,
  queryCatalog,
  type CatalogCourse,
  type CourseSort,
  type CourseSource,
  type MineInfo,
  type MineLink,
  type OwnReview,
} from "../services/courseCatalog";
import { cleanTeacherName } from "../services/courseNames";
import { applyCourseSync, buildSyncedCourses, gradeSemesters } from "../services/courseSync";
import { forumContentVisibilityWhere, FORUM_SELF_VISIBLE_REVIEW_STATUSES } from "../services/forumSubmission";
import { blockedAuthorWhere } from "../services/userBlock";
import { decodeTopicsForViewerForList, forumAuthorReputationSelect } from "../services/forumPresentation";
import { compactTopicAuthors } from "../utils/publicAvatar";

export const courseRouter = Router();

const CATALOG_TTL_MS = 5 * 60_000;
const COURSE_SOURCES: string[] = ["schedule", "grade", "pyfa"] satisfies CourseSource[];
const MINE_LIST_MAX = 400;

function assertCourseReviewEnabled() {
  if (!isFeatureOn("coursereview")) throw Errors.forbidden("课程点评当前已关闭");
}

async function ensureCanReadCourseReview(req: Request) {
  if (!req.user) throw Errors.forbidden(forumAccessErrorMessage(false));
  const allowed = await resolveForumAccess(req.user.userId, req.user.role);
  if (!allowed) throw Errors.forbidden(forumAccessErrorMessage(true));
}

function positiveInt(value: unknown, fallback: number, max: number) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : fallback;
}

function courseIdParam(req: Request) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw Errors.notFound("课程不存在");
  return id;
}

/** 整校课程目录 + 可见评分统计，五分钟一份；帖子有任何变化都会刷新这份缓存。 */
function loadCatalog(schoolId: string): Promise<CatalogCourse[]> {
  return withCache("courses", ["catalog-v4", schoolId], CATALOG_TTL_MS, async () => {
    const [courses, ratings] = await Promise.all([
      prisma.course.findMany({
        where: { schoolId },
        select: {
          id: true, code: true, name: true, credits: true, category: true, college: true,
          courseTeachers: { select: { id: true, teacher: { select: { id: true, name: true } } }, orderBy: { id: "asc" } },
        },
      }),
      loadVisibleRatings(),
    ]);
    return buildCatalog(
      courses.map(({ courseTeachers, ...course }) => ({
        ...course,
        teachers: courseTeachers.map((ct) => ({ id: ct.teacher.id, name: ct.teacher.name, courseTeacherId: ct.id })),
      })),
      ratings,
    );
  });
}

async function findCatalogCourse(req: Request) {
  const id = courseIdParam(req);
  const course = (await loadCatalog(requestSchoolId(req))).find((c) => c.ids.includes(id));
  if (!course) throw Errors.notFound("课程不存在");
  return course;
}

/** 我写过的课评：公开的和审核中的都算，按课程代码归；体育这类课一个代码下可能有好几篇。 */
async function ownReviews(userId: number) {
  const result = new Map<number, OwnReview[]>();
  const ratings = await prisma.courseRating.findMany({ where: { authorId: userId }, select: { topicId: true, courseId: true, recommend: true, courseTeacher: { select: { teacher: { select: { name: true } } } } } });
  if (!ratings.length) return result;
  const topics = await prisma.topic.findMany({
    where: {
      id: { in: ratings.map((r) => r.topicId) },
      authorId: userId,
      OR: [{ hidden: false }, { hidden: true, aiReviewStatus: { in: [...FORUM_SELF_VISIBLE_REVIEW_STATUSES] } }],
    },
    select: { id: true, hidden: true },
  });
  const state = new Map(topics.map((t) => [t.id, t.hidden]));
  for (const r of ratings) {
    const pending = state.get(r.topicId);
    if (pending === undefined) continue;
    const list = result.get(r.courseId) ?? [];
    list.push({
      topicId: r.topicId,
      pending,
      recommend: r.recommend,
      teacherName: r.courseTeacher ? cleanTeacherName(r.courseTeacher.teacher.name) : null,
    });
    result.set(r.courseId, list);
  }
  return result;
}

async function loadMine(userId: number) {
  const [rows, reviews] = await Promise.all([
    prisma.userCourse.findMany({
      where: { userId },
      select: { courseId: true, source: true, semester: true, score: true, teacherNames: true, syncedAt: true },
    }),
    ownReviews(userId),
  ]);
  const links = new Map<number, MineLink>(rows.map((row) => [row.courseId, {
    courseId: row.courseId,
    source: (COURSE_SOURCES.includes(row.source) ? row.source : "pyfa") as CourseSource,
    semester: row.semester,
    score: row.score,
    teacherNames: row.teacherNames ? [...new Set(row.teacherNames.split("、").filter(Boolean).map(cleanTeacherName))] : [],
  }]));
  const syncedAt = rows.reduce<Date | null>((latest, l) => (!latest || l.syncedAt > latest ? l.syncedAt : latest), null);
  return { links, reviews, syncedAt };
}

/** 课程页头部的概况：全站多少门课、多少篇点评，我修过几门、还有几门没评。 */
courseRouter.get("/overview", async (req, res, next) => {
  try {
    assertCourseReviewEnabled();
    await ensureCanReadCourseReview(req);
    const catalog = await loadCatalog(requestSchoolId(req));
    const { links, reviews, syncedAt } = await loadMine(req.user!.userId);
    const mine = catalog.map((c) => mergeMine(c, links, reviews)).filter((m): m is MineInfo => Boolean(m));
    ok(res, {
      courseCount: catalog.length,
      reviewedCourseCount: catalog.filter((c) => c.stats.count > 0).length,
      reviewCount: catalog.reduce((sum, c) => sum + c.stats.count, 0),
      categories: catalogCategories(catalog),
      mine: {
        total: mine.length,
        taken: mine.filter((m) => m.source === "grade").length,
        current: mine.filter((m) => m.source === "schedule").length,
        planned: mine.filter((m) => m.source === "pyfa").length,
        reviewed: mine.filter((m) => m.review).length,
        todo: mine.filter((m) => m.source !== "pyfa" && !m.review).length,
        syncedAt,
      },
    });
  } catch (e) { next(e); }
});

/**
 * 课程列表，同名课合成一门：?q=&sort=hot|recommend|recent|easy|code&category=&scope=all|mine|todo&reviewed=1&page=&size=
 * scope=mine 是我的全部课程，todo 是修过或在修但还没评价的课；这两种可以一次取完，由页面分组。
 */
courseRouter.get("/", async (req, res, next) => {
  try {
    assertCourseReviewEnabled();
    await ensureCanReadCourseReview(req);
    const q = String(req.query.q ?? "").trim().slice(0, 60);
    const scope = ["mine", "todo"].includes(String(req.query.scope)) ? String(req.query.scope) : "all";
    const sortParam = String(req.query.sort ?? "");
    const sort = (COURSE_SORTS as string[]).includes(sortParam) ? (sortParam as CourseSort) : "hot";
    const category = String(req.query.category ?? "").trim().slice(0, 30) || undefined;
    const page = positiveInt(req.query.page, 1, 500);
    const size = positiveInt(req.query.size, 20, scope === "all" ? 50 : MINE_LIST_MAX);

    const catalog = await loadCatalog(requestSchoolId(req));
    const { links, reviews } = await loadMine(req.user!.userId);
    const mineOf = (course: CatalogCourse) => mergeMine(course, links, reviews);

    let list = queryCatalog(catalog, { q, sort, category, reviewedOnly: req.query.reviewed === "1" });
    if (scope !== "all") {
      const own = list
        .map((course) => ({ course, name: course.name, mine: mineOf(course) }))
        .filter((row): row is { course: CatalogCourse; name: string; mine: MineInfo } => Boolean(row.mine))
        .filter((row) => scope === "mine" || (row.mine.source !== "pyfa" && !row.mine.review));
      // 我的课程默认按“在修 → 修过（新学期在前）→ 培养方案”排，用户主动选了排序或在搜索时按选的来。
      if (!sortParam && !q) own.sort(compareMine);
      list = own.map((row) => row.course);
    }
    const items = list.slice((page - 1) * size, page * size).map((course) => ({ ...catalogListItem(course, q), mine: mineOf(course) }));
    // 只看有点评的课时，告诉页面还有多少门符合条件但没人评过。
    const unreviewed = scope === "all" && req.query.reviewed === "1"
      ? catalog.filter((c) => !c.stats.count && (!category || c.categories.includes(category)) && matchesCourseQuery(c, q)).length
      : 0;
    ok(res, { page, size, total: list.length, unreviewed, items });
  } catch (e) { next(e); }
});

courseRouter.get("/:id", async (req, res, next) => {
  try {
    assertCourseReviewEnabled();
    await ensureCanReadCourseReview(req);
    const course = await findCatalogCourse(req);
    const ratings = await loadVisibleRatings({ courseId: { in: course.ids } });
    const { links, reviews } = await loadMine(req.user!.userId);
    const { ids: _ids, names: _names, teachers, ...rest } = course;
    const myReviews = findGroupReviews(course, reviews);
    const publicTeachers = teachers.map(({ courseTeacherIds: _links, ...teacher }) => teacher);
    ok(res, {
      course: { ...rest, codeCount: course.codes.length, teacherCount: teachers.length, teachers: publicTeachers },
      distribution: ratingDistribution(ratings),
      teachers: publicTeachers,
      unassignedCount: ratings.filter((r) => !r.courseTeacherId).length,
      mine: mergeMine(course, links, reviews),
      myReview: myReviews[0] ?? null,
      myReviews,
    });
  } catch (e) { next(e); }
});

/** 课程的点评列表：?teacher=courseTeacherId&sort=new|hot&page=&size=；hot 先放写了文字的，再按赞数。 */
courseRouter.get("/:id/reviews", async (req, res, next) => {
  try {
    assertCourseReviewEnabled();
    await ensureCanReadCourseReview(req);
    const course = await findCatalogCourse(req);
    const page = positiveInt(req.query.page, 1, 200);
    const size = positiveInt(req.query.size, 10, 30);
    const teacherId = Number(req.query.teacher);
    const teacher = Number.isInteger(teacherId) && teacherId > 0
      ? course.teachers.find((t) => t.courseTeacherIds.includes(teacherId))
      : undefined;

    const ratings = await prisma.courseRating.findMany({
      where: { courseId: { in: course.ids }, ...(teacher ? { courseTeacherId: { in: teacher.courseTeacherIds } } : {}) },
      include: { courseTeacher: { include: { teacher: true } } },
    });
    if (!ratings.length) return ok(res, { page, size, total: 0, list: [] });
    const ratingByTopic = new Map(ratings.map((r) => [r.topicId, r]));
    const visible = await prisma.topic.findMany({
      where: {
        AND: [
          { id: { in: [...ratingByTopic.keys()] } },
          forumContentVisibilityWhere(req.user!.userId),
          blockedAuthorWhere(req.user),
        ],
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, likeCount: true, content: true },
    });
    if (req.query.sort === "hot") {
      const written = (topic: { content: string }) => (topic.content.trim() ? 1 : 0);
      visible.sort((a, b) => written(b) - written(a) || b.likeCount - a.likeCount);
    }
    const pageIds = visible.slice((page - 1) * size, page * size).map((t) => t.id);
    const [topics, likes] = await Promise.all([
      prisma.topic.findMany({
        where: { id: { in: pageIds } },
        include: {
          author: { select: { id: true, username: true, nickname: true, avatar: true, role: true, status: true, mutedUntil: true, isVip: true, profileTheme: true, profileFrame: true, verificationType: true, verificationLabel: true, verificationVerifiedAt: true, verificationExpiresAt: true, ...forumAuthorReputationSelect } },
          board: { select: { id: true, slug: true, name: true, color: true, type: true } },
          tags: { include: { tag: true } },
        },
      }),
      prisma.like.findMany({ where: { userId: req.user!.userId, topicId: { in: pageIds } }, select: { topicId: true } }),
    ]);
    const liked = new Set(likes.map((like) => like.topicId));
    const order = new Map(pageIds.map((id, index) => [id, index]));
    topics.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    const decoded = await decodeTopicsForViewerForList(compactTopicAuthors(topics), req.user);
    ok(res, {
      page,
      size,
      total: visible.length,
      list: decoded.map((topic: any) => {
        const r = ratingByTopic.get(topic.id)!;
        return {
          topic,
          liked: liked.has(topic.id),
          rating: {
            difficulty: r.difficulty,
            reward: r.reward,
            recommend: r.recommend,
            givingScore: r.givingScore,
            semester: r.semester,
            courseTeacherId: r.courseTeacherId,
            teacherName: r.courseTeacher ? cleanTeacherName(r.courseTeacher.teacher.name) : null,
          },
        };
      }),
    });
  } catch (e) { next(e); }
});

/** 为某门课添加授课老师；同名老师已存在时直接返回。 */
const addTeacherSchema = z.object({
  name: z.string().trim().min(2).max(40),
});
courseRouter.post("/:id/teachers", authRequired, securityRateLimit("course-add-teacher", 20, 60 * 60_000), validate(addTeacherSchema), async (req, res, next) => {
  try {
    assertCourseReviewEnabled();
    await ensureForumAccessEnabled(req.user!.userId, req.user!.role);
    const courseId = courseIdParam(req);
    const course = await prisma.course.findFirst({ where: { id: courseId, schoolId: requestSchoolId(req) } });
    if (!course) throw Errors.notFound("课程不存在");
    const ct = await ensureCourseTeacher({ schoolId: course.schoolId, courseId, name: String(req.body.name), createdById: req.user!.userId, source: "user-add" });
    if (!ct) throw Errors.badRequest("请填写老师姓名");
    await invalidateCourseCaches();
    ok(res, { id: ct.teacher.id, name: cleanTeacherName(ct.teacher.name), courseTeacherId: ct.id });
  } catch (e) { next(e); }
});

function isAuthExpired(error: unknown) {
  const classified = classifyJwxtError(error);
  return classified instanceof HttpError && classified.code === JWXT_AUTH_EXPIRED_CODE;
}

/** 教务授权失效：409 + 4011，网页据此静默恢复授权后重试；不用 401，免得被当成站内登录过期。 */
function jwxtAuthExpired(message = "教务授权已失效") {
  return new HttpError(409, JWXT_AUTH_EXPIRED_CODE, message);
}

async function settle<T>(task: () => Promise<T>): Promise<{ value?: T; error?: unknown }> {
  try {
    return { value: await task() };
  } catch (error) {
    return { error };
  }
}

/**
 * 从教务导入我的课程：成绩（修过）、培养方案（计划修读）、本学期和往期课表（在修 + 任课老师）。
 * 使用 HttpOnly 浏览器会话里的教务身份。
 */
courseRouter.post("/sync", authRequired, securityRateLimit("course-sync", 6, 10 * 60_000), async (req, res, next) => {
  try {
    assertCourseReviewEnabled();
    await ensureForumAccessEnabled(req.user!.userId, req.user!.role);
    const userId = req.user!.userId;
    const schoolId = requestSchoolId(req);
    const token = req.browserSession?.jwxtToken || String(req.headers["x-jwxt-token"] || "");
    if (!token) throw jwxtAuthExpired("请先授权教务");
    const tokenSchoolId = schoolIdForJwxtToken(token);
    // 个人课程导入必须同时属于账号学校和目标目录；管理员切校也不能跨校导入。
    if (tokenSchoolId !== resolveSchoolId(req.user!.schoolId) || tokenSchoolId !== schoolId) {
      throw Errors.forbidden("教务授权所属学校与当前账号或课程目录学校不一致，请切换到对应学校的账号后再导入");
    }

    const [grades, pyfa, current] = await Promise.all([
      settle(() => getGrades(token, { semester: "" })),
      settle(() => getPyfa(token)),
      settle(() => getSchedule(token)),
    ]);
    const firstStage = [grades, pyfa, current];
    if (firstStage.some((r) => r.error && isAuthExpired(r.error))) throw jwxtAuthExpired();
    if (grades.error && pyfa.error) {
      throw new HttpError(502, 5020, "教务系统暂时没有响应，请稍后再试");
    }

    const gradeRows: GradeRow[] = grades.value?.list ?? [];
    const pyfaRows: PyfaCourse[] = pyfa.value?.list ?? [];
    const schedules: ScheduleResult[] = current.value ? [current.value] : [];
    // 往期课表只用来补任课老师；拉不到就算了，不影响导入。
    const pastSemesters = gradeSemesters(gradeRows, [current.value?.currentSemester ?? ""], 6);
    for (let i = 0; i < pastSemesters.length; i += 2) {
      const batch = await Promise.all(pastSemesters.slice(i, i + 2).map((semester) => settle(() => getSchedule(token, { semester }))));
      if (batch.some((r) => r.error && isAuthExpired(r.error))) break;
      for (const r of batch) if (r.value) schedules.push(r.value);
    }

    const courses = buildSyncedCourses({ grades: gradeRows, pyfa: pyfaRows, schedules });
    if (!courses.length) throw Errors.badRequest("教务里没有找到你的课程记录");
    const summary = await applyCourseSync(userId, schoolId, courses);
    await invalidateCourseCaches();
    ok(res, {
      ...summary,
      partial: Boolean(grades.error || pyfa.error),
      syncedAt: new Date().toISOString(),
    });
  } catch (e) { next(e); }
});

