import { isSchoolModuleEnabled } from "../../schools/modules";
import type { CampusPlace, CampusPlaces } from "../../schools/campusPlacesTypes";
import { CANTEEN_CATEGORIES, type CanteenShop } from "../../shared/canteenCatalog";
import { getCanteenCatalog } from "../canteenCorrections";
import { readCanteenSummary } from "../canteenReviews";
import { estimateRoute, type CommuteMode } from "./campusRoute";
import type { AgentProfileData } from "./profile";

/**
 * 拾小间推荐吃什么：只用「今天吃什么」那份门店目录和大家的评分，不另起一份数据。
 * 看的是：离下一节课近不近、时间够不够坐下吃、用户的口味和忌口、这几天吃过什么、自己打过的分、下不下雨。
 * 门店信息不对（关了、搬了、改名）走「今天吃什么」里的纠错投票；个人口味记进用户画像。
 */

export const CANTEEN_PAGE = "/services/tools/canteen_picker";
const CATEGORY_NAMES = new Map<string, string>(CANTEEN_CATEGORIES.map((item) => [item.id, item.name]));
/** 坐下吃一顿大概要多久（排队＋吃） */
const EAT_MINUTES = 15;
/** 买了带走要多久 */
const GRAB_MINUTES = 5;
const QUICK_TAGS = new Set(["snack", "noodle", "rice", "light", "dessert"]);
const SLOW_TAGS = new Set(["malatang", "roast"]);
const SPICY_TAGS = new Set(["malatang"]);

export type CanteenSuggestInput = {
  schoolId: string;
  profile: AgentProfileData;
  campus: CampusPlaces | null;
  /** 吃完要去哪（下一节课的楼）；不知道就按宿舍 */
  next?: CampusPlace | null;
  from?: CampusPlace | null;
  /** 一共有多少分钟（下课到下一节上课） */
  minutes?: number | null;
  mode?: CommuteMode;
  /** 想吃哪类（分类 id 或中文） */
  want?: string;
  rain?: boolean;
  now?: number;
};

export type CanteenPick = {
  shop: string;
  canteen: string;
  floor: string;
  kinds: string[];
  rating: number | null;
  ratingCount: number;
  why: string[];
  /** 来回路上要几分钟 */
  walkMinutes: number | null;
  /** 时间不够坐下吃，建议买了带走 */
  takeaway: boolean;
  score: number;
};

function wantedTags(want: string | undefined) {
  const text = String(want ?? "").trim();
  if (!text) return new Set<string>();
  return new Set(CANTEEN_CATEGORIES.filter((item) => item.id === text || item.name.split("·").some((part) => text.includes(part)) || text.includes(item.name)).map((item) => item.id));
}

function canteenPlace(campus: CampusPlaces | null, shop: CanteenShop) {
  return campus?.places.find((place) => place.kind === "canteen" && (place.id === shop.canteenId || place.name === shop.canteenName || place.aliases.includes(shop.canteenName))) ?? null;
}

