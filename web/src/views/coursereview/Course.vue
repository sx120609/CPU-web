<template>
  <div class="crd">
    <RouterLink class="crd-back" to="/coursereview" @click.capture="goBack"><el-icon><ArrowLeft /></el-icon> 课程点评</RouterLink>

    <div v-if="error && !detail" class="crd-card crd-state">
      <p>{{ error }}</p>
      <el-button @click="reload">重试</el-button>
    </div>
    <div v-else-if="!detail || !course" class="crd-card crd-state">正在加载课程…</div>

    <template v-else>
      <section class="crd-card">
        <div class="crd-head">
          <div class="crd-head-main">
            <h1>{{ course.name }}</h1>
            <p>{{ metaLine }}</p>
            <p v-if="mineLine">{{ mineLine }}</p>
          </div>
          <el-button v-if="!writing" :type="detail.myReview ? undefined : 'primary'" @click="openForm(course.perTeacher ? 0 : detail.myReview?.topicId)">
            {{ writeLabel }}
          </el-button>
        </div>
        <p v-if="course.perTeacher && detail.myReviews.length && !writing" class="crd-own">
          我评过
          <button v-for="r in detail.myReviews" :key="r.topicId" data-cpu-button="text" type="button" @click="openForm(r.topicId)">{{ r.teacherName ?? "没写老师" }} · {{ r.pending ? "审核中" : "修改" }}</button>
        </p>
        <CourseReviewForm
          v-if="writing"
          class="crd-form"
          :course-id="course.id"
          :topic-id="editingTopic || undefined"
          cancelable
          @cancel="writing = false"
          @done="onReviewed"
        />
        <div v-if="course.stats.count" class="crd-stats">
          <div v-for="field in RATING_FIELDS" :key="field.key">
            <span>{{ field.label }}</span>
            <b :data-hue="field.key === 'recommend' ? scoreHue(course.stats.recommend) : undefined">{{ ratingWord(field.key, statValue(course.stats, field.key)) }}</b>
            <i>{{ scoreText(statValue(course.stats, field.key)) }}</i>
          </div>
        </div>
      </section>

      <section v-if="teachers.length" class="crd-card">
        <div class="crd-section-head">
          <h2>老师</h2>
          <el-input v-if="teachers.length > 8" v-model="teacherQuery" class="crd-teacher-search" size="small" clearable placeholder="找老师" aria-label="找老师" />
        </div>
        <ul v-if="ratedTeachers.length" class="crd-teachers">
          <li v-for="t in shownRated" :key="t.courseTeacherId">
            <button type="button" :class="{ active: teacherFilter === t.courseTeacherId }" :aria-pressed="teacherFilter === t.courseTeacherId" @click="pickTeacher(t.courseTeacherId)">
              <b class="crd-score" :data-hue="scoreHue(t.stats.recommend)">{{ scoreText(t.stats.recommend) }}</b>
              <span class="crd-teacher-name">{{ t.name }}<em v-if="isMyTeacher(t.name)">我的老师</em></span>
              <span class="crd-teacher-words">{{ statSummary(t.stats) }}</span>
              <span class="crd-teacher-count">{{ t.stats.count }} 篇</span>
            </button>
          </li>
        </ul>
        <button v-if="ratedTeachers.length > shownRated.length" data-cpu-button="text" type="button" class="crd-toggle" @click="allRated = true">
          全部 {{ ratedTeachers.length }} 位有点评的老师
        </button>
        <p v-if="unratedTeachers.length" class="crd-unrated">
          {{ ratedTeachers.length ? `另有 ${unratedTeachers.length} 位还没有点评` : "都还没有点评" }}：{{ shownUnrated.map((t) => t.name).join("、") }}<template v-if="unratedTeachers.length > shownUnrated.length">……
          <button data-cpu-button="text" type="button" @click="allUnrated = true">展开</button></template>
        </p>
        <p v-if="teacherQuery.trim() && !ratedTeachers.length && !unratedTeachers.length" class="crd-unrated">没有叫“{{ teacherQuery.trim() }}”的老师。</p>
      </section>

      <section ref="reviewsEl" class="crd-card crd-reviews">
        <div class="crd-section-head">
          <h2>
            {{ filteredTeacher ? `${filteredTeacher.name}的点评` : "点评" }} <span>{{ reviewTotal }}</span>
            <button v-if="filteredTeacher" data-cpu-button="text" type="button" @click="pickTeacher(teacherFilter)">看全部</button>
          </h2>
          <div v-if="reviewTotal > 1" class="crd-sort" role="group" aria-label="点评排序">
            <button type="button" :class="{ active: reviewSort === 'hot' }" :aria-pressed="reviewSort === 'hot'" @click="setReviewSort('hot')">最有用</button>
            <button type="button" :class="{ active: reviewSort === 'new' }" :aria-pressed="reviewSort === 'new'" @click="setReviewSort('new')">最新</button>
          </div>
        </div>
        <p v-if="reviewsError" class="crd-empty">
          点评加载失败。<button data-cpu-button="text" type="button" @click="loadReviews(1)">重试</button>
        </p>
        <p v-else-if="reviewsLoading && !reviews.length" class="crd-empty">正在加载点评…</p>
        <p v-else-if="!reviews.length" class="crd-empty">{{ filteredTeacher ? "这位老师还没有点评。" : "还没有人评过这门课。上过的话，点上面的“写点评”，打四个分就能发。" }}</p>
        <article v-for="item in reviews" :key="item.topic.id" class="crd-review">
          <header>
            <b class="crd-score" :data-hue="scoreHue(item.rating.recommend)">{{ ratingWord("recommend", item.rating.recommend) }}</b>
            <strong>{{ item.rating.teacherName ?? "没写老师" }}</strong>
            <span>{{ reviewWords(item) }}</span>
            <em v-if="item.topic.hidden">审核中，仅自己可见</em>
          </header>
          <h3 v-if="ownTitle(item)">{{ ownTitle(item) }}</h3>
          <div v-if="item.topic.content" class="crd-body" :class="{ collapsed: isLong(item) && !expanded.has(item.topic.id) }">
            <MarkdownView :content="item.topic.content" />
          </div>
          <button v-if="isLong(item)" data-cpu-button="text" type="button" @click="toggleExpanded(item.topic.id)">
            {{ expanded.has(item.topic.id) ? "收起" : "展开全文" }}
          </button>
          <footer>
            <span class="crd-by">{{ byLine(item) }}</span>
            <button type="button" :class="{ active: item.liked }" :aria-pressed="item.liked" :disabled="item.topic.hidden" @click="toggleLike(item)">有用 {{ item.topic.likeCount || "" }}</button>
            <RouterLink :to="`/forum/topic/${item.topic.id}`">{{ item.topic.replyCount ? `${item.topic.replyCount} 条回复` : "回复" }}</RouterLink>
          </footer>
        </article>
        <div v-if="reviews.length < reviewTotal && !reviewsError" class="crd-more">
          <el-button :loading="reviewsLoading" @click="loadReviews(reviewPage + 1)">更多点评</el-button>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { ArrowLeft } from "@element-plus/icons-vue";
