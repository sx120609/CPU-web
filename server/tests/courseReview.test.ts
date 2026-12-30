import assert from "node:assert/strict";
import test from "node:test";
import type { GradeRow, PyfaCourse, ScheduleResult } from "../src/services/jwxtParser";
import {
  normalizeReviewRatings,
  rankingScore,
  ratingDistribution,
  splitTeacherNames,
  summarizeRatings,
} from "../src/services/courseReviews";
import { buildSyncedCourses, courseNameKeys, gradeSemesters } from "../src/services/courseSync";
import {
  buildCatalog,
  catalogCategories,
  catalogListItem,
  matchedTeachers,
  mergeMine,
  queryCatalog,
  type CatalogRating,
  type CatalogRow,
  type MineLink,
} from "../src/services/courseCatalog";
import { cleanTeacherName, courseDisplayName, courseGroupKey, isTermSeries } from "../src/services/courseNames";

function grade(courseCode: string, courseName: string, semester: string, score = "85"): GradeRow {
  return { courseCode, courseName, semester, score, scoreNum: Number(score) || null, credits: 2, courseAttr: "必修" };
}

function pyfa(courseCode: string, courseName: string, extra: Partial<PyfaCourse> = {}): PyfaCourse {
  return { courseCode, courseName, credits: 3, attr: "选修", unit: "药学院", ...extra };
}

function schedule(semester: string, courses: Array<{ name: string; teacher?: string }>): ScheduleResult {
  return {
    title: "",
    semesters: [],
    currentSemester: semester,
    weeks: [],
    currentWeek: "",
    cells: [{ day: 1, bigSlot: 1, courses: courses.map((c) => ({ ...c, weeks: "1-16(周)", weekList: [] })) }],
  } as ScheduleResult;
}

function row(id: number, overrides: Partial<CatalogRow> = {}): CatalogRow {
  return { id, code: `C${id}`, name: `课程${id}`, credits: 2, category: "必修", college: null, teachers: [], ...overrides };
}

let nextTopicId = 1;
function rating(courseId: number, courseTeacherId: number | null, recommend: number, overrides: Partial<CatalogRating> = {}): CatalogRating {
  return { topicId: nextTopicId++, courseId, courseTeacherId, authorId: 1, semester: null, recommend, reward: 3, difficulty: 3, givingScore: 3, createdAt: "2026-12-01T00:00:00Z", ...overrides };
}

test("评分四项都要在 1–5 之间，旧数据的 score 当作给分", () => {
  assert.deepEqual(normalizeReviewRatings({ difficulty: 2, reward: 4, recommend: 5, score: 3 }), { difficulty: 2, reward: 4, recommend: 5, givingScore: 3 });
  assert.equal(normalizeReviewRatings({ difficulty: 2, reward: 4, recommend: 5 }), null);
  assert.equal(normalizeReviewRatings({ difficulty: 0, reward: 4, recommend: 5, givingScore: 3 }), null);
  assert.equal(normalizeReviewRatings({ difficulty: 9, reward: 4, recommend: 5, givingScore: 3 }), null);
  assert.equal(normalizeReviewRatings("5"), null);
});

test("教师栏按常见分隔符拆开，去掉括号说明和占位词", () => {
  assert.deepEqual(splitTeacherNames("王明、李华,张三（主讲） 待定"), ["王明", "李华", "张三"]);
  assert.deepEqual(splitTeacherNames("王明;王明讲师"), ["王明"]);
  assert.deepEqual(splitTeacherNames(undefined), []);
});

test("统计按评分平均，分布按推荐度计数", () => {
  const rows = [
    { difficulty: 2, reward: 4, recommend: 5, givingScore: 4 },
    { difficulty: 4, reward: 3, recommend: 3, givingScore: 2 },
  ];
  assert.deepEqual(summarizeRatings(rows), { count: 2, recommend: 4, reward: 3.5, difficulty: 3, grading: 3 });
  assert.deepEqual(summarizeRatings([]), { count: 0, recommend: 0, reward: 0, difficulty: 0, grading: 0 });
  assert.deepEqual(ratingDistribution(rows), [0, 0, 1, 0, 1]);
});

