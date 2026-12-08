import assert from "node:assert/strict";
import test from "node:test";
import {
  examCountdownLabel,
  examUrgency,
  parseExamTime,
  planExams,
} from "../src/components/jwxt/examSchedule";
import { examAgendaDraft, examAgendaId, examAgendaState } from "../src/components/jwxt/examAgenda";
import { normalizeAgendaItem } from "../src/utils/agenda";

test("exam times in the formats the school uses are read into a date and clock range", () => {
  assert.deepEqual(parseExamTime("2026-06-20 09:00-11:00"), { date: "2026-06-20", start: "09:00", end: "11:00" });
  assert.deepEqual(parseExamTime("2026/6/2 9:00~11:30"), { date: "2026-06-02", start: "09:00", end: "11:30" });
  assert.deepEqual(parseExamTime("2026年06月20日 14:00:00--16:00:00"), { date: "2026-06-20", start: "14:00", end: "16:00" });
  assert.deepEqual(parseExamTime("2026-06-20 (星期六) 09:00"), { date: "2026-06-20", start: "09:00", end: null });
  assert.deepEqual(parseExamTime("2026-06-20"), { date: "2026-06-20", start: null, end: null });
  // An end before the start is dropped rather than trusted.
  assert.deepEqual(parseExamTime("2026-06-20 11:00-09:00"), { date: "2026-06-20", start: "11:00", end: null });
  assert.equal(parseExamTime("2026-02-30 09:00-11:00"), null);
  assert.equal(parseExamTime("待定"), null);
  assert.equal(parseExamTime(undefined), null);
});

test("urgency counts calendar days and ends a same-day exam at its finishing time", () => {
  const now = new Date(2026, 5, 20, 10, 0);
  assert.equal(examUrgency(parseExamTime("2026-06-20 09:00-11:00"), now), "today");
  assert.equal(examUrgency(parseExamTime("2026-06-20 08:00-09:30"), now), "ended");
  assert.equal(examUrgency(parseExamTime("2026-06-20"), now), "today");
  assert.equal(examUrgency(parseExamTime("2026-06-21 08:00-09:30"), now), "urgent");
  assert.equal(examUrgency(parseExamTime("2026-06-23 08:00"), now), "urgent");
  assert.equal(examUrgency(parseExamTime("2026-06-24 08:00"), now), "soon");
  assert.equal(examUrgency(parseExamTime("2026-06-27 08:00"), now), "soon");
  assert.equal(examUrgency(parseExamTime("2026-06-28 08:00"), now), "later");
  assert.equal(examUrgency(parseExamTime("2026-06-19 23:00"), now), "ended");
  assert.equal(examUrgency(null, now), "unknown");
});

test("plans put upcoming exams first, then undated ones, then the most recently finished", () => {
  const now = new Date(2026, 5, 20, 10, 0);
  const plans = planExams([
    { courseName: "早考完", examTime: "2026-06-01 09:00-11:00" },
    { courseName: "远", examTime: "2026-07-01 09:00-11:00" },
    { courseName: "待定", examTime: "" },
    { courseName: "近", examTime: "2026-06-21 14:00-16:00" },
    { courseName: "刚考完", examTime: "2026-06-18 09:00-11:00" },
    { courseName: "近但早", examTime: "2026-06-21 08:00-10:00" },
  ], now);
  assert.deepEqual(plans.map((plan) => plan.exam.courseName), ["近但早", "近", "远", "待定", "刚考完", "早考完"]);
  assert.deepEqual(plans.map(examCountdownLabel), ["明天", "明天", "11 天后", "时间待定", "已结束", "已结束"]);
  assert.equal(plans[0].daysLeft, 1);
});

test("an exam becomes one agenda item with a stable id, and changes to it are noticed", () => {
  const now = new Date(2026, 11, 8, 10, 0);
  const [plan] = planExams([
    { courseName: "药理学  上", courseCode: "YL101", examTime: "2026-12-30 09:00-11:00", location: "A101", seat: "15", examType: "期末" },
  ], now);
  const draft = examAgendaDraft(plan, "2026-2027-1", "药化24201505的考场");
  assert.ok(draft);
  assert.match(draft.id, /^[a-z0-9]{6,24}$/u);
  assert.equal(draft.id, examAgendaId("2026-2027-1", plan.exam));
  assert.notEqual(draft.id, examAgendaId("2025-2026-2", plan.exam));
  assert.equal(draft.title, "考试：药理学 上 @A101");
  assert.deepEqual([draft.date, draft.start, draft.end, draft.location], ["2026-12-30", "09:00", "11:00", "A101"]);
  assert.equal(draft.note, "座位号 15\n期末\n药化24201505的考场");

  // What the agenda stores after its own clean-up still counts as the same exam.
  const stored = normalizeAgendaItem({ ...draft, remind: 1440, createdAt: 1, updatedAt: 1 });
  assert.equal(examAgendaState(draft, stored), "added");
  assert.equal(examAgendaState(draft, null), "none");
  // The user changing the reminder is theirs to keep; a new room is not.
  assert.equal(examAgendaState(draft, stored && { ...stored, remind: 60 }), "added");
  assert.equal(examAgendaState(draft, stored && { ...stored, location: "B202" }), "changed");

  // No room yet (class not chosen): the title stays plain, and gains the room once it is known.
  const [roomless] = planExams([{ courseName: "药剂学", examTime: "2026-12-31 14:00-16:00" }], now);
  assert.equal(examAgendaDraft(roomless, "2026-2027-1")?.title, "考试：药剂学");

  const [undated] = planExams([{ courseName: "待定", examTime: "待定" }], now);
  assert.equal(examAgendaDraft(undated, "2026-2027-1"), null);
});
