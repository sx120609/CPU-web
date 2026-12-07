// 文件命名模板可以引用身份字段和问卷题目的答案；同名时以身份字段为准。
// 多选题的答案用顿号连起来。
export function filestoreNamingData(
  data: Record<string, string>,
  answers: Record<string, string | string[]> | null | undefined = {},
) {
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(answers || {})) {
    values[key] = Array.isArray(value) ? value.map((item) => String(item ?? "")).filter(Boolean).join("、") : String(value ?? "");
  }
  return { ...values, ...data };
}

export function parseFilestoreAnswersForNaming(raw: string | null | undefined): Record<string, string | string[]> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, string | string[]>;
  } catch {
    return {};
  }
}
