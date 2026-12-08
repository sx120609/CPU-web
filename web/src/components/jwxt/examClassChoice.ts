// 按班级考试安排里自己选的班级和分级班，按账号记在本机，每次取考试安排时带上。
// 登录了站内账号时还会记到账号上，让拾间AI、考前提醒和别的设备也照这个排；这里的记录优先。

const STORAGE_KEY = "cpu-class-exam-choice-v1";
const MAX_ACCOUNTS = 4;

export interface ExamClassChoice {
  /** 选这班时所在的那份考试日程。 */
  scheduleId: string;
  /** 8 位行政班编号；null 表示用自动识别。 */
  classId: string | null;
  /** 课程编号 → 分级班。 */
  groups: Record<string, string>;
}

type Stored = Record<string, ExamClassChoice & { savedAt: number }>;

function readAll(): Stored {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Stored : {};
  } catch {
    return {};
  }
}

export function readExamClassChoice(account: string): ExamClassChoice | null {
  if (!account) return null;
  const item = readAll()[account];
  if (!item || typeof item.scheduleId !== "string") return null;
  const classId = typeof item.classId === "string" && /^\d{8}$/.test(item.classId) ? item.classId : null;
  const groups: Record<string, string> = {};
  for (const [course, group] of Object.entries(item.groups ?? {})) {
    if (/^[0-9A-Za-z]{1,20}$/.test(course) && /^[A-Za-z]{1,2}\d{1,3}$/.test(String(group))) groups[course] = String(group).toUpperCase();
  }
  return { scheduleId: item.scheduleId, classId, groups };
}

export function writeExamClassChoice(account: string, choice: ExamClassChoice | null) {
  if (!account) return;
  const all = readAll();
  if (choice && (choice.classId || Object.keys(choice.groups).length)) all[account] = { ...choice, savedAt: Date.now() };
  else delete all[account];
  // 同一台设备上换过几个账号时只留最近的几个。
  const kept = Object.entries(all).sort((a, b) => (b[1].savedAt ?? 0) - (a[1].savedAt ?? 0)).slice(0, MAX_ACCOUNTS);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    /* 存不下就只在本次页面里生效 */
  }
}

/** 取考试安排时带的参数。 */
export function examClassChoiceParams(choice: ExamClassChoice | null) {
  if (!choice) return {};
  const group = Object.entries(choice.groups).map(([course, label]) => `${course}:${label}`).join(",");
  return {
    ...(choice.classId ? { classId: choice.classId } : {}),
    ...(group ? { group } : {}),
  };
}
