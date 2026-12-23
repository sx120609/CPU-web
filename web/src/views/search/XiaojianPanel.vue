<template>
  <div class="at" :class="{ 'is-docked': docked, 'is-fresh': fresh }">
    <!-- ================================================================ 侧栏 -->
    <aside v-if="docked || sideOpen" class="at-side" :class="{ 'is-overlay': !docked }" :role="docked ? undefined : 'dialog'" aria-label="拾小间">
      <div class="at-side-top">
        <div class="at-switch" role="tablist" aria-label="拾间AI">
          <button type="button" role="tab" aria-selected="false" @click="emit('close')">对话</button>
          <button v-if="tasksAvailable" type="button" role="tab" aria-selected="false" @click="emit('tasks')">任务</button>
          <button type="button" role="tab" aria-selected="true" class="is-on">拾小间</button>
        </div>
        <button v-if="!docked" type="button" class="at-icon-btn" aria-label="收起" @click="sideOpen = false"><SjIcon name="x" /></button>
      </div>

      <div class="xj-side-links">
        <button type="button" class="xj-side-link" :disabled="!thread" :title="watching ? howText : '选多久找你一次'" @click="openSettings('proactive')"><SjIcon name="bell" /><span>{{ watching ? `在留意 · ${levelName}` : "还没开始留意" }}</span></button>
        <button type="button" class="xj-side-link" :disabled="!thread" @click="openSettings('abilities')"><SjIcon name="shield" /><span>它能做的事</span></button>
        <button type="button" class="xj-side-link" :disabled="!thread" @click="openSettings('profile')"><SjIcon name="user" /><span>它记住的关于我</span></button>
      </div>

      <div class="at-side-list">
        <section v-for="group in noticeGroups" :key="group.label">
          <h3>{{ group.label }}</h3>
          <div v-for="item in group.items" :key="item.key" class="at-side-item">
            <button type="button" class="at-side-open" :title="item.title" @click="jumpTo(item.key)">
              <i class="at-mark" :class="{ 'is-running': !item.read }"></i>
              <span>{{ item.title }}</span>
            </button>
          </div>
        </section>
        <p v-if="thread && !noticeGroups.length" class="at-side-empty">它找过你的事会列在这里</p>
      </div>

      <button v-if="thread?.key" type="button" class="at-side-foot" @click="openSettings('key')">
        <i :class="canChat ? 'is-ok' : 'is-off'"></i>
        <span>
          <b>{{ thread.key.relayName }}</b>
          <small>{{ canChat ? "已接上密钥" : "没接密钥，只发固定提醒" }}</small>
        </span>
      </button>
    </aside>
    <div v-if="!docked && sideOpen" class="at-scrim" aria-hidden="true" @click="sideOpen = false"></div>

    <!-- ================================================================ 主区 -->
    <section class="at-main">
      <header class="at-head">
        <button v-if="!docked" type="button" class="at-icon-btn at-exit" aria-label="返回" title="返回" @click="emit('leave')"><SjIcon name="back" /></button>
        <button v-if="!docked" type="button" class="at-icon-btn" aria-label="拾小间找过你的事" @click="sideOpen = true"><SjIcon name="menu" /></button>
        <h2>拾小间</h2>
        <span class="at-gap"></span>
        <button type="button" class="at-icon-btn" aria-label="拾小间的设置" title="设置" :disabled="!thread" @click="openSettings('proactive')"><SjIcon name="gear" /></button>
      </header>

      <p v-if="loadError" class="at-stage at-plain" role="alert">{{ loadError }}<button type="button" class="at-link-btn" @click="reload">重试</button></p>
      <p v-else-if="!thread" class="at-stage at-plain">正在读取…</p>
      <p v-else-if="thread.key && !thread.key.enabled" class="at-stage at-plain">拾小间暂未对你的账号开放。</p>

      <template v-else>
        <!-- ------------------------------------------------------------ 还没有消息 -->
        <div v-if="fresh" class="at-stage xj-stage">
          <h3 class="at-hello">{{ watching ? "拾小间在替你留意" : "让拾小间替你留意" }}</h3>
          <p v-if="!watching" class="xj-lead">它替你留意课表、日程、考试、成绩、电费和借阅，该说的时候主动找你，没事不打扰。</p>
          <template v-if="!watching">
            <div class="at-seg xj-levels" role="radiogroup" aria-label="多久找你一次">
              <button v-for="choice in LEVELS" :key="choice.value" type="button" role="radio" :aria-checked="introLevel === choice.value" :class="{ 'is-on': introLevel === choice.value }" @click="introLevel = choice.value">{{ choice.label }}</button>
            </div>
            <p class="xj-level-note">{{ LEVEL_NOTES[introLevel] }}</p>
            <button type="button" class="at-btn" :disabled="busy" @click="start">{{ busy ? "正在打开…" : "开始留意" }}</button>
          </template>
          <AssistantToday v-else-if="today" class="xj-today" :data="today" @ask="sendText" @enable="start" @open="openLink" />
        </div>

        <!-- ------------------------------------------------------------ 时间线 -->
        <div v-else ref="threadRef" class="at-thread" aria-live="polite" @scroll.passive="onThreadScroll">
          <div class="at-thread-inner">
            <AssistantToday v-if="watching && today" class="xj-today" :data="today" @ask="sendText" @enable="start" @open="openLink" />

            <template v-for="row in rows" :key="row.key">
              <p v-if="row.type === 'day'" class="xj-day"><span>{{ row.label }}</span></p>
              <article v-else-if="row.item.type === 'notice'" :id="`xj-${row.item.key}`" class="xj-notice">
                <header><XiaojianMark class="xj-notice-mark" :awake="false" /><span>拾小间</span><time>{{ clock(row.item.at) }}</time></header>
                <b>{{ row.item.title }}</b>
                <p v-if="row.item.content">{{ row.item.content }}</p>
                <button v-if="row.item.link && row.item.link !== '/xiaojian'" type="button" class="at-link-btn" @click="openLink(row.item.link)">去看看</button>
              </article>
              <div v-else-if="row.item.type === 'user'" class="at-msg is-user" :class="{ 'is-queued': row.item.queued }">
                <div class="at-bubble">{{ row.item.text }}</div>
              </div>
              <article v-else class="at-msg is-answer">
                <slot name="result" :text="row.item.text"></slot>
              </article>
            </template>

            <div v-if="!watching" class="at-card">
              <b>拾小间现在没在替你留意</b>
              <p>打开后它会自己判断什么时候找你，没事不打扰。</p>
              <div class="at-card-actions">
                <button type="button" class="at-btn" :disabled="busy" @click="start">开始留意</button>
              </div>
            </div>
            <p v-if="pendingActive" class="at-live">
              <i class="at-pulse"></i>
              <span>{{ liveLabel }}</span>
            </p>
            <div v-else-if="pendingStuck" class="at-card">
              <b>{{ stuckTitle }}</b>
              <p>{{ stuckText }}</p>
              <div class="at-card-actions">
                <button v-if="stuckNeedsSettings" type="button" class="at-btn" @click="openSettings('key')">去设置</button>
                <button v-if="thread.pending?.status === 'paused'" type="button" class="at-btn is-quiet" :disabled="busy" @click="resumePending">接着办</button>
              </div>
            </div>
          </div>
        </div>

        <div class="at-dock">
          <AgentApprovals :watch-key="thread.items.length" @changed="reload" />
          <div v-if="!canChat" class="at-setup-hint">
            <span>跟拾小间聊天要用你自己在{{ thread.key?.relayName || "中转站" }}的额度，先把密钥接上。</span>
            <button type="button" class="at-btn" @click="openSettings('key')">去接上</button>
          </div>
          <form class="at-composer" :class="{ 'is-disabled': !canChat }" @submit.prevent="submit" @click="inputRef?.focus()">
            <textarea
              ref="inputRef"
              v-model="draft"
              rows="1"
              maxlength="2000"
              enterkeyhint="send"
              :placeholder="canChat ? '跟拾小间说点什么' : '接上密钥后就能跟它聊'"
              :disabled="!canChat"
              aria-label="跟拾小间说"
              @input="resizeInput"
              @keydown="onKeydown"
            ></textarea>
            <div class="at-composer-row" @click.stop>
              <span class="at-gap"></span>
              <button type="submit" class="at-send" aria-label="发送" title="发送" :disabled="!draft.trim() || busy || !canChat"><SjIcon name="up" /></button>
            </div>
          </form>
          <p class="at-footnote">内容由 AI 生成，请注意甄别</p>
        </div>

        <div v-if="fresh && canChat" class="at-examples">
          <button v-for="text in SUGGESTIONS" :key="text" type="button" :disabled="busy" @click="sendText(text)">{{ text }}</button>
        </div>
        <div v-if="fresh" class="at-fill"></div>
      </template>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  agentTaskApi,
  followAgentTask,
  readAgentTaskKeySource,
  type AgentTask,
  type AssistantWatchLevel,
  type XiaojianItem,
  type XiaojianThread,
} from "@/api/agentTask";
import { searchApi, type AssistantToday as AssistantTodayData } from "@/api/search";
import SjIcon from "./SjIcon.vue";
import AssistantToday from "./AssistantToday.vue";
import XiaojianMark from "./XiaojianMark.vue";
import AgentApprovals from "./AgentApprovals.vue";
import { recoverJwxtForToday } from "./assistantTodayJwxt";

