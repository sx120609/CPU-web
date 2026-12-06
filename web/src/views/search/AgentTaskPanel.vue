<template>
  <section class="at">
    <header class="at-head">
      <button type="button" class="at-icon-btn" :aria-label="view === 'list' ? '回到对话' : '回到任务列表'" @click="goBack"><SjIcon name="back" /></button>
      <h2>{{ headTitle }}</h2>
      <span class="at-gap"></span>
      <button v-if="view === 'detail' && current && !isActive(current.status)" type="button" class="at-icon-btn" aria-label="删除这个任务" title="删除" :disabled="busy" @click="removeCurrent"><SjIcon name="trash" /></button>
      <button v-if="view !== 'new' && options?.enabled" type="button" class="at-pill" @click="openNew"><SjIcon name="plus" />新任务</button>
    </header>

    <div ref="bodyRef" class="at-body">
      <div class="at-inner">
        <p v-if="loadError" class="at-notice" role="alert">{{ loadError }}<button type="button" @click="reload">重试</button></p>

        <p v-else-if="!options" class="at-empty">正在读取…</p>

        <!-- ---------------------------------------------------------- 新任务 -->
        <form v-else-if="view === 'new'" class="at-new" @submit.prevent="create">
          <h3 class="at-title">交给拾间AI 一件事</h3>
          <p class="at-lead">它在后台一步步做：查你授权过的站内数据，借你的电脑上网查资料、把结果存成文件。做完在这里交成果，中途可以关掉页面。</p>
          <textarea
            ref="goalRef"
            v-model="goal"
            class="at-input"
            rows="4"
            maxlength="2000"
            aria-label="要做的事"
            placeholder="把要做的事写清楚：要查什么、整理成什么样、要不要存成文件"
          ></textarea>
          <div class="at-examples">
            <button v-for="example in examples" :key="example" type="button" @click="useExample(example)">{{ example }}</button>
          </div>

          <h4 class="at-label">这次最多用</h4>
          <div class="at-choices" role="radiogroup" aria-label="这次最多用多少次">
            <button
              v-for="choice in options.budgetChoices"
              :key="choice.units"
              type="button"
              role="radio"
              :aria-checked="budget === choice.units"
              :class="{ 'is-on': budget === choice.units }"
              @click="budget = choice.units"
            ><b>{{ choice.units }} 次</b><small>约 {{ choice.steps }} 步</small></button>
          </div>
          <p class="at-fine">按实际用量计次，最多用到这个上限，没用完的不扣；中途停止只算已经用掉的。</p>

          <ul class="at-facts">
            <li :class="options.node.online ? 'is-ok' : 'is-off'">
              <i></i>
              <span v-if="options.node.online">电脑已连接{{ options.node.deviceName ? `（${options.node.deviceName}）` : "" }}，可以上网查资料、存文件</span>
              <span v-else>电脑没有连接，这次只能用站内数据。要上网查资料，在桌面端“工具 → 拾间节点”里开启</span>
            </li>
            <li :class="options.quota.totalRemaining >= budget ? 'is-ok' : 'is-warn'">
              <i></i>
              <span>今日还剩 {{ options.quota.remaining }} 次，AI 点数 {{ options.quota.points }}<template v-if="options.quota.totalRemaining < budget">；不够这个上限，用完会先停下</template></span>
            </li>
          </ul>

          <div class="at-submit">
            <button type="submit" class="at-primary" :disabled="!canCreate">{{ busy ? "正在开始…" : "开始" }}</button>
            <span v-if="options.quota.totalRemaining < 1" class="at-fine">今天的额度和点数都用完了</span>
            <span v-else-if="options.openTasks >= options.maxOpenTasks" class="at-fine">已有 {{ options.openTasks }} 个任务在进行，等一个做完再开</span>
          </div>
        </form>

        <!-- ------------------------------------------------------------ 列表 -->
        <template v-else-if="view === 'list'">
          <div v-if="!options.enabled" class="at-empty">
            <p>任务功能暂未对你的账号开放。</p>
          </div>
          <div v-else-if="!tasks.length" class="at-empty">
            <h3 class="at-title">还没有任务</h3>
            <p>要做很多步的事交给任务：查资料、汇总、整理成文件。它在后台做，做完告诉你。</p>
            <button type="button" class="at-primary" @click="openNew">开一个任务</button>
          </div>
          <ul v-else class="at-list">
            <li v-for="task in tasks" :key="task.id">
              <button type="button" class="at-item" @click="openTask(task.id)">
                <i class="at-dot" :class="`is-${task.status}`"></i>
                <span class="at-item-copy">
                  <strong>{{ task.title || task.goal }}</strong>
                  <small>{{ statusText(task) }} · {{ usageText(task) }} · {{ relativeTime(task.updatedAt) }}</small>
                </span>
                <SjIcon name="chev" />
              </button>
            </li>
          </ul>
        </template>

        <!-- ------------------------------------------------------------ 详情 -->
        <template v-else-if="current">
          <p class="at-goal">{{ current.goal }}</p>

          <div class="at-state" :class="`is-${current.status}`">
            <span class="at-state-line">
              <i class="at-dot" :class="`is-${current.status}`"></i>
              <b>{{ statusText(current) }}</b>
              <span class="at-gap"></span>
              <span class="at-usage">{{ usageText(current) }}</span>
            </span>
            <span class="at-meter" aria-hidden="true"><i :style="{ width: `${usagePercent}%` }"></i></span>
            <p v-if="current.message">{{ current.message }}</p>
            <p v-else-if="current.status === 'queued'">排队中，马上开始。可以先关掉页面。</p>
          </div>

          <details v-if="steps.length" class="at-steps" :open="stepsOpen" @toggle="stepsOpen = ($event.target as HTMLDetailsElement).open">
            <summary>{{ isActive(current.status) ? "正在做" : "过程" }}（{{ toolStepCount }} 步）<SjIcon name="chev" /></summary>
            <ol>
              <li v-for="step in steps" :key="step.seq" :class="[`is-${step.status}`, `is-${step.kind}`]">
                <span class="at-step-mark"><SjIcon :name="stepIcon(step)" /></span>
                <span class="at-step-copy">{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></span>
              </li>
            </ol>
          </details>

          <article v-if="current.result" class="at-result">
            <slot name="result" :text="current.result"></slot>
            <div class="at-result-tools">
              <button type="button" @click="copyResult"><SjIcon :name="copied ? 'check' : 'copy'" />{{ copied ? "已复制" : "复制" }}</button>
              <button type="button" @click="downloadResult"><SjIcon name="down" />下载</button>
            </div>
          </article>

          <div v-if="current.artifacts.length" class="at-files">
            <h4 class="at-label">已存到电脑的工作文件夹</h4>
            <ul>
              <li v-for="file in current.artifacts" :key="file.name"><span>{{ file.name }}</span><small>{{ formatBytes(file.bytes) }}</small></li>
            </ul>
          </div>

          <div v-if="isActive(current.status)" class="at-actions">
            <button type="button" class="at-secondary" :disabled="busy" @click="stopCurrent">停止</button>
            <span class="at-fine">停止后只算已经用掉的次数</span>
          </div>

          <form v-else-if="canResume" class="at-resume" @submit.prevent="resumeCurrent">
            <h4 class="at-label">{{ current.status === "paused" ? "接着做" : "还要它做什么" }}</h4>
            <textarea
              v-model="followUp"
              class="at-input"
              rows="2"
              maxlength="1000"
              aria-label="补充要求"
              :placeholder="current.status === 'paused' ? '可以补一句要求，也可以直接接着做' : '例如：再补上 2024 年之后的文献，重新整理一份'"
            ></textarea>
            <div class="at-choices is-compact" role="radiogroup" aria-label="追加次数">
              <button type="button" role="radio" :aria-checked="addUnits === 0" :class="{ 'is-on': addUnits === 0 }" @click="addUnits = 0"><b>不追加</b><small>还剩 {{ formatUnits(headroom) }} 次</small></button>
              <button
                v-for="choice in addChoices"
                :key="choice"
                type="button"
                role="radio"
                :aria-checked="addUnits === choice"
                :class="{ 'is-on': addUnits === choice }"
                @click="addUnits = choice"
              ><b>+{{ choice }} 次</b><small>上限到 {{ current.budgetUnits + choice }}</small></button>
            </div>
            <div class="at-submit">
              <button type="submit" class="at-primary" :disabled="!canSubmitResume">{{ busy ? "正在开始…" : "接着做" }}</button>
            </div>
          </form>
        </template>

        <p v-else class="at-empty">正在读取…</p>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  agentTaskApi,
  followAgentTask,
  type AgentTask,
  type AgentTaskOptions,
  type AgentTaskStep,
} from "@/api/agentTask";
import SjIcon from "./SjIcon.vue";

