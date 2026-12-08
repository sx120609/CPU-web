import type { AgendaItem } from "@/utils/agenda";
import type { ExamLike, ExamPlan } from "./examSchedule";

// 把考试加进日程，课表和各客户端的课表里就能看到。同一场考试的编号固定，
// 再加一次是更新那一条，不会重复；考场、时间变了也能看出来。

/** 考试日程默认提前一天提醒。 */
export const EXAM_AGENDA_REMIND = 1440;

/** 加进日程时比较的几项；提醒等用户在日程里改过的不算。 */
const COMPARED = ["title", "date", "start", "end", "location", "note"] as const;

export type ExamAgendaDraft = Pick<AgendaItem, "id" | "kind" | "title" | "date" | "start" | "end" | "location" | "note" | "repeat">;
export type ExamAgendaState = "none" | "added" | "changed";

/** 和日程的规整一样按字截断，免得比较时总觉得变了。 */
function clip(value: string, length: number) {
  return Array.from(value).slice(0, length).join("");
}

function hash(text: string, seed: number) {
  let value = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193) >>> 0;
  }
  return value.toString(36).padStart(7, "0");
}

/** 学期加课程定一场考试；格式要满足日程编号的规则（6–24 位小写字母和数字）。 */
export function examAgendaId(semester: string, exam: ExamLike) {
  const key = `${semester}|${String(exam.examName ?? "").trim()}|${String(exam.courseCode || exam.courseName).trim()}`;
  return `ex${hash(key, 0x811c9dc5)}${hash(key, 0x01234567)}`;
}

export function examAgendaDraft(plan: ExamPlan, semester: string, arrangement = ""): ExamAgendaDraft | null {
  if (!plan.time) return null;
  const exam = plan.exam;
  const details = [
    exam.seat ? `座位号 ${String(exam.seat).trim()}` : "",
    String(exam.examType ?? "").trim(),
    exam.examName && exam.examName !== exam.examType ? String(exam.examName).trim() : "",
    arrangement,
  ].filter(Boolean);
  const location = clip(String(exam.location ?? "").trim(), 40);
  return {
    id: examAgendaId(semester, exam),
    kind: "event",
    // 各端课表里的日程块只画标题，考场写进标题才看得见；地点栏照样留着。
    title: clip(`考试：${exam.courseName.trim() || "课程"}${location ? ` @${location}` : ""}`.replace(/\s+/gu, " "), 60),
    date: plan.time.date,
    start: plan.time.start ?? "",
    end: plan.time.start && plan.time.end && plan.time.end > plan.time.start ? plan.time.end : "",
    location,
    note: [...new Set(details)].join("\n"),
    repeat: "none",
  };
}

export function examAgendaState(draft: ExamAgendaDraft | null, existing: AgendaItem | null): ExamAgendaState {
  if (!draft || !existing) return "none";
  return COMPARED.every((key) => existing[key] === draft[key]) ? "added" : "changed";
}