const props = defineProps<{
  docked?: boolean;
  /** 拾间AI 里“任务”开着没有：没开就不显示那个标签。 */
  tasksAvailable?: boolean;
  /** 设置面板里改过东西就加一：重新读一遍。 */
  settingsVersion?: number;
}>();

const emit = defineEmits<{
  (event: "close"): void;
  (event: "tasks"): void;
  (event: "settings", section: "" | "proactive" | "key" | "abilities" | "profile"): void;
  /** 手机上顶栏左边的返回：离开拾间AI（有上一页回上一页，没有回首页）。 */
  (event: "leave"): void;
}>();

const router = useRouter();
const quiet = { suppressErrorMessage: true } as const;

const LEVELS: Array<{ value: AssistantWatchLevel; label: string }> = [
  { value: "low", label: "少" },
  { value: "normal", label: "适中" },
  { value: "high", label: "多" },
];
const LEVEL_NAMES: Record<AssistantWatchLevel, string> = { low: "少", normal: "适中", high: "多" };
const LEVEL_NOTES: Record<AssistantWatchLevel, string> = {
  low: "只在要紧的时候找你：出成绩、马上要考试、电费快断、书今天到期。",
  normal: "要紧的事都会说，再加上有用的提前提醒，比如明天一早就有课、换了教室。",
  high: "勤一些：早上说说今天的安排、课前提醒地点、到期前提醒，但不说空话。",
};
const SUGGESTIONS = ["今天有什么要注意的？", "每天晚上把第二天的课发我", "考试前一天提醒我复习"];

