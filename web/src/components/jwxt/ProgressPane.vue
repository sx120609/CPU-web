<template>
  <div class="progress-pane" v-loading="loading">
    <div class="data-note">
      <span>以下信息整理自教务系统，最终请以学校和学院通知为准。</span>
    </div>

    <!-- 总览大卡 -->
    <div v-if="parsed" class="overall">
      <div class="overall-main">
        <div class="big-num">{{ totalEarned.toFixed(1) }}</div>
        <div class="big-lbl">已获得学分</div>
      </div>
      <div class="overall-bar-wrap">
        <div class="overall-bar-info">
          <span>已获得 <b>{{ totalEarned.toFixed(1) }}</b></span>
          <span v-if="totalRequired > 0">已要求 <b>{{ totalRequired.toFixed(1) }}</b></span>
          <span v-if="totalLeft > 0" class="warn">未获得 <b>{{ totalLeft.toFixed(1) }}</b></span>
          <span v-if="totalRequired > 0">· 进度 <b>{{ overallPercent }}%</b></span>
        </div>
        <el-progress
          v-if="totalRequired > 0"
          :percentage="overallPercent"
          :status="overallStatus"
          :stroke-width="10"
          :show-text="false"
        />
        <div class="overall-detail">
          <span class="dim-pill must">
            必修 {{ earnedMustFinal.toFixed(1) }}<template v-if="mustRequiredFinal > 0"> / {{ mustRequiredFinal.toFixed(1) }}</template>
          </span>
          <span class="dim-pill opt">
            选修 {{ parsed.totals.earnedOpt.toFixed(1) }}<span v-if="parsed.totals.requiredOpt > 0"> / {{ parsed.totals.requiredOpt.toFixed(1) }}</span>
          </span>
          <span v-if="parsed.uncompleted?.length" class="dim-pill warn-pill">
            待修必修 {{ parsed.uncompleted.length }} 门 · {{ totalUncompletedCredits.toFixed(1) }} 学分
          </span>
        </div>
      </div>
    </div>

    <!-- 学业体检（南医教务的学业体检单）：绩点、四级、不及格课程和毕业／学位条件 -->
    <section v-if="checkup" class="checkup-card" aria-label="学业体检">
      <header class="checkup-head">
        <h3>学业体检</h3>
        <span v-if="checkup.asOf" class="checkup-asof">截至 {{ checkup.asOf }}</span>
      </header>
      <div class="checkup-stats">
        <div v-for="item in checkupStats" :key="item.label" class="checkup-stat" :class="{ 'is-warn': item.warn }">
          <span class="checkup-value">{{ item.value }}</span>
          <span class="checkup-label">{{ item.label }}</span>
        </div>
      </div>
      <div v-if="checkup.failed?.length" class="checkup-failed">
        <h4>不及格课程</h4>
        <ul>
          <li v-for="row in checkup.failed" :key="`${row.semester}-${row.courseCode || row.courseName}`">
            <span>{{ row.courseName }}</span>
            <span class="checkup-meta">{{ [row.semester, row.attr, row.credits !== undefined ? `${row.credits} 学分` : "", row.bestScore ? `最高 ${row.bestScore}` : ""].filter(Boolean).join(" · ") }}</span>
          </li>
        </ul>
      </div>
      <details v-if="checkup.graduationRules?.length || checkup.degreeRules?.length" class="checkup-rules">
        <summary>毕业与学位条件</summary>
        <template v-if="checkup.graduationRules?.length">
          <h4>毕业基本要求</h4>
          <p v-for="(rule, index) in checkup.graduationRules" :key="`g-${index}`">{{ rule }}</p>
        </template>
        <template v-if="checkup.degreeRules?.length">
          <h4>学位授予基本条件</h4>
          <p v-for="(rule, index) in checkup.degreeRules" :key="`d-${index}`">{{ rule }}</p>
        </template>
      </details>
    </section>

    <!-- 课程体系学分卡片 -->
    <div v-if="summaryCards.length" class="summary">
      <div v-for="s in summaryCards" :key="s.name" class="summary-card">
        <div class="card-title">{{ s.name }}</div>
        <div class="card-stat">
          <span class="big">{{ s.earned.toFixed(1) }}</span>
          <template v-if="s.required > 0">
            <span class="sep">/</span>
            <span class="goal">{{ s.required.toFixed(1) }}</span>
          </template>
          <span class="lbl">学分</span>
        </div>
        <el-progress
          v-if="s.required > 0"
          :percentage="percent(s.earned, s.required)"
          :status="progressStatus(s.earned, s.required)"
          :stroke-width="6"
        />
        <div v-else class="card-note">暂无要求学分数据</div>
        <div class="card-detail">
          <span v-if="s.required > 0">{{ s.kind }} {{ s.earned.toFixed(1) }}/{{ s.required.toFixed(1) }}</span>
          <span v-else>{{ s.kind }} {{ s.earned.toFixed(1) }}</span>
          <span v-if="s.extra">{{ s.extra }}</span>
          <span v-if="s.left > 0" class="left-warn">还差 {{ s.left.toFixed(1) }}</span>
        </div>
      </div>
    </div>

    <!-- 未完成必修课程（最关键的） -->
    <el-card v-if="parsed?.uncompleted?.length" class="block" shadow="never">
      <template #header>
        <div class="block-head">
          <h3 class="title warn"><AppIcon name="warning" /> 未完成必修课程</h3>
          <span class="cnt">{{ parsed.uncompleted.length }} 门 · {{ totalUncompletedCredits.toFixed(1) }} 学分</span>
        </div>
      </template>
      <div class="course-card-list">
        <article v-for="row in parsed.uncompleted" :key="`todo-${row.courseCode || row.courseName}-${row.semester}`" class="course-card">
          <div class="course-card-head">
            <div>
              <b>{{ row.courseName }}</b>
              <span>{{ row.semester || "未知学期" }}<template v-if="row.courseCode"> · {{ row.courseCode }}</template></span>
            </div>
            <el-tag v-if="row.score === '未通过'" type="info" size="small">未通过</el-tag>
            <el-tag v-else-if="row.score" type="danger" size="small">{{ row.score }}</el-tag>
            <span v-else class="cpu-muted">未修</span>
          </div>
          <div class="course-card-meta">
            <span v-if="row.credits">{{ row.credits }} 学分</span>
            <span v-if="row.hours">{{ row.hours }} 学时</span>
            <span v-if="row.attr">{{ row.attr }}</span>
          </div>
        </article>
      </div>
      <div class="table-scroll">
        <el-table :data="parsed.uncompleted" stripe size="small" max-height="500">
          <el-table-column prop="semester" label="学期" width="120" />
          <el-table-column v-if="!isMobile" prop="courseCode" label="课程编号" width="120" />
          <el-table-column prop="courseName" label="课程名称" min-width="200" />
          <el-table-column v-if="!isMobile" prop="credits" label="学分" width="70" align="right" />
          <el-table-column v-if="!isMobile" prop="hours" label="学时" width="70" align="right" />
          <el-table-column prop="attr" label="性质" width="80" />
          <el-table-column label="成绩" width="100">
            <template #default="{ row }">
              <el-tag v-if="row.score === '未通过'" type="info" size="small">未通过</el-tag>
              <el-tag v-else-if="row.score" type="danger" size="small">{{ row.score }}</el-tag>
              <span v-else class="cpu-muted">未修</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </el-card>

    <!-- 已完成必修课程 -->
    <el-card v-if="parsed?.completed?.length" class="block" shadow="never">
      <template #header>
        <div class="block-head">
          <h3 class="title ok"><AppIcon name="success" /> 已完成必修课程</h3>
          <span class="cnt">{{ parsed.completed.length }} 门 · {{ totalCompletedCredits.toFixed(1) }} 学分</span>
        </div>
      </template>
      <div class="course-card-list">
        <article v-for="row in parsed.completed" :key="`done-${row.courseCode || row.courseName}-${row.semester}`" class="course-card">
          <div class="course-card-head">
            <div>
              <b>{{ row.courseName }}</b>
              <span>{{ row.semester || "未知学期" }}<template v-if="row.courseCode"> · {{ row.courseCode }}</template></span>
            </div>
            <strong :style="{ color: scoreColor(row.score) }">{{ row.score || "—" }}</strong>
          </div>
          <div class="course-card-meta">
            <span v-if="row.credits">{{ row.credits }} 学分</span>
            <span v-if="row.hours">{{ row.hours }} 学时</span>
            <span v-if="row.attr">{{ row.attr }}</span>
          </div>
        </article>
      </div>
      <div class="table-scroll">
        <el-table :data="parsed.completed" stripe size="small" max-height="500">
          <el-table-column prop="semester" label="学期" width="120" />
          <el-table-column v-if="!isMobile" prop="courseCode" label="课程编号" width="120" />
          <el-table-column prop="courseName" label="课程名称" min-width="200" />
          <el-table-column v-if="!isMobile" prop="credits" label="学分" width="70" align="right" />
          <el-table-column v-if="!isMobile" prop="hours" label="学时" width="70" align="right" />
          <el-table-column prop="attr" label="性质" width="80" />
          <el-table-column label="成绩" width="80" align="right">
            <template #default="{ row }">
              <span :style="{ color: scoreColor(row.score) }">{{ row.score }}</span>
            </template>
          </el-table-column>
        </el-table>
      </div>
    </el-card>

    <el-empty v-if="parsed && !parsed.summary?.length && !parsed.completed?.length" description="没有学业完成数据" />
  </div>
