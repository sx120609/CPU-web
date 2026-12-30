<template>
  <div class="cr">
    <header class="cr-head">
      <h2>课程点评</h2>
      <nav class="cr-tabs" role="tablist" aria-label="课程点评">
        <button type="button" role="tab" :aria-selected="tab === 'find'" :class="{ active: tab === 'find' }" @click="setTab('find')">找课</button>
        <button type="button" role="tab" :aria-selected="tab === 'mine'" :class="{ active: tab === 'mine' }" @click="setTab('mine')">
          我的课<em v-if="mineStats?.todo">{{ mineStats.todo }}</em>
        </button>
      </nav>
    </header>

    <template v-if="tab === 'find'">
      <el-input
        v-model="q"
        class="cr-search"
        size="large"
        placeholder="搜课程名、老师或课程代码"
        aria-label="搜课程名、老师或课程代码"
        clearable
        @input="onQueryInput"
        @clear="reload"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <div class="cr-filters">
        <div class="cr-chips">
          <button type="button" :class="{ active: !category }" :aria-pressed="!category" @click="setCategory('')">全部</button>
          <button
            v-for="name in overview?.categories.slice(0, 4) ?? []"
            :key="name"
            type="button"
            :class="{ active: category === name }"
            :aria-pressed="category === name"
            @click="setCategory(category === name ? '' : name)"
          >{{ name }}</button>
        </div>
        <el-select v-model="sort" class="cr-sort" aria-label="排序" @change="reload">
          <el-option v-for="option in sortOptions" :key="option.value" :value="option.value" :label="option.label" />
        </el-select>
      </div>

      <div v-if="error" class="cr-state">
        <p>{{ error }}</p>
        <el-button @click="reload">重试</el-button>
      </div>
      <div v-else-if="loaded && !items.length" class="cr-state">
        <template v-if="q.trim()">
          <p>没有找到“{{ q.trim() }}”。</p>
          <p class="cr-sub">少打几个字再试；课程名和老师可以用空格隔开。</p>
        </template>
        <p v-else>这一类还没有点评。</p>
      </div>
      <ul v-else class="cr-list" :class="{ 'cr-list--stale': loading && items.length }">
        <li v-for="c in items" :key="c.id" class="cr-row">
          <span class="cr-badge" :data-hue="c.stats.count ? scoreHue(c.stats.recommend) : undefined">
            <b>{{ scoreText(c.stats.recommend) }}</b>
            <i>{{ c.stats.count ? `${c.stats.count} 篇` : "暂无" }}</i>
          </span>
          <div class="cr-main">
            <RouterLink class="cr-name" :to="courseLink(c)">{{ c.name }}</RouterLink>
            <span v-if="c.mine" class="cr-tag">{{ c.mine.review ? "我评过" : COURSE_SOURCE_LABEL[c.mine.source] }}</span>
            <p class="cr-meta">{{ metaLine(c) }}</p>
            <p v-if="c.teachers.length" class="cr-teachers">
              <RouterLink
                v-for="t in shownTeachers(c)"
                :key="t.courseTeacherId"
                :to="{ path: `/coursereview/${c.id}`, query: { teacher: String(t.courseTeacherId) } }"
                :class="{ matched: t.matched }"
              >{{ t.name }}<b v-if="t.stats.count">{{ scoreText(t.stats.recommend) }}</b></RouterLink>
              <span v-if="c.teacherCount > shownTeachers(c).length">共 {{ c.teacherCount }} 位老师</span>
            </p>
          </div>
        </li>
      </ul>

      <div v-if="!error && items.length < total" class="cr-more">
        <el-button :loading="loadingMore" @click="loadMore">加载更多</el-button>
      </div>
      <p v-else-if="!error && loaded && !q.trim() && !showAll && unreviewed" class="cr-more cr-sub">
        还有 {{ unreviewed }} 门课没人评过
        <button data-cpu-button="text" type="button" @click="revealAll">也列出来</button>
      </p>
    </template>

    <MyCourses v-else :stats="mineStats" @changed="loadOverview" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Search } from "@element-plus/icons-vue";