const thread = ref<XiaojianThread | null>(null);
const today = ref<AssistantTodayData | null>(null);
const loadError = ref("");
const busy = ref(false);
const sideOpen = ref(false);
const introLevel = ref<AssistantWatchLevel>("normal");
const draft = ref("");
const liveLabel = ref("正在想");
const inputRef = ref<HTMLTextAreaElement | null>(null);
const threadRef = ref<HTMLElement | null>(null);
const nearBottom = ref(true);
let follow: AbortController | null = null;
let todayTimer = 0;
let recovering = false;
let disposed = false;

const watching = computed(() => Boolean(thread.value?.watch.enabled));
const levelName = computed(() => LEVEL_NAMES[thread.value?.watch.level ?? "normal"]);
const howText = computed(() => (thread.value?.watch.useModel && thread.value.key?.hasKey ? "什么时候找你由它判断" : "有变化就提醒"));
const canChat = computed(() => Boolean(thread.value?.key && (thread.value.key.hasKey || thread.value.key.platform)));
const fresh = computed(() => !thread.value?.items.length && !thread.value?.pending);

const pendingActive = computed(() => {
  const task = thread.value?.pending;
  return Boolean(task && (task.status === "queued" || task.status === "running"));
});
const pendingStuck = computed(() => {
  const task = thread.value?.pending;
  return Boolean(task && (task.status === "paused" || task.status === "failed"));
});
const stuckNeedsSettings = computed(() => ["key", "balance", "model"].includes(thread.value?.pending?.pauseReason ?? ""));
const stuckTitle = computed(() => (thread.value?.pending?.status === "failed" ? "这件事没办成" : "先停下了"));
const stuckText = computed(() => {
  const task = thread.value?.pending;
  if (!task) return "";
  if (task.pauseReason === "key") return "中转站密钥用不了了，换一个就能接着办。";
  if (task.pauseReason === "balance") return "中转站余额不够了，充好就能接着办。";
  if (task.pauseReason === "model") return "这个模型用不了，在设置里换一个再接着办。";
  if (task.status === "failed") return task.message || "换个说法再跟它说一次吧。";
  return task.message || "点“接着办”继续。";
});

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" });
const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false });
const dayOf = (at: string) => DAY.format(new Date(at));
function dayLabel(day: string) {
  const now = Date.now();
  if (day === DAY.format(new Date(now))) return "今天";
  if (day === DAY.format(new Date(now - 86_400_000))) return "昨天";
  const [, month, date] = day.split("-");
  return `${Number(month)} 月 ${Number(date)} 日`;
}
const clock = (at: string) => TIME.format(new Date(at));

