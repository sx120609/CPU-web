<template>
  <div ref="paneRef" class="midterm-pane" :class="{ 'is-cards': isCards }">
    <dl v-if="parsed" class="grade-summary">
      <div><dt>已出期中成绩</dt><dd>{{ scoredRows.length }}<small>门</small></dd></div>
      <div><dt>涉及学分</dt><dd>{{ scoredCredits ? scoredCredits.toFixed(1) : "—" }}</dd></div>
      <div><dt>最高分</dt><dd>{{ maxScore ?? "—" }}</dd></div>
      <div class="is-accent"><dt>期中均分</dt><dd>{{ average !== null ? average.toFixed(1) : "—" }}</dd></div>
    </dl>

    <div v-if="parsed" class="ctrl-bar">
      <div class="ctrl-left">
        <label class="filter-field">
          <span class="lbl">学期</span>
          <el-select v-model="semesterFilter" size="small" clearable placeholder="全部学期">
            <el-option v-for="s in semesterOptions" :key="s" :value="s" :label="s" />
          </el-select>
        </label>
        <label class="filter-field">
          <span class="lbl">关键词</span>
          <el-input v-model="keyword" size="small" placeholder="课程名 / 代码 / 老师" clearable />
        </label>
      </div>
      <div class="ctrl-right">
        <span class="stat mobile-stat">{{ compactStatsText }}</span>
      </div>
    </div>

    <p v-if="parsed" class="scope-note">
      期中成绩来自教务“课程期中成绩查询”，只是过程成绩，不计入 GPA；没有期中考试或老师还没录分的课程不在这里列出。
    </p>

    <div v-loading="loading">
      <el-alert v-if="loadError" type="error" :closable="false" show-icon class="pane-alert" :title="loadError">
        <template #default>
          <el-button size="small" :loading="loading" @click="load(true)">重试</el-button>
        </template>
      </el-alert>
      <el-empty v-if="!loading && parsed && !filteredRows.length" :description="emptyText" />
      <div v-else-if="filteredRows.length">
        <section v-for="group in groups" :key="group.semester" class="sem-block">
          <div class="sem-head">
            <h3>{{ group.semester }}</h3>
            <span class="sem-sum">
              {{ group.rows.length }} 门已出分 · 均分 {{ averageOf(group.rows)?.toFixed(1) ?? "—" }}
              <template v-if="group.pending"> · 另有 {{ group.pending }} 门暂无期中成绩</template>
            </span>
          </div>

          <div v-if="isCards" class="mobile-grade-list">
            <article v-for="row in group.rows" :key="rowKey(row)" class="grade-card">
              <div class="grade-card-top">
                <div class="course-title">{{ row.courseName }}</div>
                <span class="midterm-score" :style="{ color: scoreColor(row.midterm) }">{{ row.midterm }}</span>
              </div>
              <div class="course-sub">
                <el-tag v-if="row.courseAttr" size="small" :type="attrTagType(row.courseAttr)" effect="plain">{{ row.courseAttr }}</el-tag>
                <span v-if="row.courseNature">{{ row.courseNature }}</span>
                <span v-if="row.credits">{{ row.credits }} 学分</span>
                <span v-if="row.teacher">{{ row.teacher }}</span>
                <span v-if="row.assessment">{{ row.assessment }}</span>
              </div>
            </article>
          </div>
          <div v-else class="table-scroll">
            <el-table :data="group.rows" stripe size="default">
              <el-table-column prop="courseCode" label="课程代码" width="116" />
              <el-table-column prop="courseName" label="课程名称" min-width="190" />
              <el-table-column label="期中成绩" width="96" align="right">
                <template #default="{ row }">
                  <span :style="{ color: scoreColor(row.midterm), fontWeight: 600 }">{{ row.midterm }}</span>
                </template>
              </el-table-column>
              <el-table-column prop="credits" label="学分" width="70" align="right" />
              <el-table-column prop="teacher" label="上课老师" width="110" show-overflow-tooltip />
              <el-table-column label="性质" width="80">
                <template #default="{ row }">
                  <el-tag v-if="row.courseAttr" size="small" :type="attrTagType(row.courseAttr)" effect="plain">{{ row.courseAttr }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column prop="courseNature" label="课程性质" width="110" show-overflow-tooltip />
              <el-table-column prop="assessment" label="考核方式" width="90" />
            </el-table>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { jwxtApi } from "@/api/jwxt";
import { useJwxtStore } from "@/stores/jwxt";
import { GRADES_CARDS_FALLBACK_QUERY, gradesLayoutTier, type GradesLayoutTier } from "./gradesLayout";

interface MidtermRow {
  semester: string;
  courseCode?: string;
  courseName: string;
  midterm?: string;
  credits?: number;
  courseAttr?: string;
  courseNature?: string;
  assessment?: string;
  teacher?: string;
}

const props = withDefaults(defineProps<{ active?: boolean }>(), { active: false });
const jwxt = useJwxtStore();
const parsed = ref<{ list: MidtermRow[] } | null>(null);
const loading = ref(false);
const loadError = ref("");
const semesterFilter = ref("");
const keyword = ref("");
let seq = 0;
let disposed = false;

// 与课程成绩面板同一套按面板宽度切换卡片／表格的规则。
const paneRef = ref<HTMLElement | null>(null);
const layoutTier = ref<GradesLayoutTier>(fallbackLayoutTier());
const isCards = computed(() => layoutTier.value === "cards");
let resizeObserver: ResizeObserver | null = null;

function fallbackLayoutTier(): GradesLayoutTier {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "full";
  return window.matchMedia(GRADES_CARDS_FALLBACK_QUERY).matches ? "cards" : "full";
}

function scoreText(value: unknown) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function scoreNum(value: unknown) {
  const n = Number.parseFloat(scoreText(value));
  return Number.isFinite(n) ? n : null;
}

function rowKey(row: MidtermRow) {
  return `${row.semester}-${row.courseCode || row.courseName}-${row.teacher || ""}`;
}

// 列表含所选学期的全部课程，只有录了期中成绩的课带分数。
const allRows = computed<MidtermRow[]>(() => (Array.isArray(parsed.value?.list) ? parsed.value!.list : []));
const semesterOptions = computed(() => Array.from(new Set(allRows.value.map((row) => row.semester).filter(Boolean))).sort().reverse());
const scoredRows = computed(() => allRows.value.filter((row) => scoreText(row.midterm)));

const filteredRows = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return scoredRows.value.filter((row) => {
    if (semesterFilter.value && row.semester !== semesterFilter.value) return false;
    if (!kw) return true;
    return [row.courseName, row.courseCode, row.teacher].some((text) => String(text ?? "").toLowerCase().includes(kw));
  });
});