test("排序推荐度：一篇五星排不过十篇四星半", () => {
  const one = { count: 1, recommend: 5, reward: 0, difficulty: 0, grading: 0 };
  const many = { count: 10, recommend: 4.5, reward: 0, difficulty: 0, grading: 0 };
  assert.ok(rankingScore(many) > rankingScore(one));
  assert.equal(rankingScore({ ...one, count: 0 }), 0);
});

test("导入：成绩优先于培养方案，同一门课取最新学期的成绩", () => {
  const courses = buildSyncedCourses({
    pyfa: [pyfa("A1", "药理学", { unit: "药学院" }), pyfa("B2", "有机化学")],
    grades: [grade("A1", "药理学", "2024-2025-1", "60"), grade("A1", "药理学", "2024-2025-2", "88")],
    schedules: [],
  });
  const a1 = courses.find((c) => c.code === "A1")!;
  assert.equal(a1.source, "grade");
  assert.equal(a1.semester, "2024-2025-2");
  assert.equal(a1.score, "88");
  assert.equal(a1.college, "药学院");
  assert.equal(courses.find((c) => c.code === "B2")!.source, "pyfa");
});

test("导入：课表按课程名对回代码，补上老师，没出成绩的课标为在修", () => {
  const courses = buildSyncedCourses({
    pyfa: [pyfa("B2", "有机化学"), pyfa("C3", "生物化学（实验）")],
    grades: [grade("A1", "药理学", "2024-2025-1")],
    schedules: [
      schedule("2025-2026-1", [{ name: "有 机 化学", teacher: "李华、王明" }, { name: "生物化学", teacher: "赵六" }, { name: "不在目录里的课", teacher: "钱七" }]),
      schedule("2024-2025-1", [{ name: "药理学", teacher: "张三" }]),
    ],
  });
  const byCode = new Map(courses.map((c) => [c.code, c]));
  assert.deepEqual(byCode.get("B2")!.teacherNames, ["李华", "王明"]);
  assert.equal(byCode.get("B2")!.source, "schedule");
  assert.equal(byCode.get("B2")!.semester, "2025-2026-1");
  assert.deepEqual(byCode.get("C3")!.teacherNames, ["赵六"]);
  assert.equal(byCode.get("A1")!.source, "grade");
  assert.deepEqual(byCode.get("A1")!.teacherNames, ["张三"]);
  assert.equal(courses.length, 3);
});

test("课程名比对忽略空白、全角括号和末尾说明", () => {
  assert.deepEqual(courseNameKeys("生物化学（实验）"), ["生物化学(实验)", "生物化学"]);
  assert.deepEqual(courseNameKeys(" 药 理学 "), ["药理学"]);
});

test("往期课表只补成绩里出现过的学期，新的在前", () => {
  const grades = [grade("A", "a", "2023-2024-1"), grade("B", "b", "2024-2025-2"), grade("C", "c", "2024-2025-1"), grade("D", "d", "2024-2025-2")];
  assert.deepEqual(gradeSemesters(grades, ["2024-2025-2"], 6), ["2024-2025-1", "2023-2024-1"]);
  assert.deepEqual(gradeSemesters(grades, [], 1), ["2024-2025-2"]);
});

test("老师姓名去掉教务接在后面的职称，不误伤姓名本身", () => {
  assert.equal(cleanTeacherName("张映雪讲师"), "张映雪");
  assert.equal(cleanTeacherName("胡巍助理研究员"), "胡巍");
  assert.equal(cleanTeacherName("李宣仪副研究员"), "李宣仪");
  assert.equal(cleanTeacherName("陈安婕助教"), "陈安婕");
  assert.equal(cleanTeacherName("王明副教授"), "王明");
  assert.equal(cleanTeacherName("王老师"), "王老师");
  assert.equal(cleanTeacherName("欧阳家骅"), "欧阳家骅");
  assert.equal(cleanTeacherName("Annette"), "Annette");
});

