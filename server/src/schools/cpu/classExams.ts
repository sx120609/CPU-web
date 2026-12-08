import type { ClassExamSchedule } from "../classExamTypes";
import fall2026 from "./classExams/2026-2027-1.json";

/**
 * 教务处公布的期末考试日程（药大教务系统的考试安排查询各学期都是空的）。
 * 新学期的表：下载通知附件，`python tools/import-class-exams.py <附件.xlsx> server/src/schools/cpu/classExams/<学期>.json --semester <学期>`，
 * 再在这里登记一条，新的放最前面。
 */
export const cpuClassExamSchedules: readonly ClassExamSchedule[] = [
  {
    id: "2026-2027-1-final",
    semester: "2026-2027-1",
    examType: "期末",
    examTypeCode: "3",
    title: "2026-2027学年第一学期期末考试",
    publisher: "教务处",
    publishedAt: "2026-12-08",
    sourceUrl: "https://jwc.cpu.edu.cn/cc/fb/c851a249083/page.htm",
    period: { start: "2027-01-04", end: "2027-01-15" },
    notes: [
      "考场都在江宁校区教学楼 B、C、D、E 楼。",
      "带好学生证和身份证；重修（补修）还要带重修证，证件不齐不能参加该门考试。",
      "重修（补修）的同学务必先和任课老师确认考试时间和地点。",
      "E205 是冲突考场：重修（补修）的考试和正常考试撞了时间，提前 30 分钟到 E205 签到，连着考。",
      "有问题联系教务处，电话 86185797。",
    ],
    table: fall2026,
  },
];
