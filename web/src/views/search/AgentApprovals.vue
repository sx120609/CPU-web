<template>
  <div v-if="items.length" class="ap" role="region" aria-label="等你确认的事">
    <article v-for="item in items" :key="item.id" class="ap-card">
      <header>
        <XiaojianMark class="ap-mark" :awake="false" />
        <span>拾小间想替你{{ item.proposal ? "发出" : "做" }}</span>
        <em>{{ item.categoryTitle }}</em>
        <time :title="`${clock(item.createdAt)} 请示，七天内不确认就作废`">{{ ago(item.createdAt) }}</time>
      </header>

      <b class="ap-label">{{ item.label }}</b>
      <div v-if="item.proposal && open === item.id" class="ap-proposal">
        <PersonalAgentCards :proposals="[item.proposal]" @update-proposal-state="(_index, state) => onCardState(item, state)" />
      </div>
      <template v-else>
        <code v-if="preview(item)" class="ap-preview">{{ preview(item) }}</code>
        <div class="ap-actions">
          <button type="button" class="ap-btn is-quiet" :disabled="busy === item.id" @click="deny(item)">不了</button>
          <button v-if="item.proposal" type="button" class="ap-btn" @click="open = item.id">看看再发</button>
          <button v-else type="button" class="ap-btn" :disabled="busy === item.id" @click="approve(item)">{{ busy === item.id ? "正在做…" : "同意" }}</button>
        </div>
      </template>
    </article>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { agentTaskApi, type AgentApproval } from "@/api/agentTask";
import PersonalAgentCards from "./PersonalAgentCards.vue";
import XiaojianMark from "./XiaojianMark.vue";

/**
 * 拾小间设成“先问我”的事：在这里点同意才做。
 * 发帖、私信这类直接给出可以改的卡片，在你自己的浏览器里发出；别的由服务器照原样去做。
 */
const props = defineProps<{
  /** 只看这个任务的；不给就是全部。 */
  taskId?: string;
  /** 变了就重新读一次（比如时间线、任务步骤有了新内容）。 */
  watchKey?: unknown;
}>();

const emit = defineEmits<{ (event: "changed"): void }>();

const quiet = { suppressErrorMessage: true } as const;
const POLL_MS = 20_000;
const items = ref<AgentApproval[]>([]);
const busy = ref("");
/** 展开成可改的卡片的那一条（发帖、私信这类）。 */
const open = ref("");
let timer: ReturnType<typeof setInterval> | null = null;

async function load() {
  try {
    const { approvals } = await agentTaskApi.approvals(props.taskId ?? "", quiet);
    items.value = approvals;
  } catch {
    // 读不到就先不显示
  }
}

function drop(id: string) {
  items.value = items.value.filter((item) => item.id !== id);
  emit("changed");
}

function errorText(error: unknown, fallback: string) {
  const data = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data;
  if (typeof data?.message === "string" && data.message) return data.message;
  return error instanceof Error && error.message && !(error as { isAxiosError?: boolean }).isAxiosError ? error.message : fallback;
}

async function approve(item: AgentApproval) {
  busy.value = item.id;
  try {
    const result = await agentTaskApi.approve(item.id, quiet);
    if (result.ok) ElMessage.success("做好了");
    else ElMessage.warning(`没做成：${result.message}`);
    drop(item.id);
  } catch (error) {
    ElMessage.error(errorText(error, "没做成，稍后再试"));
    void load();
  } finally {
    busy.value = "";
  }
}

async function deny(item: AgentApproval) {
  busy.value = item.id;
  try {
    await agentTaskApi.deny(item.id, quiet);
    drop(item.id);
  } catch (error) {
    ElMessage.error(errorText(error, "没处理成，稍后再试"));
    void load();
  } finally {
    busy.value = "";
  }
}

/** 卡片里发出去了或者放弃了：回报一声，进操作记录。 */
async function onCardState(item: AgentApproval, state: "pending" | "applied" | "dismissed") {
  if (state === "pending") return;
  try {
    if (state === "applied") await agentTaskApi.approvalDone(item.id, { ok: true }, quiet);
    else await agentTaskApi.deny(item.id, quiet);
  } catch {
    // 已经发出去了，只是没记上：不打扰
  }
  drop(item.id);
}

/** 工具参数里最该让人看一眼的那一项：命令、路径、网址、内容。 */
function preview(item: AgentApproval) {
  const args = item.args ?? {};
  for (const key of ["command", "path", "url", "goal", "content", "text", "description"]) {
    const value = args[key];
    if (typeof value === "string" && value.trim()) return value.length > 240 ? `${value.slice(0, 240)}…` : value;
  }
  return "";
}

const TIME = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const clock = (at: string) => TIME.format(new Date(at));
function ago(at: string) {
  const minutes = Math.round((Date.now() - new Date(at).getTime()) / 60_000);
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} 小时前`;
  return clock(at);
}

watch(() => [props.taskId, props.watchKey], () => void load());
onMounted(() => {
  void load();
  timer = setInterval(() => {
    if (document.visibilityState === "visible") void load();
  }, POLL_MS);
});
onBeforeUnmount(() => {
  if (timer) clearInterval(timer);
});

defineExpose({ reload: load });
</script>

<style scoped>
.ap { display: flex; flex-direction: column; gap: 8px; max-height: min(46vh, 440px); margin-bottom: 8px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ap-card { display: flex; flex: none; flex-direction: column; gap: 6px; padding: 10px 12px 12px 14px; border-radius: 14px; background: var(--cpu-card); box-shadow: 0 0 0 0.5px var(--cpu-border); }
.ap-card > header { display: flex; align-items: center; gap: 6px; color: var(--cpu-text-muted); font-size: 12px; }
.ap-card > header span { color: var(--cpu-text-secondary); font-weight: 500; }
.ap-card > header em { color: var(--cpu-text-muted); font-style: normal; }
.ap-card > header em::before { content: "· "; }
.ap-card > header time { margin-left: auto; }
.ap-mark { width: 16px; height: 16px; flex: none; }
.ap-label { color: var(--cpu-text); font-size: 14px; font-weight: 500; line-height: 1.5; }
.ap-preview { display: block; max-height: 72px; overflow: auto; padding: 6px 8px; border-radius: 8px; color: var(--cpu-text-secondary); background: var(--sj-inset); font-family: inherit; font-size: 12px; line-height: 1.5; white-space: pre-wrap; word-break: break-all; }
.ap-actions { display: flex; gap: 8px; justify-content: flex-end; }
/* 外层 .at 有 :where(button) 的重置，这里多套一层 .ap 保证压过它 */
.ap .ap-btn { display: inline-flex; align-items: center; justify-content: center; height: 30px; padding: 0 14px; border-radius: 10px; color: var(--cpu-button-on-primary); background: var(--cpu-button-primary); font-size: 13px; font-weight: 500; white-space: nowrap; transition: filter 0.2s, background-color 0.2s; }
.ap .ap-btn.is-quiet { color: var(--cpu-text); background: var(--sj-fill); font-weight: 400; }
.ap .ap-btn:disabled { opacity: 0.5; cursor: default; }
@media (hover: hover) {
  .ap .ap-btn:not(:disabled):hover { filter: brightness(1.06); }
  .ap .ap-btn.is-quiet:not(:disabled):hover { background: var(--sj-fill-2); filter: none; }
}
.ap-proposal :deep(.sj-cards) { margin: 0; }
</style>
