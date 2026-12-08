import assert from "node:assert/strict";
import test from "node:test";
import type { ClassExamSchedule } from "../src/schools/classExamTypes";
import { cpuClassExamSchedules } from "../src/schools/cpu/classExams";
import { getSchool } from "../src/schools/registry";
import {
  classExamEntries,
  inferClassCandidates,
  listScheduleClasses,
  matchClassExams,
  parseClassCodes,
  pickClassExamSchedule,
} from "../src/services/classExamSchedule";
import { parseGroupParams } from "../src/services/studentExams";

const COLUMNS = ["courseCode", "courseName", "classCode", "className", "grade", "level", "department", "room", "date", "start", "end"];

function schedule(rows: string[][], overrides: Partial<ClassExamSchedule> = {}): ClassExamSchedule {
  return {
    id: "t-final",
    semester: "2026-2027-1",
    examType: "期末",
    examTypeCode: "3",
    title: "测试期末考试",
    publisher: "教务处",
    publishedAt: "2026-12-08",
    sourceUrl: "https://example.test/notice",
    period: { start: "2027-01-04", end: "2027-01-15" },
    notes: [],
    table: { source: "t.xlsx", semester: "2026-2027-1", columns: COLUMNS, rows },
    ...overrides,
  };
}

const sample = schedule([
  ["C1", "药剂学", "24201503", "药化24201503", "2024", "本科", "药学院", "D303", "2027-01-05", "09:00", "11:00"],
  ["C1", "药剂学", "24201504", "药化24201504", "2024", "本科", "药学院", "D303", "2027-01-05", "09:00", "11:00"],
  ["C1", "药剂学", "24201505", "药化24201505", "2024", "本科", "药学院", "D304", "2027-01-05", "09:00", "11:00"],
  ["C1", "药剂学", "3", "重修3人", "重修", "本科", "药学院", "D305", "2027-01-05", "09:00", "11:00"],
  ["C2", "药物分析", "24201505", "药化24201505", "2024", "本科", "药学院", "E101", "2027-01-08", "14:00", "16:00"],
  ["C2", "药物分析", "24201501", "药化24201501", "2024", "本科", "药学院", "E102", "2027-01-08", "14:00", "16:00"],
  ["C6", "有机化学", "23201505", "药化23201505", "2023", "本科", "药学院", "E201", "2027-01-07", "09:00", "11:00"],
  ["C3", "生理学", "5", "重修5人", "重修", "本科", "基础医学院", "B201", "2027-01-09", "09:00", "11:00"],
  ["E1", "大学英语（一）", "B15+B16", "B15+B16", "2026", "本科", "外国语学院", "B210", "2027-01-08", "14:00", "16:00"],
  ["E1", "大学英语（一）", "A1+A4", "A1+A4", "2026", "本科", "外国语学院", "B301", "2027-01-08", "14:00", "16:00"],
  ["C4", "高等数学（一）", "26201001", "药学类26201001", "2026", "本科", "理学院", "C101", "2027-01-06", "09:00", "11:00"],
]);

test("class codes are read from ranges and single codes", () => {
  assert.deepEqual(parseClassCodes("药化[24201503-24201505]班").sort(), ["24201503", "24201504", "24201505"]);
  assert.deepEqual(
    parseClassCodes("药化[24201501-24201502]班,药剂24201307班,经管试验班26204001").sort(),
    ["24201307", "24201501", "24201502", "26204001"],
  );
  assert.deepEqual(parseClassCodes("临班"), []);
  // 前缀不同或跨度太大的区间不展开，只收两端。
  assert.deepEqual(parseClassCodes("[24201501-25201501]").sort(), ["24201501", "25201501"]);
});

test("the student's class is the code shared by the most courses", () => {
  const courses = [
    { courseCode: "C1", className: "药化[24201503-24201505]班" },
    { courseCode: "C2", className: "药化[24201501-24201505]班" },
    { courseCode: "C5", className: "药化24201505班" },
    { courseCode: "C6", className: "临班" },
  ];
  assert.deepEqual(inferClassCandidates(courses, sample), ["24201505"]);
  // 只有一门区间课时认不准，列出表里有的候选。
  assert.deepEqual(inferClassCandidates([{ className: "药化[24201503-24201505]班" }], sample), ["24201503", "24201504", "24201505"]);
  assert.deepEqual(inferClassCandidates([{ className: "临班" }], sample), []);
});

