import assert from "node:assert/strict";
import test from "node:test";
import type { GradeRow } from "../src/services/jwxtParser";
import {
  composeNotice,
  diffGrades,
  electricFinding,
  examFindings,
  libraryFindings,
  parseWatchState,
  pickUnsent,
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
