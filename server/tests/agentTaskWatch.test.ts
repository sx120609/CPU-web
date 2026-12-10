import assert from "node:assert/strict";
import test from "node:test";
import type { GradeRow } from "../src/services/jwxtParser";
import { buildWakePrompt, parseWakeDecision } from "../src/services/agentTask/wake";
import {
  buildTodaySnapshot,
  composeNotice,
  diffGrades,
  electricFinding,
  evaluateWatch,
  examFindings,
  libraryFindings,
  parseWatchState,
  pickUnsent,
  type WatchSources,
  clampNextWake,
  outOfQuietHours,
} from "../src/services/agentTask/watch";

const grade = (courseName: string, score: string, extra: Partial<GradeRow> = {}): GradeRow => ({
  semester: "2026-2027-1",
  courseName,
  score,
  scoreNum: Number.parseFloat(score) || null,
  ...extra,
});

test("成绩：第一次只记下现有的，之后新出的才提醒，待出分的不算", () => {
  const first = diffGrades([grade("药物分析", "92", { gpa: 4.2 }), grade("有机化学", "")], {});
  assert.equal(first.findings.length, 0);
  assert.equal(first.keys.length, 1);

  const state = { grades: first.keys, gradesSeeded: true };
  const same = diffGrades([grade("药物分析", "92")], state);
  assert.equal(same.findings.length, 0);

  const pending = diffGrades([grade("药物分析", "92"), grade("药理学", "0", { final: "", finalWeight: "60%" })], state);
  assert.equal(pending.findings.length, 0, "期末待出分不当成新成绩");

  const fresh = diffGrades([grade("药物分析", "92"), grade("有机化学", "88", { gpa: 3.8 })], state);
  assert.equal(fresh.findings.length, 1);
  assert.equal(fresh.findings[0].title, "成绩出了：有机化学");
  assert.match(fresh.findings[0].content, /有机化学：88，绩点 3.8/u);
});

test("考试：只提醒今天还没开考的和明天的", () => {
  const found = examFindings([
    { courseName: "药物分析", examTime: "2026-12-08 09:00-11:00", location: "B211", seat: "12", daysUntil: 1 },
    { courseName: "物理化学", examTime: "2026-12-07 08:30-10:30", location: "A101", daysUntil: 0 },
    { courseName: "生物化学", examTime: "2026-12-07 14:00-16:00", location: "待定", daysUntil: 0 },
    { courseName: "药理学", examTime: "2026-12-12 09:00-11:00", daysUntil: 5 },
  ], "10:15");
  assert.deepEqual(found.map((item) => item.title), ["明天考 药物分析", "今天考 生物化学"]);
  assert.match(found[0].content, /地点：B211，座位 12/u);
  assert.doesNotMatch(found[1].content, /待定，/u);
});

test("电费：低了才提醒，隔两天再说一次", () => {
  assert.equal(electricFinding({ ok: true, lowElectricAlert: false, balanceYuan: 80 }), null);
  const low = electricFinding({ ok: true, lowElectricAlert: true, balanceYuan: 12.5, remainKwh: 20, dorm: "3 栋 402" });
  assert.ok(low);
  assert.match(low!.content, /3 栋 402：余额 12.5 元，剩 20 度/u);

  const now = Date.parse("2026-12-07T12:00:00Z");
  const sentYesterday = pickUnsent([low!], { sent: { "electric:low": now - 24 * 3_600_000 } }, now);
  assert.equal(sentYesterday.fresh.length, 0);
  const sentLongAgo = pickUnsent([low!], { sent: { "electric:low": now - 49 * 3_600_000 } }, now);
  assert.equal(sentLongAgo.fresh.length, 1);
});

test("借阅：3 天内到期和已过期的合成一条，发过的不再发", () => {
  const found = libraryFindings([
    { title: "药理学", dueDate: "2026-12-09", renewLeft: 1 },
    { title: "有机化学", dueDate: "2026-12-05" },
    { title: "分析化学", dueDate: "2026-12-30" },
  ], "2026-12-07");
  assert.equal(found.length, 1);
  assert.equal(found[0].title, "2 本书快到期了");
  assert.match(found[0].content, /《药理学》2 天后到期，还能续借/u);
  assert.match(found[0].content, /《有机化学》已过期 2 天/u);

  const now = Date.now();
  assert.equal(pickUnsent(found, { sent: { [found[0].key]: now - 3_600_000 } }, now).fresh.length, 0);
});

