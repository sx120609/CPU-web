import { prisma } from "../../prisma";
import type { CampusPlaces } from "../../schools/campusPlacesTypes";
import { campusPlacesFor, resolvePlace, routeKey, type CommuteMode, type RouteCorrection } from "./campusRoute";

/**
 * 拾小间记住的关于用户的事：住哪、怎么去上课、提前几分钟到、常去的食堂、口味、作息、学习习惯。
 * 每一项带来源（用户自己说的／从电费查询看出来的／聊天里听到的）和有没有跟用户确认过。
 * 用户在设置「它记住的关于我」里能看、改、删；注销账号时一起删。
 */

export type ProfileKey = "dorm" | "commute" | "early" | "canteens" | "taste" | "breakfast" | "nap" | "reminders" | "learning" | "major";

export const PROFILE_FIELDS: ReadonlyArray<{ key: ProfileKey; title: string; hint: string; choices?: readonly string[] }> = [
  { key: "dorm", title: "住在哪", hint: "宿舍楼，比如 H6、文正苑 6 号楼" },
  { key: "commute", title: "平时怎么去上课", hint: "走路、骑自行车还是电动车", choices: ["走路", "自行车", "电动车"] },
  { key: "early", title: "一般提前几分钟到教室", hint: "比如 5" },
  { key: "major", title: "专业和年级", hint: "比如 药学 2024 级" },
  { key: "canteens", title: "常去的食堂和店", hint: "比如 二食堂一楼的面" },
  { key: "taste", title: "口味和忌口", hint: "比如 不吃辣、不吃香菜" },
  { key: "breakfast", title: "早饭", hint: "比如 一般不吃、在宿舍吃" },
  { key: "nap", title: "午睡", hint: "比如 中午要回宿舍睡半小时" },
  { key: "reminders", title: "希望怎么被提醒", hint: "比如 只说要紧的、早上别太早" },
  { key: "learning", title: "学习习惯", hint: "比如 喜欢去图书馆三楼自习" },
];

const FIELD_KEYS = new Set<string>(PROFILE_FIELDS.map((item) => item.key));
export const isProfileKey = (value: unknown): value is ProfileKey => typeof value === "string" && FIELD_KEYS.has(value);

export type ProfileSource = "user" | "chat" | "electric";
export const PROFILE_SOURCE_NAMES: Record<ProfileSource, string> = { user: "你自己填的", chat: "聊天里听你说的", electric: "从电费查询看出来的" };

export type ProfileField = {
  value: string;
  source: ProfileSource;
  confirmed: boolean;
  at: number;
  /** 宿舍认出是哪栋楼时记下楼的 id，估路程用 */
  placeId?: string;
};

export type AgentProfileData = {
  fields?: Partial<Record<ProfileKey, ProfileField>>;
  /** 用户说过的实际用时：起点楼 id>终点楼 id → 分钟 */
  routes?: Record<string, RouteCorrection>;
  /** 最近吃过的（店名），推荐时避开 */
  meals?: Array<{ shop: string; at: number }>;
  /** 问过用户确认的项和时间：每项只问一次 */
  asked?: Partial<Record<ProfileKey, number>>;
};

const MAX_VALUE = 120;
const MAX_ROUTES = 40;
const MAX_MEALS = 20;

export function parseProfile(raw: string | null | undefined): AgentProfileData {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" ? value as AgentProfileData : {};
  } catch {
    return {};
  }
}

export async function getAgentProfile(userId: number): Promise<AgentProfileData> {
  const row = await prisma.agentProfile.findUnique({ where: { userId }, select: { data: true } }).catch(() => null);
  return parseProfile(row?.data);
}

async function saveProfile(userId: number, data: AgentProfileData) {
  const text = JSON.stringify(data);
  await prisma.agentProfile.upsert({ where: { userId }, create: { userId, data: text }, update: { data: text } });
}

/** 改一项；value 为空就是删掉。用户自己填的算确认过。 */
export async function setProfileField(userId: number, schoolId: string, key: ProfileKey, value: string, source: ProfileSource, confirmed?: boolean) {
  const data = await getAgentProfile(userId);
  const text = value.replace(/[\u0000-\u001f\u007f]/gu, " ").replace(/\s+/gu, " ").trim().slice(0, MAX_VALUE);
  const fields = { ...(data.fields ?? {}) };
  if (!text) delete fields[key];
  else {
    const field: ProfileField = { value: text, source, confirmed: confirmed ?? source === "user", at: Date.now() };
    if (key === "dorm") {
      const campus = campusPlacesFor(schoolId);
      const place = campus ? resolvePlace(campus, text)?.place : null;
      if (place?.kind === "dorm") field.placeId = place.id;
    }
    fields[key] = field;
  }
  data.fields = fields;
  await saveProfile(userId, data);
  return data;
}

