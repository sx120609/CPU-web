import { z } from "zod";
import { campusPlacesFor, campusWeather, clockOf, COMMUTE_MODE_NAMES, courseSpan, estimateRoute, personalMinutes, rainyOn, resolvePlace, routeKey, type CommuteMode } from "./campusRoute";
import { CANTEEN_PAGE, suggestCanteens } from "./canteenSuggest";
import { isProactiveKind, PROACTIVE_KINDS, setProactivePrefs } from "./proactive";
import { commuteModeOf, earlyMinutesOf, getAgentProfile, isProfileKey, PROFILE_FIELDS, recordMeal, saveRouteCorrection, setProfileField } from "./profile";
import type { AgentTaskTool, AgentTaskToolContext } from "./tools";

/**
 * 拾小间的生活技能：记住关于用户的事（画像）、估校园里从哪到哪要多久、推荐吃什么、按类别开关主动消息。
 * 都只读写用户本人的东西。
 */

const modeField = z.enum(["walk", "bike", "ebike"]).describe("walk 走路，bike 自行车，ebike 电动车");

const MODE_FROM_TEXT: Record<string, CommuteMode> = { 走路: "walk", 自行车: "bike", 电动车: "ebike" };

function schoolOf(ctx: AgentTaskToolContext) {
  return ctx.personal.schoolId;
}

// ---------- 画像 ----------

const profileSchema = z.object({
  field: z.enum(PROFILE_FIELDS.map((item) => item.key) as [string, ...string[]]).describe(PROFILE_FIELDS.map((item) => `${item.key} ${item.title}`).join("，")),
  value: z.string().trim().max(120).describe("记成什么，用用户的原话或简短的一句；空字符串表示删掉这一项"),
  confirmed: z.boolean().optional().describe("用户亲口说的或者确认过的填 true；你推断的填 false"),
}).strict();

const profileTool: AgentTaskTool<typeof profileSchema> = {
  name: "profile_update",
  description: "记下或改掉关于用户的一件事：住哪栋宿舍、平时怎么去上课、一般提前几分钟到、专业年级、常去的食堂、口味忌口、早饭、午睡、希望怎么被提醒、学习习惯。用户说到这些时记一下，以后估出门时间、推荐吃什么、判断公告跟他有没有关系都用得上。不记密码、证件号。",
  schema: profileSchema,
  usesNode: false,
  label: (args) => {
    const title = PROFILE_FIELDS.find((item) => item.key === args?.field)?.title ?? "关于你的事";
    return args?.value ? `记下「${title}：${String(args.value).slice(0, 30)}」` : `忘掉「${title}」`;
  },
  async execute(args, ctx) {
    if (!isProfileKey(args.field)) return { ok: false, errorCode: "BAD_FIELD", message: "没有这一项" };
    if (args.field === "commute" && args.value && !Object.keys(MODE_FROM_TEXT).some((word) => args.value.includes(word)) && !/骑|走/u.test(args.value)) {
      return { ok: false, errorCode: "BAD_VALUE", message: "怎么去上课写成 走路、自行车 或 电动车" };
    }
    const data = await setProfileField(ctx.userId, schoolOf(ctx), args.field, args.value, args.confirmed === false ? "chat" : "user", args.confirmed ?? true);
    const field = data.fields?.[args.field];
    return {
      ok: true,
      ...(field ? { saved: field.value } : { removed: true }),
      ...(args.field === "dorm" && field && !field.placeId && campusPlacesFor(schoolOf(ctx)) ? { hint: "记下了，但校园地图里没认出是哪栋楼，估不了路程；可以问问用户楼号（比如 H6）" } : {}),
    };
  },
};

// ---------- 路程 ----------

const routeSchema = z.object({
  to: z.string().trim().min(1).max(40).describe("去哪：教室号（如 C202）、楼名（如 图书馆、二食堂）或宿舍（如 H6）"),
  from: z.string().trim().max(40).optional().describe("从哪出发；不填就是用户的宿舍"),
  mode: modeField.optional().describe("怎么去；不填按用户平时的方式"),
  arriveBy: z.string().trim().regex(/^\d{1,2}:\d{2}$/u).optional().describe("要几点到，比如 08:00；填了会算出几点出门"),
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/u).optional().describe("哪天（看下不下雨），不填是今天"),
}).strict();