const sources = (extra: Partial<WatchSources> = {}): WatchSources => ({
  hasJwxt: true,
  grades: null,
  exams: { ok: true, upcomingExams: [
    { courseName: "药物分析", examTime: "2026-12-08 09:00-11:00", location: "待定", seat: "", daysUntil: 1 },
    { courseName: "药理学", examTime: "2027-01-10 09:00-11:00", daysUntil: 34 },
  ] },
  electric: { ok: true, lowElectricAlert: true, balanceYuan: 9.8, remainKwh: 15, dorm: "3 栋 402" },
  library: { ok: true, overview: { loans: [{ title: "药理学", dueDate: "2026-12-09" }, { title: "分析化学", dueDate: "2027-01-30" }] } },
  timetable: {
    ok: true,
    dailyPlan: [
      { date: "2026-12-07", weekday: "周一", courses: [{ time: "08:00-09:40", name: "药物分析", location: "B211" }], agenda: [{ title: "组会", time: "19:00", done: false }] },
      { date: "2026-12-08", weekday: "周二", courses: [], agenda: [] },
      { date: "2026-12-09", weekday: "周三", courses: [{ time: "10:00-11:40", name: "药理学" }, { time: "08:00-09:40", name: "药物分析" }], agenda: [] },
    ],
    openTodos: [{ title: "交实验报告", date: "2026-12-06", overdue: true }],
    openTodosTotal: 2,
  },
  ...extra,
});

test("今天：只留今明两天，两周内的考试，七天内到期的书", () => {
  const snapshot = buildTodaySnapshot(sources(), new Date("2026-12-07T02:00:00Z"));
  assert.equal(snapshot.date, "2026-12-07");
  assert.deepEqual(snapshot.days.map((day) => day.label), ["今天", "明天"]);
  assert.deepEqual(snapshot.days[0].courses, [{ time: "08:00-09:40", name: "药物分析", location: "B211" }]);
  assert.deepEqual(snapshot.week, { courses: 2, sessions: 3, earlyDays: 2 });
  assert.deepEqual(snapshot.exams.map((exam) => [exam.courseName, exam.location]), [["药物分析", ""]]);
  assert.equal(snapshot.electric?.low, true);
  assert.deepEqual(snapshot.loans.map((loan) => [loan.title, loan.days]), [["药理学", 2]]);
  assert.equal(snapshot.todos.total, 2);
  assert.deepEqual(snapshot.notes, []);

  const offline = buildTodaySnapshot(sources({ hasJwxt: false, timetable: { ok: true, dailyPlan: [] } }), new Date("2026-12-07T02:00:00Z"));
  assert.equal(offline.week, null);
  assert.match(offline.notes[0], /还没连上教务/u);
  assert.equal(offline.jwxt, "none");
  assert.equal(snapshot.jwxt, "fresh");

  // 学校登录过期但有上一次读到的课表：照常用，不算读不到，也不催用户
  const stale = buildTodaySnapshot(sources({ academicAsOf: Date.parse("2026-12-06T12:00:00Z") }), new Date("2026-12-07T02:00:00Z"));
  assert.equal(stale.jwxt, "stale");
  assert.deepEqual(stale.notes, []);
  assert.equal(stale.days[0].courses.length, 1);

  // 什么都读不到：说一句会自动续上，不叫用户去重新登录
  const expired = buildTodaySnapshot(sources({ timetable: { ok: true, dailyPlan: [], courseFetchNotice: "x" } }), new Date("2026-12-07T02:00:00Z"));
  assert.equal(expired.jwxt, "expired");
  assert.doesNotMatch(expired.notes.join(""), /重新登录/u);
});

test("盯着：同一件事只提醒一次，电费回到正常后再低会再提醒", () => {
  const now = new Date("2026-12-07T02:00:00Z");
  const first = evaluateWatch(sources(), {}, now);
  assert.deepEqual(first.fresh.map((item) => item.kind).sort(), ["electric", "exam", "library"]);

  const again = evaluateWatch(sources(), first.state, new Date(now.getTime() + 3_600_000));
  assert.equal(again.fresh.length, 0);

  const normal = evaluateWatch(sources({ electric: { ok: true, lowElectricAlert: false, balanceYuan: 60 } }), again.state, new Date(now.getTime() + 7_200_000));
  assert.equal(normal.state.sent?.["electric:low"], undefined);
  const lowAgain = evaluateWatch(sources(), normal.state, new Date(now.getTime() + 10_800_000));
  assert.deepEqual(lowAgain.fresh.map((item) => item.kind), ["electric"]);
});

test("几件事合成一条消息；坏掉的状态当成空的", () => {
  const notice = composeNotice([
    { key: "a", kind: "exam", title: "明天考 药物分析", content: "时间：9:00", link: "/jwxt" },
    { key: "b", kind: "electric", title: "宿舍电费快用完了", content: "余额 10 元", link: "/services?open=electric" },
  ]);
  assert.equal(notice.title, "有 2 件事要留意");
  assert.match(notice.content, /【明天考 药物分析】\n时间：9:00\n\n【宿舍电费快用完了】/u);
  assert.equal(notice.link, "/jwxt");
  assert.deepEqual(parseWatchState("{oops"), {});
  assert.deepEqual(parseWatchState(""), {});
});

