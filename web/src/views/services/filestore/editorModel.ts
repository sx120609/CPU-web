import type { FilestoreField, FilestoreSurveyField } from "@/api/filestore";
import type { QuestionnaireFieldType } from "@/api/tools";
import { makeFilestoreSurveyField, normalizeFieldKey, normalizeSurveyFieldId } from "./shared";

// ---- 身份字段的填写格式 ----

export type FieldFormatKind = "any" | "chinese_name" | "digits" | "digits_n" | "phone" | "email" | "custom";

export const fieldFormatOptions: Array<{ value: FieldFormatKind; label: string }> = [
  { value: "any", label: "不限" },
  { value: "chinese_name", label: "中文姓名" },
  { value: "digits", label: "纯数字" },
  { value: "digits_n", label: "固定位数的数字" },
  { value: "phone", label: "手机号" },
  { value: "email", label: "邮箱" },
  { value: "custom", label: "自定义规则" },
];

const FIXED_PATTERNS: Partial<Record<FieldFormatKind, string>> = {
  any: "",
  chinese_name: "^[\\u4e00-\\u9fa5·]{2,20}$",
  digits: "^\\d+$",
  phone: "^1[3-9]\\d{9}$",
  email: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$",
};

export function detectFieldFormat(pattern: string): { kind: FieldFormatKind; digits: number } {
  const value = String(pattern || "").trim();
  for (const [kind, fixed] of Object.entries(FIXED_PATTERNS)) {
    if (fixed === value) return { kind: kind as FieldFormatKind, digits: 10 };
  }
  const digits = /^\^\\d\{(\d{1,2})\}\$$/.exec(value);
  if (digits) return { kind: "digits_n", digits: Number(digits[1]) };
  return { kind: "custom", digits: 10 };
}

export function fieldFormatPattern(kind: FieldFormatKind, digits = 10, custom = "") {
  if (kind === "digits_n") return `^\\d{${Math.min(40, Math.max(1, Math.round(digits) || 1))}}$`;
  if (kind === "custom") return custom;
  return FIXED_PATTERNS[kind] ?? "";
}

export function describeCustomPattern(pattern: string) {
  const prefixed = /^\^(\d+)\\d\{(\d{1,2})\}\$$/.exec(String(pattern || "").trim());
  if (prefixed) return `以 ${prefixed[1]} 开头、共 ${prefixed[1].length + Number(prefixed[2])} 位的数字`;
  return pattern ? "按自定义规则检查" : "";
}

export function fieldFormatHint(kind: FieldFormatKind, digits = 10) {
  switch (kind) {
    case "chinese_name": return "2–20 个汉字";
    case "digits": return "只能填数字";
    case "digits_n": return `必须是 ${digits} 位数字`;
    case "phone": return "11 位手机号";
    case "email": return "邮箱地址";
    default: return "";
  }
}

// ---- 常用字段 ----

export const quickIdentityFields: Array<{ label: string; key: string; pattern: string; placeholder: string }> = [
  { label: "姓名", key: "name", pattern: FIXED_PATTERNS.chinese_name!, placeholder: "请输入姓名" },
  { label: "学号", key: "student_id", pattern: "^\\d+$", placeholder: "请输入学号" },
  { label: "考试号", key: "exam_id", pattern: "^\\d+$", placeholder: "请输入考试号" },
  { label: "班级", key: "class_name", pattern: "", placeholder: "例如 药学 2 班" },
  { label: "手机号", key: "phone", pattern: FIXED_PATTERNS.phone!, placeholder: "请输入手机号" },
  { label: "组别", key: "group", pattern: "", placeholder: "例如 第 3 组" },
];