const groups = computed(() => {
  const bySemester = new Map<string, MidtermRow[]>();
  for (const row of filteredRows.value) {
    const key = row.semester || "未知学期";
    bySemester.set(key, [...(bySemester.get(key) ?? []), row]);
  }
  return [...bySemester.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([semester, rows]) => ({
      semester,
      rows: [...rows].sort((a, b) => (scoreNum(b.midterm) ?? -1) - (scoreNum(a.midterm) ?? -1)),
      pending: allRows.value.filter((row) => (row.semester || "未知学期") === semester && !scoreText(row.midterm)).length,
    }));
});

function averageOf(rows: MidtermRow[]) {
  const nums = rows.map((row) => scoreNum(row.midterm)).filter((n): n is number => n !== null);
  return nums.length ? nums.reduce((sum, n) => sum + n, 0) / nums.length : null;
}

const average = computed(() => averageOf(filteredRows.value));
const maxScore = computed(() => {
  const nums = filteredRows.value.map((row) => scoreNum(row.midterm)).filter((n): n is number => n !== null);
  return nums.length ? Math.max(...nums) : null;
});
const scoredCredits = computed(() => filteredRows.value.reduce((sum, row) => sum + (typeof row.credits === "number" ? row.credits : 0), 0));
const compactStatsText = computed(() => {
  const parts = [`${filteredRows.value.length} 门已出分`];
  if (average.value !== null) parts.push(`均分 ${average.value.toFixed(1)}`);
  return parts.join(" · ");
});
const emptyText = computed(() => (
  scoredRows.value.length ? "没有符合条件的期中成绩" : "教务里暂时还没有期中成绩"
));

function scoreColor(value: unknown) {
  const n = scoreNum(value);
  if (n === null) return "var(--cpu-text)";
  if (n >= 85) return "var(--cpu-success)";
  if (n >= 60) return "var(--cpu-text)";
  return "var(--cpu-danger)";
}

function attrTagType(attr?: string): "success" | "warning" | "info" | "primary" | "danger" {
  if (!attr) return "info";
  if (/必修/.test(attr)) return "danger";
  if (/限选|限定选修/.test(attr)) return "warning";
  if (/任选|公选|通识/.test(attr)) return "success";
  if (/选修/.test(attr)) return "primary";
  return "info";
}

