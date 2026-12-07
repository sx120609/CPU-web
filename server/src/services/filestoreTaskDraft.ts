// 文件收集“一句话建任务”：让模型只在给定的选项里挑，再由这里换成任务配置。
// 模型不写正则、不写变量名，输出再乱也只会落到安全的默认值上。

export type FilestoreDraftField = {
  id: string;
  key: string;
  label: string;
  required: boolean;
  pattern: string;
  placeholder: string;
};

export type FilestoreDraftQuestion = {
  id: string;
  label: string;
  type: "text" | "textarea" | "single" | "multiple" | "number" | "date" | "rating";
  required: boolean;
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  maxLength?: number;
};

export type FilestoreTaskDraft = {
  title: string;
  description: string;
  deadline: string | null;
  fields: FilestoreDraftField[];
  surveyFields: FilestoreDraftQuestion[];
  fileRules: { allowedTypes: string[]; maxSizeMb: number; maxCount: number };
  renameTemplate: string;
  folderTemplate: string;
};

const FIELD_KINDS: Record<string, { key: string; label: string; format: string; placeholder: string }> = {
  name: { key: "name", label: "姓名", format: "chinese_name", placeholder: "请输入姓名" },
  student_id: { key: "student_id", label: "学号", format: "digits", placeholder: "请输入学号" },
  exam_id: { key: "exam_id", label: "考试号", format: "digits", placeholder: "请输入考试号" },
  class_name: { key: "class_name", label: "班级", format: "any", placeholder: "例如 药学 2 班" },
  phone: { key: "phone", label: "手机号", format: "phone", placeholder: "请输入手机号" },
  email: { key: "email", label: "邮箱", format: "email", placeholder: "请输入邮箱" },
  group: { key: "group", label: "组别", format: "any", placeholder: "例如 第 3 组" },
};

const FORMAT_PATTERNS: Record<string, string> = {
  any: "",
  chinese_name: "^[\\u4e00-\\u9fa5·]{2,20}$",
  digits: "^\\d+$",
  phone: "^1[3-9]\\d{9}$",
  email: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$",
};

const QUESTION_TYPES = new Set(["text", "textarea", "single", "multiple", "number", "date", "rating"]);

const FILE_TYPE_ALIASES: Record<string, string[]> = {
  pdf: ["pdf"],
  word: ["doc", "docx"],
  doc: ["doc", "docx"],
  docx: ["doc", "docx"],
  image: ["jpg", "jpeg", "png", "heic"],
  jpg: ["jpg", "jpeg"],
  jpeg: ["jpg", "jpeg"],
  png: ["png"],
  excel: ["xls", "xlsx", "csv"],
  xls: ["xls", "xlsx"],
  xlsx: ["xls", "xlsx"],
  ppt: ["ppt", "pptx"],
  pptx: ["ppt", "pptx"],
  zip: ["zip", "rar", "7z"],
  archive: ["zip", "rar", "7z"],
  video: ["mp4", "mov"],
  mp4: ["mp4"],
  txt: ["txt"],
  md: ["md"],
};

const SYSTEM_PROMPT = `你帮老师、班委配置“文件收集”任务。用户用一句话说想收什么，你返回一个 JSON 对象（不要 markdown、不要多余文字），字段如下：
{
  "title": "任务名称，简短，不超过 30 字",
  "description": "写给提交者的说明，一两句，可为空字符串",
  "deadline": "截止时间，格式 YYYY-MM-DD HH:mm（北京时间）；用户没提就给空字符串；只说日期没说几点就用 23:59",
  "fields": [ { "kind": "name|student_id|exam_id|class_name|phone|email|group|custom", "label": "仅 custom 时填写，如 宿舍号", "digits": 学号等固定位数时填数字，否则省略 } ],
  "questions": [ { "label": "问题", "type": "text|textarea|single|multiple|number|date|rating", "options": ["仅单选/多选时给出选项"], "required": true } ],
  "fileTypes": ["pdf","word","image","excel","ppt","zip","video" 中挑；没提格式就给空数组表示不限],
  "maxCount": 每人最多上传几个文件，默认 1,
  "maxSizeMb": 单个文件上限 MB，默认 20，最大 100,
  "naming": ["文件名由哪些部分按顺序组成：fields 里的 kind（custom 用 label）、q1/q2…表示第几个问题的答案、original 表示原文件名、text:文字 表示固定文字"]
}
规则：
- fields 是用来识别提交人的信息，通常是姓名+学号；用户提到考试号、班级、组别、手机号时再加。不要超过 4 个。
- 只有用户明确想顺便问点别的（例如是否需要纸质版、选题方向）才加 questions，否则给空数组。
- 用户没说文件名怎么起时，naming 用 ["name","student_id"]（如果没有学号就用已有的身份信息）。
- 用户说“按学号命名”这类话时，naming 只放学号。`;

export function buildTaskDraftMessages(prompt: string, now = new Date()) {
  const beijing = new Date(now.getTime() + 8 * 3600_000);
  const weekday = "日一二三四五六"[beijing.getUTCDay()];
  const today = `${beijing.toISOString().slice(0, 16).replace("T", " ")}（星期${weekday}）`;
  return [
    { role: "system" as const, content: SYSTEM_PROMPT },
    { role: "user" as const, content: `现在是北京时间 ${today}。\n${String(prompt).slice(0, 500)}` },
  ];
}