export function uniqueFieldKey(base: string, used: Iterable<string>) {
  const taken = new Set(used);
  const root = normalizeFieldKey(base) || "field";
  if (!taken.has(root)) return root;
  for (let index = 2; ; index += 1) {
    const candidate = `${root}_${index}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function makeIdentityField(label: string, key: string, used: Iterable<string>, pattern = "", placeholder = ""): FilestoreField {
  const unique = uniqueFieldKey(key, used);
  return { id: unique, key: unique, label, required: true, pattern, placeholder };
}

// ---- 附加问题 ----

export const surveyTypeOptions: Array<{ value: QuestionnaireFieldType; label: string }> = [
  { value: "text", label: "填空" },
  { value: "textarea", label: "长文本" },
  { value: "single", label: "单选" },
  { value: "multiple", label: "多选" },
  { value: "number", label: "数字" },
  { value: "date", label: "日期" },
  { value: "rating", label: "评分" },
];

export function makeSurveyQuestion(type: QuestionnaireFieldType, used: Iterable<string>): FilestoreSurveyField {
  const taken = new Set(used);
  let index = 1;
  while (taken.has(`q_${index}`)) index += 1;
  const field = makeFilestoreSurveyField(index - 1, type);
  field.id = `q_${index}`;
  return field;
}

export function duplicateSurveyId(id: string, used: Iterable<string>) {
  const taken = new Set(used);
  const root = normalizeSurveyFieldId(id) || "q";
  for (let index = 2; ; index += 1) {
    const candidate = `${root}_${index}`;
    if (!taken.has(candidate)) return candidate;
  }
}

// ---- 允许的文件格式 ----

export const fileTypeGroups: Array<{ label: string; types: string[] }> = [
  { label: "PDF", types: ["pdf"] },
  { label: "Word", types: ["doc", "docx"] },
  { label: "图片", types: ["jpg", "jpeg", "png", "heic"] },
  { label: "Excel", types: ["xls", "xlsx", "csv"] },
  { label: "PPT", types: ["ppt", "pptx"] },
  { label: "压缩包", types: ["zip", "rar", "7z"] },
  { label: "视频", types: ["mp4", "mov"] },
];

export const knownFileTypes = new Set(fileTypeGroups.flatMap((group) => group.types));

// 把扩展名列表说成人话：pdf,doc,docx,png → PDF、Word、png
export function describeFileTypes(types: string[]) {
  if (!types.length) return "任意格式";
  const set = new Set(types);
  const labels: string[] = [];
  const covered = new Set<string>();
  for (const group of fileTypeGroups) {
    if (group.types.some((type) => set.has(type))) {
      labels.push(group.label);
      group.types.forEach((type) => covered.add(type));
    }
  }
  for (const type of types) if (!covered.has(type)) labels.push(type);
  return labels.join("、");
}

export function acceptsGroup(types: string[], group: { types: string[] }) {
  return group.types.some((type) => types.includes(type));
}

export function parseTypeList(value: string) {
  return Array.from(new Set(
    String(value || "")
      .split(/[,，、\s]+/)
      .map((item) => item.trim().toLowerCase().replace(/^\.+/, ""))
      .filter((item) => /^[a-z0-9]+$/.test(item)),
  ));
}

// ---- 文件命名规则 ----

export type NamingPart =
  | { kind: "token"; key: string; op?: "last" | "first"; count?: number }
  | { kind: "text"; value: string };

export const namingSeparators = [
  { value: "-", label: "短横线 -" },
  { value: "_", label: "下划线 _" },
  { value: " ", label: "空格" },
] as const;

const TOKEN_RE = /^\{([a-zA-Z0-9_\u4e00-\u9fa5]+)(?:\|(last|first):(\d{1,2}))?\}$/;

function splitTopLevel(template: string, sep: string) {
  const pieces: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of template) {
    if (char === "{") depth += 1;
    if (char === "}") depth = Math.max(0, depth - 1);
    if (depth === 0 && char === sep) {
      pieces.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  pieces.push(current);
  return pieces;
}

function parseWithSeparator(template: string, sep: string): NamingPart[] | null {
  const parts: NamingPart[] = [];
  for (const piece of splitTopLevel(template, sep)) {
    if (!piece) return null;
    const token = TOKEN_RE.exec(piece);
    if (token) {
      parts.push({ kind: "token", key: token[1], op: token[2] as "last" | "first" | undefined, count: token[3] ? Number(token[3]) : undefined });
    } else if (/[{}]/.test(piece)) {
      return null;
    } else {
      parts.push({ kind: "text", value: piece });
    }
  }
  return parts;
}

// 能拆成“若干部分 + 统一分隔符”的规则用拼装器编辑，拆不开的（比如两个变量直接相连）退回手动编辑。
export function parseNamingTemplate(template: string): { sep: string; parts: NamingPart[] } | null {
  const value = String(template || "").trim();
  if (!value) return { sep: "-", parts: [] };
  let best: { sep: string; parts: NamingPart[] } | null = null;
  for (const { value: sep } of namingSeparators) {
    const parts = parseWithSeparator(value, sep);
    if (parts && (!best || parts.length > best.parts.length)) best = { sep, parts };
  }
  return best;
}

export function buildNamingTemplate(parts: NamingPart[], sep: string) {
  return parts.map((part) => {
    if (part.kind === "text") return part.value;
    return part.op && part.count ? `{${part.key}|${part.op}:${part.count}}` : `{${part.key}}`;
  }).join(sep);
}

export function namingTokenKeys(template: string) {
  return Array.from(String(template || "").matchAll(/\{([a-zA-Z0-9_\u4e00-\u9fa5]+)(?:\|(?:last|first):\d{1,2})?\}/g), (match) => match[1]);
}

export function cleanNamingText(value: string, sep: string) {
  return String(value || "").replace(/[{}\\/:*?"<>|]/g, "").split(sep).join("").trim().slice(0, 40);
}

// ---- 预览用的示例值 ----

const SAMPLE_BY_KEY: Record<string, string> = {
  name: "张三",
  student_id: "2024010203",
  student_no: "2024010203",
  exam_id: "2420150508",
  class_name: "药学2班",
  phone: "13800000000",
  email: "zhangsan@example.com",
  group: "第3组",
};

const SAMPLE_BY_LABEL: Array<[RegExp, string]> = [
  [/姓名|名字/, "张三"],
  [/学号|工号/, "2024010203"],
  [/考试号|准考证/, "2420150508"],
  [/班级/, "药学2班"],
  [/手机|电话/, "13800000000"],
  [/邮箱/, "zhangsan@example.com"],
  [/组/, "第3组"],
  [/专业/, "药学"],
  [/学院/, "药学院"],
];

function digitsOfLength(length: number) {
  const seed = "2024010203456789012345678901234567890123";
  return seed.slice(0, Math.max(1, Math.min(seed.length, length)));
}

export function sampleIdentityValue(field: FilestoreField) {
  // 示例里可以有空格（“例如 第 3 组”）；整段不合检查规则时再试第一个词。
  const example = /例如\s*([^，,。；;]+)/.exec(field.placeholder || "")?.[1].trim() || "";
  const fromPlaceholder = [example, example.split(/\s+/)[0]].find((value) => value && (!field.pattern || safeTest(field.pattern, value)));
  const format = detectFieldFormat(field.pattern);
  if (format.kind === "digits_n") return digitsOfLength(format.digits);
  if (fromPlaceholder) return fromPlaceholder;
  if (SAMPLE_BY_KEY[field.key] && (!field.pattern || safeTest(field.pattern, SAMPLE_BY_KEY[field.key]))) return SAMPLE_BY_KEY[field.key];
  for (const [pattern, sample] of SAMPLE_BY_LABEL) {
    if (pattern.test(field.label) && (!field.pattern || safeTest(field.pattern, sample))) return sample;
  }
  if (format.kind === "chinese_name") return "张三";
  if (format.kind === "digits") return "2024010203";
  if (format.kind === "phone") return "13800000000";
  if (format.kind === "email") return "zhangsan@example.com";
  return field.label ? `${field.label}A` : "示例";
}

export function sampleSurveyValue(field: FilestoreSurveyField) {
  if (field.type === "single" || field.type === "multiple") return field.options?.find(Boolean) || "选项1";
  if (field.type === "number" || field.type === "rating") return String(field.min ?? (field.type === "rating" ? 5 : 1));
  if (field.type === "date") return "2026-12-01";
  return "示例回答";
}

function safeTest(pattern: string, value: string) {
  try {
    return new RegExp(pattern).test(value);
  } catch {
    return false;
  }
}