test("同名不同代码的课合成一门，点评合在一起，代表 id 取点评最多的代码", () => {
  const catalog = buildCatalog([
    row(1, { code: "A1", name: "高等数学（一）", credits: 5 }),
    row(2, { code: "A2", name: "高等数学(一)", credits: 3, category: "选修" }),
    row(3, { code: "A3", name: "高等数学（二）" }),
  ], [rating(2, null, 5), rating(2, null, 4), rating(1, null, 3)]);
  assert.equal(catalog.length, 2);
  const merged = catalog.find((c) => c.ids.length === 2)!;
  assert.equal(merged.id, 2);
  assert.deepEqual(merged.ids, [2, 1]);
  assert.deepEqual(merged.codes, ["A2", "A1"]);
  assert.equal(merged.stats.count, 3);
  assert.equal(merged.stats.recommend, 4);
  assert.deepEqual([...merged.categories].sort(), ["必修", "选修"].sort());
  assert.notEqual(courseGroupKey("高等数学（一）"), courseGroupKey("高等数学（二）"));
});

test("同一位老师带不带职称、在哪个代码下都算一个人，有点评的排前面", () => {
  const [merged] = buildCatalog([
    row(1, { name: "体育（一）", teachers: [{ id: 1, name: "陈安婕", courseTeacherId: 11 }, { id: 2, name: "张映雪", courseTeacherId: 12 }] }),
    row(2, { name: "体育（一）", teachers: [{ id: 3, name: "张映雪讲师", courseTeacherId: 21 }] }),
  ], [rating(1, 12, 5), rating(2, 21, 3)]);
  assert.deepEqual(merged.teachers.map((t) => t.name), ["张映雪", "陈安婕"]);
  assert.deepEqual([...merged.teachers[0].courseTeacherIds].sort(), [12, 21]);
  assert.equal(merged.teachers[0].stats.count, 2);
  assert.equal(merged.teachers[0].stats.recommend, 4);
});

test("体育等按学期拆开的课合成一门，高等数学（一）（二）仍分开", () => {
  for (const name of ["体育（一）", "体育（四）", "体育(二)", "体育2", "体育Ⅲ", "体育"]) {
    assert.equal(courseGroupKey(name), "体育", name);
    assert.equal(courseDisplayName(name), "体育", name);
  }
  assert.equal(courseGroupKey("大学英语（一）"), courseGroupKey("大学英语（四）"));
  for (const name of ["高等数学（一）", "体育俱乐部", "发现体育之美", "大学英语语法", "高阶大学英语"]) {
    assert.equal(isTermSeries(name), false, name);
    assert.equal(courseDisplayName(name), name);
  }
  const [pe, ...rest] = buildCatalog([
    row(1, { name: "体育（一）", credits: 0.8, teachers: [{ id: 1, name: "陈安婕", courseTeacherId: 11 }] }),
    row(2, { name: "体育（二）", credits: 1, teachers: [{ id: 1, name: "陈安婕", courseTeacherId: 21 }, { id: 2, name: "赵晓虎", courseTeacherId: 22 }] }),
  ], [rating(1, 11, 5), rating(2, 21, 3), rating(2, 22, 4)]);
  assert.equal(rest.length, 0);
  assert.equal(pe.name, "体育");
  assert.equal(pe.perTeacher, true);
  assert.equal(pe.credits, null);
  assert.deepEqual(pe.teachers.map((t) => [t.name, t.stats.count]), [["陈安婕", 2], ["赵晓虎", 1]]);
  assert.deepEqual(["体育", "体育（一）", "体育二"].map((q) => queryCatalog([pe], { q }).length), [1, 1, 1]);
});

