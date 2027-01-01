import type { BellPeriod, BuildingBells } from "../shared/buildingBells";
import type { SchoolProfile } from "./registry";

/** 学校档案里的一条分楼作息：从某个学期起，这些教学楼的这几节改用自己的时间。 */
export type SchoolBuildingBells = {
  /** 从哪个学期起（教务的学期号，例如「2026-2027-2」）。 */
  fromSemester: string;
  /** 认教室的正则，见 shared/buildingBells.ts 的 roomKey。 */
  rooms: string;
  periods: ReadonlyArray<{ no: number; start: string; end: string }>;
  note: string;
  /** 学校通知的地址。 */
  source: string;
};

/**
 * 学期先后：本科教务的「2026-2027-2」、研究生系统的「2026-2027学年二学期」都换成 20262；认不出时为 0。
 */
export function semesterOrder(semester: string | null | undefined) {
  const match = /^(20\d{2})\s*[-—–]\s*20\d{2}(?:\s*[-—–]\s*([1-3])(?!\d)|\s*学年\s*第?\s*([一二三1-3])\s*学期)/u.exec(String(semester ?? "").trim());
  if (!match) return 0;
  const term = match[2] ?? match[3];
  return Number(match[1]) * 10 + (Number(term) || "一二三".indexOf(term) + 1);
}

/** 这所学校这个学期的分楼作息；没有就是空数组。`base` 是全校作息，没变的节次照它。 */
export function buildingBellsFor(
  school: Pick<SchoolProfile, "buildingBells">,
  semester: string | null | undefined,
  base: ReadonlyArray<BellPeriod>,
): BuildingBells[] {
  const order = semesterOrder(semester);
  if (!order || !school.buildingBells?.length) return [];
  return school.buildingBells.filter((rule) => order >= semesterOrder(rule.fromSemester)).map((rule) => {
    const own = new Map(rule.periods.map((period) => [period.no, period]));
    return {
      rooms: rule.rooms,
      periods: base.map(({ id, start, end }) => ({ id, start: own.get(id)?.start ?? start, end: own.get(id)?.end ?? end })),
      shifted: rule.periods.map((period) => period.no),
      note: rule.note,
    };
  });
}