</template>

<script setup lang="ts">
import AppIcon from "@/components/common/AppIcon.vue";
import { ref, computed, watch, onMounted, onBeforeUnmount } from "vue";

const props = defineProps<{ data: any; loading?: boolean }>();
const parsed = ref<any>(props.data?.parsed ?? null);
const loading = ref(props.loading ?? false);

/** 南医学业体检单里的数字；药大的学业数据没有这一块。 */
const checkup = computed(() => parsed.value?.checkup ?? null);
const checkupStats = computed(() => {
  const value = checkup.value;
  if (!value) return [];
  const fixed = (n: unknown, digits = 2) => (typeof n === "number" ? n.toFixed(digits) : "—");
  return [
    { label: "核心课程绩点", value: fixed(value.coreGpa), warn: typeof value.coreGpa === "number" && value.coreGpa < 2 },
    { label: "必修课程绩点", value: fixed(value.requiredGpa), warn: false },
    { label: "学业总评", value: fixed(value.overallScore), warn: false },
    { label: "四级成绩", value: typeof value.cet4 === "number" ? String(Math.round(value.cet4)) : "—", warn: typeof value.cet4 === "number" && value.cet4 < 425 },
    { label: "不及格必修", value: typeof value.failedCount === "number" ? `${value.failedCount} 门` : "—", warn: Number(value.failedCount) > 0 },
    { label: "任选课学分", value: typeof value.electiveCredits === "number" ? String(value.electiveCredits) : "—", warn: false },
    { label: "处分记录", value: typeof value.punishments === "number" ? `${value.punishments} 次` : "—", warn: Number(value.punishments) > 0 },
  ];
});