test("搜索：每个词都要命中课程名、任一代码或老师", () => {
  const catalog = buildCatalog([
    row(1, { code: "YX101", name: "药理学", teachers: [{ id: 1, name: "王明讲师", courseTeacherId: 1 }] }),
    row(2, { code: "YX102", name: "药理学" }),
  ], []);
  const found = (q: string) => queryCatalog(catalog, { q }).length;
  assert.equal(found("药理 王明"), 1);
  assert.equal(found("yx102"), 1);
  assert.equal(found("王明讲师"), 1);
  assert.equal(found("药理 李华"), 0);
});

test("搜老师时列表直接带上这位老师的评分，点评多的课在前", () => {
  const others = [1, 2, 3].map((n) => ({ id: n, name: `甲乙${n}`, courseTeacherId: n }));
  const catalog = buildCatalog([
    row(1, { name: "大学英语", teachers: [...others, { id: 9, name: "王辉", courseTeacherId: 19 }] }),
    row(2, { name: "英语写作", teachers: [{ id: 9, name: "王辉", courseTeacherId: 29 }] }),
  ], [rating(1, 1, 5), rating(1, 2, 5), rating(1, 3, 5), rating(2, 29, 2)]);
  const list = queryCatalog(catalog, { q: "王辉" });
  assert.deepEqual(list.map((c) => c.id), [2, 1]);
  const item = catalogListItem(list[1], "王辉");
  assert.equal(item.teachers[0].name, "王辉");
  assert.equal(item.teachers[0].matched, true);
  assert.equal(item.teachers.length, 3);
  assert.equal(item.teacherCount, 4);
  assert.deepEqual(matchedTeachers(list[1], "英语"), []);
});

test("列表排序：默认按评价数，搜索时代码完全一致的排第一", () => {
  const catalog = buildCatalog([
    row(1, { code: "A100", name: "高等数学" }),
    row(2, { code: "A10", name: "高等数学实验" }),
    row(3, { code: "B1", name: "大学英语" }),
  ], [
    rating(1, null, 3, { difficulty: 4 }), rating(1, null, 3, { difficulty: 4 }),
    rating(2, null, 5, { difficulty: 2, givingScore: 4 }),
  ]);
  assert.deepEqual(queryCatalog(catalog, {}).map((c) => c.id), [1, 2, 3]);
  assert.deepEqual(queryCatalog(catalog, { q: "A10" }).map((c) => c.id), [2, 1]);
  assert.deepEqual(queryCatalog(catalog, { sort: "easy" }).map((c) => c.id), [2, 1, 3]);
  assert.deepEqual(queryCatalog(catalog, { reviewedOnly: true }).map((c) => c.id), [1, 2]);
});

test("课程性质按出现次数列出", () => {
  const catalog = buildCatalog([row(1, { category: "选修" }), row(2, { category: "必修" }), row(3, { category: "必修" }), row(4, { category: null })], []);
  assert.deepEqual(catalogCategories(catalog), ["必修", "选修"]);
});

test("我名下同一门课的多条记录合成一条：在修优先，老师合并，评过任一代码就算评过", () => {
  const [course] = buildCatalog([row(1, { name: "形势与政策" }), row(2, { name: "形势与政策" }), row(3, { name: "形势与政策" })], []);
  const links = new Map<number, MineLink>([
    [1, { courseId: 1, source: "grade", semester: "2024-2025-1", score: "90", teacherNames: ["李华"] }],
    [2, { courseId: 2, source: "schedule", semester: "2026-2027-1", score: null, teacherNames: ["王明"] }],
    [3, { courseId: 3, source: "pyfa", semester: null, score: null, teacherNames: [] }],
  ]);
  const mine = mergeMine(course, links, new Map([[1, [{ topicId: 7, pending: false, recommend: 4, teacherName: null }]]]))!;
  assert.equal(mine.courseId, 2);
  assert.equal(mine.source, "schedule");
  assert.deepEqual(mine.teacherNames, ["王明", "李华"]);
  assert.equal(mine.review?.topicId, 7);
  assert.deepEqual(mine.terms.map((t) => t.courseId), [2, 1, 3]);
  assert.equal(mergeMine(course, new Map(), new Map()), null);
});
