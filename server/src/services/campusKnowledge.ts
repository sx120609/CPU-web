import { DEFAULT_SCHOOL_ID } from "../schools/registry";
/**
 * 拾间AI 的资料检索入口：学校事务资料、同步的学校公告、论坛帖子三类合在一起，
 * 统一编号（R1、R2…）交给模型，模型回答时报告用到了哪几条，服务端据此附上来源。
 *
 * 站内功能说明（campusAssistant.ts 里的 knowledge/catalog）仍按入口匹配，不走这里：
 * 它决定能推荐哪些入口按钮，和这里的“查资料”是两回事。
 */
import { searchForumKnowledge, type ForumKnowledgeAudience, type ForumKnowledgeHit } from "./forumKnowledge";
import { searchSchoolDocs, type SchoolDocHit, type SchoolDocStatus } from "./schoolDocsKnowledge";

export type CampusKnowledgeKind = "school-doc" | "announce" | "forum" | "coursereview";

export type CampusKnowledgeItem = {
  ref: string;
  kind: CampusKnowledgeKind;
  title: string;
  /** 资料所在：文件里的章节，或公告的发布部门、帖子的板块。 */
  where: string;
  date: string | null;
  status?: SchoolDocStatus;
  /** 规章制度的文号。 */
  docNo?: string;
  /** 规章制度的适用范围、新旧版本关系和解释部门。 */
  note?: string;
  excerpt: string;
  replies?: Array<{ text: string; likes: number; accepted?: boolean }>;
  topicId?: number;
  /** 整份给出的办事指南的文件 id：不同查询命中它的不同段落时只留一份。 */
  wholeDocumentId?: string;
  /** 检索覆盖率（0-1），用来判断资料是否已足够、是否还要联网。 */
  coverage?: number;
  /** 回答里引用这条时附上的链接；学生手册这类没有公开网址的为 null。 */
  source: { title: string; url: string } | null;
};

export type CampusKnowledgeLimits = {
  schoolDocs?: number;
  announcements?: number;
  forum?: number;
};

// 学校资料多给几条短摘录，由模型自己挑对题的那几条（相当于让生成模型兼任重排序）。
const DEFAULT_LIMITS: Required<CampusKnowledgeLimits> = { schoolDocs: 5, announcements: 2, forum: 3 };

function sourceTitle(prefix: string, title: string) {
  return `${prefix} · ${title}`.slice(0, 120);
}

function fromSchoolDoc(hit: SchoolDocHit): Omit<CampusKnowledgeItem, "ref"> {
  return {
    kind: "school-doc",
    title: hit.title,
    where: hit.heading,
    date: hit.date,
    status: hit.status,
    ...(hit.docNo ? { docNo: hit.docNo } : {}),
    ...(hit.note ? { note: hit.note } : {}),
    excerpt: [hit.excerpt, ...(hit.related || []).map((item) => `【同一文件 ${item.heading}】${item.excerpt}`)].join("\n"),
    ...(hit.whole ? { wholeDocumentId: hit.documentId } : {}),
    coverage: hit.coverage,
    source: hit.sourceUrl && /^https?:\/\//iu.test(hit.sourceUrl)
      ? { title: sourceTitle("学校文件", hit.docNo ? `${hit.title}（${hit.docNo}）` : hit.title), url: hit.sourceUrl }
      : null,
  };
}

function fromForumHit(hit: ForumKnowledgeHit): Omit<CampusKnowledgeItem, "ref"> {
  const label = hit.kind === "announce" ? hit.boardName : hit.kind === "coursereview" ? "课程点评" : "论坛";
  return {
    kind: hit.kind,
    title: hit.title,
    where: hit.boardName,
    date: hit.publishedAt,
    excerpt: hit.excerpt,
    ...(hit.replies.length
      ? { replies: hit.replies.map((reply) => ({ text: reply.excerpt, likes: reply.likeCount, ...(reply.accepted ? { accepted: true } : {}) })) }
      : {}),
    topicId: hit.topicId,
    coverage: hit.coverage,
    source: { title: sourceTitle(label, hit.title), url: hit.url },
  };
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return promise;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        console.warn("[campus-knowledge] forum search failed", error instanceof Error ? error.message : error);
        resolve(fallback);
      },
    );
  });
}

function itemKey(item: Omit<CampusKnowledgeItem, "ref">) {
  if (item.wholeDocumentId) return `document:${item.wholeDocumentId}`;
  return item.topicId ? `topic:${item.topicId}` : `${item.kind}:${item.title}:${item.where}:${item.excerpt.slice(0, 40)}`;
}

/**
 * 多个查询（例如帖子标题，和标题加正文）各检索一遍再合并：标题短而准，正文补细节。
 * 前面查询的结果排在前面，每类仍按限额截断。
 */