import { courseApi, COURSE_SOURCE_LABEL, type CourseDetail, type CourseReviewItem } from "@/api/course";
import { likeApi } from "@/api/topic";
import MarkdownView from "@/components/forum/MarkdownView.vue";
import { fmtRelative } from "@/utils/format";
import { getForumRequestMessage, getForumRequestStatus } from "@/utils/forumSubmission";
import CourseReviewForm from "./CourseReviewForm.vue";
import { isAutoTitle, RATING_FIELDS, ratingPhrase, ratingWord, scoreHue, scoreText, semesterLabel, statSummary, statValue } from "./courseReviewText";
import { dropListSnapshot } from "./listSnapshot";

const REVIEW_PAGE_SIZE = 20;
const RATED_SHOWN = 8;
const UNRATED_SHOWN = 12;

const route = useRoute();
const router = useRouter();
const detail = ref<CourseDetail | null>(null);
const error = ref("");
const writing = ref(false);
/** 正在改的那篇；0 是写新的 */
const editingTopic = ref(0);
const teacherQuery = ref("");
const allRated = ref(false);
const allUnrated = ref(false);
const reviews = ref<CourseReviewItem[]>([]);
const reviewTotal = ref(0);
const reviewPage = ref(1);
const reviewsLoading = ref(false);
const reviewsError = ref(false);
const reviewSort = ref<"new" | "hot">("hot");
const expanded = ref(new Set<number>());
const reviewsEl = ref<HTMLElement | null>(null);
const liking = new Set<number>();
let loadSeq = 0;
let reviewSeq = 0;

const course = computed(() => detail.value?.course ?? null);
const teachers = computed(() => detail.value?.teachers ?? []);
const courseId = computed(() => Number(route.params.id));
const teacherFilter = computed(() => {
  const id = Number(route.query.teacher);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
});
const filteredTeacher = computed(() => teachers.value.find((t) => t.courseTeacherId === teacherFilter.value) ?? null);

