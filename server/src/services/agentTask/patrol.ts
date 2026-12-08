import { prisma } from "../../prisma";
import { openBoardTypes } from "../../schools/modules";
import { isOwnCollegeBoard } from "../collegeFeedSources";
import { resolveAnnouncementSelection } from "../portalNotices";
import { visibleBoardSlugFilter } from "../retiredBoards";
import { selectHomeFeedBoardSlugWhere, selectHomeFeedBoardTypes } from "../homeFeed";
import { isSchoolModuleEnabled } from "../../schools/modules";

/**
 * 拾小间替用户看学校公告聚合（各部门官网、门户公告抓进来的 announce 板块）和论坛新帖。
 * - 抓取早就由公告爬虫做了，这里不再去学校网站抓；每所学校最近几天的帖子在内存里缓存十分钟、分析一次（截止日期、
 *   提到的年级学院、要做的事），所有人共用。
 * - 每个人只按自己选的公告部门（没选过就是默认部门＋自己学院）、学院、年级、专业、在上的课和考试来打分，挑出跟他有关的。
 * - 有自己模型的，挑出的几条交给模型决定说不说、怎么说；没有模型的只发分数很高、明显要他去做什么的，不花模型的钱。
 * - 同一条只说一次（记在 watchState.seenTopics）。
 */

const CACHE_MS = 10 * 60_000;
const NOTICE_DAYS = 3;
const FORUM_HOURS = 30;
const EXCERPT = 360;

type Cached<T> = { at: number; value: T };
const noticeCache = new Map<string, Cached<AnalyzedTopic[]>>();
const forumCache = new Map<string, Cached<AnalyzedTopic[]>>();

export type AnalyzedTopic = {
  id: number;
  title: string;
  board: string;
  boardSlug: string;
  department: string | null;
  createdAt: number;
  sourceUrl: string;
  /** 正文前几百字（去掉 Markdown） */
  excerpt: string;
  /** 正文里认出来的截止日期（YYYY-MM-DD），可能有几个 */
  deadlines: string[];
  /** 提到的年级（2023、2024…） */
  grades: number[];
  /** 要学生去做的事的关键词 */
  actions: string[];
  /** 明显跟学生无关（采购、招标、党建学习、教职工） */
  noise: boolean;
  graduateOnly: boolean;
  text: string;
  replyCount: number;
};

const ACTION_WORDS = [
  "报名", "申请", "截止", "提交", "选课", "退课", "缴费", "补考", "重修", "缓考", "考试安排", "调课", "停课", "放假", "调休",
  "奖学金", "助学金", "助学贷款", "勤工助学", "评优", "竞赛", "四六级", "CET", "计算机等级", "体测", "毕业", "学位", "实习", "推免", "保研",
  "招聘会", "宣讲", "志愿者", "讲座", "转专业", "辅修", "学籍", "注册", "医保", "征兵", "停水", "停电", "网络中断",
];
const NOISE_WORDS = ["采购", "招标", "中标", "比选", "询价", "成交", "竞价", "遴选结果", "学习贯彻", "主题教育", "党纪", "理论学习中心组", "工会", "离退休", "教职工", "职称", "人才招聘", "博士后", "科研项目申报", "基金申报"];

