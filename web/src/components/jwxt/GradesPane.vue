<template>
  <div ref="paneRef" class="grades-pane" :class="`is-${layoutTier}`">
    <!-- 桌面端把统计口径做成一排卡片；移动端仍用筛选栏里的紧凑统计。 -->
    <dl v-if="parsed" class="grade-summary">
      <div><dt>显示课程</dt><dd>{{ filteredList.length }}<small>/ {{ parsed.list.length }} 门</small></dd></div>
      <div><dt>计入统计</dt><dd>{{ statList.length }}<small>门</small></dd></div>
      <div><dt>统计学分</dt><dd>{{ statCredits ? statCredits.toFixed(1) : "—" }}</dd></div>
      <div class="is-accent"><dt>加权 GPA</dt><dd>{{ statList.length && statCredits ? statGpa.toFixed(2) : "—" }}<small>/ 5.0</small></dd></div>
    </dl>
    <div class="ctrl-bar" v-if="parsed">
      <div class="ctrl-left">
        <label class="filter-field compact">
          <span class="lbl">学期</span>
          <el-select
            v-model="semesterFilter"
            size="small"
            multiple
            clearable
            collapse-tags
            collapse-tags-tooltip
            :max-collapse-tags="1"
            placeholder="全部学期（可多选）"
          >
            <el-option v-for="s in parsed.semesters" :key="s.value" :value="s.value" :label="s.label" />
          </el-select>
        </label>
        <label class="filter-field wide">
          <span class="lbl">性质</span>
          <el-select v-model="attrFilter" size="small" multiple collapse-tags collapse-tags-tooltip placeholder="全部">
            <el-option v-for="a in attrOptions" :key="a" :value="a" :label="a" />
          </el-select>
        </label>
        <label class="filter-field keyword-filter">
          <span class="lbl">关键词</span>
          <el-input v-model="keyword" size="small" placeholder="课程名 / 代码" clearable />
        </label>
      </div>
      <div class="ctrl-right">
        <span class="stat desktop-stat"><AppIcon name="course" /> 显示 {{ filteredList.length }} / {{ parsed.list.length }} 门</span>
        <span class="stat desktop-stat">· 统计 {{ statList.length }} 门</span>
        <span class="stat desktop-stat" v-if="statCredits">· {{ statCredits.toFixed(1) }} 学分</span>
        <span class="stat desktop-stat" v-if="statList.length && statCredits">
          · 加权 GPA <b>{{ statGpa.toFixed(2) }}</b> / 5.0
        </span>
        <span class="stat mobile-stat">{{ compactStatsText }}</span>
        <el-select v-model="gradeSort" size="small" class="sort-select" aria-label="成绩排序">
          <el-option v-for="option in gradeSortOptions" :key="option.value" :value="option.value" :label="option.label" />
        </el-select>
        <!-- 真正的按钮：触屏设备没有悬停，提示改为点按打开，再点一次或点别处关闭。 -->
        <el-tooltip placement="top" :trigger="canHover ? 'hover' : 'click'">
          <template #content>
            GPA 按学校电子证明成绩单的汇总口径统计：普通考试只统计通过成绩，并按课程取一条有效记录后按学分加权<br/>
            <code>GPA = max(0, (成绩 − 50) ÷ 10)</code>，封顶 5.0；普通考试 0–59 分不计入学分分母<br/>
            60→1.0 · 70→2.0 · 80→3.0 · 90→4.0 · 100→5.0<br/>
            补考成绩无论分数高低，绩点均按 1.0 计算；同一学期同一课程代码存在补考时优先保留补考记录<br/>
            明细行绩点与汇总均采用学校电子成绩单口径
          </template>
          <button data-cpu-button="icon" type="button" class="hint-button" aria-label="GPA 统计口径说明">
            <el-icon class="hint-icon"><InfoFilled /></el-icon>
          </button>
        </el-tooltip>
      </div>
    </div>

    <div class="gpa-tool" v-if="parsed">
      <div class="calc-head">
        <div class="calc-title">
          <b>自定义 GPA</b>
          <span>{{ selectionSummaryText }}</span>
        </div>
        <div class="calc-mode-switch" role="group" aria-label="GPA 统计口径">
          <button data-cpu-button="option"
            v-for="mode in statModeOptions"
            :key="mode.value"
            type="button"
            class="calc-mode-btn"
            :class="{ active: statMode === mode.value }"
            :aria-pressed="statMode === mode.value"
            :disabled="mode.value !== 'all' && !selectedCourseKeys.length"
            @click="statMode = mode.value"
          >
            {{ mode.label }}
          </button>
        </div>
      </div>
      <div class="calc-controls">
        <label class="filter-field course-picker">
          <span class="lbl">选择课程</span>
          <el-select
            v-model="selectedCourseKeys"
            size="small"
            multiple
            filterable
            clearable
            collapse-tags
            collapse-tags-tooltip
            placeholder="搜索课程名 / 代码"
            :disabled="!filteredList.length"
            @change="activateSelectionMode"
          >
            <el-option v-for="course in courseOptions" :key="course.key" :value="course.key" :label="course.label">
              <div class="course-option">
                <span>{{ course.name }}</span>
                <small>{{ course.meta }}</small>
              </div>
            </el-option>
          </el-select>
        </label>
        <div class="quick-actions cpu-button-row">
          <el-button size="small" :icon="Check" :disabled="!parsed.list.length" @click="selectAllCourses">全选</el-button>
          <el-button size="small" :icon="Filter" :disabled="!filteredList.length" @click="selectFilteredCourses">筛选内全选</el-button>
          <el-button size="small" :icon="Switch" :disabled="!filteredList.length" @click="invertFilteredCourses">反选</el-button>
          <el-button size="small" :icon="Close" :disabled="!selectedCourseKeys.length" @click="clearSelection">清空</el-button>
        </div>
      </div>
    </div>

    <div v-loading="loading">
      <el-alert
        v-if="loadError"
        type="error"
        :closable="false"
        show-icon
        class="pane-alert"
        :title="loadError"
      >
        <template #default>
          <el-button size="small" :loading="loading" @click="reload">重试</el-button>
        </template>
      </el-alert>
      <el-empty v-if="!loading && parsed && !filteredList.length" :description="parsed.list?.length ? '没有符合条件的成绩' : (emptyHint || '教务还没有公布课程成绩')" />
      <div v-else>
        <div v-for="(rows, semKey) in groupedBySem" :key="semKey" class="sem-block">
          <div class="sem-head">
            <h3>{{ semKey }}</h3>
            <span class="sem-sum">{{ semCount(rows) }} 门 · {{ semCredits(rows).toFixed(1) }} 学分 · 加权 GPA {{ semGpa(rows).toFixed(2) }}</span>
          </div>
          <div v-if="isMobile" class="mobile-grade-list">
            <article v-for="row in rows" :key="`${row.semester}-${row.courseCode || row.courseName}`" class="grade-card">
              <div class="grade-card-top">
                <el-checkbox :model-value="isCourseSelected(row)" @change="(checked) => toggleCourse(row, checked)">
                  选择
                </el-checkbox>
                <el-tag v-if="row.courseAttr" class="grade-tag" size="small" :type="attrTagType(row.courseAttr)" effect="plain">
                  {{ row.courseAttr }}
                </el-tag>
              </div>
              <div class="grade-main">
                <div class="course-title">{{ row.courseName }}</div>
                <div class="course-sub">
                  <span v-if="row.courseCode">{{ row.courseCode }}</span>
                  <span v-if="row.credits">{{ row.credits }} 学分</span>
                  <span v-if="row.hours">{{ row.hours }} 学时</span>
                  <span v-if="row.examType">{{ row.examType }}</span>
                </div>
              </div>
              <div class="score-badges">
                <span class="score-pill" :style="{ color: scoreColor(row) }">总评 {{ scoreText(row) }}</span>
                <span class="score-pill" :style="{ color: gpaColor(row.gpa) }">GPA {{ row.gpa?.toFixed(1) ?? "—" }}</span>
              </div>
              <div v-if="row.pendingFinal" class="pending-note">{{ pendingNote(row) }}</div>
              <div class="grade-detail">
                <span>平时 {{ componentScore(row.usual, row.usualWeight) }}</span>
                <span>期中 {{ componentScore(row.midterm, row.midtermWeight) }}</span>
                <span>期末 {{ componentScore(row.final, row.finalWeight) }}</span>
              </div>
            </article>
          </div>
          <div v-else class="table-scroll">
            <el-table :data="rows" stripe size="default">
              <el-table-column label="选择" width="64" align="center" fixed>
                <template #default="{ row }">
                  <el-checkbox
                    :model-value="isCourseSelected(row)"
                    :aria-label="`选择 ${row.courseName}`"
                    @change="(checked) => toggleCourse(row, checked)"
                  />
                </template>
              </el-table-column>
              <el-table-column v-if="layoutTier === 'full'" prop="courseCode" label="课程代码" width="110" />
              <el-table-column label="课程名称" min-width="200">
                <template #default="{ row }">
                  {{ row.courseName }}
                  <!-- 紧凑表格省掉的列并到课程名下面，信息不丢。 -->
                  <small v-if="layoutTier === 'compact' && compactCourseMeta(row)" class="course-cell-meta">{{ compactCourseMeta(row) }}</small>
                </template>
              </el-table-column>
              <el-table-column label="总成绩" width="88" align="right">
                <template #default="{ row }">
                  <span :style="{ color: scoreColor(row), fontWeight: 600 }" :title="row.pendingFinal ? pendingNote(row) : undefined">{{ scoreText(row) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="绩点" width="70" align="right">
                <template #default="{ row }">
                  <span :style="{ color: gpaColor(row.gpa) }">{{ row.gpa?.toFixed(1) ?? "—" }}</span>
                </template>
              </el-table-column>
              <el-table-column prop="credits" label="学分" width="70" align="right" />
              <el-table-column v-if="layoutTier === 'full'" prop="hours" label="学时" width="70" align="right" />
              <el-table-column label="平时" width="94" align="right">
                <template #default="{ row }">{{ componentScore(row.usual, row.usualWeight) }}</template>
              </el-table-column>
              <el-table-column label="期中" width="94" align="right">
                <template #default="{ row }">{{ componentScore(row.midterm, row.midtermWeight) }}</template>
              </el-table-column>
              <el-table-column label="期末" width="94" align="right">
                <template #default="{ row }">{{ componentScore(row.final, row.finalWeight) }}</template>
              </el-table-column>
              <el-table-column v-if="layoutTier === 'full'" label="性质" width="80">
                <template #default="{ row }">
                  <el-tag v-if="row.courseAttr" size="small" :type="attrTagType(row.courseAttr)" effect="plain">
                    {{ row.courseAttr }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column v-if="layoutTier === 'full'" prop="examType" label="考试" width="100" />
            </el-table>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import AppIcon from "@/components/common/AppIcon.vue";
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";
import { Check, Close, Filter, InfoFilled, Switch } from "@element-plus/icons-vue";
import { jwxtApi } from "@/api/jwxt";
import { useJwxtStore } from "@/stores/jwxt";
import { collapseTranscriptGrades, isPendingFinalGrade, transcriptGradePoint, transcriptGradeStats } from "@/utils/jwxtGradeStats";
import { useFormFactor } from "@/utils/formFactor";
import { GRADES_CARDS_FALLBACK_QUERY, gradesLayoutTier, type GradesLayoutTier } from "./gradesLayout";

interface GradeRow {
  semester: string;
  courseCode?: string;
  courseName: string;
  score: string;
  scoreNum: number | null;
  usual?: string;
  midterm?: string;
  final?: string;
  usualWeight?: string;
  midtermWeight?: string;
  finalWeight?: string;
  credits?: number;
  hours?: number;
  gpa?: number;
  courseAttr?: string;
  examType?: string;
  remark?: string;
  statKey?: string;
  pendingFinal?: boolean;
}

type StatMode = "all" | "only" | "exclude";
type GradeSort = "default" | "score-desc" | "score-asc" | "credits-desc";

const gradeSortOptions: Array<{ value: GradeSort; label: string }> = [
  { value: "default", label: "默认排序" },
  { value: "score-desc", label: "成绩从高到低" },
  { value: "score-asc", label: "成绩从低到高" },
  { value: "credits-desc", label: "学分从高到低" },
];
const GRADE_SORT_KEY = "cpu-grades-sort-v1";

const statModeOptions: Array<{ value: StatMode; label: string }> = [
  { value: "all", label: "全部" },
  { value: "only", label: "仅选中" },
  { value: "exclude", label: "排除选中" },
];

// emptyHint：一门成绩都没有时（例如新生期末还没出分）告诉学生还能去哪里看。
const props = defineProps<{ data: any; loading?: boolean; emptyHint?: string }>();
const jwxt = useJwxtStore();
const parsed = ref<any>(props.data?.parsed ?? null);
const loading = ref(props.loading ?? false);
const semesterFilter = ref<string[]>([]);
const attrFilter = ref<string[]>([]);
const keyword = ref<string>("");
const statMode = ref<StatMode>("all");
const gradeSort = ref<GradeSort>(readGradeSort());
watch(gradeSort, (value) => {
  try {
    if (value === "default") localStorage.removeItem(GRADE_SORT_KEY);
    else localStorage.setItem(GRADE_SORT_KEY, value);
  } catch {
    /* 存不下就只在这次打开里生效 */
  }
});
const selectedCourseKeys = ref<string[]>([]);
const loadError = ref("");
let loadSeq = 0;
let disposed = false;

const formFactor = useFormFactor();
const canHover = computed(() => formFactor.value.canHover);

// 卡片 / 紧凑表格 / 完整表格按面板自身宽度选择：同样的视口宽度可能是手机、竖屏 iPad 或窄窗口桌面，
// 只有面板宽度能说明表格放不放得下。不支持 ResizeObserver 时退回原先的 760px 视口断点。
const paneRef = ref<HTMLElement | null>(null);
const layoutTier = ref<GradesLayoutTier>(fallbackLayoutTier());
const isMobile = computed(() => layoutTier.value === "cards");
let resizeObserver: ResizeObserver | null = null;
let mql: MediaQueryList | null = null;

function fallbackLayoutTier(): GradesLayoutTier {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "full";
  return window.matchMedia(GRADES_CARDS_FALLBACK_QUERY).matches ? "cards" : "full";
}

function measurePane(width = paneRef.value?.clientWidth ?? 0) {
  layoutTier.value = gradesLayoutTier(width, layoutTier.value);
}

function onMqlChange(e: MediaQueryListEvent) {
  layoutTier.value = e.matches ? "cards" : "full";
}

onMounted(() => {
  disposed = false;
  if (typeof window === "undefined") return;
  if (typeof ResizeObserver === "function" && paneRef.value) {
    // 先同步量一次，首帧就是正确的布局。
    measurePane();
    resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      measurePane(entry?.contentRect.width ?? 0);
    });
    resizeObserver.observe(paneRef.value);
    return;
  }
  if (typeof window.matchMedia !== "function") return;
  mql = window.matchMedia(GRADES_CARDS_FALLBACK_QUERY);
  layoutTier.value = mql.matches ? "cards" : "full";
  mql.addEventListener?.("change", onMqlChange);
});
onBeforeUnmount(() => {
  disposed = true;
  loadSeq += 1;
  loading.value = false;
  resizeObserver?.disconnect();
  resizeObserver = null;
  mql?.removeEventListener?.("change", onMqlChange);
  mql = null;
});

watch(() => props.data, (v) => {
  parsed.value = normalizeParsedGrades(v?.parsed ?? null);
  if (v?.parsed) loadError.value = "";
}, { immediate: true });
watch(() => props.loading, (v) => { loading.value = Boolean(v); }, { immediate: true });

function scoreToGpa(score?: string): number | undefined {
  const raw = String(score ?? "").trim();
  if (!raw) return undefined;
  const level = raw.replace(/\s+/g, "");
  const levelMap: Record<string, number> = {
    优秀: 4.5,
    优: 4.5,
    良好: 3.5,
    良: 3.5,
    中等: 2.5,
    中: 2.5,
    及格: 1.5,
    合格: 1.5,
    通过: 1.5,
    不及格: 0,
    不合格: 0,
    不通过: 0,
    未通过: 0,
  };
  if (Object.prototype.hasOwnProperty.call(levelMap, level)) return levelMap[level];

  const scoreNum = parseFloat(raw);
  if (!Number.isFinite(scoreNum)) return undefined;
  if (scoreNum < 60) return 0;
  const gpa = (scoreNum - 50) / 10;
  return Math.min(5, Math.max(0, Math.round(gpa * 100) / 100));
}

function normalizeGradeRow(row: GradeRow): GradeRow {
  if (isPendingFinalGrade(row)) return { ...row, gpa: undefined, pendingFinal: true };
  return { ...row, gpa: transcriptGradePoint(row) ?? scoreToGpa(row.score), pendingFinal: false };
}

function normalizeParsedGrades(data: any) {
  if (!data || !Array.isArray(data.list)) return data;
  // 学校成绩页偶尔会返回同一学期、同一课程代码的重复行。列表展示与
  // 电子成绩单统计使用同一去重口径，避免重复行仍出现在页面中；不同
  // 学期或不同课程代码的同名课程仍分别保留。
  const displayRows = collapseTranscriptGrades(data.list as GradeRow[]);
  return {
    ...data,
    list: displayRows.map((row, index) => {
      const normalized = normalizeGradeRow(row);
      return { ...normalized, statKey: makeCourseKey(normalized, index) };
    }),
  };
}

function makeCourseKey(row: GradeRow, index: number) {
  return [
    row.semester ?? "",
    row.courseCode ?? "",
    row.courseName ?? "",
    row.score ?? "",
    row.credits ?? "",
    row.examType ?? "",
    index,
  ].join("||");
}

function courseKey(row: GradeRow) {
  return row.statKey || [
    row.semester ?? "",
    row.courseCode ?? "",
    row.courseName ?? "",
    row.score ?? "",
    row.credits ?? "",
    row.examType ?? "",
  ].join("||");
}

function orderedKeys(rows: GradeRow[] = parsed.value?.list ?? []) {
  return rows.map(courseKey);
}

function commitSelection(keys: string[]) {
  const known = new Set(orderedKeys());
  selectedCourseKeys.value = Array.from(new Set(keys)).filter((key) => known.has(key));
}

function pruneSelection() {
  commitSelection(selectedCourseKeys.value);
  if (!selectedCourseKeys.value.length && statMode.value !== "all") statMode.value = "all";
}

watch(() => parsed.value?.list, pruneSelection);

/** 数据里出现过的全部课程性质（含空字符串过滤）— 动态生成 */
const attrOptions = computed<string[]>(() => {
  if (!parsed.value) return [];
  const s = new Set<string>();
  for (const g of parsed.value.list as GradeRow[]) {
    if (g.courseAttr) s.add(g.courseAttr);
  }
  return Array.from(s).sort();
});

/** 应用了筛选条件后的列表 */
const filteredList = computed<GradeRow[]>(() => {
  if (!parsed.value) return [];
  const kw = keyword.value.trim().toLowerCase();
  return (parsed.value.list as GradeRow[]).filter((g) => {
    if (semesterFilter.value.length && !semesterFilter.value.includes(g.semester ?? "")) return false;
    if (attrFilter.value.length && !attrFilter.value.includes(g.courseAttr ?? "")) return false;
    if (kw) {
      const hit =
        g.courseName.toLowerCase().includes(kw) ||
        (g.courseCode ?? "").toLowerCase().includes(kw) ||
        (g.examType ?? "").toLowerCase().includes(kw);
      if (!hit) return false;
    }
    return true;
  });
});

const filteredKeySet = computed(() => new Set(filteredList.value.map(courseKey)));
const selectedFilteredCount = computed(() => selectedCourseKeys.value.filter((key) => filteredKeySet.value.has(key)).length);
const hiddenSelectedCount = computed(() => Math.max(0, selectedCourseKeys.value.length - selectedFilteredCount.value));
const selectionSummaryText = computed(() => {
  if (!selectedCourseKeys.value.length) return "未选择课程";
  if (!hiddenSelectedCount.value) return `已选 ${selectedFilteredCount.value} 门`;
  return `当前筛选内 ${selectedFilteredCount.value} 门，另有 ${hiddenSelectedCount.value} 门隐藏`;
});

const statSourceList = computed<GradeRow[]>(() => {
  const list = filteredList.value;
  if (statMode.value === "all") return list;
  const selected = new Set(selectedCourseKeys.value);
  if (statMode.value === "only") return list.filter((row) => selected.has(courseKey(row)));
  return list.filter((row) => !selected.has(courseKey(row)));
});

const statSummary = computed(() => transcriptGradeStats(statSourceList.value));
const statList = computed<GradeRow[]>(() => statSummary.value.rows);

const courseOptions = computed(() => {
  const selectable = filteredKeySet.value;
  const selected = new Set(selectedCourseKeys.value);
  return ((parsed.value?.list ?? []) as GradeRow[]).filter((row) => {
    const key = courseKey(row);
    return selectable.has(key) || selected.has(key);
  }).map((row) => {
    const meta = [
      row.semester || "未知学期",
      row.courseCode || "",
      typeof row.credits === "number" ? `${row.credits} 学分` : "",
      row.pendingFinal ? "期末未出" : row.score ? `成绩 ${row.score}` : "",
    ].filter(Boolean).join(" · ");
    return {
      key: courseKey(row),
      label: `${row.courseName} · ${meta}`,
      name: row.courseName,
      meta,
    };
  });
});

const groupedBySem = computed(() => {
  const m: Record<string, GradeRow[]> = {};
  const list = filteredList.value;
  const semesters = Array.from(new Set(list.map((g) => g.semester))).sort().reverse();
  for (const s of semesters) m[s] = [];
  for (const g of list) (m[g.semester || "未知学期"] ??= []).push(g);
  for (const s of Object.keys(m)) {
    m[s] = sortGradeRows(sortRowsByPublishedScore(m[s]), gradeSort.value);
  }
  return m;
});

function semCredits(rows: GradeRow[]) {
  return transcriptGradeStats(rows).credits;
}
function semGpa(rows: GradeRow[]) {
  return transcriptGradeStats(rows).gpa;
}
function semCount(rows: GradeRow[]) {
  return transcriptGradeStats(rows).rows.length;
}

const statGpa = computed(() => {
  return statSummary.value.gpa;
});

const statCredits = computed(() => {
  return statSummary.value.credits;
});

const compactStatsText = computed(() => {
  const parts = [`${filteredList.value.length}/${parsed.value?.list?.length ?? 0} 门`];
  if (statCredits.value) parts.push(`${statCredits.value.toFixed(1)} 学分`);
  if (statList.value.length && statCredits.value) parts.push(`GPA ${statGpa.value.toFixed(2)}`);
  return parts.join(" · ");
});

function activateSelectionMode() {
  if (selectedCourseKeys.value.length && statMode.value === "all") statMode.value = "only";
  if (!selectedCourseKeys.value.length && statMode.value !== "all") statMode.value = "all";
}

function selectAllCourses() {
  commitSelection(orderedKeys());
  activateSelectionMode();
}

function selectFilteredCourses() {
  commitSelection(orderedKeys(filteredList.value));
  activateSelectionMode();
}

function invertFilteredCourses() {
  const selected = new Set(selectedCourseKeys.value);
  for (const key of filteredKeySet.value) {
    if (selected.has(key)) selected.delete(key);
    else selected.add(key);
  }
  commitSelection(orderedKeys().filter((key) => selected.has(key)));
  activateSelectionMode();
}

function clearSelection() {
  selectedCourseKeys.value = [];
  statMode.value = "all";
}

function isCourseSelected(row: unknown) {
  return selectedCourseKeys.value.includes(courseKey(row as GradeRow));
}

function toggleCourse(row: unknown, checked: string | number | boolean) {
  const grade = row as GradeRow;
  const key = courseKey(grade);
  const next = new Set(selectedCourseKeys.value);
  if (Boolean(checked)) next.add(key);
  else next.delete(key);
  commitSelection(orderedKeys().filter((item) => next.has(item)));
  activateSelectionMode();
}

function hasPublishedScore(row: GradeRow) {
  return Boolean(String(row.score ?? "").trim());
}

function compactCourseMeta(row: GradeRow) {
  return [row.courseCode, row.hours ? `${row.hours} 学时` : "", row.courseAttr, row.examType].filter(Boolean).join(" · ");
}

function componentScore(score?: string, weight?: string) {
  const value = String(score ?? "").trim();
  const ratio = String(weight ?? "").trim();
  if (!value) return "—";
  return ratio ? `${value} · ${ratio}` : value;
}

function readGradeSort(): GradeSort {
  try {
    const saved = localStorage.getItem(GRADE_SORT_KEY);
    return gradeSortOptions.some((option) => option.value === saved) ? saved as GradeSort : "default";
  } catch {
    return "default";
  }
}

/** 排序用的分数：百分制直接用；「优秀」「良好」这类按绩点折回百分制；还没出或期末未出的排最后。 */
function sortScore(row: GradeRow) {
  if (row.pendingFinal || !hasPublishedScore(row)) return null;
  if (typeof row.scoreNum === "number" && Number.isFinite(row.scoreNum)) return row.scoreNum;
  return typeof row.gpa === "number" ? 50 + row.gpa * 10 : null;
}

/** 每个学期里按所选方式排；分数相同的保持原来的先后。 */
function sortGradeRows(rows: GradeRow[], mode: GradeSort) {
  if (mode === "default") return rows;
  const value = (row: GradeRow) => (mode === "credits-desc" ? (row.credits ?? null) : sortScore(row));
  const direction = mode === "score-asc" ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, key: value(row) }))
    .sort((a, b) => {
      if (a.key === null || b.key === null) return a.key === b.key ? a.index - b.index : a.key === null ? 1 : -1;
      return (a.key - b.key) * direction || a.index - b.index;
    })
    .map(({ row }) => row);
}