import { courseApi, COURSE_SOURCE_LABEL, type Course, type CourseOverview, type CourseSort } from "@/api/course";
import { getForumRequestMessage, getForumRequestStatus } from "@/utils/forumSubmission";
import { scoreHue, scoreText, statSummary } from "./courseReviewText";
import { listSnapshot, saveListSnapshot } from "./listSnapshot";
import MyCourses from "./MyCourses.vue";

const PAGE_SIZE = 20;

const route = useRoute();
const router = useRouter();

const sortOptions: Array<{ value: CourseSort; label: string }> = [
  { value: "hot", label: "点评最多" },
  { value: "recommend", label: "推荐最高" },
  { value: "easy", label: "轻松好拿分" },
  { value: "recent", label: "最近有点评" },
];

function queryText(key: string) {
  const value = route.query[key];
  return typeof value === "string" ? value : "";
}

/** 旧链接用 scope=mine / scope=todo 表示我的课。 */
function routeTab(): "find" | "mine" {
  return queryText("tab") === "mine" || ["mine", "todo"].includes(queryText("scope")) ? "mine" : "find";
}

function routeSort(): CourseSort {
  return sortOptions.find((option) => option.value === queryText("sort"))?.value ?? "hot";
}

const tab = ref(routeTab());
const q = ref(queryText("q"));
const sort = ref<CourseSort>(routeSort());
const category = ref(queryText("category"));
/** 平时只列有点评的课；搜索时没点评的也要能找到。 */
const showAll = ref(queryText("all") === "1");
const items = ref<Course[]>([]);
const total = ref(0);
const unreviewed = ref(0);
const page = ref(1);
const loading = ref(false);
const loaded = ref(false);
const loadingMore = ref(false);
const error = ref("");
const overview = ref<CourseOverview | null>(null);
let loadSeq = 0;
let queryTimer: ReturnType<typeof setTimeout> | null = null;
let disposed = false;

const mineStats = computed(() => overview.value?.mine ?? null);

// 从课程页返回时先把离开前的列表原样放回来，滚动位置才接得上。
const snapshot = listSnapshot(filterKey());
if (snapshot) {
  items.value = snapshot.items;
  total.value = snapshot.total;
  unreviewed.value = snapshot.unreviewed;
  page.value = snapshot.page;
  overview.value = snapshot.overview;
  loaded.value = true;
}

onMounted(() => {
  void loadOverview();
  if (tab.value === "find" && !snapshot) void reload();
});

onBeforeUnmount(() => {
  disposed = true;
  loadSeq += 1;
  if (queryTimer) clearTimeout(queryTimer);
});

// 侧栏或浏览器前进后退改了地址，页面跟着变。
watch(() => route.query, () => {
  if (route.name !== "coursereview" || JSON.stringify(route.query) === JSON.stringify(currentQuery())) return;
  tab.value = routeTab();
  q.value = queryText("q");
  sort.value = routeSort();
  category.value = queryText("category");
  showAll.value = queryText("all") === "1";
  if (tab.value === "find") void reload();
});

function currentQuery() {
  const query: Record<string, string> = {};
  if (tab.value === "mine") return { tab: "mine" };
  if (q.value.trim()) query.q = q.value.trim();
  if (sort.value !== "hot") query.sort = sort.value;
  if (category.value) query.category = category.value;
  if (showAll.value) query.all = "1";
  return query;
}

function filterKey() {
  return JSON.stringify([q.value.trim(), sort.value, category.value, showAll.value]);
}

function syncRouteQuery() {
  if (disposed || route.name !== "coursereview") return;
  void router.replace({ name: "coursereview", query: currentQuery() });
}

