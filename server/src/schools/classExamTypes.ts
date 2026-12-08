/**
 * 学校公布的按班级考试安排：教务处在通知里附一张“期末考试日程”表，每行是一门课、一个上课班级的
 * 考场和时间。教务系统里没有个人考试安排的学校，用它按每个学生的班级排出考试。
 *
 * 表由 tools/import-class-exams.py 从 Excel 转成 JSON（列见 CLASS_EXAM_COLUMNS），
 * 通知里的说明和来源写在学校目录下登记这份表的地方。
 */
export const CLASS_EXAM_COLUMNS = [
  "courseCode", "courseName", "classCode", "className", "grade", "level", "department", "room", "date", "start", "end",
] as const;

export type ClassExamTable = {
  /** 教务处附件的文件名。 */
  source: string;
  semester: string;
  columns: readonly string[];
  rows: ReadonlyArray<readonly string[]>;
};

export type ClassExamSchedule = {
  /** 在学校内唯一，选班记录按它存。 */
  id: string;
  /** 教务的学期编号，如 2026-2027-1。 */
  semester: string;
  /** 考试类别，和教务“考试安排”的类别一致（期初、期中、期末）。 */
  examType: "期初" | "期中" | "期末";
  /** 教务考试安排查询里这一类别的编号：期初 1、期中 2、期末 3。 */
  examTypeCode: "1" | "2" | "3";
  title: string;
  publisher: string;
  /** yyyy-MM-dd */
  publishedAt: string;
  /** 通知原文。 */
  sourceUrl: string;
  period: { start: string; end: string };
  /** 通知里和考生有关的要求，转述成短句。 */
  notes: readonly string[];
  table: ClassExamTable;
};