function sortRowsByPublishedScore(rows: GradeRow[]) {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => Number(hasPublishedScore(b.row)) - Number(hasPublishedScore(a.row)) || a.index - b.index)
    .map(({ row }) => row);
}

function scoreText(row: GradeRow) {
  if (row.pendingFinal) return "期末未出";
  return row.score || "—";
}

function pendingNote(row: GradeRow) {
  return `教务暂按已出部分折算为 ${row.score}，不是最终成绩，不计入 GPA`;
}

function scoreColor(row: GradeRow) {
  if (row.pendingFinal) return "var(--cpu-text-muted)";
  const n = row.scoreNum;
  if (n === null) return "var(--cpu-text)";
  if (n >= 85) return "var(--cpu-success)";
  if (n >= 60) return "var(--cpu-text)";
  return "var(--cpu-danger)";
}
function gpaColor(g?: number) {
  if (g === undefined) return "var(--cpu-text-muted)";
  if (g >= 4.0) return "var(--cpu-success)";  // ≥ 90 分
  if (g >= 1.0) return "var(--cpu-text)";  // ≥ 60 分
  return "var(--cpu-danger)";                 // 不及格
}

function attrTagType(attr?: string): "success" | "warning" | "info" | "primary" | "danger" {
  if (!attr) return "info";
  if (/必修/.test(attr)) return "danger";
  if (/限选|限定选修/.test(attr)) return "warning";
  if (/任选|公选|通识/.test(attr)) return "success";
  if (/选修/.test(attr)) return "primary";
  return "info";
}