export async function retrieveCampusKnowledgeForQueries(queries: string[], options: Parameters<typeof retrieveCampusKnowledge>[1]) {
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const unique = [...new Set(queries.map((query) => String(query || "").trim()).filter(Boolean))];
  const results = await Promise.all(unique.map((query) => retrieveCampusKnowledge(query, options)));
  const seen = new Set<string>();
  const byKind = new Map<CampusKnowledgeKind, Array<Omit<CampusKnowledgeItem, "ref">>>();
  // 各查询轮流取：否则第一个查询就占满名额，追问时上一轮引用的资料会被挤掉。
  const stripped = results.map((items) => items.map(({ ref: _ref, ...item }) => item));
  const rounds = Math.max(0, ...stripped.map((items) => items.length));
  for (let round = 0; round < rounds; round += 1) {
    for (const items of stripped) {
      const item = items[round];
      if (!item) continue;
      const key = itemKey(item);
      if (seen.has(key)) continue;
      seen.add(key);
      const group = byKind.get(item.kind) || [];
      group.push(item);
      byKind.set(item.kind, group);
    }
  }
  const limitFor = (kind: CampusKnowledgeKind) => kind === "school-doc" ? limits.schoolDocs : kind === "announce" ? limits.announcements : limits.forum;
  const forumAndCourse = [...(byKind.get("forum") || []), ...(byKind.get("coursereview") || [])].slice(0, limits.forum);
  return [
    ...(byKind.get("school-doc") || []).slice(0, limitFor("school-doc")),
    ...(byKind.get("announce") || []).slice(0, limitFor("announce")),
    ...forumAndCourse,
  ].map((item, index) => ({ ref: `R${index + 1}`, ...item }));
}

export async function retrieveCampusKnowledge(query: string, options: {
  audience: ForumKnowledgeAudience;
  /** 只查这所学校的公告和帖子；学校资料库（学生手册、规章等）目前只有默认学校的。 */
  schoolId?: string;
  limits?: CampusKnowledgeLimits;
  excludeTopicIds?: number[];
  /** 后台任务等论坛索引建好；对话请求不等，并给数据库查询设上限。 */
  waitForIndex?: boolean;
  forumTimeoutMs?: number;
  /** 每个帖子带几条回复。 */
  forumReplies?: number;
}): Promise<CampusKnowledgeItem[]> {
  const text = String(query || "").trim();
  if (!text) return [];
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const forumSearch = (kinds: Array<"forum" | "announce">, limit: number) => limit > 0
    ? withTimeout(searchForumKnowledge(text, {
        audience: options.audience,
        kinds,
        limit,
        excludeTopicIds: options.excludeTopicIds,
        waitForIndex: options.waitForIndex,
        schoolId: options.schoolId,
        repliesPerTopic: options.forumReplies,
      }), options.forumTimeoutMs ?? 0, [] as ForumKnowledgeHit[])
    : Promise.resolve([] as ForumKnowledgeHit[]);
  let schoolDocs: SchoolDocHit[] = [];
  try {
    const ownsSchoolDocs = !options.schoolId || options.schoolId === DEFAULT_SCHOOL_ID;
    schoolDocs = limits.schoolDocs > 0 && ownsSchoolDocs ? await searchSchoolDocs(text, { limit: limits.schoolDocs }) : [];
  } catch (error) {
    console.warn("[campus-knowledge] school document search failed", error instanceof Error ? error.message : error);
  }
  const [announcements, posts] = await Promise.all([
    forumSearch(["announce"], limits.announcements),
    forumSearch(["forum"], limits.forum),
  ]);
  return [
    ...schoolDocs.map(fromSchoolDoc),
    ...announcements.map(fromForumHit),
    ...posts.map(fromForumHit),
  ].map((item, index) => ({ ref: `R${index + 1}`, ...item }));
}

/** 提示词里的资料：不带作者，帖子只给正文摘录和几条回复。 */
export function presentCampusKnowledgeForPrompt(items: CampusKnowledgeItem[]) {
  return items.map((item) => ({
    ref: item.ref,
    kind: item.kind,
    title: item.title,
    ...(item.where ? { where: item.where } : {}),
    ...(item.date ? { date: item.date } : {}),
    ...(item.status ? { status: item.status } : {}),
    ...(item.docNo ? { docNo: item.docNo } : {}),
    ...(item.note ? { note: item.note } : {}),
    text: item.excerpt,
    ...(item.replies?.length ? { replies: item.replies } : {}),
  }));
}

/** 资料里原样出现过的文字：回答里的电话、邮箱、链接只要出自这里就算有据可查。 */
export function campusKnowledgeGroundingText(items: CampusKnowledgeItem[] | undefined) {
  if (!items?.length) return "";
  return items
    .map((item) => [item.excerpt, ...(item.replies || []).map((reply) => reply.text), item.source?.url || ""].join("\n"))
    .join("\n");
}

export function readCampusKnowledgeRefs(payload: unknown, items: CampusKnowledgeItem[] | undefined) {
  if (!items?.length) return [] as CampusKnowledgeItem[];
  const value = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const raw = Array.isArray(value.knowledgeRefs) ? value.knowledgeRefs : [];
  const byRef = new Map(items.map((item) => [item.ref, item]));
  const seen = new Set<string>();
  const cited: CampusKnowledgeItem[] = [];
  for (const entry of raw) {
    const ref = String(entry || "").trim().toUpperCase();
    const item = byRef.get(ref);
    if (!item || seen.has(ref)) continue;
    seen.add(ref);
    cited.push(item);
  }
  return cited;
}

const KIND_LABELS: Record<CampusKnowledgeKind, string> = {
  "school-doc": "学校文件",
  announce: "学校公告",
  forum: "论坛帖子",
  coursereview: "课程点评",
};

export function campusKnowledgeKindLabel(kind: CampusKnowledgeKind) {
  return KIND_LABELS[kind];
}
