import crypto from "node:crypto";

/** 教务数据缓存键里的解析版本：解析结果的结构变了就换一版，旧缓存自然失效。 */
export const JWXT_SOURCE_CACHE_REVISION = "source-v8";

/** 缓存键里代表一个教务会话的短哈希，不把会话本身放进键里。 */
export function jwxtTokenCacheId(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex").slice(0, 24);
}

/** 学生在按班级考试日程里选的班级和分级班，按账号、学校和那份日程记。 */
export function classExamChoiceKey(schoolId: string, userId: number, scheduleId: string) {
  return `class-exams:choice:v1:${schoolId}:${userId}:${scheduleId}`;
}

/** “教务其他数据”（records）的缓存键，和 GET /api/jwxt/records 用同一套，两边能共用一份。 */
export function jwxtRecordsCacheKey(token: string, args: {
  kind: string;
  semester?: string;
  date?: string;
  scope?: string;
  keyword?: string;
  grade?: string;
  major?: string;
  classId?: string;
}) {
  return [
    JWXT_SOURCE_CACHE_REVISION,
    jwxtTokenCacheId(token),
    args.kind,
    args.semester || "_",
    args.date || "_",
    args.scope || "_",
    args.keyword || "_",
    args.grade || "_",
    args.major || "_",
    args.classId || "_",
  ];
}