async function reload() {
  if (disposed) return;
  const seq = ++loadSeq;
  loading.value = true;
  loadError.value = "";
  try {
    const result = await jwxt.withSessionRetry(() => jwxtApi.grades(undefined, { silent: true }));
    if (!disposed && seq === loadSeq) parsed.value = normalizeParsedGrades(result.parsed);
  } catch (error) {
    if (!disposed && seq === loadSeq) loadError.value = requestMessage(error) || "成绩加载失败，请稍后重试";
  } finally {
    if (!disposed && seq === loadSeq) loading.value = false;
  }
}

function requestMessage(error: unknown) {
  return error instanceof Error ? error.message : "";
}
</script>

<style scoped>
.grades-pane { display: flex; flex-direction: column; gap: 12px; }
.ctrl-bar { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; }
.ctrl-left {
  display: grid;
  grid-template-columns: minmax(130px, 150px) minmax(170px, 220px) minmax(150px, 190px);
  gap: 10px;
  align-items: end;
  min-width: 0;
}
.ctrl-right { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.sort-select { width: 128px; }
.filter-field {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.filter-field :deep(.el-select),
.filter-field :deep(.el-input) {
  width: 100%;
}
.filter-field :deep(.el-select .el-select__wrapper),
.filter-field :deep(.el-input .el-input__wrapper) {
  min-height: 36px;
}
.lbl { font-size: var(--cpu-fs-xs); color: var(--cpu-text-secondary); }
.stat { font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); }
.stat b { color: var(--cpu-primary); font-size: var(--cpu-fs-m); }
.mobile-stat { display: none; }
.desktop-stat { display: none; }
.grade-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 0 0 16px; }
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
.grade-summary .is-accent { border-color: var(--cpu-border-soft); background: var(--cpu-primary-soft); }
.grade-summary .is-accent dd { color: var(--cpu-primary); }
/* 卡片布局在筛选栏里显示紧凑统计，不再重复这一排统计卡片。 */
.grades-pane.is-cards .grade-summary { display: none; }
.hint-button { padding: 0; cursor: help; }
.hint-icon { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-m); }
.course-cell-meta {
  display: block;
  margin-top: 2px;
  color: var(--cpu-text-muted);
  font-size: var(--cpu-fs-xs);
  line-height: 1.4;
}
code { background: rgba(255,255,255,0.12); padding: 1px 4px; border-radius: var(--cpu-radius-s); }