async function load(force = false) {
  const current = ++seq;
  loading.value = true;
  loadError.value = "";
  try {
    const result = await jwxt.withSessionRetry(() => jwxtApi.midtermGrades(force ? { refresh: true } : undefined, { silent: true }));
    if (disposed || current !== seq) return;
    parsed.value = (result as { parsed?: { list: MidtermRow[] } }).parsed ?? { list: [] };
  } catch (error) {
    if (disposed || current !== seq) return;
    const message = error instanceof Error ? error.message : "";
    loadError.value = message && !/status code|timeout|Network Error/i.test(message) ? message : "期中成绩读取失败，请稍后重试";
  } finally {
    if (!disposed && current === seq) loading.value = false;
  }
}

function ensure() {
  if (!props.active || parsed.value || loading.value || loadError.value) return;
  void load();
}

function onNativeRefresh() {
  if (!props.active) return;
  (window as any).__cpuNativeRefreshHandled = true;
  void load(true);
}

watch(() => props.active, ensure);

onMounted(() => {
  disposed = false;
  window.addEventListener("cpu-native-refresh", onNativeRefresh);
  if (typeof ResizeObserver === "function" && paneRef.value) {
    layoutTier.value = gradesLayoutTier(paneRef.value.clientWidth, layoutTier.value);
    resizeObserver = new ResizeObserver((entries) => {
      const width = entries[entries.length - 1]?.contentRect.width ?? 0;
      layoutTier.value = gradesLayoutTier(width, layoutTier.value);
    });
    resizeObserver.observe(paneRef.value);
  }
  ensure();
});

onBeforeUnmount(() => {
  disposed = true;
  seq += 1;
  window.removeEventListener("cpu-native-refresh", onNativeRefresh);
  resizeObserver?.disconnect();
  resizeObserver = null;
});
</script>

<style scoped>
.midterm-pane { display: flex; flex-direction: column; gap: 12px; min-height: 120px; }
.grade-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 0 0 4px; }
.grade-summary > div {
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-surface-soft);
}
.grade-summary dt { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.grade-summary dd { display: flex; align-items: baseline; gap: 5px; margin: 4px 0 0; color: var(--cpu-text); font-size: var(--cpu-fs-xl); font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.2; }
.grade-summary small { color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); font-weight: 500; }
.grade-summary .is-accent { background: var(--cpu-primary-soft); }
.grade-summary .is-accent dd { color: var(--cpu-primary); }
.midterm-pane.is-cards .grade-summary { display: none; }

.ctrl-bar { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
.ctrl-left {
  display: grid;
  grid-template-columns: minmax(130px, 160px) minmax(170px, 220px);
  gap: 10px;
  align-items: end;
  min-width: 0;
}
.ctrl-right { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.filter-field { min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.filter-field :deep(.el-select),
.filter-field :deep(.el-input) { width: 100%; }
.filter-field :deep(.el-select .el-select__wrapper),
.filter-field :deep(.el-input .el-input__wrapper) { min-height: 36px; }
.lbl { font-size: var(--cpu-fs-xs); color: var(--cpu-text-secondary); }
.stat { font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); }
.mobile-stat { display: none; }
.scope-note { margin: 0; color: var(--cpu-text-muted); font-size: var(--cpu-fs-xs); line-height: 1.6; }
.pane-alert { margin-bottom: 12px; }
.pane-alert :deep(.el-alert__content) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
}

.sem-block { margin-bottom: 20px; }
.sem-block:last-child { margin-bottom: 0; }
.sem-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin: 0 0 8px; }
.sem-head h3 { margin: 0; font-size: var(--cpu-fs-m); color: var(--cpu-primary); font-weight: 500; }
.sem-sum { font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); }
.table-scroll { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
.table-scroll :deep(.el-table) { min-width: 780px; }

.mobile-grade-list { display: grid; grid-template-columns: 1fr; gap: 10px; }
.grade-card {
  padding: 12px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-card);
}
.grade-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.course-title { min-width: 0; color: var(--cpu-text); font-size: var(--cpu-fs-m); font-weight: 500; line-height: 1.45; }
.midterm-score { flex: 0 0 auto; font-size: var(--cpu-fs-l); font-weight: 700; font-variant-numeric: tabular-nums; line-height: 1.3; }
.course-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
  margin-top: 8px;
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  line-height: 1.4;
}

.midterm-pane.is-cards .ctrl-bar { flex-direction: column; align-items: stretch; gap: 10px; }
.midterm-pane.is-cards .ctrl-left { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.midterm-pane.is-cards .mobile-stat {
  display: inline-flex;
  align-items: center;
  padding: 6px 10px;
  border-radius: var(--cpu-radius-pill);
  background: var(--cpu-surface-subtle);
  white-space: nowrap;
}
.midterm-pane.is-cards .sem-head { flex-direction: column; align-items: flex-start; gap: 4px; }

@media (max-width: 430px) {
  .midterm-pane.is-cards .ctrl-left { grid-template-columns: 1fr; }
}
</style>
