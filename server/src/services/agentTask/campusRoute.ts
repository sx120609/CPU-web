import { findSchool } from "../../schools/registry";
import type { CampusPlace, CampusPlaces } from "../../schools/campusPlacesTypes";

/**
 * 拾小间估算校园里从一栋楼到另一栋要多久：两楼中心点直线距离乘绕行系数，按走路、自行车、电动车的速度算，
 * 加上停车、爬楼、下课高峰的时间。用户自己说过的实际用时优先。
 * 楼的位置在 schools/<id>/campusPlaces.json；没有这份数据的学校不估，只按“提前几分钟出门”说。
 */

export type CommuteMode = "walk" | "bike" | "ebike";
export const COMMUTE_MODE_NAMES: Record<CommuteMode, string> = { walk: "走路", bike: "骑自行车", ebike: "骑电动车" };

export function campusPlacesFor(schoolId: string | null | undefined): CampusPlaces | null {
  return findSchool(schoolId)?.campusPlaces ?? null;
}

export type ResolvedPlace = { place: CampusPlace; floor: number | null };

function normalize(text: string) {
  return text.replace(/\s+/gu, "").toUpperCase();
}

/** 认出一段文字（教室号、宿舍、楼名）说的是哪栋楼、几层。认不出返回 null。 */
export function resolvePlace(data: CampusPlaces, raw: string | null | undefined): ResolvedPlace | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  const upper = normalize(text);
  for (const rule of data.classrooms) {
    let match: RegExpExecArray | null = null;
    try { match = new RegExp(rule.pattern, "u").exec(upper) ?? new RegExp(rule.pattern, "u").exec(text); } catch { match = null; }
    if (!match) continue;
    const fill = (template: string) => template.replace(/\$(\d)/gu, (_all, index: string) => match![Number(index)] ?? "");
    const floor = Number(fill(rule.floor));
    const place = rule.building
      ? data.places.find((item) => item.id === fill(rule.building!))
      : rule.alias ? data.places.find((item) => item.aliases.includes(fill(rule.alias!)) || item.name.startsWith(fill(rule.alias!))) : undefined;
    if (place) return { place, floor: Number.isFinite(floor) && floor > 0 ? floor : null };
  }
  // 楼名、别名：取文字里出现的最长的那个，免得“文正苑1号楼”认成“文正苑10号楼”的前缀之类
  let best: { place: CampusPlace; length: number } | null = null;
  for (const place of data.places) {
    for (const name of [place.name, ...place.aliases]) {
      const key = normalize(name);
      if (!key) continue;
      const short = /^[A-Z]\d{1,2}$/u.test(key);
      // H6、G10 这种短代号要单独成词：后面不能紧跟数字（G1 不能认成 G10 的开头）
      const hit = short ? new RegExp(`(?<![A-Z0-9])${key}(?!\\d)`, "u").test(upper) : upper.includes(key);
      if (hit && (!best || key.length > best.length)) best = { place, length: key.length };
    }
  }
  return best ? { place: best.place, floor: null } : null;
}

export function placeDistance(data: CampusPlaces, from: CampusPlace, to: CampusPlace) {
  return Math.round(Math.hypot(from.x - to.x, from.z - to.z) * data.model.detour);
}

export type RouteEstimate = {
  meters: number;
  minutes: Record<CommuteMode, number>;
  /** 爬楼和下课高峰加的分钟（已经算进 minutes） */
  extra: number;
  approximate: boolean;
};

const roundHalf = (value: number) => Math.max(1, Math.round(value * 2) / 2);

/** 从 from 到 to 各种方式要几分钟。floor 是到了以后要上几楼；peak 是下课高峰（换楼时）。 */
export function estimateRoute(data: CampusPlaces, from: CampusPlace, to: CampusPlace, options: { floor?: number | null; peak?: boolean } = {}): RouteEstimate {
  const meters = from.id === to.id ? 0 : placeDistance(data, from, to);
  const climb = options.floor && options.floor > 1 ? (options.floor - 1) * data.model.floorMinutes : 0;
  const peak = options.peak ? data.model.peakMinutes : 0;
  const extra = climb + peak;
  const walk = meters / data.model.walkPerMin;
  // 太近了骑车不划算：停车锁车比省下的时间还多
  const bike = meters ? meters / data.model.bikePerMin + data.model.parkMinutes : walk;
  const ebike = meters ? meters / data.model.ebikePerMin + data.model.parkMinutes : walk;
  return {
    meters,
    minutes: { walk: roundHalf(walk + extra), bike: roundHalf(Math.min(walk, bike) + extra), ebike: roundHalf(Math.min(walk, ebike) + extra) },
    extra: Math.round(extra * 10) / 10,
    approximate: Boolean(from.approximate || to.approximate),
  };
}