test("matching gives the own class rows, retakes the student takes, and waits for an English group", () => {
  const courses = [
    { courseCode: "C1", className: "药化[24201503-24201505]班" },
    { courseCode: "C2", className: "药化24201505班" },
    // 跟低年级的班重修。
    { courseCode: "C3", className: "药化[25201503-25201505]班" },
  ];
  const result = matchClassExams(sample, { classCode: "24201505", courses });
  assert.deepEqual(result.list.map((exam) => [exam.courseName, exam.location, exam.arrangement, exam.examTime]), [
    ["药剂学", "D304", "class", "2027-01-05 09:00-11:00"],
    ["药物分析", "E101", "class", "2027-01-08 14:00-16:00"],
    ["生理学", "B201", "retake", "2027-01-09 09:00-11:00"],
  ]);
  assert.equal(result.groupChoices.length, 0);
  assert.equal(result.list[0].arrangedFor, "药化24201505");
  assert.equal(result.list[2].arrangedFor, "重修（补修）");
});

test("a course is a retake only when it is taken with lower-grade classes or has no regular exam", () => {
  // 本班不在这门课的上课班级里，但跟同年级的班一起上：按那几个班的考场给，不当重修。
  const sameGrade = matchClassExams(sample, { classCode: "24201501", courses: [{ courseCode: "C1", className: "药化[24201503-24201504]班" }] });
  assert.deepEqual(sameGrade.list.map((exam) => [exam.courseCode, exam.arrangement, exam.location, exam.arrangedFor]), [
    ["C1", "class", "D303", "药化24201503、药化24201504"],
    ["C2", "class", "E102", "药化24201501"],
  ]);
  // 高年级学生跟低年级的班上同一门课：重修考场。
  const senior = matchClassExams(sample, { classCode: "23201505", courses: [{ courseCode: "C1", className: "药化[24201503-24201505]班" }] });
  assert.deepEqual(senior.list.map((exam) => [exam.courseCode, exam.arrangement, exam.location]), [["C1", "retake", "D305"], ["C6", "class", "E201"]]);
  // 低年级学生跟高年级的班上（如辅修）：不是重修，按那几个班的考场给。
  const junior = matchClassExams(sample, { classCode: "26201001", courses: [{ courseCode: "C2", className: "药化24201505班" }] });
  assert.deepEqual(junior.list.map((exam) => [exam.courseCode, exam.arrangement, exam.location]), [["C4", "class", "C101"], ["C2", "class", "E101"]]);
  // 上课班级认不出班号时看这门课所有正常班的年级。
  // 同年级的正常班也在考这门课：不当重修，也不知道是哪个班，就不列。
  const unnamedSame = matchClassExams(sample, { classCode: "24201501", courses: [{ courseCode: "C1", className: "临班" }] });
  assert.deepEqual(unnamedSame.list.map((exam) => exam.courseCode), ["C2"]);
  // 这门课只有重修考场。
  const unnamedOther = matchClassExams(sample, { classCode: "24201504", courses: [{ courseCode: "C3", className: "临班" }] });
  assert.deepEqual(unnamedOther.list.map((exam) => [exam.courseCode, exam.arrangement]), [["C1", "class"], ["C3", "retake"]]);
});

test("without a settled class, retakes are only given against the candidate classes", () => {
  const courses = [
    { courseCode: "C1", className: "药化[24201503-24201505]班" },
    { courseCode: "C3", className: "药化[25201503-25201505]班" },
  ];
  // 认不准是哪个班：几个可能的班同一时间考、考场不同时先列时间。
  const ambiguous = matchClassExams(sample, { classCode: null, candidates: ["24201503", "24201504", "24201505"], courses });
  assert.deepEqual(ambiguous.list.map((exam) => [exam.courseCode, exam.arrangement, exam.location ?? null]), [
    ["C1", "pendingClass", null],
    ["C3", "retake", "B201"],
  ]);
  assert.equal(ambiguous.list[0].examTime, "2027-01-05 09:00-11:00");
  assert.equal(ambiguous.list[0].arrangedFor, undefined);
  // 候选的几个班考场一样时直接给考场。
  const sameRoom = matchClassExams(sample, { classCode: null, candidates: ["24201503", "24201504"], courses: courses.slice(0, 1) });
  assert.deepEqual(sameRoom.list.map((exam) => [exam.courseCode, exam.arrangement, exam.location]), [["C1", "class", "D303"]]);
  // 完全不知道班级：分不清重修还是正常上课，都不列。
  const unknown = matchClassExams(sample, { classCode: null, courses });
  assert.deepEqual(unknown.list, []);
});

