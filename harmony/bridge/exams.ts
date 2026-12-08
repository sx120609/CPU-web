import { nativeScheduleAccountKey } from "../../web/src/utils/iosNextScheduleBridge";
import { examClassChoiceParams, readExamClassChoice } from "../../web/src/components/jwxt/examClassChoice";
import { jwxtApi, useAuthStore, useJwxtStore, useSiteStore } from "./adapters";

/**
 * `window.CPUTimeNativeExams` for the HarmonyOS app: the site's bridge (web/src/utils/nativeExamsBridge.ts)
 * over the live Pinia stores. The live site installs it only for `CPUTimeNative/` user agents, so this shell
 * brings its own. Same endpoint (`GET /api/jwxt/exams`) and class choice as the site's 考试 page.
 */
type ExamsRequest = { semester?: string };

// web/src/utils/academicSystem.ts LEGACY_VIEWS: no list from the server means the default school's views.
const LEGACY_VIEWS = ["schedule", "grades", "midtermGrades", "levelExams", "transcript", "progress", "graduationAudit",
  "retake", "studentStatus", "pyfa", "selection", "freeRooms", "timetableSearch"];

const text = (value: unknown, limit = 120) => (typeof value === "string" ? value.trim().slice(0, limit) : "");

export function installHarmonyExams() {
  const host = window as any;
  if (typeof host.CPUTimeNativeExams === "function") return;

  const authSettled = async () => {
    for (let waited = 0; waited < 8000; waited += 250) {
      if (useAuthStore()?.ready && useSiteStore()) return true;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
  };

  host.CPUTimeNativeExams = async (request: ExamsRequest = {}) => {
    if (!(await authSettled())) return { missing: true };
    const auth = useAuthStore();
    const jwxt = useJwxtStore();
    const views = useSiteStore()?.school?.academicViews;
    const supported = (Array.isArray(views) ? views : LEGACY_VIEWS).includes("exams");
    const base = { supported, authenticated: false, account: "", semester: "", list: [] as unknown[] };
    if (!supported || !auth?.isLoggedIn || !jwxt?.isLoggedIn) return base;
    const account = nativeScheduleAccountKey();
    const semester = text(request?.semester, 40);
    try {
      const choice = examClassChoiceParams(readExamClassChoice(auth.user?.id ? `u${auth.user.id}` : "guest"));
      const params: Record<string, unknown> = { ...(semester ? { semester } : {}), ...choice };
      const task = () => jwxtApi.exams(params);
      const result = typeof jwxt.withSessionRetry === "function" ? await jwxt.withSessionRetry(task) : await task();
      const parsed = (result?.parsed ?? {}) as { list?: unknown; currentSemester?: unknown };
      const list = (Array.isArray(parsed.list) ? parsed.list : []).slice(0, 200).flatMap((row) => {
        const item = row && typeof row === "object" ? row as Record<string, unknown> : {};
        const courseName = text(item.courseName);
        return courseName ? [{
          courseName,
          examTime: text(item.examTime),
          location: text(item.location),
          seat: text(item.seat, 40),
          examType: text(item.examType, 60),
          examName: text(item.examName),
          courseCode: text(item.courseCode, 60),
          semester: text(item.semester, 40),
        }] : [];
      });
      return { ...base, authenticated: true, account, semester: semester || text(parsed.currentSemester, 40), list };
    } catch (error) {
      return { ...base, authenticated: true, account, error: error instanceof Error && error.message ? error.message : "考试安排暂时读不出来" };
    }
  };
}