const matchingTeachers = computed(() => {
  const q = teacherQuery.value.trim();
  return q ? teachers.value.filter((t) => t.name.includes(q)) : teachers.value;
});
/** 我的老师排最前，其余按服务端给的顺序（点评多的在前）。 */
const ratedTeachers = computed(() => {
  const list = matchingTeachers.value.filter((t) => t.stats.count);
  return [...list.filter((t) => isMyTeacher(t.name)), ...list.filter((t) => !isMyTeacher(t.name))];
});
const shownRated = computed(() => {
  if (allRated.value || ratedTeachers.value.length <= RATED_SHOWN + 1) return ratedTeachers.value;
  const head = ratedTeachers.value.slice(0, RATED_SHOWN);
  const picked = ratedTeachers.value.find((t) => t.courseTeacherId === teacherFilter.value);
  return picked && !head.includes(picked) ? [...head, picked] : head;
});
const unratedTeachers = computed(() => matchingTeachers.value.filter((t) => !t.stats.count));
const shownUnrated = computed(() => (allUnrated.value ? unratedTeachers.value : unratedTeachers.value.slice(0, UNRATED_SHOWN)));

const metaLine = computed(() => {
  const c = course.value;
  if (!c) return "";
  return [
    c.stats.count ? `${c.stats.count} 篇点评` : "",
    c.credits ? `${c.credits} 学分` : "",
    c.category ?? "",
    c.college ?? "",
    c.perTeacher ? "" : c.codeCount > 1 ? `${c.codeCount} 个课程代码合并` : c.code,
  ].filter(Boolean).join(" · ");
});

const writeLabel = computed(() => {
  const own = detail.value?.myReview;
  if (!own) return "写点评";
  if (course.value?.perTeacher) return "再评一位老师";
  return own.pending ? "我的点评审核中" : "改我的点评";
});

const mineLine = computed(() => {
  const mine = detail.value?.mine;
  if (!mine) return "";
  const termCount = new Set(mine.terms.map((term) => term.semester).filter(Boolean)).size;
  if (course.value?.perTeacher && termCount > 1) return [`我上过 ${termCount} 个学期`, mine.teacherNames.join("、")].filter(Boolean).join(" · ");
  return [
    `我${COURSE_SOURCE_LABEL[mine.source] === "培养方案" ? "的培养方案里有" : COURSE_SOURCE_LABEL[mine.source]}`,
    mine.semester ? semesterLabel(mine.semester) : "",
    mine.teacherNames.join("、"),
    mine.score ? `成绩 ${mine.score}` : "",
  ].filter(Boolean).join(" · ");
});

onMounted(reload);
watch(() => route.params.id, (id, previous) => {
  if (route.name !== "course" || id === previous) return;
  detail.value = null;
  writing.value = false;
  teacherQuery.value = "";
  allRated.value = false;
  allUnrated.value = false;
  void reload();
});
watch(teacherFilter, () => { if (route.name === "course") void loadReviews(1); });

function openForm(topicId = 0) {
  editingTopic.value = topicId;
  writing.value = true;
}

function isMyTeacher(name: string) {
  return Boolean(detail.value?.mine?.teacherNames.includes(name));
}

/** 从列表点进来的就退回去，搜索词和滚动位置都还在；直接打开链接的才跳到列表。 */
function goBack(event: MouseEvent) {
  const back = (window.history.state as { back?: unknown } | null)?.back;
  if (event.ctrlKey || event.metaKey || event.shiftKey || typeof back !== "string" || !/^\/coursereview(?:\?|$)/u.test(back)) return;
  event.preventDefault();
  router.back();
}

async function reload() {
  const id = courseId.value;
  if (!Number.isSafeInteger(id) || id <= 0) {
    detail.value = null;
    error.value = "课程不存在或已被删除";
    return;
  }
  const seq = ++loadSeq;
  error.value = "";
  void loadReviews(1);
  try {
    const next = await courseApi.detail(id, { suppressErrorMessage: true, cacheTtlMs: 0 });
    if (seq === loadSeq) detail.value = next;
  } catch (e) {
    if (seq !== loadSeq) return;
    const status = getForumRequestStatus(e);
    error.value = status === 404 ? "课程不存在或已被删除" : (status && status < 500 && getForumRequestMessage(e)) || "课程加载失败，请稍后再试";
  }
}