/** 电费查询读到了宿舍：用户还没填过才记下，标成没确认。 */
export async function noteDormFromElectric(userId: number, schoolId: string, dormText: string) {
  const text = dormText.trim();
  if (!text) return;
  const data = await getAgentProfile(userId);
  if (data.fields?.dorm) return;
  const campus = campusPlacesFor(schoolId);
  const place = campus ? resolvePlace(campus, text)?.place : null;
  if (campus && place?.kind !== "dorm") return;
  await setProfileField(userId, schoolId, "dorm", place ? `${place.name}（${text}）` : text, "electric", false);
}

export async function markProfileAsked(userId: number, key: ProfileKey) {
  const data = await getAgentProfile(userId);
  data.asked = { ...(data.asked ?? {}), [key]: Date.now() };
  await saveProfile(userId, data);
}

export async function saveRouteCorrection(userId: number, from: string, to: string, minutes: number, mode: CommuteMode) {
  const data = await getAgentProfile(userId);
  const routes = { ...(data.routes ?? {}), [routeKey(from, to)]: { minutes: Math.max(1, Math.min(90, Math.round(minutes))), mode, at: Date.now() } };
  // 只留最近的 40 条
  data.routes = Object.fromEntries(Object.entries(routes).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_ROUTES));
  await saveProfile(userId, data);
}

export async function deleteRouteCorrection(userId: number, key: string) {
  const data = await getAgentProfile(userId);
  if (!data.routes?.[key]) return false;
  const { [key]: _drop, ...rest } = data.routes;
  data.routes = rest;
  await saveProfile(userId, data);
  return true;
}

export async function recordMeal(userId: number, shop: string) {
  const name = shop.trim().slice(0, 40);
  if (!name) return;
  const data = await getAgentProfile(userId);
  data.meals = [{ shop: name, at: Date.now() }, ...(data.meals ?? [])].slice(0, MAX_MEALS);
  await saveProfile(userId, data);
}

export async function clearMeals(userId: number) {
  const data = await getAgentProfile(userId);
  data.meals = [];
  await saveProfile(userId, data);
}

export async function clearAgentProfile(userId: number) {
  await prisma.agentProfile.deleteMany({ where: { userId } });
}

/** 平时怎么去上课 → 估路程用的方式。 */
export function commuteModeOf(data: AgentProfileData): CommuteMode {
  const value = data.fields?.commute?.value ?? "";
  if (/电动|电瓶|小电驴/u.test(value)) return "ebike";
  if (/自行车|单车|骑车|共享/u.test(value)) return "bike";
  return "walk";
}

/** 提前几分钟到；没说过按 5 分钟。 */
export function earlyMinutesOf(data: AgentProfileData) {
  const match = /\d{1,2}/u.exec(data.fields?.early?.value ?? "");
  return match ? Math.min(30, Number(match[0])) : 5;
}

/** 设置页上的样子。 */
export function describeProfileForView(data: AgentProfileData, campus: CampusPlaces | null = null) {
  return {
    fields: PROFILE_FIELDS.map((item) => {
      const field = data.fields?.[item.key];
      return {
        key: item.key,
        title: item.title,
        hint: item.hint,
        choices: item.choices ?? null,
        value: field?.value ?? "",
        source: field ? PROFILE_SOURCE_NAMES[field.source] : "",
        confirmed: field?.confirmed ?? false,
        at: field ? new Date(field.at).toISOString() : null,
      };
    }),
    routes: Object.entries(data.routes ?? {}).map(([key, value]) => {
      const [from, to] = key.split(">");
      return { key, from: placeName(campus, from), to: placeName(campus, to), minutes: value.minutes, mode: value.mode, at: new Date(value.at).toISOString() };
    }),
    meals: (data.meals ?? []).slice(0, 10).map((item) => ({ shop: item.shop, at: new Date(item.at).toISOString() })),
  };
}

/** 给模型看的几行。 */
export function placeName(campus: CampusPlaces | null, id: string) {
  return campus?.places.find((place) => place.id === id)?.name ?? id;
}

export function describeProfileForPrompt(data: AgentProfileData, campus: CampusPlaces | null = null) {
  const lines = PROFILE_FIELDS.flatMap((item) => {
    const field = data.fields?.[item.key];
    if (!field) return [];
    const note = field.confirmed ? "" : `（${PROFILE_SOURCE_NAMES[field.source]}，还没跟用户确认）`;
    return [`- ${item.title}：${field.value}${note}`];
  });
  const meals = (data.meals ?? []).filter((item) => Date.now() - item.at < 7 * 86_400_000).slice(0, 6).map((item) => item.shop);
  if (meals.length) lines.push(`- 这几天吃过：${[...new Set(meals)].join("、")}`);
  const routes = Object.entries(data.routes ?? {}).slice(0, 6).map(([key, value]) => {
    const [from, to] = key.split(">");
    return `${placeName(campus, from)} 到 ${placeName(campus, to)} ${value.mode === "walk" ? "走路" : "骑车"}实际 ${value.minutes} 分钟`;
  });
  if (routes.length) lines.push(`- 用户说过的实际用时：${routes.join("；")}`);
  return lines;
}
