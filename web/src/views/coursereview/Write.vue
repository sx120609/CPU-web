<template>
  <div class="crw">
    <RouterLink class="crw-back" :to="courseId ? `/coursereview/${courseId}` : '/coursereview'"><el-icon><ArrowLeft /></el-icon> {{ courseId ? "看这门课" : "课程点评" }}</RouterLink>

    <section class="crw-card">
      <p v-if="error" class="crw-hint">
        {{ error }}
        <button data-cpu-button="text" type="button" @click="init">重试</button>
      </p>
      <template v-else-if="courseId">
        <div class="crw-head">
          <h2>{{ courseName || (topicId ? "修改点评" : "写点评") }}</h2>
          <button v-if="!topicId" data-cpu-button="text" type="button" @click="router.replace('/coursereview/write')">换一门</button>
        </div>
        <CourseReviewForm :key="`${courseId}:${topicId}`" :course-id="courseId" :topic-id="topicId || undefined" @done="onDone" />
      </template>
      <template v-else-if="picking">
        <h2>给哪门课写点评？</h2>
        <el-input v-model="query" size="large" clearable placeholder="搜课程名、老师或课程代码" aria-label="搜课程名、老师或课程代码" @input="onQuery">
          <template #prefix><el-icon><Search /></el-icon></template>
        </el-input>
        <p v-if="!query.trim() && items.length" class="crw-hint">我修过、还没评价的课</p>
        <p v-if="searching && !items.length" class="crw-hint">正在查找…</p>
        <p v-else-if="searchFailed" class="crw-hint">查找失败，请再试一次。</p>
        <p v-else-if="!items.length" class="crw-hint">{{ query.trim() ? "没找到这门课，少打几个字再试。" : "输入课程名开始查找。" }}</p>
        <ul v-else>
          <li v-for="c in items" :key="c.id">
            <button type="button" @click="pick(c)">
              <b>{{ c.name }}</b>
              <span>{{ c.mine?.review && !c.perTeacher ? "已评价，点开修改" : (c.mine?.teacherNames ?? []).join("、") }}</span>
            </button>
          </li>
        </ul>
      </template>
      <p v-else class="crw-hint">正在加载…</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { ArrowLeft, Search } from "@element-plus/icons-vue";
import { courseApi, type Course } from "@/api/course";
import { topicApi } from "@/api/topic";
import { getForumRequestMessage } from "@/utils/forumSubmission";
import CourseReviewForm from "./CourseReviewForm.vue";
import { dropListSnapshot } from "./listSnapshot";

/** 从发帖页、帖子“编辑”和旧链接进来的独立页：?course= 写新的，?topic= 改原来那篇，都没有就先选课。 */
const route = useRoute();
const router = useRouter();

const courseId = ref(0);
const topicId = ref(0);
const courseName = ref("");
const picking = ref(false);
const error = ref("");
const query = ref("");
const items = ref<Course[]>([]);
const searching = ref(false);
const searchFailed = ref(false);
let initSeq = 0;
let searchSeq = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

function queryId(key: string) {
  const id = Number(route.query[key]);
  return Number.isSafeInteger(id) && id > 0 ? id : 0;
}

onMounted(init);
onBeforeUnmount(() => {
  initSeq += 1;
  searchSeq += 1;
  if (timer) clearTimeout(timer);
});
watch(() => [route.query.course, route.query.topic], () => {
  if (route.name === "course-review-write") void init();
});

async function init() {
  const seq = ++initSeq;
  error.value = "";
  courseId.value = 0;
  topicId.value = 0;
  courseName.value = "";
  picking.value = false;
  const topic = queryId("topic");
  try {
    let course = queryId("course");
    if (topic) {
      const current = await topicApi.detail(topic, { suppressErrorMessage: true, cacheTtlMs: 0 });
      if (seq !== initSeq) return;
      course = Number(current.metadata?.courseId) || 0;
      if (current.board?.type !== "coursereview" || !course) {
        await router.replace({ name: "edit-post", params: { id: String(topic) } });
        return;
      }
    }
    if (!course) {
      picking.value = true;
      void search();
      return;
    }
    const detail = await courseApi.detail(course, { suppressErrorMessage: true, cacheTtlMs: 0 });
    if (seq !== initSeq) return;
    courseName.value = detail.course.name;
    // 已经评过的课直接打开原来那篇；体育这类每位老师各写一篇的，打开就是写新的。
    topicId.value = topic || (detail.course.perTeacher ? 0 : detail.myReview?.topicId) || 0;
    courseId.value = course;
  } catch (e) {
    if (seq === initSeq) error.value = getForumRequestMessage(e) || "加载失败，请稍后再试";
  }
}

function onQuery() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { void search(); }, 250);
}

async function search() {
  const seq = ++searchSeq;
  searching.value = true;
  searchFailed.value = false;
  const q = query.value.trim();
  try {
    const result = await courseApi.list(q ? { q, size: 20 } : { scope: "todo", size: 100 }, { suppressErrorMessage: true });
    if (seq === searchSeq) items.value = [...result.items];
  } catch {
    if (seq !== searchSeq) return;
    items.value = [];
    searchFailed.value = true;
  } finally {
    if (seq === searchSeq) searching.value = false;
  }
}

function pick(course: Course) {
  void router.replace({ path: "/coursereview/write", query: { course: String(course.id) } });
}

function onDone() {
  dropListSnapshot();
  void router.replace(`/coursereview/${courseId.value}`);
}
</script>

<style scoped>
.crw { display: flex; flex-direction: column; gap: 12px; max-width: 640px; width: 100%; margin: 0 auto; }
.crw-back { display: inline-flex; align-items: center; gap: 4px; width: fit-content; min-height: 28px; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); text-decoration: none; }
.crw-back:hover { color: var(--cpu-primary); }
.crw-card { display: flex; flex-direction: column; gap: 12px; padding: 16px 20px; background: var(--cpu-card); border-radius: var(--cpu-radius-l); }
.crw-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.crw h2 { margin: 0; font-size: var(--cpu-fs-l); font-weight: 600; color: var(--cpu-text); }
.crw-hint { margin: 0; font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); }
.crw ul { list-style: none; margin: 0 -8px; padding: 0; }
.crw li button { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; width: 100%; min-height: 44px; padding: 10px 8px; border: 0; border-radius: var(--cpu-radius-m); background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.crw li button:hover { background: var(--cpu-surface-soft); }
.crw li b { font-size: var(--cpu-fs-m); font-weight: 600; color: var(--cpu-text); }
.crw li span { font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); text-align: right; }
@media (max-width: 700px) { .crw-card { padding: 14px; } }
</style>