async function loadReviews(target: number) {
  const seq = ++reviewSeq;
  reviewsLoading.value = true;
  reviewsError.value = false;
  try {
    const result = await courseApi.reviews(courseId.value, {
      teacher: teacherFilter.value || undefined,
      sort: reviewSort.value,
      page: target,
      size: REVIEW_PAGE_SIZE,
    }, { suppressErrorMessage: true, cacheTtlMs: 0 });
    if (seq !== reviewSeq) return;
    const seen = new Set(target === 1 ? [] : reviews.value.map((item) => item.topic.id));
    reviews.value = [...(target === 1 ? [] : reviews.value), ...result.list.filter((item) => !seen.has(item.topic.id))];
    reviewTotal.value = result.total;
    reviewPage.value = target;
  } catch {
    if (seq !== reviewSeq) return;
    if (target === 1) {
      reviews.value = [];
      reviewTotal.value = 0;
      reviewsError.value = true;
    } else {
      ElMessage.error("加载失败，请稍后再试");
    }
  } finally {
    if (seq === reviewSeq) reviewsLoading.value = false;
  }
}

async function pickTeacher(id: number) {
  const next = teacherFilter.value === id ? 0 : id;
  const { teacher: _teacher, ...query } = route.query;
  await router.replace({ params: route.params, query: next ? { ...query, teacher: String(next) } : query });
  if (!next) return;
  await nextTick();
  reviewsEl.value?.scrollIntoView({ block: "start" });
}

function setReviewSort(value: "new" | "hot") {
  if (reviewSort.value === value) return;
  reviewSort.value = value;
  void loadReviews(1);
}

function reviewWords(item: CourseReviewItem) {
  return (["givingScore", "difficulty", "reward"] as const).map((key) => ratingPhrase(key, item.rating[key])).join(" · ");
}

function byLine(item: CourseReviewItem) {
  return [
    item.topic.author?.nickname ?? item.topic.anonymousAlias ?? "同学",
    item.rating.semester ? semesterLabel(item.rating.semester) : "",
    fmtRelative(item.topic.createdAt),
  ].filter(Boolean).join(" · ");
}

/** 自动生成的“课程 · 老师”标题和上面重复，不显示；自己起过的标题才显示。 */
function ownTitle(item: CourseReviewItem) {
  const name = course.value?.name ?? "";
  return isAutoTitle(item.topic.title, name) ? "" : item.topic.title;
}

function isLong(item: CourseReviewItem) {
  const text = String(item.topic.content || "");
  return text.length > 240 || text.split("\n").length > 6 || /!\[|<img/u.test(text);
}

function toggleExpanded(id: number) {
  const next = new Set(expanded.value);
  if (!next.delete(id)) next.add(id);
  expanded.value = next;
}

async function toggleLike(item: CourseReviewItem) {
  const id = item.topic.id;
  if (liking.has(id)) return;
  liking.add(id);
  try {
    const result = await likeApi.toggleTopic(id);
    reviews.value = reviews.value.map((r) => (r.topic.id === id ? { ...r, liked: result.liked, topic: { ...r.topic, likeCount: result.likeCount } } : r));
  } catch { /* 请求层已经提示 */ } finally {
    liking.delete(id);
  }
}

function onReviewed() {
  writing.value = false;
  dropListSnapshot();
  void reload();
}
</script>

<style scoped>
.crd { display: flex; flex-direction: column; gap: 12px; max-width: 860px; width: 100%; margin: 0 auto; }
.crd-back { display: inline-flex; align-items: center; gap: 4px; width: fit-content; min-height: 28px; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); text-decoration: none; }
.crd-back:hover { color: var(--cpu-primary); }
.crd-card { background: var(--cpu-card); border-radius: var(--cpu-radius-l); padding: 16px 20px; }
.crd-reviews { scroll-margin-top: 76px; }
.crd-state { min-height: 160px; display: grid; place-content: center; justify-items: center; gap: 12px; text-align: center; color: var(--cpu-text-muted); font-size: var(--cpu-fs-s); }
.crd-state p { margin: 0; }

.crd-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.crd-head-main { min-width: 0; }
.crd-head .el-button { flex: none; }
.crd h1 { margin: 0; font-size: var(--cpu-fs-xl); font-weight: 600; line-height: 1.35; color: var(--cpu-text); }
.crd-head p { margin: 4px 0 0; font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); }
.crd .crd-own { display: flex; flex-wrap: wrap; align-items: center; gap: 0 6px; margin: 4px 0 0; font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); }
.crd-own button { padding-inline: 4px; color: var(--cpu-primary); }
.crd-form { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--cpu-border-soft); }
.crd-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--cpu-border-soft); }
.crd-stats div { display: flex; flex-direction: column; gap: 2px; }
.crd-stats span, .crd-stats i { font-style: normal; font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); font-variant-numeric: tabular-nums; }
.crd-stats b { font-size: var(--cpu-fs-l); font-weight: 600; color: var(--cpu-hue-ink, var(--cpu-text)); }