test("主动找我：模型定的下次醒来夹在 15 分钟到 16 小时之间，落在夜里挪到早上 6:30", () => {
  const now = new Date("2026-12-07T02:00:00Z"); // 北京时间 10:00
  assert.equal(clampNextWake(new Date("2026-12-07T02:05:00Z"), now).toISOString(), "2026-12-07T02:15:00.000Z");
  assert.equal(clampNextWake(new Date("2026-12-07T05:40:00Z"), now).toISOString(), "2026-12-07T05:40:00.000Z");
  assert.equal(clampNextWake(null, now).toISOString(), "2026-12-07T05:00:00.000Z");
  // 北京时间 23:30 → 第二天 06:30
  assert.equal(clampNextWake(new Date("2026-12-07T15:30:00Z"), now).toISOString(), "2026-12-07T22:30:00.000Z");
  // 北京时间凌晨 03:00 → 当天 06:30
  assert.equal(outOfQuietHours(new Date("2026-12-07T19:00:00Z")).toISOString(), "2026-12-07T22:30:00.000Z");
});

test("主动找我：读模型回的决定，链接只收站内路径，读不出来是 null", () => {
  const decision = parseWakeDecision('```json\n{"messages":[{"title":"20 分钟后药剂学","content":"在 E104","link":"/schedule"},{"title":"x","content":"y","link":"https://evil.example"}],"nextCheck":"2026-12-07 13:10","note":"下午课前再提醒"}\n```');
  assert.ok(decision);
  assert.equal(decision!.messages.length, 2);
  assert.equal(decision!.messages[1].link, "/xiaojian");
  // 没写类别的按“课程和日程”，urgent 只认 true
  assert.equal(decision!.messages[0].kind, "schedule");
  assert.equal(decision!.messages[0].urgent, false);
  const typed = parseWakeDecision('{"messages":[{"title":"明天考药化","content":"9 点 B311","link":"/jwxt","kind":"event","urgent":true},{"title":"x","content":"y","link":"/x","kind":"乱写"}]}');
  assert.equal(typed!.messages[0].kind, "event");
  assert.equal(typed!.messages[0].urgent, true);
  assert.equal(typed!.messages[1].kind, "schedule");
  assert.equal(decision!.nextCheckAt?.toISOString(), "2026-12-07T05:10:00.000Z");
  assert.equal(decision!.note, "下午课前再提醒");
  assert.deepEqual(parseWakeDecision('{"messages":[],"nextCheck":"随便"}'), { messages: [], nextCheckAt: null, note: "" });
  assert.equal(parseWakeDecision("不是 JSON"), null);
});

test("主动找我：给模型的提示带上主动程度、新情况和考试的具体日期", () => {
  const prompt = buildWakePrompt({
    now: new Date("2026-12-07T05:00:00Z"),
    level: "low",
    snapshot: {
      at: Date.parse("2026-12-07T01:00:00Z"),
      date: "2026-12-07",
      days: [{ date: "2026-12-07", weekday: "周一", label: "今天", courses: [{ time: "13:30-15:10", name: "药剂学", location: "E104" }], agenda: [] }],
      week: null,
      todos: { total: 0, items: [] },
      exams: [{ courseName: "药物化学", examTime: "09:00-11:00", location: "B311", seat: "12", daysUntil: 2 }],
      electric: null,
      loans: [],
      notes: [],
      jwxt: "stale",
      academicAsOf: Date.parse("2026-12-06T12:30:00Z"),
    },
    pending: [{ key: "grade:x", kind: "grade", title: "成绩出了：药理学", content: "药理学：92", link: "/jwxt" }],
    note: "",
    budget: "【打扰额度】不紧急的消息今天还能发 1 条（每天最多 1 条）。",
    brandName: "药大拾间",
    nickname: "小王",
    memories: [],
    recent: [],
    chats: ["- 12-07 09:10 用户说：周三药化考试前一晚提醒我带计算器"],
    voice: "",
  });
  assert.match(prompt.system, /你是拾小间/u);
  assert.match(prompt.user, /带计算器/u);
  assert.match(prompt.system, /只在真正要紧/u);
  assert.match(prompt.system, /今天还能发 1 条/u);
  assert.match(prompt.system, /公告和论坛帖子/u);
  assert.match(prompt.user, /成绩出了：药理学/u);
  assert.match(prompt.user, /2026-12-09 09:00-11:00 药物化学/u);
  assert.match(prompt.user, /13:30-15:10 药剂学 @E104/u);
  // 学校登录过期不是要告诉用户的事
  assert.match(prompt.user, /2026-12-06 20:30 读到的/u);
  assert.match(prompt.system, /一个字都别提/u);
  assert.doesNotMatch(prompt.system + prompt.user, /重新登录/u);
});