function stripMarkdown(text: string) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/gu, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/gu, "$1")
    .replace(/[#>*_`|~-]{1,}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}

function pad(value: string | number) {
  return String(value).padStart(2, "0");
}

/** 认出正文里的日期：2026年12月12日、12月12日、2026-12-12、12.12。年份缺的按发布那年（跨年的往后推一年）。 */
export function extractDates(text: string, published: Date) {
  const year = published.getUTCFullYear();
  const found = new Set<string>();
  const push = (y: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return;
    let full = y;
    if (!y) {
      full = year;
      // 12 月发的通知说“1月5日”，是明年
      if (m < published.getUTCMonth() + 1 - 2) full = year + 1;
    }
    found.add(`${full}-${pad(m)}-${pad(d)}`);
  };
  for (const match of text.matchAll(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]/gu)) push(Number(match[1] || 0), Number(match[2]), Number(match[3]));
  for (const match of text.matchAll(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/gu)) push(Number(match[1]), Number(match[2]), Number(match[3]));
  return [...found].sort();
}

/** 截止日期：“截止”“前”“之前”“报名时间…至”附近的日期；认不出就用正文里最后一个将来的日期。 */
export function extractDeadlines(text: string, published: Date) {
  const near: string[] = [];
  for (const match of text.matchAll(/([^。；\n]{0,40})(截止|之前|以前|前(?:提交|报名|完成|上交)|至|截至)([^。；\n]{0,30})/gu)) {
    near.push(...extractDates(match[0], published));
  }
  return [...new Set(near)].sort();
}

export function analyzeTopic(row: { id: number; title: string; content: string; metadata: string; createdAt: Date; replyCount?: number; board: { name: string; slug: string; feedDepartment: string | null } }): AnalyzedTopic {
  const body = stripMarkdown(row.content || "");
  const text = `${row.title} ${body}`;
  let sourceUrl = "";
  try { sourceUrl = String(JSON.parse(row.metadata || "{}").sourceUrl ?? ""); } catch { /* 没有原文链接 */ }
  const grades = [...new Set([...text.matchAll(/(20\d{2})\s*级/gu)].map((match) => Number(match[1])))];
  const deadlines = extractDeadlines(text, row.createdAt);
  return {
    id: row.id,
    title: row.title,
    board: row.board.name,
    boardSlug: row.board.slug,
    department: row.board.feedDepartment,
    createdAt: row.createdAt.getTime(),
    sourceUrl: /^https?:\/\//u.test(sourceUrl) ? sourceUrl : "",
    excerpt: body.slice(0, EXCERPT),
    deadlines,
    grades,
    actions: ACTION_WORDS.filter((word) => text.includes(word)),
    noise: NOISE_WORDS.some((word) => row.title.includes(word)),
    graduateOnly: /研究生/u.test(row.title) && !/本科/u.test(text),
    text: text.slice(0, 4_000),
    replyCount: row.replyCount ?? 0,
  };
}

/** 这所学校最近几天的公告，全站共用一份。 */
async function recentNotices(schoolId: string, now: number) {
  const cached = noticeCache.get(schoolId);
  if (cached && now - cached.at < CACHE_MS) return cached.value;
  const rows = await prisma.topic.findMany({
    where: { hidden: false, createdAt: { gte: new Date(now - NOTICE_DAYS * 86_400_000) }, board: { schoolId, type: "announce", ...visibleBoardSlugFilter() } },
    orderBy: { createdAt: "desc" },
    take: 120,
    select: { id: true, title: true, content: true, metadata: true, createdAt: true, board: { select: { name: true, slug: true, feedDepartment: true } } },
  });
  const value = rows.map(analyzeTopic);
  noticeCache.set(schoolId, { at: now, value });
  return value;
}

/** 这所学校最近一天多的论坛帖子（不含失物招领、公告），全站共用一份。 */
async function recentForum(schoolId: string, now: number) {
  const cached = forumCache.get(schoolId);
  if (cached && now - cached.at < CACHE_MS) return cached.value;
  const types = selectHomeFeedBoardTypes(openBoardTypes(schoolId), "forum").filter((type) => type !== "announce" && type !== "lostfound");
  const rows = types.length ? await prisma.topic.findMany({
    where: {
      hidden: false,
      createdAt: { gte: new Date(now - FORUM_HOURS * 60 * 60_000) },
      board: { schoolId, type: { in: types }, ...selectHomeFeedBoardSlugWhere("forum", isSchoolModuleEnabled(schoolId, "lostFound")), ...visibleBoardSlugFilter() },
    },
    orderBy: { createdAt: "desc" },
    take: 150,
    select: { id: true, title: true, content: true, metadata: true, createdAt: true, replyCount: true, board: { select: { name: true, slug: true, feedDepartment: true } } },
  }) : [];
  const value = rows.map(analyzeTopic);
  forumCache.set(schoolId, { at: now, value });
  return value;
}

export type PatrolUser = {
  userId: number;
  schoolId: string;
  college: string | null;
  enrollYear: number | null;
  /** 专业、班级（画像里用户说的） */
  major: string;
  /** 在上的课、要考的课 */
  courses: string[];
  exams: string[];
  forumAccess: boolean;
};

export type PatrolHit = {
  kind: "notice" | "forum";
  topicId: number;
  title: string;
  /** 一句话：为什么跟他有关 */
  reason: string;
  score: number;
  /** 没模型的人也值得直接发：要他做事、有截止、而且明显是冲他来的 */
  strong: boolean;
  deadline: string;
  excerpt: string;
  link: string;
  sourceUrl: string;
  board: string;
};

function slugList(raw: string) {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((slug): slug is string => typeof slug === "string") : [];
  } catch {
    return [];
  }
}

/** 他选的公告部门：没选过就是默认部门＋自己学院（跟公告页一样）。 */
async function selectedBoards(user: PatrolUser) {
  const [boards, preference] = await Promise.all([
    prisma.board.findMany({ where: { schoolId: user.schoolId, type: "announce", ...visibleBoardSlugFilter() }, select: { slug: true, announceDefault: true, feedDepartment: true } }),
    prisma.announcementPreference.findUnique({ where: { userId: user.userId } }),
  ]);
  const sources = boards.map((board) => ({ slug: board.slug, announceDefault: board.announceDefault || isOwnCollegeBoard(board, user.college) }));
  const overrides = preference ? { include: slugList(preference.include), exclude: slugList(preference.exclude) } : null;
  return new Set(resolveAnnouncementSelection(sources, overrides));
}

/** 课程名里有意义的部分：去掉括号和“（一）”这种，太短的不要。 */
function courseKeys(names: string[]) {
  return [...new Set(names.map((name) => name.replace(/[（(][^）)]*[）)]/gu, "").replace(/[ⅠⅡⅢⅣ\dIV]+$/u, "").trim()).filter((name) => name.length >= 3))];
}