function text(value: unknown, max: number) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function int(value: unknown, min: number, max: number, fallback: number) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) && number >= min && number <= max ? number : fallback;
}

function cleanNamingText(value: string) {
  return value.replace(/[{}\\/:*?"<>|\-_\s]/g, "").slice(0, 20);
}

function parseJson(content: string): Record<string, unknown> {
  const trimmed = String(content || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) return {};
  try {
    const parsed = JSON.parse(trimmed.slice(start, end + 1));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function parseDeadline(value: unknown, now: Date) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(value ?? "").trim());
  if (!match) return null;
  const [, year, month, day, hour = "23", minute = "59"] = match;
  const date = new Date(`${year}-${month}-${day}T${hour}:${minute}:00+08:00`);
  if (Number.isNaN(date.getTime()) || date.getTime() <= now.getTime()) return null;
  return date.toISOString();
}

export function parseTaskDraft(content: string, prompt = "", now = new Date()): FilestoreTaskDraft {
  const raw = parseJson(content);
  const fields: FilestoreDraftField[] = [];
  const kindToKey = new Map<string, string>();
  for (const item of Array.isArray(raw.fields) ? raw.fields.slice(0, 6) : []) {
    if (!item || typeof item !== "object") continue;
    const source = item as Record<string, unknown>;
    const kind = text(source.kind, 20);
    const preset = FIELD_KINDS[kind];
    const label = preset ? preset.label : text(source.label, 20);
    if (!label) continue;
    let key = preset ? preset.key : `field_${fields.length + 1}`;
    while (fields.some((field) => field.key === key)) key = `${key}_2`;
    const digits = int(source.digits, 2, 30, 0);
    const pattern = preset?.format === "digits" && digits ? `^\\d{${digits}}$` : FORMAT_PATTERNS[preset?.format || "any"];
    fields.push({ id: key, key, label, required: true, pattern, placeholder: preset?.placeholder || `请输入${label}` });
    kindToKey.set(kind === "custom" ? label : kind, key);
    kindToKey.set(label, key);
    if (fields.length >= 4) break;
  }
  if (!fields.length) {
    for (const kind of ["name", "student_id"]) {
      const preset = FIELD_KINDS[kind];
      fields.push({ id: preset.key, key: preset.key, label: preset.label, required: true, pattern: FORMAT_PATTERNS[preset.format], placeholder: preset.placeholder });
      kindToKey.set(kind, preset.key);
    }
  }

  const surveyFields: FilestoreDraftQuestion[] = [];
  for (const item of Array.isArray(raw.questions) ? raw.questions.slice(0, 10) : []) {
    if (!item || typeof item !== "object") continue;
    const source = item as Record<string, unknown>;
    const label = text(source.label, 80);
    if (!label) continue;
    const type = QUESTION_TYPES.has(String(source.type)) ? String(source.type) as FilestoreDraftQuestion["type"] : "text";
    const question: FilestoreDraftQuestion = { id: `q_${surveyFields.length + 1}`, label, type, required: source.required !== false };
    if (type === "single" || type === "multiple") {
      const options = Array.from(new Set((Array.isArray(source.options) ? source.options : []).map((option) => text(option, 40)).filter(Boolean))).slice(0, 20);
      question.options = options.length >= 2 ? options : ["是", "否"];
    } else if (type === "rating") {
      question.min = 1;
      question.max = 5;
    } else if (type === "number") {
      question.step = 1;
    } else if (type === "text") {
      question.maxLength = 300;
    } else if (type === "textarea") {
      question.maxLength = 2000;
    }
    surveyFields.push(question);
  }

  const types = new Set<string>();
  for (const item of Array.isArray(raw.fileTypes) ? raw.fileTypes : []) {
    const value = text(item, 20).toLowerCase().replace(/^\./, "");
    for (const ext of FILE_TYPE_ALIASES[value] || (/^[a-z0-9]{1,8}$/.test(value) ? [value] : [])) types.add(ext);
  }

  const parts: string[] = [];
  for (const item of Array.isArray(raw.naming) ? raw.naming.slice(0, 6) : []) {
    const value = text(item, 40);
    const question = /^q_?(\d{1,2})$/i.exec(value);
    if (question && surveyFields[Number(question[1]) - 1]) parts.push(`{${surveyFields[Number(question[1]) - 1].id}}`);
    else if (value === "original") parts.push("{original}");
    else if (value.startsWith("text:") && cleanNamingText(value.slice(5))) parts.push(cleanNamingText(value.slice(5)));
    else if (kindToKey.has(value)) parts.push(`{${kindToKey.get(value)}}`);
  }
  const uniqueParts = Array.from(new Set(parts));
  const fallbackNaming = fields.slice(0, 2).map((field) => `{${field.key}}`).join("-");
  const renameTemplate = (uniqueParts.length && uniqueParts.some((part) => part.startsWith("{")) ? uniqueParts.join("-") : fallbackNaming).slice(0, 120);

  return {
    title: text(raw.title, 80) || text(prompt, 30) || "文件收集",
    description: text(raw.description, 500),
    deadline: parseDeadline(raw.deadline, now),
    fields,
    surveyFields,
    fileRules: {
      allowedTypes: Array.from(types).slice(0, 30),
      maxSizeMb: int(raw.maxSizeMb, 1, 100, 20),
      maxCount: int(raw.maxCount, 1, 20, 1),
    },
    renameTemplate,
    folderTemplate: fallbackNaming || "{name}-{student_id}",
  };
}