const isMobile = ref(false);
let mql: MediaQueryList | null = null;
function onMqlChange(e: MediaQueryListEvent) {
  isMobile.value = e.matches;
}
onMounted(() => {
  if (typeof window === "undefined" || !window.matchMedia) return;
  mql = window.matchMedia("(max-width: 760px)");
  isMobile.value = mql.matches;
  mql.addEventListener?.("change", onMqlChange);
});
onBeforeUnmount(() => {
  mql?.removeEventListener?.("change", onMqlChange);
  mql = null;
});

watch(() => props.data, (v) => { parsed.value = v?.parsed ?? null; }, { immediate: true });
watch(() => props.loading, (v) => { loading.value = Boolean(v); }, { immediate: true });

const totalEarned = computed(() => {
  if (!parsed.value) return 0;
  return earnedMustFinal.value + earnedOptFinal.value;
});

/** 必修要求总学分 —— 学校汇总表通常填 0，但我们有「已完成 + 未完成必修」两个完整表，自己加 */
const mustRequiredDerived = computed(() => {
  return totalCompletedCredits.value + totalUncompletedCredits.value;
});

/** 必修已获学分 —— 学校汇总表可能漏算，优先使用「已完成必修课程」明细合计 */
const earnedMustFinal = computed(() => {
  if (!parsed.value) return 0;
  return totalCompletedCredits.value > 0 ? totalCompletedCredits.value : (parsed.value.totals.earnedMust ?? 0);
});

