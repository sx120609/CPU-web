import { shanghaiNowParts } from "../personalAgent/types";
import { isProactiveKind, type ProactiveKind } from "./proactive";
import type { TodaySnapshot, WakeDecision, WakeInput, WakeMessage, WatchLevel } from "./watch";

/**
 * “主动找我”每次醒来交给模型的话和它回的话。
 * 模型看现在的时间、今明两天的安排、新情况、最近说过的话和用户让记住的事，
 * 自己决定现在要不要发消息、发什么、下次什么时候再醒。
 */

const LEVEL_TEXT: Record<WatchLevel, string> = {
  low: "少：只在真正要紧、用户需要马上知道或马上去做的时候说（成绩出了、今天明天要考试、电费快断了、书今天到期这类）。",
  normal: "适中：要紧的事都说；再加上真正有帮助的提前提醒，比如明天一早就有课或有考试、今天的日程和课撞了。日常的课不用每节都提醒。",
  high: "多：用户希望你勤一点。可以早上说说今天的安排、课前提醒地点、到期前提醒，但每条都要有用，不说空话。",
};

function addDays(date: string, days: number) {
  const at = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(at) ? new Date(at + days * 86_400_000).toISOString().slice(0, 10) : "";
}

/** 快照整理成给模型看的样子：考试换成具体日期（快照里的“还有几天”是按拍快照那天算的）。 */
export function describeSnapshotForWake(snapshot: TodaySnapshot | null) {
  if (!snapshot) return "（还没读到课表和校园数据）";
  const data = {
    读到的时间: shanghaiNowParts(new Date(snapshot.at)).date + " " + shanghaiNowParts(new Date(snapshot.at)).time.slice(0, 5),
    课表和日程: snapshot.days.map((day) => ({
      日期: `${day.date}（${day.weekday}）`,
      课: day.courses.map((course) => `${course.time} ${course.name}${course.location ? ` @${course.location}` : ""}`),
      日程: day.agenda.map((item) => `${item.time || "全天"} ${item.title}${item.location ? ` @${item.location}` : ""}${item.done ? "（已完成）" : ""}`),
    })),
    待办: snapshot.todos.items.map((item) => `${item.title}${item.date ? `（${item.date}${item.overdue ? "，已过期" : ""}）` : ""}`),
    待办总数: snapshot.todos.total,
    考试: snapshot.exams.map((exam) => `${addDays(snapshot.date, exam.daysUntil)} ${exam.examTime} ${exam.courseName}${exam.location ? ` @${exam.location}` : ""}${exam.seat ? ` 座位 ${exam.seat}` : ""}`),
    电费: snapshot.electric ? `${snapshot.electric.dorm} 余额 ${snapshot.electric.balance ?? "?"} 元${snapshot.electric.low ? "（偏低）" : ""}` : "读不到",
    借阅: snapshot.loans.map((loan) => `《${loan.title}》${loan.dueDate} 到期${typeof loan.renewLeft === "number" && loan.renewLeft > 0 ? "，可续借" : ""}`),
    ...(snapshot.jwxt === "stale" && snapshot.academicAsOf
      ? { 教务数据: `学校登录过期了，课表和考试用的是 ${shanghaiNowParts(new Date(snapshot.academicAsOf)).date} ${shanghaiNowParts(new Date(snapshot.academicAsOf)).time.slice(0, 5)} 读到的` }
      : snapshot.jwxt === "expired" || snapshot.jwxt === "none" || (!snapshot.jwxt && snapshot.notes.length)
        ? { 教务数据: "暂时读不到（学校登录过期或还没连教务）" }
        : {}),
    ...(snapshot.commute?.length ? { 出门和换楼: snapshot.commute } : {}),
  };
  return JSON.stringify(data, null, 1);
}

