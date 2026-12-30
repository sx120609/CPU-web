<template>
  <div class="crf">
    <p v-if="loadError" class="crf-hint">
      {{ loadError }}
      <button data-cpu-button="text" type="button" @click="load">重试</button>
    </p>
    <p v-else-if="!detail" class="crf-hint">正在加载…</p>

    <form v-else @submit.prevent="submit">
      <div class="crf-line">
        <span class="crf-label">老师</span>
        <div class="crf-teacher">
          <button
            v-for="name in quickTeachers"
            :key="name"
            type="button"
            class="crf-chip"
            :class="{ active: !otherTeacher && form.teacherName === name }"
            :aria-pressed="!otherTeacher && form.teacherName === name"
            @click="pickTeacher(name)"
          >{{ name }}</button>
          <button
            v-if="quickTeachers.length && !otherTeacher"
            type="button"
            class="crf-chip"
            @click="useOtherTeacher"
          >其他老师</button>
          <el-autocomplete
            v-if="otherTeacher"
            v-model="form.teacherName"
            class="crf-teacher-select"
            :fetch-suggestions="suggestTeachers"
            clearable
            maxlength="40"
            placeholder="老师姓名"
            aria-label="老师姓名"
          />
        </div>
      </div>

      <div v-for="field in RATING_FIELDS" :key="field.key" class="crf-line">
        <span class="crf-label" :title="field.hint">{{ field.label }}</span>
        <div class="crf-levels" role="radiogroup" :aria-label="`${field.label}：${field.hint}`">
          <button
            v-for="(word, index) in field.levels"
            :key="word"
            type="button"
            role="radio"
            :aria-checked="form.ratings[field.key] === index + 1"
            :class="{ active: form.ratings[field.key] === index + 1 }"
            @click="form.ratings[field.key] = index + 1"
          >{{ word }}</button>
        </div>
      </div>

      <el-input v-if="customTitle" v-model="form.title" class="crf-title" maxlength="60" placeholder="标题" aria-label="标题" />
      <el-input
        v-model="form.content"
        type="textarea"
        :autosize="{ minRows: 3, maxRows: 14 }"
        maxlength="5000"
        aria-label="补充几句"
        placeholder="补充几句（选填）：点不点名、作业多不多、考试怎么考、给分怎么样"
      />

      <div class="crf-foot">
        <el-select v-model="form.semester" class="crf-semester" clearable placeholder="上课学期（选填）" aria-label="上课学期">
          <el-option v-for="s in semesterOptions" :key="s" :value="s" :label="semesterLabel(s)" />
        </el-select>
        <label v-if="anonymousAvailable && !topicId" class="crf-anon" title="会用掉一次匿名次数">
          <el-switch v-model="form.anonymous" size="small" />
          <span>匿名（用 1 次匿名次数）</span>
        </label>
        <div class="crf-actions">
          <span v-if="missing" class="crf-missing">{{ missing }}</span>
          <el-button v-if="cancelable" @click="emit('cancel')">收起</el-button>
          <el-button type="primary" native-type="submit" :loading="submitting" :disabled="Boolean(missing)">
            {{ topicId ? "保存" : "发布" }}
          </el-button>
        </div>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import { boardApi } from "@/api/board";
import { courseApi, type CourseDetail, type CourseReviewMetadata } from "@/api/course";
import { topicApi } from "@/api/topic";
import { useAuthStore } from "@/stores/auth";
import { createForumSubmissionId, getForumRequestMessage } from "@/utils/forumSubmission";
import { RATING_FIELDS, recentSemesters, isAutoTitle, reviewTitle, semesterLabel, type RatingKey } from "./courseReviewText";
import { clearReviewDraft, readReviewDraft, saveReviewDraft, type ReviewDraft } from "./reviewDrafts";

/** 写点评和改点评共用的表单，直接放在列表行、课程页和独立页里用。传 topicId 是修改原来那篇。 */
const props = defineProps<{ courseId: number; topicId?: number; cancelable?: boolean }>();
const emit = defineEmits<{
  done: [result: { topicId: number; pending: boolean; recommend: number; teacherName: string }];
  cancel: [];
}>();

const QUICK_TEACHERS = 6;

const auth = useAuthStore();
const detail = ref<CourseDetail | null>(null);
const loadError = ref("");
const otherTeacher = ref(false);
const submitting = ref(false);
const anonymousAvailable = ref(false);
const customTitle = ref(false);
/** 修改时保持原来挂在哪个课程代码上 */
const originalCourseId = ref(0);
let submissionId = "";
let disposed = false;
let finished = false;

const form = reactive<ReviewDraft>({
  teacherName: "",
  semester: "",
  title: "",
  content: "",
  anonymous: false,
  ratings: { recommend: 0, reward: 0, difficulty: 0, givingScore: 0 } as Record<RatingKey, number>,
});