const routeTool: AgentTaskTool<typeof routeSchema> = {
  name: "campus_route",
  description: "估校园里从一个地方到另一个地方要多久（走路、自行车、电动车），以及要几点到的话几点出门。按楼的位置和用户说过的实际用时估，算上爬楼、下课高峰和下雨。",
  schema: routeSchema,
  usesNode: false,
  label: (args) => `估路程${args?.from ? ` ${args.from}` : ""} → ${args?.to ?? ""}`,
  async execute(args, ctx) {
    const campus = campusPlacesFor(schoolOf(ctx));
    const profile = await getAgentProfile(ctx.userId);
    const early = earlyMinutesOf(profile);
    if (!campus) return { ok: false, errorCode: "NO_MAP", message: `这所学校还没有校园地图数据，估不了。按用户习惯说：提前 ${early} 分钟到，再留够路上的时间` };
    const dormId = profile.fields?.dorm?.placeId;
    const fromPlace = args.from ? resolvePlace(campus, args.from)?.place : dormId ? campus.places.find((place) => place.id === dormId) : null;
    if (!fromPlace) return { ok: false, errorCode: "NO_FROM", message: args.from ? `认不出「${args.from}」在哪栋楼` : "不知道用户住哪栋楼：问一下（比如 H6），用 profile_update 记下" };
    const to = resolvePlace(campus, args.to);
    if (!to) return { ok: false, errorCode: "NO_TO", message: `认不出「${args.to}」在哪栋楼（${campus.campus}以外的地方估不了）` };
    const mode = args.mode ?? commuteModeOf(profile);
    const today = new Date(Date.now() + 8 * 60 * 60_000).toISOString().slice(0, 10);
    const weather = await campusWeather(campus);
    const rain = rainyOn(weather, args.date ?? today);
    const estimate = estimateRoute(campus, fromPlace, to.place, { floor: to.floor });
    const own = personalMinutes(estimate, mode, profile.routes?.[routeKey(fromPlace.id, to.place.id)], rain);
    const arrive = args.arriveBy ? courseSpan(`${args.arriveBy}-${args.arriveBy}`)?.start ?? null : null;
    const leave = arrive !== null ? arrive - own.minutes - early : null;
    return {
      ok: true,
      from: fromPlace.name,
      to: `${to.place.name}${to.floor ? ` ${to.floor} 楼` : ""}`,
      meters: estimate.meters,
      minutes: { 走路: estimate.minutes.walk, 自行车: estimate.minutes.bike, 电动车: estimate.minutes.ebike },
      usual: { mode: COMMUTE_MODE_NAMES[mode], minutes: own.minutes, basis: own.basis },
      ...(leave !== null ? { leaveAt: clockOf(leave), early } : {}),
      weather: weather?.summary ?? "天气没查到",
      note: estimate.approximate ? "这栋楼的位置是按卫星图估的，可能差一两分钟" : "按楼的中心点估的，实际看走哪个门",
    };
  },
};

const correctSchema = z.object({
  to: z.string().trim().min(1).max(40).describe("到哪（教室号、楼名或宿舍）"),
  from: z.string().trim().max(40).optional().describe("从哪；不填是用户的宿舍"),
  minutes: z.number().int().min(1).max(90).describe("用户说实际要几分钟"),
  mode: modeField.optional().describe("那是怎么去的；不填按平时的方式"),
}).strict();

const correctTool: AgentTaskTool<typeof correctSchema> = {
  name: "route_correct",
  description: "用户说你估的路上用时不对（比如“我骑车到求真楼其实 5 分钟”）时，记下他的实际用时，以后都按这个算。",
  schema: correctSchema,
  usesNode: false,
  label: (args) => `记下实际用时：到 ${args?.to ?? ""} ${args?.minutes ?? ""} 分钟`,
  async execute(args, ctx) {
    const campus = campusPlacesFor(schoolOf(ctx));
    if (!campus) return { ok: false, errorCode: "NO_MAP", message: "这所学校还没有校园地图数据" };
    const profile = await getAgentProfile(ctx.userId);
    const dormId = profile.fields?.dorm?.placeId;
    const from = args.from ? resolvePlace(campus, args.from)?.place : dormId ? campus.places.find((place) => place.id === dormId) : null;
    const to = resolvePlace(campus, args.to)?.place;
    if (!from || !to) return { ok: false, errorCode: "UNKNOWN_PLACE", message: "认不出起点或终点在哪栋楼" };
    const mode = args.mode ?? commuteModeOf(profile);
    await saveRouteCorrection(ctx.userId, from.id, to.id, args.minutes, mode);
    return { ok: true, saved: `${from.name} 到 ${to.name}，${COMMUTE_MODE_NAMES[mode]} ${args.minutes} 分钟` };
  },
};

// ---------- 吃饭 ----------

const canteenSchema = z.object({
  want: z.string().trim().max(20).optional().describe("想吃哪类，比如 面、米饭、麻辣烫、轻食；不填就综合推荐"),
  next: z.string().trim().max(40).optional().describe("吃完要去哪（下一节课的教室或楼）"),
  from: z.string().trim().max(40).optional().describe("从哪出发；不填按下一节课的楼或宿舍"),
  minutes: z.number().int().min(5).max(300).optional().describe("一共有多少分钟（比如下课到下一节上课）"),
}).strict();