.gpa-tool {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-card);
}

.calc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.calc-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.calc-title b {
  color: var(--cpu-text);
  font-size: var(--cpu-fs-m);
}

.calc-title span {
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
}

.calc-mode-switch {
  display: inline-grid;
  grid-template-columns: repeat(3, minmax(72px, 1fr));
  gap: 2px;
  flex: 0 0 auto;
  padding: 3px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-m);
  background: var(--cpu-surface-subtle);
}

.calc-mode-btn {
  min-width: 0;
  height: 30px;
  border: 0;
  border-radius: var(--cpu-radius-s);
  background: transparent;
  color: var(--cpu-text-secondary);
  font: inherit;
  font-size: var(--cpu-fs-s);
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;
}

.calc-mode-btn:hover:not(:disabled) {
  color: var(--cpu-primary);
}

.calc-mode-btn.active {
  background: var(--cpu-card);
  color: var(--cpu-primary);
}

.calc-mode-btn:focus-visible {
  outline: 2px solid var(--cpu-primary-soft);
  outline-offset: 2px;
}

.calc-mode-btn:disabled {
  color: var(--cpu-text-muted);
  cursor: not-allowed;
}

.calc-controls {
  display: grid;
  grid-template-columns: minmax(260px, 1fr) auto;
  gap: 10px;
  align-items: end;
}