type Row = { type: "day"; key: string; label: string } | { type: "item"; key: string; item: XiaojianItem };
const rows = computed<Row[]>(() => {
  const list: Row[] = [];
  let lastDay = "";
  for (const item of thread.value?.items ?? []) {
    const day = dayOf(item.at);
    if (day !== lastDay) {
      list.push({ type: "day", key: `d${day}`, label: dayLabel(day) });
      lastDay = day;
    }
    list.push({ type: "item", key: item.key, item });
  }
  return list;
});

type Notice = Extract<XiaojianItem, { type: "notice" }>;
const noticeGroups = computed(() => {
  const groups: Array<{ label: string; items: Notice[] }> = [];
  const notices = (thread.value?.items ?? []).filter((item): item is Notice => item.type === "notice").reverse();
  for (const item of notices) {
    const label = dayLabel(dayOf(item.at));
    const group = groups.find((entry) => entry.label === label);
    if (group) group.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
});

// ------------------------------------------------------------------ 读取
async function load() {
  const value = await agentTaskApi.xiaojian(quiet);
  if (disposed) return;
  thread.value = value;
  loadError.value = "";
  if (value.watch.enabled) void loadToday();
  if (value.pending && (value.pending.status === "queued" || value.pending.status === "running") && !follow) startFollow(value.pending.id);
}

async function loadToday(again = false) {
  today.value = await searchApi.assistantToday(quiet).catch(() => today.value);
  // 学校登录过期：在这儿静默续上，再让拾小间重查一遍
  if (await recoverJwxtForToday(today.value)) today.value = await searchApi.assistantToday(quiet, true).catch(() => today.value);
  if (disposed || again || !today.value?.watch.refreshing) return;
  window.clearTimeout(todayTimer);
  todayTimer = window.setTimeout(() => { void loadToday(true); }, 12_000);
}

async function reload() {
  try {
    await load();
    void scrollToEnd(true);
  } catch (error) {
    loadError.value = error instanceof Error && error.message ? error.message : "读不到，稍后再试";
  }
}

watch(() => props.settingsVersion, () => {
  void load().catch(() => undefined);
});

// ------------------------------------------------------------------ 开始留意
async function start() {
  if (busy.value) return;
  busy.value = true;
  try {
    await agentTaskApi.setWatch({ enabled: true, level: introLevel.value }, quiet);
    await load();
    ElMessage.success("拾小间开始替你留意了");
  } catch {
    ElMessage.error("没打开，稍后再试");
  } finally {
    busy.value = false;
  }
}

function openSettings(section: "" | "proactive" | "key" | "abilities" | "profile") {
  sideOpen.value = false;
  emit("settings", section);
}

// ------------------------------------------------------------------ 说话
function sendText(text: string) {
  draft.value = text;
  void submit();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  // 手机上回车换行，发送靠按钮
  if (window.matchMedia("(hover: none)").matches) return;
  event.preventDefault();
  void submit();
}

async function submit() {
  const text = draft.value.trim();
  const value = thread.value;
  if (!text || busy.value || !value || !canChat.value) return;
  busy.value = true;
  const at = new Date().toISOString();
  try {
    const pending = value.pending;
    if (pending && (pending.status === "queued" || pending.status === "running")) {
      // 它还在回上一句：这句先排着，它做完手上这一步就会看到
      const sent = await agentTaskApi.sendMessage(pending.id, text, quiet);
      value.items.push({ type: "user", key: `u${pending.id}-${sent.seq}`, at, text, taskId: pending.id, queued: true });
    } else {
      const own = value.key?.hasKey && readAgentTaskKeySource() !== "platform";
      const { task } = await agentTaskApi.create({ goal: text, tokenLimit: 0, keySource: own || !value.key?.platform ? "own" : "platform", channel: "xiaojian" }, quiet);
      value.items.push({ type: "user", key: `g${task.id}`, at, text, taskId: task.id, queued: false });
      value.pending = task;
      startFollow(task.id);
    }
    draft.value = "";
    void nextTick(resizeInput);
    void scrollToEnd(true);
  } catch (error) {
    ElMessage.error(error instanceof Error && error.message ? error.message : "没发出去，稍后再试");
  } finally {
    busy.value = false;
  }
}

async function resumePending() {
  const task = thread.value?.pending;
  if (!task || busy.value) return;
  busy.value = true;
  try {
    const detail = await agentTaskApi.resume(task.id, { message: "" }, quiet);
    if (thread.value) thread.value.pending = detail.task;
    startFollow(task.id);
  } catch (error) {
    ElMessage.error(error instanceof Error && error.message ? error.message : "没接上，稍后再试");
  } finally {
    busy.value = false;
  }
}

function startFollow(id: string) {
  if (disposed) return;
  follow?.abort();
  const controller = new AbortController();
  follow = controller;
  liveLabel.value = "正在想";
  const apply = (task: AgentTask) => {
    if (thread.value && thread.value.pending?.id === task.id) thread.value.pending = task;
  };
  void (async () => {
    for (let attempt = 0; attempt < 6 && !controller.signal.aborted; attempt += 1) {
      try {
        await followAgentTask(id, {
          onSnapshot: (detail) => apply(detail.task),
          onTask: apply,
          onStep: (step) => {
            if (step.kind === "tool" && step.status === "running") liveLabel.value = step.label;
            else if (step.kind === "note") liveLabel.value = "正在想";
            void scrollToEnd();
          },
        }, controller.signal);
        break;
      } catch {
        await new Promise((resolve) => window.setTimeout(resolve, 1500 * (attempt + 1)));
      }
    }
    if (controller.signal.aborted) return;
    follow = null;
    // 回完了：整条时间线重新读一遍（回复、它顺手改的设置都在里面）
    await load().catch(() => undefined);
    void scrollToEnd();
  })();
}

/** 断线太久、重试用完后不会再自己接上：回到前台或恢复联网时重新读一遍。 */
async function recoverFollow() {
  if (document.visibilityState !== "visible" || !pendingActive.value || follow || recovering) return;
  recovering = true;
  try {
    await load();
  } catch {
    /* 等下一次回到前台或联网 */
  } finally {
    recovering = false;
  }
}

// ------------------------------------------------------------------ 页面
function resizeInput() {
  const el = inputRef.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 208)}px`;
}

function onThreadScroll() {
  const el = threadRef.value;
  nearBottom.value = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 160;
}

async function scrollToEnd(force = false) {
  if (!force && !nearBottom.value) return;
  await nextTick();
  const el = threadRef.value;
  if (el) el.scrollTop = el.scrollHeight;
}

function jumpTo(key: string) {
  sideOpen.value = false;
  void nextTick(() => document.getElementById(`xj-${key}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
}