const emit = defineEmits<{
  (event: "close"): void;
  /** 进行中的任务数变了，页头的入口据此显示提示。 */
  (event: "active", count: number): void;
}>();

const quiet = { suppressErrorMessage: true } as const;
const examples = [
  "查一下近三年口服 PROTAC 递送的综述，整理成带出处的要点，存成文件",
  "对照我的课表和日程，排一份这两周的期末复习计划",
  "查三家药企的校招岗位和截止时间，做成表格存下来",
];

const view = ref<"list" | "new" | "detail">("list");
const options = ref<AgentTaskOptions | null>(null);
const tasks = ref<AgentTask[]>([]);
const current = ref<AgentTask | null>(null);
const steps = ref<AgentTaskStep[]>([]);
const loadError = ref("");
const busy = ref(false);
const goal = ref("");
const budget = ref(0);
const followUp = ref("");
const addUnits = ref(0);
const stepsOpen = ref(true);
const copied = ref(false);
const bodyRef = ref<HTMLElement | null>(null);
const goalRef = ref<HTMLTextAreaElement | null>(null);

let follow: AbortController | null = null;
let listTimer = 0;
let copiedTimer = 0;

const isActive = (status: string) => status === "queued" || status === "running";

const headTitle = computed(() => {
  if (view.value === "new") return "新任务";
  if (view.value === "detail") return current.value?.title || "任务";
  return "任务";
});
const canCreate = computed(() => Boolean(
  options.value?.enabled
  && !busy.value
  && goal.value.trim().length >= 4
  && budget.value > 0
  && options.value.quota.totalRemaining >= 1
  && options.value.openTasks < options.value.maxOpenTasks,
));
const usagePercent = computed(() => {
  const task = current.value;
  if (!task || task.budgetUnits <= 0) return 0;
  const spent = isActive(task.status) || task.status === "paused" ? task.usedUnits : task.chargedUnits;
  return Math.min(100, Math.round((spent / task.budgetUnits) * 100));
});
const toolStepCount = computed(() => steps.value.filter((step) => step.kind === "tool").length || steps.value.length);
const headroom = computed(() => Math.max(0, (current.value?.budgetUnits ?? 0) - (current.value?.usedUnits ?? 0)));
const addChoices = computed(() => {
  const task = current.value;
  const max = options.value?.maxBudgetUnits ?? 0;
  if (!task) return [];
  return (options.value?.budgetChoices ?? []).slice(0, 2).map((choice) => choice.units).filter((units) => task.budgetUnits + units <= max);
});
const canResume = computed(() => Boolean(options.value?.enabled && current.value && ["paused", "done", "stopped"].includes(current.value.status)));
const canSubmitResume = computed(() => {
  const task = current.value;
  if (!task || busy.value) return false;
  if (task.status === "paused") return task.pauseReason !== "budget" || addUnits.value > 0;
  return followUp.value.trim().length > 0 || addUnits.value > 0;
});