/** 选修已获学分 —— 学业完成页没有选修明细，使用课程体系汇总表的选修已获合计 */
const earnedOptFinal = computed(() => {
  if (!parsed.value) return 0;
  return (parsed.value.summary ?? []).reduce((sum: number, s: any) => sum + (s.earnedOpt ?? 0), 0);
});

const totalRequired = computed(() => {
  if (!parsed.value) return 0;
  const t = parsed.value.totals;
  const reqMust = (t.requiredMust ?? 0) || mustRequiredDerived.value; // 学校填了用学校，没填就用衍生
  return reqMust + (t.requiredOpt ?? 0);
});

const totalLeft = computed(() => {
  return Math.max(0, totalRequired.value - totalEarned.value);
});

const mustRequiredFinal = computed(() => {
  const t = parsed.value?.totals;
  return (t?.requiredMust && t.requiredMust > 0) ? t.requiredMust : mustRequiredDerived.value;
});

const overallPercent = computed(() => {
  if (totalRequired.value <= 0) return 0;
  return Math.min(100, Math.round((totalEarned.value / totalRequired.value) * 100));
});

const overallStatus = computed<"success" | "warning" | "exception" | "">(() => {
  if (totalRequired.value <= 0) return "";
  const p = totalEarned.value / totalRequired.value;
  if (p >= 1) return "success";
  if (p >= 0.5) return "warning";
  return "exception";
});

const totalUncompletedCredits = computed(() => {
  return (parsed.value?.uncompleted ?? []).reduce((s: number, c: any) => s + (c.credits ?? 0), 0);
});
const totalCompletedCredits = computed(() => {
  return (parsed.value?.completed ?? []).reduce((s: number, c: any) => s + (c.credits ?? 0), 0);
});

const summaryCards = computed(() => {
  if (!parsed.value) return [];
  const mustLeft = Math.max(0, mustRequiredFinal.value - earnedMustFinal.value);
  const cards = [{
    name: "必修课程",
    kind: "必修",
    earned: earnedMustFinal.value,
    required: mustRequiredFinal.value,
    left: mustLeft,
    extra: parsed.value.uncompleted?.length ? `待修 ${parsed.value.uncompleted.length} 门` : "",
  }];

  for (const row of parsed.value.summary ?? []) {
    const earned = row.earnedOpt ?? 0;
    const required = (row.requiredOpt ?? 0) || ((row.leftOpt ?? 0) > 0 ? earned + (row.leftOpt ?? 0) : 0);
    if (!/选修/.test(row.name) && required <= 0 && earned <= 0) continue;
    if (required <= 0 && earned <= 0) continue;
    cards.push({
      name: row.name,
      kind: "选修",
      earned,
      required,
      left: Math.max(0, required - earned),
      extra: "",
    });
  }

  return cards;
});

function percent(earned: number, required: number): number {
  if (required <= 0) return earned > 0 ? 100 : 0;
  return Math.min(100, Math.round((earned / required) * 100));
}

function progressStatus(earned: number, required: number): "success" | "warning" | "exception" | "" {
  if (required <= 0 && earned > 0) return "success";
  if (required <= 0) return "";
  const p = earned / required;
  if (p >= 1) return "success";
  if (p >= 0.5) return "warning";
  return "exception";
}