/** 按信号给门店打分，返回最合适的几家（同一家店的名字不重复）。 */
export async function suggestCanteens(input: CanteenSuggestInput, limit = 4) {
  if (!isSchoolModuleEnabled(input.schoolId, "canteen")) return { ok: false as const, reason: "这所学校还没有食堂门店数据" };
  const now = input.now ?? Date.now();
  const [{ index }, summary] = await Promise.all([getCanteenCatalog(), readCanteenSummary()]);
  const taste = `${input.profile.fields?.taste?.value ?? ""} ${input.profile.fields?.canteens?.value ?? ""}`;
  const noSpicy = /不吃辣|不能吃辣|吃不了辣|怕辣/u.test(taste);
  const likes = input.profile.fields?.canteens?.value ?? "";
  const recent = (input.profile.meals ?? []).filter((item) => now - item.at < 7 * 86_400_000);
  const want = wantedTags(input.want);
  const mode = input.mode ?? "walk";
  const travelCache = new Map<string, number | null>();
  const travel = (shop: CanteenShop) => {
    if (travelCache.has(shop.canteenId)) return travelCache.get(shop.canteenId)!;
    const place = canteenPlace(input.campus, shop);
    const from = input.from ?? input.next ?? null;
    const to = input.next ?? input.from ?? null;
    let minutes: number | null = null;
    if (input.campus && place && from && to) {
      // 去吃饭走路（食堂门口不好停车也就几步），吃完按平时的方式去下一节
      minutes = estimateRoute(input.campus, from, place).minutes.walk + estimateRoute(input.campus, place, to).minutes[mode];
    }
    travelCache.set(shop.canteenId, minutes);
    return minutes;
  };
  const picks: CanteenPick[] = [];
  for (const shop of index.shops) {
    const stats = summary.shops[shop.id];
    const mine = summary.mine[shop.id];
    const why: string[] = [];
    // 评分少的往 3.5 拉一拉，免得一个人打 5 分就排第一
    const count = stats?.count ?? 0;
    let score = count ? ((stats!.average * count) + 3.5 * 3) / (count + 3) : 3.3;
    if (count >= 3 && stats!.average >= 4.2) why.push(`大家打 ${stats!.average} 分`);
    if (typeof mine === "number") {
      if (mine >= 4) { score += 0.8; why.push(`你自己打过 ${mine} 分`); }
      if (mine <= 2) score -= 2.5;
    }
    if (likes && (likes.includes(shop.name) || shop.tags.some((tag) => likes.includes(CATEGORY_NAMES.get(tag)?.split("·")[0] ?? "\u0000")))) { score += 0.8; why.push("你常吃这类"); }
    const ate = recent.filter((item) => item.shop === shop.name || shop.name.includes(item.shop));
    if (ate.some((item) => now - item.at < 2 * 86_400_000)) score -= 2;
    else if (ate.length) score -= 0.8;
    if (noSpicy && shop.tags.some((tag) => SPICY_TAGS.has(tag))) score -= 3;
    if (want.size) {
      if (shop.tags.some((tag) => want.has(tag))) { score += 2; why.push("是你想吃的那类"); } else score -= 1.5;
    }
    const walkMinutes = travel(shop);
    let takeaway = false;
    if (typeof input.minutes === "number" && walkMinutes !== null) {
      const left = input.minutes - walkMinutes;
      if (left < GRAB_MINUTES) continue; // 去一趟都来不及
      if (left < EAT_MINUTES) {
        takeaway = true;
        score += shop.tags.some((tag) => QUICK_TAGS.has(tag)) ? 0.6 : -1.5;
        if (shop.level === 1) score += 0.4;
      } else if (left < EAT_MINUTES + 10 && shop.tags.some((tag) => SLOW_TAGS.has(tag))) score -= 1;
      score -= walkMinutes * 0.08;
      why.push(`来回路上约 ${Math.round(walkMinutes)} 分钟`);
    } else if (walkMinutes !== null) {
      score -= walkMinutes * 0.05;
    }
    if (input.rain && walkMinutes !== null) score -= walkMinutes * 0.05;
    picks.push({
      shop: shop.name,
      canteen: shop.canteenName,
      floor: shop.floorLabel,
      kinds: shop.tags.map((tag) => CATEGORY_NAMES.get(tag) ?? tag),
      rating: count ? stats!.average : null,
      ratingCount: count,
      why,
      walkMinutes,
      takeaway,
      score: Math.round(score * 100) / 100,
    });
  }
  picks.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const chosen: CanteenPick[] = [];
  // 别全推同一层的：每层最多两家
  const perFloor = new Map<string, number>();
  for (const pick of picks) {
    if (seen.has(pick.shop)) continue;
    const floorKey = `${pick.canteen}${pick.floor}`;
    if ((perFloor.get(floorKey) ?? 0) >= 2) continue;
    seen.add(pick.shop);
    perFloor.set(floorKey, (perFloor.get(floorKey) ?? 0) + 1);
    chosen.push(pick);
    if (chosen.length >= limit) break;
  }
  return { ok: true as const, picks: chosen, noSpicy, recent: [...new Set(recent.map((item) => item.shop))].slice(0, 5) };
}