/** 结束了的任务说实际扣了多少（按整次结算），还在做的说已经用到哪了。 */
function usageText(task: AgentTask) {
  if (task.status === "done" || task.status === "failed" || task.status === "stopped") {
    return task.chargedUnits > 0 ? `共扣 ${task.chargedUnits} 次` : "没有扣次数";
  }
  return `用了 ${formatUnits(task.usedUnits)} / ${task.budgetUnits} 次`;
}

function statusText(task: AgentTask) {
  if (task.status === "queued") return "排队中";
  if (task.status === "running") return "正在做";
  if (task.status === "done") return "做完了";
  if (task.status === "failed") return "没做成";
  if (task.status === "stopped") return "已停止";
  if (task.pauseReason === "budget") return "次数用完，先停下了";
  if (task.pauseReason === "quota") return "额度用完，先停下了";
  if (task.pauseReason === "node") return "等电脑连上";
  return "先停下了";
}

function stepIcon(step: AgentTaskStep) {
  if (step.kind === "note") return "bulb";
  if (step.status === "done") return "check";
  if (step.status === "running") return "repeat";
  return "x";
}

function formatUnits(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff) || diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  const date = new Date(iso);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日`;
}

function reportActive() {
  emit("active", tasks.value.filter((task) => isActive(task.status)).length);
}

function mergeTask(task: AgentTask) {
  const index = tasks.value.findIndex((item) => item.id === task.id);
  if (index >= 0) tasks.value[index] = task;
  else tasks.value.unshift(task);
  reportActive();
}

async function loadOptions() {
  options.value = await agentTaskApi.options(quiet);
  if (!options.value.budgetChoices.some((choice) => choice.units === budget.value)) {
    budget.value = options.value.budgetChoices[0]?.units ?? 0;
  }
}

async function loadList() {
  tasks.value = (await agentTaskApi.list(quiet)).tasks;
  reportActive();
}

async function reload() {
  loadError.value = "";
  try {
    await Promise.all([loadOptions(), loadList()]);
  } catch (error) {
    loadError.value = error instanceof Error && error.message ? error.message : "任务读不到，稍后再试";
  }
}

function stopFollow() {
  follow?.abort();
  follow = null;
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = window.setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { window.clearTimeout(timer); resolve(); }, { once: true });
});

function nearEnd() {
  const body = bodyRef.value;
  return !body || body.scrollHeight - body.scrollTop - body.clientHeight < 160;
}

async function keepEnd(stick: boolean) {
  if (!stick) return;
  await nextTick();
  const body = bodyRef.value;
  if (body) body.scrollTop = body.scrollHeight;
}

/** 跟着任务的进展；任务停下后这条流会结束，等电脑重连的那种暂停隔一会儿再看一眼。 */
async function followTask(id: string) {
  stopFollow();
  const controller = new AbortController();
  follow = controller;
  let failures = 0;
  while (!controller.signal.aborted) {
    try {
      await followAgentTask(id, {
        onSnapshot: (detail) => {
          current.value = detail.task;
          steps.value = detail.steps;
          mergeTask(detail.task);
        },
        onTask: (task) => {
          const stick = nearEnd();
          current.value = task;
          mergeTask(task);
          void keepEnd(stick && isActive(task.status));
        },
        onStep: (step) => {
          const stick = nearEnd();
          const index = steps.value.findIndex((item) => item.seq === step.seq);
          if (index >= 0) steps.value[index] = step;
          else steps.value.push(step);
          void keepEnd(stick);
        },
      }, controller.signal);
      failures = 0;
    } catch (error) {
      if (controller.signal.aborted) return;
      failures += 1;
      if (failures >= 6) {
        loadError.value = error instanceof Error && error.message ? error.message : "任务进度读不到，稍后再试";
        return;
      }
    }
    if (controller.signal.aborted) return;
    const task = current.value;
    if (!task) return;
    if (isActive(task.status)) await wait(Math.min(10_000, 1500 * (failures + 1)), controller.signal);
    else if (task.status === "paused" && task.pauseReason === "node") await wait(8000, controller.signal);
    else return;
  }
}

async function openTask(id: string) {
  view.value = "detail";
  current.value = tasks.value.find((task) => task.id === id) ?? null;
  steps.value = [];
  followUp.value = "";
  addUnits.value = 0;
  loadError.value = "";
  stepsOpen.value = !current.value?.result;
  void followTask(id);
}

function openNew() {
  stopFollow();
  view.value = "new";
  void loadOptions().catch(() => undefined);
  void nextTick(() => goalRef.value?.focus());
}

function goBack() {
  if (view.value === "list") {
    emit("close");
    return;
  }
  stopFollow();
  view.value = "list";
  current.value = null;
  void reload();
}

function useExample(example: string) {
  goal.value = example;
  goalRef.value?.focus();
}

async function create() {
  if (!canCreate.value) return;
  busy.value = true;
  try {
    const { task } = await agentTaskApi.create(goal.value.trim(), budget.value);
    goal.value = "";
    mergeTask(task);
    await openTask(task.id);
  } catch {
    // 原因已经由请求层提示过
    void loadOptions().catch(() => undefined);
  } finally {
    busy.value = false;
  }
}

async function stopCurrent() {
  const task = current.value;
  if (!task || busy.value) return;
  busy.value = true;
  try {
    await agentTaskApi.stop(task.id);
    // 正在跑的那一步收尾后状态才会变，进度流会把最终状态推过来；这里兜底再读一次
    window.setTimeout(() => {
      if (current.value?.id === task.id && isActive(current.value.status)) {
        void agentTaskApi.get(task.id, quiet).then((detail) => {
          current.value = detail.task;
          steps.value = detail.steps;
          mergeTask(detail.task);
        }).catch(() => undefined);
      }
    }, 4000);
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function resumeCurrent() {
  const task = current.value;
  if (!task || !canSubmitResume.value) return;
  busy.value = true;
  try {
    const detail = await agentTaskApi.resume(task.id, { addUnits: addUnits.value, message: followUp.value.trim() });
    current.value = detail.task;
    steps.value = detail.steps;
    mergeTask(detail.task);
    followUp.value = "";
    addUnits.value = 0;
    stepsOpen.value = true;
    void followTask(task.id);
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function removeCurrent() {
  const task = current.value;
  if (!task || busy.value) return;
  try {
    await ElMessageBox.confirm("删掉之后过程和成果都找不回来；已经存到电脑上的文件不受影响。", "删除这个任务", {
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await agentTaskApi.remove(task.id);
    tasks.value = tasks.value.filter((item) => item.id !== task.id);
    reportActive();
    goBack();
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function copyResult() {
  const text = current.value?.result;
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copied.value = true;
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => { copied.value = false; }, 1800);
  } catch {
    ElMessage.warning("复制没成功，可以手动选中复制");
  }
}

function downloadResult() {
  const task = current.value;
  if (!task?.result) return;
  const name = `${(task.title || "拾间AI 任务").replace(/[\\/:*?"<>|\s]+/gu, " ").trim().slice(0, 40) || "拾间AI 任务"}.md`;
  const url = URL.createObjectURL(new Blob([task.result], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

watch(current, (task, previous) => {
  // 刚做完：把过程收起来，让成果露出来
  if (task?.result && previous && previous.id === task.id && !previous.result) stepsOpen.value = false;
  if (task && task.status === "paused" && task.pauseReason === "budget" && addUnits.value === 0) addUnits.value = addChoices.value[0] ?? 0;
});

onMounted(async () => {
  await reload();
  // 有正在做的就直接打开它，省一步
  const active = tasks.value.find((task) => isActive(task.status));
  if (active) void openTask(active.id);
  else if (options.value?.enabled && !tasks.value.length) view.value = "new";
  listTimer = window.setInterval(() => {
    if (view.value === "list" && tasks.value.some((task) => isActive(task.status) || (task.status === "paused" && task.pauseReason === "node"))) {
      void loadList().catch(() => undefined);
    }
  }, 10_000);
});

onBeforeUnmount(() => {
  stopFollow();
  window.clearInterval(listTimer);
  window.clearTimeout(copiedTimer);
});
</script>

<style scoped>
.at { position: relative; display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
.at :where(button) { margin: 0; padding: 0; border: 0; color: inherit; background: none; font: inherit; text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.at :where(button:disabled) { cursor: default; }
.at :where(button:focus-visible, summary:focus-visible, textarea:focus-visible) { outline: 2px solid var(--cpu-primary); outline-offset: 2px; }
.at-gap { flex: 1; }

.at-head { display: flex; flex: none; align-items: center; gap: 4px; height: 52px; padding: 0 14px 0 10px; }
.at-head h2 { min-width: 0; margin: 0 0 0 4px; overflow: hidden; font-size: 16px; font-weight: 600; line-height: 1.4; text-overflow: ellipsis; white-space: nowrap; }
.at-icon-btn { display: grid; width: 36px; height: 36px; flex: none; place-items: center; border-radius: 10px; color: var(--cpu-text-muted); font-size: 18px; transition: background-color 0.2s, color 0.2s; }
.at-icon-btn:disabled { opacity: 0.35; }
.at-pill { display: inline-flex; flex: none; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 999px; color: var(--cpu-text-secondary); background: var(--sj-fill); font-size: 13px; transition: background-color 0.2s; }

.at-body { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--sj-fill-2) transparent; }
.at-inner { display: flex; flex-direction: column; gap: 16px; max-width: 720px; box-sizing: border-box; margin: 0 auto; padding: 12px 24px 40px; }

.at-title { margin: 0; font-family: var(--sj-serif); font-size: 24px; font-weight: 400; line-height: 1.3; }
.at-lead, .at-empty p { margin: 0; color: var(--cpu-text-secondary); }
.at-label { margin: 4px 0 -8px; color: var(--cpu-text-muted); font-size: 12px; font-weight: 400; }
.at-fine { margin: 0; color: var(--cpu-text-muted); font-size: 12px; }
.at-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; margin: 0; padding: 72px 0 0; color: var(--cpu-text-muted); text-align: center; }
.at-empty p { max-width: 380px; }
.at-notice { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 14px; border-radius: 12px; color: var(--cpu-text-secondary); background: var(--sj-inset); font-size: 13px; }
.at-notice button { margin-left: auto; color: var(--cpu-primary); font-weight: 500; }

.at-new, .at-resume { display: flex; flex-direction: column; gap: 16px; }
.at-input { display: block; width: 100%; box-sizing: border-box; padding: 14px 16px; border: 0; border-radius: 16px; outline: 0; color: var(--cpu-text); background: var(--cpu-card); box-shadow: 0 0 0 0.5px var(--cpu-border), var(--sj-composer-shadow); font: inherit; line-height: 1.6; resize: vertical; }
.at-input::placeholder { color: var(--cpu-text-muted); }
.at-examples { display: flex; flex-wrap: wrap; gap: 8px; margin-top: -4px; }
.at-examples button { padding: 5px 12px; border-radius: 999px; color: var(--cpu-text-secondary); background: var(--sj-fill); font-size: 13px; transition: background-color 0.2s; }

.at-choices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.at-choices button { display: flex; flex-direction: column; gap: 2px; padding: 10px 14px; border-radius: 12px; box-shadow: inset 0 0 0 0.5px var(--cpu-border); transition: background-color 0.2s, box-shadow 0.2s; }
.at-choices button b { font-size: 14px; font-weight: 600; }
.at-choices button small { color: var(--cpu-text-muted); font-size: 12px; }
.at-choices button.is-on { background: color-mix(in srgb, var(--cpu-primary) 8%, transparent); box-shadow: inset 0 0 0 1.5px var(--cpu-primary); }
.at-choices.is-compact button { padding: 8px 12px; }

.at-facts { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; color: var(--cpu-text-secondary); font-size: 13px; list-style: none; }
.at-facts li { display: flex; align-items: baseline; gap: 10px; }
.at-facts i { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--cpu-text-muted); transform: translateY(-1px); }
.at-facts .is-ok i { background: #2e9e6b; }
.at-facts .is-warn i { background: #d99a1c; }
.at-facts .is-off i { background: none; box-shadow: inset 0 0 0 1.5px var(--cpu-text-muted); }

.at-submit, .at-actions { display: flex; align-items: center; gap: 12px; }
.at-primary { height: 38px; padding: 0 22px; border-radius: 999px; color: var(--cpu-button-on-primary); background: var(--cpu-button-primary); font-size: 14px; font-weight: 500; transition: filter 0.2s; }
.at-primary:disabled { opacity: 0.4; }
.at-secondary { height: 36px; padding: 0 18px; border-radius: 999px; color: var(--cpu-text); background: var(--sj-fill); font-size: 14px; font-weight: 500; transition: background-color 0.2s; }
.at-secondary:disabled { opacity: 0.5; }

.at-list { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
.at-list li + li { box-shadow: 0 -0.5px 0 var(--cpu-border-soft); }
.at-item { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 8px; border-radius: 12px; transition: background-color 0.2s; }
.at-item > svg { flex: none; color: var(--cpu-text-muted); font-size: 14px; }
.at-item-copy { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.at-item-copy strong { overflow: hidden; font-size: 14px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.at-item-copy small { overflow: hidden; color: var(--cpu-text-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }

.at-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--cpu-text-muted); }
.at-dot.is-running, .at-dot.is-queued { background: var(--cpu-primary); animation: at-pulse 1.6s ease-in-out infinite; }
.at-dot.is-done { background: #2e9e6b; }
.at-dot.is-paused { background: #d99a1c; }
.at-dot.is-failed { background: var(--sj-flow); }
.at-dot.is-stopped { background: none; box-shadow: inset 0 0 0 1.5px var(--cpu-text-muted); }

.at-goal { align-self: flex-end; max-width: min(88%, 580px); margin: 0; padding: 10px 16px; border-radius: 16px; background: var(--sj-inset); font-size: 14px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.at-state { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 14px; box-shadow: inset 0 0 0 0.5px var(--cpu-border); }
.at-state-line { display: flex; align-items: center; gap: 10px; }
.at-state-line b { font-size: 14px; font-weight: 600; }
.at-usage { color: var(--cpu-text-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.at-meter { display: block; height: 3px; overflow: hidden; border-radius: 2px; background: var(--cpu-track); }
.at-meter i { display: block; height: 100%; border-radius: 2px; background: var(--cpu-primary); transition: width 0.4s ease; }
.at-state p { margin: 0; color: var(--cpu-text-secondary); font-size: 13px; }

.at-steps { color: var(--cpu-text-secondary); font-size: 13px; }
.at-steps summary { display: inline-flex; align-items: center; gap: 6px; padding: 3px 0; border-radius: 6px; color: var(--cpu-text-muted); list-style: none; cursor: pointer; }
.at-steps summary::-webkit-details-marker { display: none; }
.at-steps summary svg { font-size: 12px; transition: transform 0.2s; }
.at-steps[open] summary svg { transform: rotate(90deg); }
.at-steps ol { display: flex; flex-direction: column; gap: 8px; margin: 6px 0 0; padding: 0; list-style: none; }
.at-steps li { display: flex; align-items: baseline; gap: 10px; }
.at-step-mark { display: grid; width: 18px; flex: none; place-items: center; color: var(--cpu-primary); font-size: 12px; transform: translateY(1px); }
.at-steps li.is-error .at-step-mark, .at-steps li.is-blocked .at-step-mark { color: var(--cpu-text-muted); }
.at-steps li.is-running .at-step-mark svg { animation: at-spin 1.4s linear infinite; }
.at-steps li.is-note { color: var(--cpu-text-muted); }
.at-steps li.is-note .at-step-mark { color: var(--cpu-text-muted); }
.at-step-copy { min-width: 0; overflow-wrap: anywhere; }
.at-step-copy em { margin-left: 8px; color: var(--cpu-text-muted); font-style: normal; }

.at-result { display: flex; flex-direction: column; gap: 8px; padding-top: 4px; }
.at-result-tools { display: flex; gap: 4px; }
.at-result-tools button { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 8px; color: var(--cpu-text-muted); font-size: 13px; transition: background-color 0.2s, color 0.2s; }
.at-files ul { display: flex; flex-direction: column; margin: 12px 0 0; padding: 0; border-radius: 12px; background: var(--sj-inset); list-style: none; }
.at-files li { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 9px 14px; font-size: 13px; }
.at-files li + li { box-shadow: 0 -0.5px 0 var(--cpu-border-soft); }
.at-files li span { min-width: 0; overflow-wrap: anywhere; }
.at-files li small { flex: none; color: var(--cpu-text-muted); font-size: 12px; }

@keyframes at-pulse { 50% { opacity: 0.35; } }
@keyframes at-spin { to { transform: rotate(360deg); } }

@media (hover: hover) {
  .at-icon-btn:not(:disabled):hover { color: var(--cpu-text); background: var(--sj-fill); }
  .at-pill:hover, .at-examples button:hover, .at-secondary:not(:disabled):hover { background: var(--sj-fill-2); }
  .at-item:hover { background: var(--sj-hover); }
  .at-primary:not(:disabled):hover { filter: brightness(1.06); }
  .at-choices button:not(.is-on):hover { background: var(--sj-hover); }
  .at-result-tools button:hover { color: var(--cpu-text); background: var(--sj-fill); }
}
@media (prefers-reduced-motion: reduce) {
  .at-dot, .at-steps li.is-running .at-step-mark svg { animation: none; }
}
@media (max-width: 640px) {
  .at-inner { padding: 8px 16px 32px; }
  .at-title { font-size: 18px; }
  .at-choices { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
  .at-choices button { padding: 8px 10px; }
  .at-goal { max-width: 100%; }
}
</style>