function scoreColor(s: string) {
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return "var(--cpu-text-muted)";
  if (n >= 85) return "var(--cpu-success)";
  if (n >= 60) return "var(--cpu-text)";
  return "var(--cpu-danger)";
}
</script>

<style scoped lang="scss">
.progress-pane { display: flex; flex-direction: column; gap: 16px; container: progress-pane / inline-size; }

.data-note {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  border: 1px solid rgba(245, 158, 11, 0.34);
  border-radius: var(--cpu-radius-m);
  background: rgba(245, 158, 11, 0.12);
  color: var(--cpu-warn);
  font-size: var(--cpu-fs-xs);
  line-height: 1.6;
  padding: 10px 12px;
}
.data-note > :last-child { margin-left: auto; }

/* 学业体检 */
.checkup-card { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: var(--cpu-card); }
.checkup-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.checkup-head h3 { margin: 0; font-size: var(--cpu-fs-m); font-weight: 600; }
.checkup-asof { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.checkup-stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 8px; }
.checkup-stat { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border-radius: var(--cpu-radius-m); background: var(--cpu-bg-soft, rgba(127, 127, 127, 0.08)); }
.checkup-value { font-size: var(--cpu-fs-l); font-weight: 600; font-variant-numeric: tabular-nums; }
.checkup-label { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.checkup-stat.is-warn .checkup-value { color: var(--cpu-accent); }
.checkup-failed h4, .checkup-rules h4 { margin: 8px 0 4px; font-size: var(--cpu-fs-s); font-weight: 600; }
.checkup-failed ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; }
.checkup-failed li { display: flex; justify-content: space-between; gap: 8px; font-size: var(--cpu-fs-s); }
.checkup-meta { color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); }
.checkup-rules summary { cursor: pointer; color: var(--cpu-primary); font-size: var(--cpu-fs-s); }
.checkup-rules p { margin: 2px 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-xs); line-height: 1.6; }

/* 顶部总览大卡 */
.overall {
  display: flex;
  gap: 24px;
  padding: 24px 28px;
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-primary-dark);
  color: #fff;
  position: relative;
  overflow: hidden;
}
.overall::after {
  content: "";
  position: absolute;
  right: -50px;
  top: -50px;
  width: 200px;
  height: 200px;
  border-radius: 50%;
  background: none;
  pointer-events: none;
}
.overall-main {
  text-align: center;
  min-width: 140px;
  border-right: 1px solid rgba(255,255,255,0.2);
  padding-right: 20px;
  z-index: 1;
}
.big-num { font-size: 40px; font-weight: 700; line-height: 1; }
.big-lbl { font-size: var(--cpu-fs-s); opacity: 0.85; margin-top: 6px; }