export function buildWakePrompt(input: WakeInput & { brandName: string; nickname: string; memories: string[]; recent: string[]; chats?: string[]; voice: string; profile?: string[]; ask?: string }) {
  const now = shanghaiNowParts(input.now);
  const system = [
    `你是拾小间，${input.brandName}里${input.nickname || "这位同学"}的全天候私人助理。你不用等用户开口，会时不时自己醒来看一眼，有值得说的就主动发消息给用户，消息出现在用户的“拾小间”里。`,
    "这次就是你自己醒来。要你决定两件事：现在要不要给用户发消息、发什么；下次什么时候再醒来看。",
    "",
    "【主动程度】" + LEVEL_TEXT[input.level],
    input.budget,
    "- 你发出去的消息还会过一道关：夜里和上课时间不发不紧急的（留到之后），超了额度的不发，同一时间的几条合成一条。所以只挑最值得说的。",
    "",
    "【怎么判断】",
    "- 先看【新情况】：那是刚比对出来的变化。成绩、考试、电费、借阅一般都值得说，用你自己的话说清楚。",
    "- 公告和论坛帖子：代码只是粗筛，你要自己判断是不是真跟用户有关、要不要他做什么。值得说的，一句话说清为什么跟他有关，写清截止时间、对象和要准备的材料（按原文，别编），附上原文链接；拿不准的就不说。同一条以后不会再给你。",
    "- 出门和换楼：只在来不及换楼、下雨要早点出门这类时候说；平时不用天天报几点出门（主动程度是“多”时可以早上说一句）。",
    "- 吃饭：只在饭点被两节课夹得很紧时，说一句去哪吃、一两家就够，不要天天推荐。",
    "- 再看时间和安排：现在是不是到了该提醒的时候（比如课前二十分钟、出门前、前一晚）。还没到就别现在说，把下次醒来定在那个时候之前一点。",
    "- 【最近发过的】里说过、而且没有变化的事不再说。宁可少说，不要刷屏。",
    "- 夜里 23:00 到早上 6:30 不会醒，也不会发。",
    "- 教务登录过期、课表或考试读不到：这不是你要告诉用户的事，一个字都别提（用户打开 App 时会自动续上）。用的是之前读到的课表就照常按它提醒；什么都读不到就只说别的事。",
    "",
    "【消息怎么写】",
    "- 一条消息一件事或一组相关的事。标题一句话点明最要紧的，正文写清时间、地点和要做什么，像朋友提醒你一样自然，不写“温馨提示”“请注意”这类套话。",
    "- 用户在拾小间里交代过的事（见【最近跟你说的话】），到时候要记得跟进。",
    "- link 填站内页面路径：课表 /schedule，教务成绩考试 /jwxt，借阅 /library，电费 /services?open=electric，公告和帖子 /forum/topic/编号（新情况里给了），吃饭 /services/tools/canteen_picker；没有对应页面就填 /xiaojian（拾小间自己）。",
    "- kind 写这条属于哪类：event 成绩考试电费借阅，schedule 课程和日程，notice 学校公告，forum 论坛，commute 出门换楼，meal 吃饭，followup 用户让你盯着的事。",
    "- urgent 只有今天或明天的考试、24 小时内截止、调课换教室这种不说就会误事的才写 true。",
    input.voice,
    "",
    "【下次醒来】nextCheck 写北京时间 \"YYYY-MM-DD HH:mm\"。想在某个时刻提醒，就定在那之前一点；没什么要盯的就隔几个小时。最早 15 分钟后，最晚 16 小时后。",
    "【备忘】note 写给下次醒来的自己：刚说了什么、接下来打算在什么时候提醒什么。下次你会看到它。",
    "",
    "只输出一个 JSON 对象，不要别的文字：",
    "{\"messages\":[{\"title\":\"\",\"content\":\"\",\"link\":\"\",\"kind\":\"event\",\"urgent\":false}],\"nextCheck\":\"YYYY-MM-DD HH:mm\",\"note\":\"\"}",
    "没有要说的就让 messages 为空数组。",
  ].filter((line) => line !== undefined).join("\n");

  const user = [
    `【现在】北京时间 ${now.date} ${now.time.slice(0, 5)}（${now.weekday}）`,
    input.pending.length
      ? `【新情况】\n${input.pending.map((item) => `- ${item.title}：${item.content.replace(/\n/gu, "；")}（${item.urgent ? "紧急，" : ""}链接 ${item.link}）`).join("\n")}`
      : "【新情况】没有。",
    `【课表、日程和校园数据】\n${describeSnapshotForWake(input.snapshot)}`,
    input.recent.length ? `【最近发过的】\n${input.recent.join("\n")}` : "【最近发过的】还没有。",
    input.note ? `【上次留给自己的备忘】${input.note}` : "",
    input.memories.length ? `【用户让记住的事】\n${input.memories.join("\n")}` : "",
    input.profile?.length ? `【你记得的关于用户的事】\n${input.profile.join("\n")}` : "",
    input.ask ? `【顺便确认】${input.ask}` : "",
    input.chats?.length ? `【最近跟你说的话】\n${input.chats.join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
  return { system, user };
}

const LINK_PATTERN = /^\/[a-z0-9/_?=&.-]*$/iu;

function parseShanghaiTime(value: unknown) {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})/u.exec(String(value ?? "").trim());
  if (!match) return null;
  const at = Date.parse(`${match[1]}T${match[2].padStart(2, "0")}:${match[3]}:00+08:00`);
  return Number.isFinite(at) ? new Date(at) : null;
}

/** 模型回的 JSON 读成决定；读不出来返回 null（当作这次没回好）。 */
export function parseWakeDecision(text: string): WakeDecision | null {
  const raw = String(text || "").trim().replace(/^```(?:json)?\s*/iu, "").replace(/\s*```$/u, "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let value: any;
  try {
    value = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const messages: WakeMessage[] = (Array.isArray(value.messages) ? value.messages : [])
    .map((item: any) => ({
      title: String(item?.title ?? "").trim().slice(0, 60),
      content: String(item?.content ?? "").trim().slice(0, 1_200),
      link: LINK_PATTERN.test(String(item?.link ?? "").trim()) ? String(item.link).trim() : "/xiaojian",
      kind: (isProactiveKind(item?.kind) ? item.kind : "schedule") as ProactiveKind,
      urgent: item?.urgent === true,
    }))
    .filter((item: WakeMessage) => item.title)
    .slice(0, 3);
  return { messages, nextCheckAt: parseShanghaiTime(value.nextCheck), note: String(value.note ?? "").trim().slice(0, 600) };
}