.quick-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.quick-actions :deep(.el-button) {
  margin-left: 0;
}

.course-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.course-option span {
  min-width: 0;
  overflow: hidden;
  color: var(--cpu-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.course-option small {
  flex: 0 0 auto;
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  white-space: nowrap;
}

.pane-alert {
  margin-bottom: 12px;
}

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
.sem-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 0 0 8px;
}
.sem-head h3 { margin: 0; font-size: var(--cpu-fs-m); color: var(--cpu-primary); font-weight: 500; }
.sem-sum { font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); }
.table-scroll {
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
/* 不再强制 1060px：紧凑表格只保留放得下的列，完整表格只在面板足够宽时使用。 */
.mobile-grade-list { display: none; }

.grade-card {
  position: relative;
  padding: 14px;
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-card);
}

.grade-main {
  min-width: 0;
}

.grade-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.grade-card-top :deep(.el-checkbox) {
  height: auto;
}

.grade-card-top :deep(.el-checkbox__label) {
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
}

.course-title {
  color: var(--cpu-text);
  font-size: var(--cpu-fs-m);
  font-weight: 500;
  line-height: 1.45;
}

.course-sub,
.grade-detail {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-top: 7px;
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
  line-height: 1.4;
}

.score-badges {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}

.score-pill {
  border-radius: var(--cpu-radius-s);
  background: var(--cpu-surface-subtle);
  padding: 7px 8px;
  text-align: center;
  font-size: var(--cpu-fs-s);
  font-weight: 700;
}