.crd-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 30px; margin-bottom: 6px; }
.crd-section-head h2 { margin: 0; font-size: var(--cpu-fs-m); font-weight: 600; color: var(--cpu-text); }
.crd-section-head h2 span { margin-left: 2px; font-weight: 400; color: var(--cpu-text-muted); }
.crd-teacher-search { width: 140px; }

.crd-score {
  flex: none;
  min-width: 36px;
  padding: 2px 7px;
  border-radius: var(--cpu-radius-s);
  background: var(--cpu-hue-bg, var(--cpu-surface-soft));
  color: var(--cpu-hue-ink, var(--cpu-text-muted));
  font-size: var(--cpu-fs-s);
  font-weight: 600;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.crd-teachers { list-style: none; margin: 0 -8px; padding: 0; }
.crd-teachers button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 40px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--cpu-radius-m);
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.crd-teachers button:hover { background: var(--cpu-surface-soft); }
.crd-teachers button.active { background: var(--cpu-primary-soft); }
.crd-teachers button:focus-visible { outline: 2px solid var(--cpu-primary); outline-offset: -2px; }
.crd-teacher-name { flex: 1; min-width: 0; font-size: var(--cpu-fs-m); font-weight: 600; color: var(--cpu-text); }
.crd-teacher-name em { margin-left: 6px; font-style: normal; font-weight: 400; font-size: var(--cpu-fs-xs); color: var(--cpu-primary); }
.crd-teacher-words { font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); }
.crd-teacher-count { min-width: 40px; font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); text-align: right; font-variant-numeric: tabular-nums; }
.crd-toggle { margin-top: 4px; }
.crd-unrated { margin: 8px 0 0; font-size: var(--cpu-fs-s); line-height: 1.7; color: var(--cpu-text-muted); }

.crd-sort { display: flex; gap: 2px; padding: 2px; border-radius: var(--cpu-radius-m); background: var(--cpu-surface-soft); }
.crd-sort button { min-height: 26px; padding: 0 10px; border: 0; border-radius: 8px; background: transparent; color: var(--cpu-text-secondary); font: inherit; font-size: var(--cpu-fs-s); cursor: pointer; }
.crd-sort button.active { background: var(--cpu-card); color: var(--cpu-text); font-weight: 600; }
.crd-empty { margin: 0; padding: 12px 0; font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); }

.crd-review { padding: 12px 0; border-top: 1px solid var(--cpu-border-soft); }
.crd-review header { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); }
.crd-review header strong { font-size: var(--cpu-fs-m); font-weight: 600; color: var(--cpu-text); }
.crd-review header em { font-style: normal; color: var(--cpu-hue-amber-ink); }
.crd-review h3 { margin: 8px 0 0; font-size: var(--cpu-fs-m); font-weight: 600; color: var(--cpu-text); }
.crd-body { margin-top: 6px; font-size: var(--cpu-fs-m); color: var(--cpu-text); }
.crd-body.collapsed { max-height: 140px; overflow: hidden; -webkit-mask-image: linear-gradient(#000 70%, transparent); mask-image: linear-gradient(#000 70%, transparent); }
.crd-review footer { display: flex; align-items: center; gap: 14px; margin-top: 4px; font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); }
.crd-by { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.crd-review footer button, .crd-review footer a { flex: none; min-height: 28px; display: inline-flex; align-items: center; padding: 0; border: 0; background: transparent; color: var(--cpu-text-secondary); font: inherit; text-decoration: none; cursor: pointer; }
.crd-review footer button:hover, .crd-review footer a:hover, .crd-review footer button.active { color: var(--cpu-primary); }
.crd-review footer button.active { font-weight: 600; }
.crd-review footer button:disabled { color: var(--cpu-text-muted); cursor: default; }
.crd-more { display: flex; justify-content: center; padding-top: 8px; }

@media (max-width: 700px) {
  .crd-card { padding: 14px; }
  .crd-teacher-words { font-size: var(--cpu-fs-xs); }
}
@media (max-width: 768px), (pointer: coarse) {
  .crd-back, .crd-sort button, .crd-review footer button, .crd-review footer a { min-height: 36px; }
  .crd-teachers button { min-height: 44px; }
}
</style>