/** 给一条公告打分。 */
export function scoreNotice(topic: AnalyzedTopic, user: PatrolUser, today: string) {
  if (topic.noise) return null;
  const reasons: string[] = [];
  let score = 0;
  const future = topic.deadlines.filter((date) => date >= today);
  if (topic.deadlines.length && !future.length) return null; // 截止都过了
  const deadline = future[0] ?? "";
  const daysLeft = deadline ? Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null;
  if (daysLeft !== null && daysLeft <= 14) { score += daysLeft <= 3 ? 4 : 3; reasons.push(`${deadline.slice(5).replace("-", " 月 ")} 日截止`); }
  score += Math.min(4, topic.actions.length * 1.5);
  const ownCollege = user.college && (topic.department === user.college || topic.text.includes(user.college));
  if (ownCollege) { score += 3; reasons.push(`是${user.college}的`); }
  if (user.enrollYear && topic.grades.length) {
    if (topic.grades.includes(user.enrollYear)) { score += 3; reasons.push(`点名 ${user.enrollYear} 级`); } else score -= 5;
  }
  const major = user.major.replace(/\d{4}\s*级?/gu, "").trim();
  if (major.length >= 2 && topic.text.includes(major)) { score += 2; reasons.push(`提到${major}`); }
  const course = courseKeys(user.courses).find((name) => topic.text.includes(name));
  if (course) { score += 3; reasons.push(`跟你在上的《${course}》有关`); }
  const exam = courseKeys(user.exams).find((name) => topic.text.includes(name));
  if (exam && exam !== course) { score += 3; reasons.push(`跟你要考的《${exam}》有关`); }
  if (topic.graduateOnly) score -= 3;
  if (!reasons.length && topic.actions.length) reasons.push(`要${topic.actions.slice(0, 2).join("、")}`);
  const targeted = Boolean(ownCollege || (user.enrollYear && topic.grades.includes(user.enrollYear)) || course || exam);
  return { score, reason: reasons.slice(0, 2).join("，"), deadline, strong: score >= 8 && targeted && Boolean(deadline) && topic.actions.length > 0 };
}

export function scoreForum(topic: AnalyzedTopic, user: PatrolUser) {
  const course = courseKeys([...user.courses, ...user.exams]).find((name) => topic.title.includes(name));
  const ownCollege = user.college && topic.title.includes(user.college);
  if (!course && !ownCollege) return null;
  const score = (course ? 4 : 0) + (ownCollege ? 2 : 0) + Math.min(2, topic.replyCount / 5);
  return { score, reason: course ? `在说你在上的《${course}》` : `跟${user.college}有关`, strong: false };
}

/**
 * 挑出这个人还没见过、跟他有关的公告和帖子。seen 是见过的帖子 id。
 * 第一次（没有 since）只看最近一天的，免得一上来把几天的旧公告全说一遍。
 */
export async function patrolFor(user: PatrolUser, seen: Set<number>, options: { now?: Date; since?: number | null; notices?: boolean; forum?: boolean } = {}) {
  const now = options.now ?? new Date();
  const since = options.since ?? now.getTime() - 86_400_000;
  const today = new Date(now.getTime() + 8 * 60 * 60_000).toISOString().slice(0, 10);
  const hits: PatrolHit[] = [];
  const checked: number[] = [];
  if (options.notices !== false) {
    const [topics, boards] = await Promise.all([recentNotices(user.schoolId, now.getTime()), selectedBoards(user)]);
    for (const topic of topics) {
      if (topic.createdAt < since || seen.has(topic.id) || !boards.has(topic.boardSlug)) continue;
      checked.push(topic.id);
      const scored = scoreNotice(topic, user, today);
      if (!scored || scored.score < 3) continue;
      hits.push({ kind: "notice", topicId: topic.id, title: topic.title, reason: scored.reason, score: scored.score, strong: scored.strong, deadline: scored.deadline, excerpt: topic.excerpt, link: `/forum/topic/${topic.id}`, sourceUrl: topic.sourceUrl, board: topic.board });
    }
  }
  if (options.forum !== false && user.forumAccess) {
    for (const topic of await recentForum(user.schoolId, now.getTime())) {
      if (topic.createdAt < since || seen.has(topic.id)) continue;
      checked.push(topic.id);
      const scored = scoreForum(topic, user);
      if (!scored) continue;
      hits.push({ kind: "forum", topicId: topic.id, title: topic.title, reason: scored.reason, score: scored.score, strong: false, deadline: "", excerpt: topic.excerpt.slice(0, 160), link: `/forum/topic/${topic.id}`, sourceUrl: "", board: topic.board });
    }
  }
  hits.sort((a, b) => b.score - a.score);
  return { hits: hits.slice(0, 6), checked };
}

/** 测试用：清掉缓存。 */
export function resetPatrolCache() {
  noticeCache.clear();
  forumCache.clear();
}