export const routeKey = (from: string, to: string) => `${from}>${to}`;

/** 用户自己说过的实际用时（个人修正），见 profile.ts 的 routes。 */
export type RouteCorrection = { minutes: number; mode: CommuteMode; at: number };

/** 算出这个人这一趟大概要几分钟：先看他自己说过的，再按他平时的方式估；下雨天骑车的多算一点。 */
export function personalMinutes(estimate: RouteEstimate, mode: CommuteMode, correction: RouteCorrection | null | undefined, rain = false) {
  if (correction && correction.mode === mode) return { minutes: correction.minutes, basis: "你说过的实际用时" };
  const base = estimate.minutes[mode];
  if (rain && mode !== "walk") return { minutes: roundHalf(base * 1.25), basis: "按距离估的，下雨骑车慢一些" };
  return { minutes: base, basis: "按距离估的" };
}

function minutesOf(clock: string) {
  const match = /^(\d{1,2}):(\d{2})/u.exec(clock);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function clockOf(minutes: number) {
  // 出门时间往前取整：宁早不晚
  const value = ((Math.floor(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

/** 课表里“08:00-09:35”拆成开始、结束（分钟）。 */
export function courseSpan(time: string) {
  const match = /(\d{1,2}:\d{2})\s*[-–~～至]\s*(\d{1,2}:\d{2})/u.exec(time);
  if (!match) return null;
  const start = minutesOf(match[1]);
  const end = minutesOf(match[2]);
  return start === null || end === null ? null : { start, end };
}

export type CommuteCourse = { time: string; name: string; location: string };

export type CommuteNote = {
  /** first：从宿舍去第一节；switch：两节之间换楼；meal：饭点夹在两节课中间 */
  type: "first" | "switch" | "meal";
  /** 这件事发生的时刻（分钟） */
  at: number;
  text: string;
  /** 来不及：换楼要的时间比课间还长，或者饭点只剩不到 40 分钟 */
  tight: boolean;
  /** 给吃饭建议用：下一节在哪栋楼 */
  nextPlace?: CampusPlace;
  /** 吃饭：下课到上课一共几分钟 */
  minutes?: number;
  key: string;
};

const MEAL_WINDOWS = [
  { from: 11 * 60, to: 13 * 60 + 30, name: "午饭" },
  { from: 17 * 60, to: 19 * 60, name: "晚饭" },
];

/**
 * 一天的课按顺序看：第一节几点出门、两节之间换楼来不来得及、饭点是不是被两节课夹得很紧。
 * 数据不全（宿舍不知道、教室认不出）的那段就跳过，不瞎猜。
 */
export function planDayCommute(input: {
  data: CampusPlaces;
  date: string;
  courses: CommuteCourse[];
  dorm: CampusPlace | null;
  mode: CommuteMode;
  early: number;
  rain?: boolean;
  routes?: Record<string, RouteCorrection>;
}): CommuteNote[] {
  const notes: CommuteNote[] = [];
  const sorted = input.courses
    .map((course) => ({ course, span: courseSpan(course.time), where: resolvePlace(input.data, course.location) }))
    .filter((item): item is { course: CommuteCourse; span: { start: number; end: number }; where: ResolvedPlace | null } => Boolean(item.span))
    .sort((a, b) => a.span.start - b.span.start);
  if (!sorted.length) return notes;
  const modeName = COMMUTE_MODE_NAMES[input.mode];
  const first = sorted[0];
  if (input.dorm && first.where) {
    const estimate = estimateRoute(input.data, input.dorm, first.where.place, { floor: first.where.floor });
    const own = personalMinutes(estimate, input.mode, input.routes?.[routeKey(input.dorm.id, first.where.place.id)], input.rain);
    const leave = first.span.start - own.minutes - input.early;
    notes.push({
      type: "first",
      at: leave,
      tight: false,
      key: `first:${input.date}`,
      text: `${input.date} 第一节 ${clockOf(first.span.start)} ${first.course.name} @${first.course.location}：从${input.dorm.name}${modeName}约 ${own.minutes} 分钟（${own.basis}），想提前 ${input.early} 分钟到的话 ${clockOf(leave)} 出门`,
    });
  }
  for (let index = 1; index < sorted.length; index += 1) {
    const before = sorted[index - 1];
    const after = sorted[index];
    const gap = after.span.start - before.span.end;
    if (gap < 0) continue;
    const meal = MEAL_WINDOWS.find((window) => before.span.end < window.to && after.span.start > window.from);
    if (meal && gap <= 70) {
      const tight = gap < 40;
      notes.push({
        type: "meal",
        at: before.span.end,
        tight,
        nextPlace: after.where?.place,
        minutes: gap,
        key: `meal:${input.date}:${clockOf(before.span.end)}`,
        text: `${input.date} ${clockOf(before.span.end)} 下课到 ${clockOf(after.span.start)} 上课只有 ${gap} 分钟，${meal.name}${tight ? "很赶" : "不算宽裕"}${after.where ? `；下一节在${after.where.place.name}` : ""}`,
      });
    }
    if (!before.where || !after.where || before.where.place.id === after.where.place.id) continue;
    const estimate = estimateRoute(input.data, before.where.place, after.where.place, { floor: after.where.floor, peak: true });
    const own = personalMinutes(estimate, input.mode, input.routes?.[routeKey(before.where.place.id, after.where.place.id)], input.rain);
    if (own.minutes < gap - 3) continue;
    notes.push({
      type: "switch",
      at: before.span.end,
      tight: own.minutes > gap,
      key: `switch:${input.date}:${clockOf(before.span.end)}`,
      text: `${input.date} ${clockOf(before.span.end)} ${before.course.name}（${before.where.place.name}）下课，${clockOf(after.span.start)} 要到${after.where.place.name}上 ${after.course.name}：课间 ${gap} 分钟，${modeName}约 ${own.minutes} 分钟（含下课高峰和爬楼）${own.minutes > gap ? "，来不及，得提前收拾或者跟老师说一声" : "，比较紧"}`,
    });
  }
  return notes;
}

// ---------- 天气 ----------

type Weather = { at: number; rainHours: string[]; maxRainChance: number; summary: string };
const weatherCache = new Map<string, Weather | null>();
const weatherFetchedAt = new Map<string, number>();
const WEATHER_TTL_MS = 60 * 60_000;

/**
 * 学校所在地今明两天会不会下雨（Open-Meteo，免费、不要密钥）。每所学校一小时最多查一次，查不到就当不知道。
 * 只在要估出门用时的时候查。
 */
export async function campusWeather(data: CampusPlaces, now = Date.now()): Promise<Weather | null> {
  if (!data.geo) return null;
  const key = data.school;
  const fetchedAt = weatherFetchedAt.get(key) ?? 0;
  if (now - fetchedAt < WEATHER_TTL_MS) return weatherCache.get(key) ?? null;
  weatherFetchedAt.set(key, now);
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${data.geo.lat}&longitude=${data.geo.lon}&hourly=precipitation_probability,precipitation&timezone=Asia%2FShanghai&forecast_days=2`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(6_000) });
    if (!response.ok) throw new Error(String(response.status));
    const body = await response.json() as { hourly?: { time?: string[]; precipitation_probability?: number[]; precipitation?: number[] } };
    const times = body.hourly?.time ?? [];
    const chance = body.hourly?.precipitation_probability ?? [];
    const amount = body.hourly?.precipitation ?? [];
    const rainHours = times.filter((_time, index) => (chance[index] ?? 0) >= 60 || (amount[index] ?? 0) >= 0.5).map((time) => time.replace("T", " "));
    const maxRainChance = Math.max(0, ...chance.slice(0, 36));
    const weather = { at: now, rainHours, maxRainChance, summary: rainHours.length ? `${rainHours[0]} 起可能下雨（最高 ${maxRainChance}%）` : maxRainChance >= 40 ? `可能有雨（最高 ${maxRainChance}%）` : "不太会下雨" };
    weatherCache.set(key, weather);
    return weather;
  } catch {
    weatherCache.set(key, null);
    return null;
  }
}

/** 某天白天（07～19 点）会不会下雨。 */
export function rainyOn(weather: Weather | null, date: string) {
  if (!weather) return false;
  return weather.rainHours.some((time) => time.startsWith(date) && time.slice(11, 13) >= "07" && time.slice(11, 13) <= "19");
}