.overall-bar-wrap { flex: 1; min-width: 0; z-index: 1; display: flex; flex-direction: column; gap: 8px; justify-content: center; }
.overall-bar-info {
  display: flex;
  gap: 18px;
  font-size: var(--cpu-fs-s);
  align-items: baseline;
  flex-wrap: wrap;
}
.overall-bar-info b { font-size: var(--cpu-fs-l); font-weight: 500; margin: 0 2px; }
.overall-bar-info .warn { color: #fef3c7; }
.overall-bar-info .warn b { color: #fde68a; }

.overall-detail { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
.dim-pill {
  background: rgba(255,255,255,0.15);
  border: 1px solid rgba(255,255,255,0.25);
  border-radius: var(--cpu-radius-l);
  padding: 3px 12px;
  font-size: var(--cpu-fs-xs);
}
.dim-pill.warn-pill {
  background: rgba(232, 163, 23, 0.25);
  border-color: rgba(232, 163, 23, 0.5);
  color: #fef3c7;
}

/* 课程体系卡片 */
.summary {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  gap: 12px;
}
.summary-card {
  background: var(--cpu-card);
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
  padding: 14px 16px;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.summary-card:hover { border-color: var(--cpu-primary); }

.card-title { font-size: var(--cpu-fs-s); color: var(--cpu-text-secondary); font-weight: 500; }
.card-stat {
  margin: 8px 0 10px;
  display: flex;
  align-items: baseline;
  gap: 4px;
}
.big { font-size: var(--cpu-fs-xl); font-weight: 700; color: var(--cpu-primary); line-height: 1; }
.sep { font-size: var(--cpu-fs-l); color: var(--cpu-text-muted); margin: 0 2px; }
.goal { font-size: var(--cpu-fs-l); color: var(--cpu-text-secondary); }
.lbl { font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); margin-left: 2px; }
.card-note { font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); padding: 4px 0; font-style: italic; }
.card-done {
  font-size: var(--cpu-fs-xs);
  color: var(--cpu-primary);
  padding: 4px 0;
  font-weight: 500;
}

.card-detail {
  margin-top: 8px;
  font-size: var(--cpu-fs-xs);
  color: var(--cpu-text-secondary);
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.card-detail .left-warn {
  color: var(--cpu-warn);
  background: rgba(245, 158, 11, 0.16);
  padding: 1px 6px;
  border-radius: var(--cpu-radius-s);
}

.block { border-radius: var(--cpu-radius-l); border: 1px solid var(--cpu-border-soft); }
.block-head { display: flex; justify-content: space-between; align-items: baseline; }
.title { margin: 0; font-size: var(--cpu-fs-m); font-weight: 500; }
.title.warn { color: var(--cpu-accent); }
.title.ok { color: var(--cpu-primary); }
.cnt { font-size: var(--cpu-fs-xs); color: var(--cpu-text-muted); }
.cpu-muted { color: var(--cpu-text-muted); }
.table-scroll {
  width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
.table-scroll :deep(.el-table) {
  min-width: 760px;
}
.course-card-list { display: none; }

.course-card {
  border: 1px solid var(--cpu-border-soft);
  border-radius: var(--cpu-radius-l);
  background: var(--cpu-card);
  padding: 12px;
}

.course-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.course-card-head b {
  display: block;
  color: var(--cpu-text);
  font-size: var(--cpu-fs-m);
  line-height: 1.45;
}

.course-card-head span {
  display: block;
  margin-top: 3px;
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
}

.course-card-head strong {
  flex-shrink: 0;
  font-size: var(--cpu-fs-m);
}

.course-card-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin-top: 10px;
  color: var(--cpu-text-secondary);
  font-size: var(--cpu-fs-xs);
}

// 卡片列表：视口不超过 760px 时（旧浏览器的兜底），或面板放不下卡片里 760px 的表格时
// （再加上 el-card 两侧 20px 内边距和边框）。按面板宽度判断，竖屏 iPad 等中等宽度下不再横向拖动表格。
@mixin progress-cards {
  .overall {
    border-radius: var(--cpu-radius-l);
    padding: 18px 16px;
    flex-direction: column;
    gap: 14px;
  }

  .overall-main {
    min-width: 0;
    text-align: left;
    border-right: none;
    border-bottom: 1px solid rgba(255,255,255,0.2);
    padding-right: 0;
    padding-bottom: 12px;
  }

  .big-num {
    font-size: 34px;
  }

  .overall-bar-info {
    gap: 8px;
    line-height: 1.6;
  }

  .summary {
    grid-template-columns: 1fr;
  }

  .block-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 4px;
  }

  :deep(.el-card__header),
  :deep(.el-card__body) {
    padding: 12px;
  }

  .table-scroll { display: none; }

  .course-card-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
}

@media (max-width: 760px) {
  .progress-pane {
    gap: 12px;
  }

  @include progress-cards;
}

// 容器查询不能作用于容器自身，所以面板的 gap 只在视口断点里收紧。
@container progress-pane (max-width: 801px) {
  @include progress-cards;
}

// iPadOS 15 (still served by the legacy iOS app) has no container queries, and a compact iPad at
// 820/834 px is wider than the 760 px fallback, so give it the cards from the layout decision instead.
@supports not (container-type: inline-size) {
  :where(html[data-cpu-layout="compact"]) {
    @include progress-cards;
  }
}
</style>