function openLink(link: string) {
  if (/^\/(?!\/)/u.test(link)) void router.push(link);
}

onMounted(() => {
  document.addEventListener("visibilitychange", recoverFollow);
  window.addEventListener("online", recoverFollow);
  void reload();
});

onBeforeUnmount(() => {
  disposed = true;
  document.removeEventListener("visibilitychange", recoverFollow);
  window.removeEventListener("online", recoverFollow);
  window.clearTimeout(todayTimer);
  follow?.abort();
});
</script>

<style scoped src="./agentTask.css"></style>
<style scoped>

.xj-side-links { display: flex; flex: none; flex-direction: column; }
.xj-side-link { display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 10px; font-size: 13px; transition: background-color 0.2s; }
.xj-side-link svg { flex: none; color: var(--cpu-text-muted); font-size: 16px; }
.xj-side-link span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.xj-side-link:disabled { opacity: 0.6; }

.xj-stage { gap: 0; }
.xj-lead { max-width: 30em; margin: 10px 0 0; color: var(--cpu-text-secondary); font-size: 14px; line-height: 1.7; text-wrap: balance; }
.xj-levels { width: 240px; margin-top: 18px; }
.xj-level-note { max-width: 26em; min-height: 3.2em; margin: 8px 0 12px; color: var(--cpu-text-muted); font-size: 12px; line-height: 1.6; }
.xj-today { width: 100%; max-width: 560px; margin-top: 16px; text-align: left; }
.at-thread-inner .xj-today { max-width: none; margin-top: 0; }

.xj-day { display: flex; justify-content: center; margin: 0; }
.xj-day span { padding: 1px 10px; border-radius: 999px; color: var(--cpu-text-muted); background: var(--sj-fill); font-size: 12px; }
.xj-notice { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; scroll-margin: 80px; }
.xj-notice header { display: flex; align-items: center; gap: 6px; color: var(--cpu-text-muted); font-size: 12px; }
.xj-notice header span { color: var(--cpu-text-secondary); font-weight: 500; }
.xj-notice-mark { width: 16px; height: 16px; }
.xj-notice b { font-family: var(--sj-serif); font-size: 16px; font-weight: 600; line-height: 1.6; }
.xj-notice p { margin: 0; font-family: var(--sj-serif); font-size: 16px; line-height: 1.8; white-space: pre-wrap; overflow-wrap: anywhere; }
.xj-notice .at-link-btn { margin-top: 2px; }

@media (hover: hover) {
  .xj-side-link:not(:disabled):hover { background: var(--sj-hover); }
}
</style>