function setTab(value: "find" | "mine") {
  if (tab.value === value) return;
  tab.value = value;
  syncRouteQuery();
  if (value === "find" && !loaded.value) void reload();
}

function setCategory(value: string) {
  category.value = value;
  void reload();
}

function revealAll() {
  showAll.value = true;
  void reload();
}

function onQueryInput() {
  if (queryTimer) clearTimeout(queryTimer);
  queryTimer = setTimeout(() => { void reload(); }, 250);
}

/** 搜到老师时，点课程名直接看这位老师的点评。 */
function courseLink(c: Course) {
  const matched = c.teachers.filter((t) => t.matched);
  return matched.length === 1
    ? { path: `/coursereview/${c.id}`, query: { teacher: String(matched[0].courseTeacherId) } }
    : { path: `/coursereview/${c.id}` };
}

function shownTeachers(c: Course) {
  return c.stats.count ? c.teachers.filter((t) => t.stats.count || t.matched) : c.teachers;
}

function metaLine(c: Course) {
  return [statSummary(c.stats), c.credits ? `${c.credits} 学分` : "", c.category ?? ""].filter(Boolean).join(" · ");
}

async function loadOverview() {
  try {
    const next = await courseApi.overview({ suppressErrorMessage: true, cacheTtlMs: 0 });
    if (!disposed) overview.value = next;
  } catch { /* 概况拿不到不影响列表 */ }
}

function fetchPage(target: number) {
  return courseApi.list({
    q: q.value.trim(),
    sort: sort.value,
    category: category.value || undefined,
    reviewed: !q.value.trim() && !showAll.value,
    page: target,
    size: PAGE_SIZE,
  }, { suppressErrorMessage: true });
}

function remember() {
  saveListSnapshot(filterKey(), { items: items.value, total: total.value, unreviewed: unreviewed.value, page: page.value, overview: overview.value });
}

async function reload() {
  if (queryTimer) clearTimeout(queryTimer);
  syncRouteQuery();
  const seq = ++loadSeq;
  loading.value = true;
  error.value = "";
  try {
    const result = await fetchPage(1);
    if (seq !== loadSeq) return;
    items.value = [...result.items];
    total.value = result.total;
    unreviewed.value = result.unreviewed ?? 0;
    page.value = 1;
    loaded.value = true;
    remember();
  } catch (e) {
    if (seq !== loadSeq) return;
    items.value = [];
    total.value = 0;
    const status = getForumRequestStatus(e);
    error.value = (status && status < 500 && getForumRequestMessage(e)) || "课程列表加载失败，请稍后再试";
  } finally {
    if (seq === loadSeq) loading.value = false;
  }
}

async function loadMore() {
  if (loadingMore.value) return;
  const seq = loadSeq;
  loadingMore.value = true;
  try {
    const result = await fetchPage(page.value + 1);
    if (seq !== loadSeq) return;
    const seen = new Set(items.value.map((c) => c.id));
    items.value = [...items.value, ...result.items.filter((c) => !seen.has(c.id))];
    total.value = result.total;
    page.value += 1;
    remember();
  } catch { /* 按钮还在，可以再点 */ } finally {
    loadingMore.value = false;
  }
}
</script>

<style scoped>
.cr { display: flex; flex-direction: column; gap: 12px; max-width: 860px; width: 100%; margin: 0 auto; }
.cr-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.cr-head h2 { margin: 0; font-size: var(--cpu-fs-xl); font-weight: 600; color: var(--cpu-text); }
.cr-tabs { display: flex; gap: 2px; padding: 3px; border-radius: var(--cpu-radius-m); background: var(--cpu-surface-soft); }
.cr-tabs button {
  min-height: 32px;
  padding: 0 16px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-m);
  cursor: pointer;
}
.cr-tabs button.active { background: var(--cpu-card); color: var(--cpu-text); font-weight: 600; }
.cr-tabs em { margin-left: 5px; font-style: normal; font-size: var(--cpu-fs-xs); font-weight: 400; color: var(--cpu-primary); }