const canteenTool: AgentTaskTool<typeof canteenSchema> = {
  name: "canteen_suggest",
  description: "推荐去哪吃：用「今天吃什么」的门店目录和大家的评分，结合离下一节课近不近、时间够不够、用户口味忌口、这几天吃过什么、下不下雨。用户问吃什么时用；不用每天主动推荐。营业时间这份目录里没有，说以现场为准。",
  schema: canteenSchema,
  usesNode: false,
  label: (args) => `看看吃什么${args?.want ? `（${args.want}）` : ""}`,
  async execute(args, ctx) {
    const schoolId = schoolOf(ctx);
    const campus = campusPlacesFor(schoolId);
    const profile = await getAgentProfile(ctx.userId);
    const dormId = profile.fields?.dorm?.placeId;
    const dorm = campus && dormId ? campus.places.find((place) => place.id === dormId) ?? null : null;
    const next = campus && args.next ? resolvePlace(campus, args.next)?.place ?? null : null;
    const from = campus && args.from ? resolvePlace(campus, args.from)?.place ?? null : next ?? dorm;
    const weather = campus ? await campusWeather(campus) : null;
    const today = new Date(Date.now() + 8 * 60 * 60_000).toISOString().slice(0, 10);
    const result = await suggestCanteens({ schoolId, profile, campus, next: next ?? dorm, from, minutes: args.minutes ?? null, mode: commuteModeOf(profile), want: args.want, rain: rainyOn(weather, today) });
    if (!result.ok) return { ok: false, errorCode: "NO_DATA", message: result.reason };
    return {
      ok: true,
      picks: result.picks.map((pick) => ({ 店: pick.shop, 在哪: `${pick.canteen}${pick.floor}`, 类别: pick.kinds.join("、"), 评分: pick.rating ? `${pick.rating}（${pick.ratingCount} 人）` : "还没人打分", 理由: pick.why.join("，"), ...(pick.takeaway ? { 建议: "时间紧，买了带走" } : {}) })),
      ...(result.recent.length ? { 这几天吃过: result.recent } : {}),
      page: CANTEEN_PAGE,
      hint: "门店关了、搬了、改名了：请用户在「今天吃什么」里提交纠错，大家投票通过后生效；用户说了口味忌口或常去的店，用 profile_update 记下；说今天吃了哪家，用 meal_log 记下",
    };
  },
};

const mealSchema = z.object({
  shop: z.string().trim().min(1).max(40).describe("吃了哪家（店名）"),
}).strict();

const mealTool: AgentTaskTool<typeof mealSchema> = {
  name: "meal_log",
  description: "记下用户刚吃过哪家，下次推荐时避开，免得天天推同一家。",
  schema: mealSchema,
  usesNode: false,
  label: (args) => `记下吃了「${args?.shop ?? ""}」`,
  async execute(args, ctx) {
    await recordMeal(ctx.userId, args.shop);
    return { ok: true };
  },
};

// ---------- 主动消息按类别开关 ----------

const kindsSchema = z.object({
  kinds: z.record(z.string(), z.boolean()).optional().describe(`哪几类打开（true）或关掉（false）：${PROACTIVE_KINDS.map((item) => `${item.key} ${item.title}`).join("，")}`),
  cap: z.number().int().min(0).max(8).optional().describe("不紧急的每天最多几条（紧急的考试、截止、调课不算在内）"),
}).strict();

const kindsTool: AgentTaskTool<typeof kindsSchema> = {
  name: "proactive_kinds_set",
  description: "按类别打开或关掉主动消息，或者改每天最多几条：用户说“别给我推公告了”“吃饭的事别说了”“一天最多说一条”时用。整个关掉“主动找我”用 proactive_set。",
  schema: kindsSchema,
  usesNode: false,
  label: (args) => {
    const parts = Object.entries(args?.kinds ?? {}).map(([key, on]) => `${on ? "打开" : "关掉"}${PROACTIVE_KINDS.find((item) => item.key === key)?.title ?? key}`);
    if (typeof args?.cap === "number") parts.push(`每天最多 ${args.cap} 条`);
    return parts.join("，") || "改主动消息";
  },
  async execute(args, ctx) {
    const unknown = Object.keys(args.kinds ?? {}).filter((key) => !isProactiveKind(key));
    if (unknown.length) return { ok: false, errorCode: "BAD_KIND", message: `没有这几类：${unknown.join("、")}` };
    const view = await setProactivePrefs(ctx.userId, { kinds: args.kinds, ...(typeof args.cap === "number" ? { cap: args.cap } : {}) });
    return { ok: true, cap: view.cap, off: view.kinds.filter((item) => !item.on).map((item) => item.title) };
  },
};

export const LIFE_TASK_TOOLS: AgentTaskTool<any>[] = [profileTool, routeTool, correctTool, canteenTool, mealTool, kindsTool];

