import { parseSemesterDescriptor } from "./calendar";

/** 只缩写能识别的学期。保留学校原始的暑期、小学期等特殊名称。 */
export function compactSemesterLabel(label: string) {
  const term = parseSemesterDescriptor(label);
  if (!term) return label;
  return term.season === "first" ? String(term.startYear) + "秋" : String(term.endYear) + "春";
}