test("graded English classes need the student's group, which can also come from the course group", () => {
  const courses = [
    { courseCode: "C4", className: "药学类[26201001-26201005]班" },
    { courseCode: "E1", className: "药学类[26201001-26201005]班" },
  ];
  const pending = matchClassExams(sample, { classCode: "26201001", courses });
  assert.deepEqual(pending.groupChoices, [{ courseCode: "E1", courseName: "大学英语（一）", options: ["A1", "A4", "B15", "B16"], chosen: null }]);
  const english = pending.list.find((exam) => exam.courseCode === "E1")!;
  assert.equal(english.arrangement, "pending");
  assert.equal(english.location, undefined);
  assert.equal(english.examTime, "2027-01-08 14:00-16:00");

  const chosen = matchClassExams(sample, { classCode: "26201001", courses, groups: { E1: "b16" } });
  assert.equal(chosen.list.find((exam) => exam.courseCode === "E1")!.location, "B210");
  assert.equal(chosen.groupChoices[0].chosen, "B16");

  const detected = matchClassExams(sample, {
    classCode: "26201001",
    courses: [{ courseCode: "E1", className: "药学类26201001班", group: "A4班" }],
  });
  assert.equal(detected.list.find((exam) => exam.courseCode === "E1")!.location, "B301");
});

test("without the student's courses only class rows and same-grade English are listed", () => {
  const freshman = matchClassExams(sample, { classCode: "26201001", courses: null });
  assert.deepEqual(freshman.list.map((exam) => exam.courseCode), ["C4", "E1"]);
  const senior = matchClassExams(sample, { classCode: "24201505", courses: null });
  assert.deepEqual(senior.list.map((exam) => exam.courseCode), ["C1", "C2"]);
});

test("the schedule is picked by semester and exam type", () => {
  const schedules = [sample];
  assert.equal(pickClassExamSchedule(schedules, {}), sample);
  assert.equal(pickClassExamSchedule(schedules, { currentSemester: "2026-2027-1" }), sample);
  assert.equal(pickClassExamSchedule(schedules, { semester: "2025-2026-2" }), null);
  assert.equal(pickClassExamSchedule(schedules, { type: "2" }), null);
  assert.equal(pickClassExamSchedule(schedules, { type: "3", semester: "2026-2027-1" }), sample);
  assert.equal(pickClassExamSchedule([], {}), null);
});

test("group parameters are validated", () => {
  assert.deepEqual(parseGroupParams(["1112090123:b15", "bad", "X:12345", "C1:A1"]), { "1112090123": "B15", C1: "A1" });
  assert.deepEqual(parseGroupParams("1112090123:B15,C1:a4"), { "1112090123": "B15", C1: "A4" });
  assert.deepEqual(parseGroupParams(undefined), {});
});

test("the published CPU schedule is complete and well formed", () => {
  assert.ok(getSchool("cpu").academicViews.includes("exams"));
  assert.equal(getSchool("cpu").classExamSchedules, cpuClassExamSchedules);
  const [fall] = cpuClassExamSchedules;
  const entries = classExamEntries(fall);
  assert.equal(entries.length, 1751);
  for (const entry of entries) {
    assert.match(entry.date, /^2027-01-(0[4-9]|1[0-5])$/);
    assert.match(entry.start, /^\d{2}:\d{2}$/);
    assert.ok(entry.end > entry.start, `${entry.courseName} ${entry.className}`);
    assert.ok(entry.room, `${entry.courseName} ${entry.className}`);
    assert.ok(entry.date >= fall.period.start && entry.date <= fall.period.end);
  }
  const classes = listScheduleClasses(fall);
  assert.equal(classes.length, 332);
  assert.equal(classes[0].grade, "2026");
  // 用户自己账号的课程（2026-12-08 从线上读到的上课班级）能认出班级并排出考试。
  const courses = [
    { courseCode: "1112010087", className: "药化[24201503-24201505]班" },
    { courseCode: "1112010091", className: "药化24201505班" },
    { courseCode: "1112010111", className: "药化[24201501-24201505]班" },
    { courseCode: "1112010139", className: "药化[24201503-24201505]班" },
    { courseCode: "1112040227", className: "药化[24201501-24201505]班" },
    { courseCode: "1112070134", className: "药化[24201501-24201505]班,药剂[24201307-24201308]班" },
    { courseCode: "1311070154", className: "临班" },
  ];
  assert.deepEqual(inferClassCandidates(courses, fall), ["24201505"]);
  const result = matchClassExams(fall, { classCode: "24201505", courses });
  assert.ok(result.list.length >= 4);
  assert.ok(result.list.every((exam) => exam.location && exam.arrangement === "class"));
  assert.ok(result.list.some((exam) => exam.courseName === "药剂学"));
});
