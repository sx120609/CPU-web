<template>
  <div class="mc">
    <div v-if="courses.length" class="mc-bar">
      <div class="mc-views" role="group" aria-label="我的课">
        <button v-for="v in views" :key="v.value" type="button" :class="{ active: view === v.value }" :aria-pressed="view === v.value" @click="setView(v.value)">
          {{ v.label }} {{ v.count }}
        </button>
      </div>
      <button v-if="canSync()" data-cpu-button="text" type="button" class="mc-sync" :disabled="syncing" :title="syncedAgo(stats?.syncedAt)" @click="onSync(false)">
        {{ syncing ? "更新中…" : "从教务更新" }}
      </button>
    </div>

    <div v-if="error" class="mc-state">
      <p>{{ error }}</p>
      <el-button @click="load">重试</el-button>
    </div>
    <div v-else-if="!loaded" class="mc-state">正在加载…</div>
    <div v-else-if="!courses.length" class="mc-state">
      <template v-if="canSync()">
        <p>从教务读取你修过和在修的课，任课老师也会一起带上，评价时不用再填。</p>
        <el-button type="primary" :loading="syncing" @click="onSync(false)">{{ syncing ? "正在导入" : "从教务导入" }}</el-button>
      </template>
      <p v-else>当前账号没有关联教务，可以在“找课”里搜到课程后写点评。</p>
    </div>
    <div v-else-if="!groups.length" class="mc-state">
      <p>{{ emptyText }}</p>
    </div>

    <section v-for="group in groups" v-else :key="group.key" class="mc-group">
      <h3>{{ group.label }}</h3>
      <ul>
        <li v-for="c in group.items" :key="c.id">
          <div class="mc-row">
            <div class="mc-main">
              <RouterLink :to="`/coursereview/${c.id}`">{{ c.name }}</RouterLink>
              <span>{{ rowNote(c) }}</span>
            </div>
            <template v-if="view !== 'planned'">
              <span v-if="c.mine!.review" class="mc-score" :data-hue="scoreHue(c.mine!.review.recommend)">
                {{ c.mine!.review.pending ? "审核中" : ratingWord("recommend", c.mine!.review.recommend) }}
              </span>
              <el-button v-if="openId !== c.id" size="small" :type="c.mine!.review ? undefined : 'primary'" plain @click="openId = c.id">
                {{ c.mine!.review ? "修改" : "评价" }}
              </el-button>
            </template>
            <span v-else class="mc-score" :data-hue="c.stats.count ? scoreHue(c.stats.recommend) : undefined">
              {{ c.stats.count ? `${scoreText(c.stats.recommend)} · ${c.stats.count} 篇` : "暂无点评" }}
            </span>
          </div>
          <CourseReviewForm
            v-if="openId === c.id"
            class="mc-form"
            :course-id="c.id"
            :topic-id="c.mine!.review?.topicId"
            cancelable
            @cancel="openId = 0"
            @done="(result) => onDone(c, result)"
          />
        </li>
      </ul>
    </section>

    <JwxtReauthDialog v-model="reauthOpen" @restored="onSync(false)" />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { courseApi, type Course, type CourseOverview } from "@/api/course";
import JwxtReauthDialog from "@/components/jwxt/JwxtReauthDialog.vue";
import { getForumRequestMessage, getForumRequestStatus } from "@/utils/forumSubmission";
import CourseReviewForm from "./CourseReviewForm.vue";
import { AUTO_SYNC_AFTER_MS, ratingWord, scoreHue, scoreText, semesterLabel, statSummary, syncedAgo } from "./courseReviewText";
import { dropListSnapshot } from "./listSnapshot";
import { useCourseSync } from "./useCourseSync";

type View = "todo" | "reviewed" | "planned";

defineProps<{ stats: CourseOverview["mine"] | null }>();
const emit = defineEmits<{ changed: [] }>();

const { syncing, needsReauth, canSync, sync } = useCourseSync();
const courses = ref<Course[]>([]);
const loaded = ref(false);
const error = ref("");
const view = ref<View>("todo");
const openId = ref(0);
const reauthOpen = ref(false);
let disposed = false;

function belongsTo(course: Course, target: View) {
  const mine = course.mine;
  if (!mine) return false;
  if (mine.review) return target === "reviewed";
  return target === (mine.source === "pyfa" ? "planned" : "todo");
}

const views = computed(() => ([
  { value: "todo", label: "待评价" },
  { value: "reviewed", label: "已评价" },
  { value: "planned", label: "还没修" },
] as Array<{ value: View; label: string }>).map((v) => ({ ...v, count: courses.value.filter((c) => belongsTo(c, v.value)).length })));

const emptyText = computed(() => ({
  todo: "修过和在修的课都评过了，谢谢你。",
  reviewed: "还没有评价过课程。",
  planned: "培养方案里的课都已经修过或在修。",
})[view.value]);