.cr-filters { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.cr-chips { display: flex; gap: 6px; min-width: 0; overflow-x: auto; scrollbar-width: none; }
.cr-chips::-webkit-scrollbar { display: none; }
.cr-chips button {
  flex: none;
  min-height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--cpu-radius-pill);
  background: transparent;
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-s);
  cursor: pointer;
}
.cr-chips button:hover { color: var(--cpu-text); }
.cr-chips button.active { background: var(--cpu-primary-soft); color: var(--cpu-primary); font-weight: 600; }
.cr-sort { width: 128px; flex: none; }

.cr-list { list-style: none; margin: 0; padding: 0; background: var(--cpu-card); border-radius: var(--cpu-radius-l); overflow: hidden; }
.cr-list--stale { opacity: 0.6; }
.cr-row { position: relative; display: flex; gap: 14px; padding: 12px 16px; }
.cr-row + .cr-row { border-top: 1px solid var(--cpu-border-soft); }
.cr-row:hover { background: var(--cpu-surface-soft); }
.cr-badge {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 48px;
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-hue-bg, var(--cpu-surface-soft));
  color: var(--cpu-hue-ink, var(--cpu-text-muted));
}
.cr-badge b { font-size: var(--cpu-fs-l); font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums; }
.cr-badge i { font-style: normal; font-size: var(--cpu-fs-xs); line-height: 1.2; }
.cr-main { flex: 1; min-width: 0; }
.cr-name { font-size: var(--cpu-fs-m); font-weight: 600; color: var(--cpu-text); text-decoration: none; }
/* 整行都能点开课程；老师的链接浮在上面。 */
.cr-name::after { content: ""; position: absolute; inset: 0; }
.cr-name:focus-visible { outline: none; }
.cr-row:has(.cr-name:focus-visible) { outline: 2px solid var(--cpu-primary); outline-offset: -2px; }
.cr-tag { margin-left: 6px; font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); }
.cr-meta { margin: 2px 0 0; font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); }
.cr-teachers { display: flex; flex-wrap: wrap; gap: 2px 12px; margin: 4px 0 0; font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); }
.cr-teachers a { position: relative; z-index: 1; color: var(--cpu-text-secondary); text-decoration: none; }
.cr-teachers a:hover { color: var(--cpu-primary); }
.cr-teachers a.matched { color: var(--cpu-primary); font-weight: 600; }
.cr-teachers b { margin-left: 4px; font-weight: 600; font-variant-numeric: tabular-nums; }

.cr-state { padding: 36px 16px; background: var(--cpu-card); border-radius: var(--cpu-radius-l); text-align: center; font-size: var(--cpu-fs-m); color: var(--cpu-text-secondary); }
.cr-state p { margin: 0 0 10px; }
.cr-sub { font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); }
.cr-more { display: flex; align-items: center; justify-content: center; gap: 6px; margin: 4px 0; }

@media (max-width: 700px) {
  .cr-row { padding: 12px; gap: 12px; }
  .cr-teachers { flex-wrap: nowrap; align-items: center; margin-top: 0; white-space: nowrap; overflow: hidden; }
  .cr-teachers a { padding: 6px 0; }
  /* 一行放得下两位；搜到的老师都留着，放不下再折行。 */
  .cr-teachers a:nth-of-type(n+3):not(.matched) { display: none; }
  .cr-teachers:has(.matched) { flex-wrap: wrap; }
  .cr-chips { -webkit-mask-image: linear-gradient(90deg, #000 calc(100% - 20px), transparent); mask-image: linear-gradient(90deg, #000 calc(100% - 20px), transparent); padding-right: 16px; }
  .cr-sort { width: 122px; }
}
@media (max-width: 768px), (pointer: coarse) {
  .cr-tabs button, .cr-chips button { min-height: 38px; }
}
</style>