const draftKey = computed(() => `${auth.user?.id ?? 0}:${props.topicId ? `topic-${props.topicId}` : `course-${props.courseId}`}`);

/** 体育这类课每位老师写一篇：写新的时，已经评过的老师不再列出来。 */
const takenTeachers = computed(() => new Set(
  detail.value?.course.perTeacher && !props.topicId ? detail.value.myReviews.map((r) => r.teacherName) : [],
));
const courseTeachers = computed(() => (detail.value?.teachers ?? []).map((t) => t.name).filter((name) => !takenTeachers.value.has(name)));

/** 教务课表里带我的老师直接列出来；没有时，老师不多就全列，多了改用可搜索的下拉。 */
const quickTeachers = computed(() => {
  const mine = (detail.value?.mine?.teacherNames ?? []).filter((name) => !takenTeachers.value.has(name));
  if (mine.length) return mine.slice(0, QUICK_TEACHERS);
  const all = courseTeachers.value;
  return all.length <= QUICK_TEACHERS ? all : [];
});

const semesterOptions = computed(() => {
  const list = recentSemesters();
  const extra = [form.semester, detail.value?.mine?.semester ?? ""].filter((s) => s && !list.includes(s));
  return [...new Set([...extra, ...list])];
});

const missing = computed(() => {
  if (form.teacherName.trim().length < 2) return "还没选老师";
  const left = RATING_FIELDS.filter((f) => !form.ratings[f.key]).map((f) => f.label);
  return left.length ? `还差：${left.join("、")}` : "";
});

onMounted(load);
onBeforeUnmount(() => {
  disposed = true;
  // 收起或离开后再打开，写到一半的内容还在。
  if (detail.value && !finished) saveReviewDraft(draftKey.value, form, otherTeacher.value);
});

async function load() {
  loadError.value = "";
  boardApi.detail("coursereview", { suppressErrorMessage: true })
    .then((board) => { anonymousAvailable.value = Boolean(board.anonymousEnabled); })
    .catch(() => { anonymousAvailable.value = false; });
  try {
    const [next, topic] = await Promise.all([
      courseApi.detail(props.courseId, { suppressErrorMessage: true, cacheTtlMs: 0 }),
      props.topicId ? topicApi.detail(props.topicId, { suppressErrorMessage: true, cacheTtlMs: 0 }) : null,
    ]);
    if (disposed) return;
    if (topic) {
      const meta = (topic.metadata ?? {}) as Partial<CourseReviewMetadata>;
      const ratings = (meta.ratings ?? {}) as Partial<Record<RatingKey | "score", number>>;
      originalCourseId.value = Number(meta.courseId) || 0;
      form.teacherName = teacherOf(next, meta);
      form.semester = meta.semester ?? "";
      form.content = topic.editableContent ?? topic.content;
      form.title = topic.title;
      // 自动生成的标题跟着课程和老师变；自己起过的标题留着给人改。
      customTitle.value = !isAutoTitle(topic.title, next.course.name);
      for (const field of RATING_FIELDS) {
        form.ratings[field.key] = Number(ratings[field.key] ?? (field.key === "givingScore" ? ratings.score : 0)) || 0;
      }
    } else {
      form.semester = next.mine?.semester ?? "";
    }
    const draft = readReviewDraft(draftKey.value);
    if (draft) Object.assign(form, draft.form, { ratings: { ...draft.form.ratings } });
    detail.value = next;
    if (!form.teacherName && quickTeachers.value.length === 1) {
      form.teacherName = quickTeachers.value[0];
      matchTerm();
    }
    otherTeacher.value = draft?.otherTeacher
      || !quickTeachers.value.length
      || Boolean(form.teacherName && !quickTeachers.value.includes(form.teacherName));
  } catch (e) {
    if (!disposed) loadError.value = getForumRequestMessage(e) || "加载失败，请稍后再试";
  }
}

function teacherOf(next: CourseDetail, meta: Partial<CourseReviewMetadata>) {
  if (meta.teacherName) return next.teachers.find((t) => meta.teacherName!.startsWith(t.name))?.name ?? meta.teacherName;
  return next.teachers.find((t) => t.courseTeacherId === Number(meta.courseTeacherId))?.name ?? next.myReview?.teacherName ?? "";
}

function pickTeacher(name: string) {
  form.teacherName = name;
  otherTeacher.value = false;
  matchTerm();
}

/** 体育每学期可能换老师：选了哪位，学期就跟着换成他带我的那学期。 */
function matchTerm() {
  if (props.topicId) return;
  const terms = detail.value?.mine?.terms ?? [];
  if (form.semester && !terms.some((term) => term.semester === form.semester)) return;
  const term = terms.find((t) => t.teacherNames.includes(form.teacherName.trim()));
  if (term?.semester) form.semester = term.semester;
}