.pending-note {
  margin-top: 7px;
  color: var(--cpu-text-muted);
  font-size: var(--cpu-fs-xs);
  line-height: 1.45;
}

.grade-tag {
  flex: 0 1 auto;
  max-width: 112px;
}

/* 卡片布局（面板窄于表格时）：由面板上的 is-cards 类驱动，而不是视口宽度。 */
.grades-pane.is-cards .ctrl-bar {
  align-items: stretch;
  flex-direction: column;
  gap: 10px;
}

.grades-pane.is-cards .ctrl-left {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.grades-pane.is-cards .ctrl-left .wide {
  grid-column: auto;
}

.grades-pane.is-cards .ctrl-left .keyword-filter {
  grid-column: 1 / -1;
}

.grades-pane.is-cards .filter-field {
  gap: 3px;
}

.grades-pane.is-cards .ctrl-right {
  width: 100%;
  justify-content: space-between;
  gap: 8px;
  line-height: 1.4;
}

.grades-pane.is-cards .desktop-stat {
  display: none;
}

.grades-pane.is-cards .mobile-stat {
  display: inline-flex;
  align-items: center;
  min-width: 0;
  padding: 0;
  background: transparent;
  white-space: nowrap;
}

.grades-pane.is-cards .gpa-tool {
  gap: 8px;
  padding: 10px;
  background: var(--cpu-surface-subtle);
}

.grades-pane.is-cards .calc-head,
.grades-pane.is-cards .calc-controls {
  align-items: stretch;
  grid-template-columns: 1fr;
}

.grades-pane.is-cards .course-picker {
  display: none;
}

.grades-pane.is-cards .calc-head {
  flex-direction: column;
}

.grades-pane.is-cards .calc-mode-switch {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  width: 100%;
}

.grades-pane.is-cards .calc-mode-btn {
  height: 40px;
  padding-inline: 4px;
  font-size: var(--cpu-fs-s);
}

.grades-pane.is-cards .quick-actions {
  justify-content: flex-start;
}

.grades-pane.is-cards .quick-actions :deep(.el-button) {
  flex: 1 1 calc(50% - 4px);
  min-width: 0;
}

.grades-pane.is-cards .sem-head {
  align-items: baseline;
  flex-direction: row;
  gap: 8px;
}

.grades-pane.is-cards .sem-sum {
  text-align: right;
}

.grades-pane.is-cards .table-scroll { display: none; }

.grades-pane.is-cards .mobile-grade-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
}

@media (max-width: 430px) {
  .grade-card {
    padding: 12px;
    border-radius: var(--cpu-radius-m);
  }
}

@media (max-width: 380px) {
  /* 与上面的 is-cards 规则同等优先级，才能在最窄的屏幕上覆盖它们。 */
  .grades-pane.is-cards .ctrl-left {
    grid-template-columns: 1fr;
  }
  .grades-pane.is-cards .ctrl-left .keyword-filter {
    grid-column: auto;
  }
  .score-badges {
    grid-template-columns: 1fr;
  }
  .grade-tag {
    max-width: none;
  }
}
</style>