/** 服务端已按“在修 → 修过（新学期在前）→ 培养方案”排好，这里只切成段。 */
const groups = computed(() => {
  const result: Array<{ key: string; label: string; items: Course[] }> = [];
  for (const course of courses.value) {
    if (!belongsTo(course, view.value)) continue;
    const mine = course.mine!;
    const key = view.value === "planned" ? course.category || "其他" : `${mine.source}:${mine.semester ?? ""}`;
    let group = result.find((g) => g.key === key);
    if (!group) {
      const semester = mine.semester ? semesterLabel(mine.semester) : "";
      const label = view.value === "planned" ? key : mine.source === "schedule" ? "这学期在修" : semester || "修过";
      group = { key, label, items: [] };
      result.push(group);
    }
    group.items.push(course);
  }
  return result;
});

watch(needsReauth, (value) => { if (value) reauthOpen.value = true; });

onMounted(async () => {
  const syncedAt = await load();
  if (disposed || error.value) return;
  // 好几天没更新过就在后台悄悄更新一次，失败也不打扰。
  if (canSync() && (!syncedAt || Date.now() - syncedAt > AUTO_SYNC_AFTER_MS)) await onSync(true);
});

onBeforeUnmount(() => { disposed = true; });

async function load() {
  error.value = "";
  try {
    const [list, overview] = await Promise.all([
      courseApi.list({ scope: "mine", size: 400 }, { suppressErrorMessage: true, cacheTtlMs: 0 }),
      courseApi.overview({ suppressErrorMessage: true, cacheTtlMs: 0 }),
    ]);
    if (disposed) return 0;
    courses.value = [...list.items];
    loaded.value = true;
    return overview.mine.syncedAt ? new Date(overview.mine.syncedAt).getTime() : 0;
  } catch (e) {
    const status = getForumRequestStatus(e);
    if (!disposed) error.value = (status && status < 500 && getForumRequestMessage(e)) || "我的课加载失败，请稍后再试";
    return 0;
  }
}

async function onSync(silent: boolean) {
  const result = await sync({ silent });
  if (disposed || !result) return;
  dropListSnapshot();
  await load();
  emit("changed");
}

function setView(value: View) {
  view.value = value;
  openId.value = 0;
}

function rowNote(c: Course) {
  if (view.value === "planned") return [statSummary(c.stats), c.credits ? `${c.credits} 学分` : ""].filter(Boolean).join(" · ");
  const teachers = c.mine!.review?.teacherName ? [c.mine!.review.teacherName] : c.mine!.teacherNames;
  return teachers.join("、") || (c.credits ? `${c.credits} 学分` : "");
}

function onDone(course: Course, result: { topicId: number; pending: boolean; recommend: number; teacherName: string }) {
  openId.value = 0;
  dropListSnapshot();
  courses.value = courses.value.map((c) => (c.id === course.id ? { ...c, mine: { ...c.mine!, review: { ...result } } } : c));
  emit("changed");
}
</script>

<style scoped>
.mc { display: flex; flex-direction: column; gap: 12px; }
.mc-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mc-views { display: flex; gap: 6px; min-width: 0; }
.mc-views button {
  min-height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--cpu-radius-pill);
  background: transparent;
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-s);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.mc-views button.active { background: var(--cpu-primary-soft); color: var(--cpu-primary); font-weight: 600; }
.mc-sync { flex: none; font-size: var(--cpu-fs-s); }

.mc-group h3 { margin: 4px 0 6px; padding: 0 4px; font-size: var(--cpu-fs-s); font-weight: 600; color: var(--cpu-text-secondary); }
.mc-group ul { list-style: none; margin: 0; padding: 0; background: var(--cpu-card); border-radius: var(--cpu-radius-l); overflow: hidden; }
.mc-group li + li { border-top: 1px solid var(--cpu-border-soft); }
.mc-row { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 8px 16px; }
.mc-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.mc-main a { font-size: var(--cpu-fs-m); font-weight: 600; color: var(--cpu-text); text-decoration: none; }
/* 整行左边都能点开课程，不用瞄准课程名。 */
.mc-row { position: relative; }
.mc-main a::after { content: ""; position: absolute; inset: 0; }
.mc-row .el-button { position: relative; z-index: 1; }
.mc-main a:hover { color: var(--cpu-primary); }
.mc-main span { font-size: var(--cpu-fs-s); color: var(--cpu-text-muted); }
.mc-score { flex: none; font-size: var(--cpu-fs-s); color: var(--cpu-hue-ink, var(--cpu-text-muted)); }
.mc-form { padding: 4px 16px 16px; }

.mc-state { padding: 36px 16px; background: var(--cpu-card); border-radius: var(--cpu-radius-l); text-align: center; font-size: var(--cpu-fs-m); color: var(--cpu-text-secondary); }
.mc-state p { margin: 0 0 12px; }
.mc-state p:last-child { margin-bottom: 0; }

@media (max-width: 700px) {
  .mc-row { padding: 8px 12px; }
  .mc-form { padding: 4px 12px 14px; }
}
@media (max-width: 768px), (pointer: coarse) {
  .mc-views button { min-height: 38px; }
  .mc-row .el-button { min-height: 36px; padding: 0 16px; }
}
</style>