/** 点评挂在实际上课的那个代码上：先按学期对，再按老师，最后用最近的一门。 */
function takenCourseId(current: CourseDetail, teacherName: string) {
  const terms = current.mine?.terms ?? [];
  const term = terms.find((t) => t.semester === form.semester && t.teacherNames.includes(teacherName))
    ?? terms.find((t) => t.teacherNames.includes(teacherName))
    ?? terms.find((t) => t.semester === form.semester);
  return term?.courseId ?? current.mine?.courseId ?? current.course.id;
}

/** 联想这门课已有的老师；没有的直接打姓名。 */
function suggestTeachers(query: string, done: (items: Array<{ value: string }>) => void) {
  const q = query.trim();
  done(courseTeachers.value.filter((name) => name.includes(q)).map((value) => ({ value })));
}

function useOtherTeacher() {
  form.teacherName = "";
  otherTeacher.value = true;
}

async function submit() {
  const current = detail.value;
  if (!current || missing.value || submitting.value) return;
  const teacherName = form.teacherName.trim().slice(0, 40);
  const metadata: CourseReviewMetadata = {
    courseId: originalCourseId.value || takenCourseId(current, teacherName),
    teacherName,
    ratings: { ...form.ratings },
    ...(form.semester ? { semester: form.semester } : {}),
  };
  const ownTitle = customTitle.value ? form.title.trim().slice(0, 60) : "";
  const title = ownTitle.length >= 2 ? ownTitle : reviewTitle(current.course.name, teacherName);
  const content = form.content.trim();
  submitting.value = true;
  try {
    const result = props.topicId
      ? await topicApi.update(props.topicId, { title, content, metadata })
      : await topicApi.create({
          boardSlug: "coursereview",
          title,
          content,
          metadata,
          anonymous: form.anonymous,
          // 网络断开后重点一次“发布”不会发出两篇。
          submissionId: submissionId || (submissionId = createForumSubmissionId("topic")),
        });
    const status = result.submissionResult?.status;
    if (status === "published") ElMessage.success(props.topicId ? "已保存" : "已发布，谢谢你的点评");
    else if (status === "blocked_ai") ElMessage.warning(result.submissionResult?.reason || "内容没有通过审核，只有你自己能看到");
    else ElMessage.success("已提交，审核通过后所有人可见");
    finished = true;
    clearReviewDraft(draftKey.value);
    emit("done", { topicId: result.id, pending: status !== "published", recommend: form.ratings.recommend, teacherName });
  } catch (e) {
    ElMessage.error(getForumRequestMessage(e) || "提交失败，请稍后再试");
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.crf form { display: flex; flex-direction: column; gap: 10px; }
.crf-hint { margin: 0; padding: 12px 0; font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); }
.crf-line { display: grid; grid-template-columns: 36px minmax(0, 1fr); align-items: center; gap: 8px; }
.crf-label { font-size: var(--cpu-fs-s); font-weight: 600; color: var(--cpu-text); }

.crf-teacher { display: flex; flex-wrap: wrap; gap: 6px; }
.crf-teacher-select { width: 220px; max-width: 100%; }
.crf-chip {
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-pill);
  background: transparent;
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-s);
  cursor: pointer;
}

.crf-levels { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; max-width: 460px; }
.crf-levels button {
  min-height: 34px;
  padding: 0 2px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-s);
  background: transparent;
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-s);
  white-space: nowrap;
  cursor: pointer;
}
.crf-chip:hover, .crf-levels button:hover { border-color: var(--cpu-primary); }
.crf-chip:focus-visible, .crf-levels button:focus-visible { outline: 2px solid var(--cpu-primary); outline-offset: 1px; }
.crf-chip.active, .crf-levels button.active {
  border-color: var(--cpu-primary);
  background: var(--cpu-primary-soft);
  color: var(--cpu-primary);
  font-weight: 600;
}

.crf-foot { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 14px; }
.crf-semester { width: 200px; }
.crf-anon { display: inline-flex; align-items: center; gap: 6px; font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); cursor: pointer; }
.crf-actions { display: flex; align-items: center; gap: 8px; margin-left: auto; }
.crf-actions .el-button + .el-button { margin-left: 0; }
.crf-missing { font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); }

@media (max-width: 700px) {
  .crf-levels { max-width: none; }
  .crf-levels button { min-height: 38px; font-size: var(--cpu-fs-xs); }
  .crf-chip { min-height: 38px; }
  .crf-teacher-select, .crf-semester { width: 100%; }
  .crf-actions { width: 100%; justify-content: flex-end; }
  .crf-actions .el-button { min-height: 42px; min-width: 88px; }
  .crf-missing { margin-right: auto; }
}
</style>
