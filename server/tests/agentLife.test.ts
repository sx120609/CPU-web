import assert from "node:assert/strict";
import test from "node:test";
import { campusPlacesFor, estimateRoute, personalMinutes, planDayCommute, resolvePlace } from "../src/services/agentTask/campusRoute";
import { analyzeTopic, extractDeadlines, scoreForum, scoreNotice, type PatrolUser } from "../src/services/agentTask/patrol";
import { describeProactiveForPrompt, inClass, isNight, mergeItems, planDelivery, type ProactiveItem } from "../src/services/agentTask/proactive";
import { commuteModeOf, describeProfileForPrompt, earlyMinutesOf } from "../src/services/agentTask/profile";

const campus = campusPlacesFor("cpu")!;

test("校园地图：教室号、宿舍代号、楼名都认得出", () => {
  assert.ok(campus, "药大有校园地图数据");
  assert.equal(campusPlacesFor("no-such-school"), null);
  assert.deepEqual(pick("C202"), ["teach-C", 2]);
  assert.deepEqual(pick("江宁校区 求真楼C305"), ["teach-C", 3]);
  assert.deepEqual(pick("E104"), ["teach-E", 1]);
  assert.deepEqual(pick("H6-302"), ["dorm-H6", null]);
  assert.deepEqual(pick("江宁 文正苑6号楼 3 302"), ["dorm-H6", null]);
  // G1 不能认成 G10，G10 也不能认成 G1
  assert.deepEqual(pick("G1"), ["dorm-G1", null]);
  assert.deepEqual(pick("G10 楼"), ["dorm-G10", null]);
  assert.deepEqual(pick("图书馆三楼"), ["library", null]);
  assert.deepEqual(pick("二食堂"), ["canteen-2", null]);
  assert.equal(resolvePlace(campus, "玄武门校区 第一教学楼"), null);
});

function pick(text: string) {
  const found = resolvePlace(campus, text);
  return found ? [found.place.id, found.floor] : null;
}

test("路程：H6 到求真楼走路十几分钟、骑车六七分钟；用户说过的实际用时优先，下雨骑车多算", () => {
  const h6 = resolvePlace(campus, "H6")!.place;
  const c = resolvePlace(campus, "C202")!;
  const estimate = estimateRoute(campus, h6, c.place, { floor: c.floor });
  assert.ok(estimate.meters > 900 && estimate.meters < 1_300, `距离 ${estimate.meters}`);
  assert.ok(estimate.minutes.walk >= 12 && estimate.minutes.walk <= 18, `走路 ${estimate.minutes.walk}`);
  assert.ok(estimate.minutes.bike >= 5 && estimate.minutes.bike <= 9, `骑车 ${estimate.minutes.bike}`);
  assert.ok(estimate.minutes.ebike <= estimate.minutes.bike);
  assert.equal(personalMinutes(estimate, "bike", { minutes: 5, mode: "bike", at: 0 }).minutes, 5);
  assert.ok(personalMinutes(estimate, "bike", null, true).minutes > estimate.minutes.bike);
  // 同一栋楼：零距离也至少 1 分钟（爬楼另算）
  assert.equal(estimateRoute(campus, c.place, c.place).meters, 0);
});

test("一天的课：算出第一节几点出门、换楼来不及、饭点被夹得很紧", () => {
  const dorm = resolvePlace(campus, "H6")!.place;
  const notes = planDayCommute({
    data: campus,
    date: "今天",
    dorm,
    mode: "walk",
    early: 5,
    courses: [
      { time: "08:00-09:35", name: "药理学", location: "C202" },
      { time: "09:45-11:20", name: "药剂学", location: "实训楼 101" },
      { time: "11:30-12:10", name: "体育", location: "体育馆" },
      { time: "12:40-14:15", name: "药化", location: "A301" },
    ],
  });
  const first = notes.find((note) => note.type === "first")!;
  assert.ok(first.text.includes("出门"));
  assert.ok(first.at < 8 * 60 - 5);
  assert.ok(notes.some((note) => note.type === "meal" && note.tight && note.minutes === 30));
  // 没有宿舍就不估第一节，也不瞎猜
  const noDorm = planDayCommute({ data: campus, date: "今天", dorm: null, mode: "walk", early: 5, courses: [{ time: "08:00-09:35", name: "药理学", location: "C202" }] });
  assert.equal(noDorm.length, 0);
});

test("打扰额度：关掉的类别扔掉；紧急的不占额度；夜里和上课时间不紧急的留着；几条合成一条", () => {
  const items: ProactiveItem[] = [
    { kind: "notice", title: "奖学金申请", content: "12 月 12 日截止", link: "/forum/topic/1" },
    { kind: "meal", title: "中午很赶", content: "去二食堂", link: "/x" },
    { kind: "event", urgent: true, title: "明天考药化", content: "9 点", link: "/jwxt" },
    { kind: "forum", title: "药理学期末", content: "复习资料", link: "/forum/topic/2" },
  ];
  const noon = new Date("2026-12-09T04:00:00Z"); // 北京时间 12:00
  const plan = planDelivery(items, { kinds: { meal: false } }, "normal", noon);
  assert.deepEqual(plan.drop.map((item) => item.title), ["中午很赶"]);
  assert.deepEqual(plan.send.map((item) => item.title), ["奖学金申请", "明天考药化", "药理学期末"]);
  assert.equal(plan.normalCount, 1);
  // 今天额度用完：只剩紧急的
  const full = planDelivery(items, { day: { date: "2026-12-09", sent: 2 } }, "normal", noon);
  assert.deepEqual(full.send.map((item) => item.title), ["明天考药化"]);
  // 夜里：全部留着，连紧急的也等到早上
  const night = planDelivery(items, {}, "normal", new Date("2026-12-09T16:00:00Z"));
  assert.equal(night.send.length, 0);
  assert.equal(night.hold.length, 4);
  // 上课时：紧急的照发，不紧急的留着
  const inLesson = planDelivery(items, {}, "normal", noon, [{ time: "11:30-12:10" }]);
  assert.deepEqual(inLesson.send.map((item) => item.title), ["明天考药化"]);
  assert.equal(inLesson.hold.length, 3);
  // 自己停了的类别
  const paused = planDelivery(items, { paused: { notice: { until: noon.getTime() + 1_000, reason: "x" } } }, "normal", noon);
  assert.ok(paused.drop.some((item) => item.kind === "notice"));
  assert.equal(isNight(new Date("2026-12-09T22:00:00Z")), true); // 06:00
  assert.equal(isNight(new Date("2026-12-09T22:40:00Z")), false); // 06:40
  assert.equal(inClass([{ time: "08:00-09:35" }], new Date("2026-12-09T00:30:00Z")), true);
  const merged = mergeItems(items.slice(0, 2));
  assert.match(merged.title, /还有 1 件/u);
  assert.match(merged.content, /【奖学金申请】/u);
  assert.match(describeProactiveForPrompt({ kinds: { forum: false } }, "low", noon.getTime()), /每天最多 1 条[\s\S]*论坛新帖/u);
});

const published = new Date("2026-12-08T02:00:00Z");

function topic(title: string, content: string, department: string | null = "学生工作处") {
  return analyzeTopic({ id: 7, title, content, metadata: JSON.stringify({ sourceUrl: "https://xgc.cpu.edu.cn/c1a2/page.htm" }), createdAt: published, board: { name: department ?? "教务处", slug: "dept", feedDepartment: department } });
}

const student: PatrolUser = { userId: 1, schoolId: "cpu", college: "药学院", enrollYear: 2024, major: "药学 2024 级", courses: ["药理学（一）", "体育"], exams: ["药物化学"], forumAccess: true };

test("公告：认出截止日期，按学院年级课程打分，截止过了、点名别的年级、采购招标的不要", () => {
  assert.deepEqual(extractDeadlines("请于2026年12月12日前提交材料，逾期不候。", published), ["2026-12-12"]);
  assert.deepEqual(extractDeadlines("报名时间：12月10日至12月15日", published), ["2026-12-10", "2026-12-15"]);
  assert.deepEqual(extractDeadlines("1月5日截止", published), ["2027-01-05"]);
  const today = "2026-12-09";
  const scholarship = scoreNotice(topic("关于2024级本科生国家励志奖学金申请的通知", "药学院2024级同学请于12月12日前提交申请表。"), student, today)!;
  assert.ok(scholarship.score >= 8);
  assert.equal(scholarship.strong, true);
  assert.match(scholarship.reason, /12 月 12 日截止/u);
  assert.equal(scoreNotice(topic("2023级毕业实习安排", "请2023级同学于12月20日前报名"), student, today)!.score < 3, true);
  assert.equal(scoreNotice(topic("某项目采购公告", "12月20日截止"), student, today), null);
  assert.equal(scoreNotice(topic("奖学金申请", "请于12月1日前提交"), student, today), null);
  const course = scoreNotice(topic("药理学课程调课通知", "原定周三的药理学调到周五", "教务处"), student, today)!;
  assert.match(course.reason, /药理学/u);
  assert.equal(course.strong, false);
  assert.ok(scoreForum(topic("药理学期末复习资料分享", "整理了重点", null), student));
  assert.equal(scoreForum(topic("出一辆自行车", "九成新", null), student), null);
});

test("画像：怎么去上课、提前几分钟、给模型看的几行", () => {
  const profile = {
    fields: {
      dorm: { value: "文正苑6号楼（H6 302）", source: "electric" as const, confirmed: false, at: Date.now(), placeId: "dorm-H6" },
      commute: { value: "自行车", source: "user" as const, confirmed: true, at: Date.now() },
      early: { value: "提前 10 分钟", source: "user" as const, confirmed: true, at: Date.now() },
    },
    routes: { "dorm-H6>teach-C": { minutes: 5, mode: "bike" as const, at: Date.now() } },
    meals: [{ shop: "张良麻辣烫", at: Date.now() }],
  };
  assert.equal(commuteModeOf(profile), "bike");
  assert.equal(earlyMinutesOf(profile), 10);
  assert.equal(earlyMinutesOf({}), 5);
  const lines = describeProfileForPrompt(profile, campus).join("\n");
  assert.match(lines, /还没跟用户确认/u);
  assert.match(lines, /文正苑6号楼 到 求真楼（教学楼C） 骑车实际 5 分钟/u);
  assert.match(lines, /张良麻辣烫/u);
});
