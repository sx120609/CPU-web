<template>
  <div class="xj sj-theme">
    <header class="xj-head">
      <button type="button" class="xj-icon-btn" aria-label="返回" title="返回" @click="leave"><SjIcon name="back" /></button>
      <XiaojianMark class="xj-head-mark" :awake="watching" />
      <div class="xj-head-copy">
        <h1>拾小间</h1>
        <small :class="{ 'is-on': watching }">{{ statusLine }}</small>
      </div>
      <span class="xj-gap"></span>
      <button type="button" class="xj-icon-btn" aria-label="设置" title="设置" :disabled="!thread" @click="settingsOpen = true"><SjIcon name="gear" /></button>
    </header>

    <main ref="scrollRef" class="xj-scroll" @scroll.passive="onScroll">
      <div class="xj-column">
        <p v-if="loadError" class="xj-stage" role="alert">{{ loadError }}<button type="button" class="xj-link" @click="reload">重试</button></p>
        <p v-else-if="!thread" class="xj-stage">正在读取…</p>
        <p v-else-if="thread.key && !thread.key.enabled" class="xj-stage">拾小间暂未对你的账号开放。</p>

        <template v-else>
          <!-- -------------------------------------------------------- 还没开始 -->
          <section v-if="!watching" class="xj-intro">
            <XiaojianMark class="xj-intro-mark" :awake="false" />
            <h2>拾小间</h2>
            <p class="xj-intro-lead">你的全天候小助理。它替你留意课表、日程、考试、成绩、电费和借阅，觉得该说的时候主动来找你；没事就不打扰。</p>
            <ul class="xj-points">
              <li><SjIcon name="bell" /><span><b>它自己判断什么时候找你</b>换了教室在课前说，考试前一晚提醒带什么，书快到期提前说一声。</span></li>
              <li><SjIcon name="ask" /><span><b>有事直接跟它说</b>“明早八点叫我交表”“以后每周日晚上帮我列下周的课”，它会加日程、设提醒、记在心上。</span></li>
              <li><SjIcon name="mail" /><span><b>消息就在这里</b>同时发到站内通知，绑了微信服务号的也推到微信。</span></li>
            </ul>
            <div class="xj-level" role="radiogroup" aria-label="多久找你一次">
              <button
                v-for="choice in LEVELS"
                :key="choice.value"
                type="button"
                role="radio"
                :aria-checked="introLevel === choice.value"
                :class="{ 'is-on': introLevel === choice.value }"
                @click="introLevel = choice.value"
              ><b>{{ choice.label }}</b><small>{{ choice.hint }}</small></button>
            </div>
            <button type="button" class="xj-primary" :disabled="busy" @click="start">{{ busy ? "正在打开…" : "让拾小间开始留意" }}</button>
            <p class="xj-note">{{ keyNote }}</p>
          </section>

          <!-- -------------------------------------------------------- 今天 -->
          <AssistantToday v-else-if="today" class="xj-today" :data="today" @ask="sendText" @enable="start" @open="openLink" />

          <!-- -------------------------------------------------------- 时间线 -->
          <ol v-if="rows.length" class="xj-thread" aria-live="polite">
            <template v-for="row in rows" :key="row.key">
              <li v-if="row.type === 'day'" class="xj-day"><span>{{ row.label }}</span></li>
              <li v-else-if="row.item.type === 'notice'" class="xj-msg is-xj">
                <div class="xj-bubble is-notice">
                  <b>{{ row.item.title }}</b>
                  <p v-if="row.item.content">{{ row.item.content }}</p>
                  <button v-if="row.item.link && row.item.link !== '/xiaojian'" type="button" class="xj-go" @click="openLink(row.item.link)">去看看<SjIcon name="chev" /></button>
                </div>
                <time>{{ clock(row.item.at) }}</time>
              </li>
              <li v-else-if="row.item.type === 'user'" class="xj-msg is-user">
                <div class="xj-bubble">{{ row.item.text }}</div>
                <time>{{ row.item.queued ? "等它看到" : clock(row.item.at) }}</time>
              </li>
              <li v-else class="xj-msg is-xj">
                <div class="xj-bubble is-reply sj-markdown" v-html="render(row.item.text)"></div>
                <time>{{ clock(row.item.at) }}</time>
              </li>
            </template>

            <li v-if="pendingActive" class="xj-msg is-xj">
              <div class="xj-bubble is-typing"><i></i><i></i><i></i><span>{{ liveLabel }}</span></div>
            </li>
            <li v-else-if="pendingStuck" class="xj-msg is-xj">
              <div class="xj-bubble is-stuck">
                <p>{{ stuckText }}</p>
                <div class="xj-stuck-actions">
                  <button v-if="stuckNeedsSettings" type="button" class="xj-chip-btn" @click="settingsOpen = true">去设置</button>
                  <button v-if="thread.pending && thread.pending.status === 'paused'" type="button" class="xj-chip-btn" :disabled="busy" @click="resumePending">接着办</button>
                </div>
              </div>
            </li>
          </ol>
          <p v-else-if="watching" class="xj-empty">还没有消息。有值得说的，拾小间会在这里找你；你也可以先跟它说点什么。</p>
        </template>
      </div>
    </main>

    <footer v-if="thread && thread.key?.enabled !== false" class="xj-foot">
      <div class="xj-column">
        <div v-if="!rows.length && canChat" class="xj-suggest">
          <button v-for="text in SUGGESTIONS" :key="text" type="button" :disabled="busy" @click="sendText(text)">{{ text }}</button>
        </div>
        <form class="xj-composer" :class="{ 'is-disabled': !canChat }" @submit.prevent="submit">
          <textarea
            ref="inputRef"
            v-model="draft"
            rows="1"
            maxlength="2000"
            :disabled="!canChat"
            :placeholder="canChat ? '跟拾小间说点什么，比如“明早八点提醒我交表”' : '接上中转站密钥后就能跟它聊'"
            @input="resizeInput"
            @keydown.enter.exact.prevent="submit"
          ></textarea>
          <button v-if="canChat" type="submit" class="xj-send" aria-label="发送" :disabled="!draft.trim() || busy"><SjIcon name="up" /></button>
          <button v-else type="button" class="xj-chip-btn" @click="settingsOpen = true">去接上</button>
        </form>
        <p class="xj-foot-note">拾小间用你的{{ thread.key?.relayName || "中转站" }}额度调用模型，内容由 AI 生成，请注意甄别 · <a href="/privacy.html#ai" target="_blank" rel="noopener noreferrer">隐私说明</a></p>
      </div>
    </footer>

    <AssistantSettings v-if="settingsOpen" section="proactive" in-xiaojian @close="settingsOpen = false" @changed="reload" />
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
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
import { renderMarkdown } from "@/utils/markdown";
import { normalizeAiTextControlEscapes } from "@/utils/markdownNormalize";
import SjIcon from "@/views/search/SjIcon.vue";
import AssistantToday from "@/views/search/AssistantToday.vue";
import XiaojianMark from "./XiaojianMark.vue";

const AssistantSettings = defineAsyncComponent(() => import("@/views/search/AssistantSettings.vue"));

const router = useRouter();
const quiet = { suppressErrorMessage: true } as const;

const LEVELS: Array<{ value: AssistantWatchLevel; label: string; hint: string }> = [
  { value: "low", label: "少", hint: "只说要紧的" },
  { value: "normal", label: "适中", hint: "再加提前提醒" },
  { value: "high", label: "多", hint: "早晚都会说说" },
];
const LEVEL_NAMES: Record<AssistantWatchLevel, string> = { low: "少", normal: "适中", high: "多" };
const SUGGESTIONS = ["今天有什么要注意的？", "每天晚上把第二天的课发我", "考试前一天提醒我复习"];

const thread = ref<XiaojianThread | null>(null);
const today = ref<AssistantTodayData | null>(null);
const loadError = ref("");
const busy = ref(false);
const settingsOpen = ref(false);
const introLevel = ref<AssistantWatchLevel>("normal");
const draft = ref("");
const liveLabel = ref("正在想");
const inputRef = ref<HTMLTextAreaElement | null>(null);
const scrollRef = ref<HTMLElement | null>(null);
const nearBottom = ref(true);
let follow: AbortController | null = null;

const watching = computed(() => Boolean(thread.value?.watch.enabled));
const hasKey = computed(() => Boolean(thread.value?.key?.hasKey));
const canChat = computed(() => Boolean(thread.value?.key && (thread.value.key.hasKey || thread.value.key.platform)));
const statusLine = computed(() => {
  const value = thread.value;
  if (!value) return "";
  if (!value.watch.enabled) return "还没开始留意";
  const how = value.watch.useModel && hasKey.value ? "什么时候找你由它判断" : "有变化就提醒";
  return `在替你留意 · ${LEVEL_NAMES[value.watch.level]} · ${how}`;
});
const keyNote = computed(() => (hasKey.value
  ? "每次它醒来看一眼、或者回你一句，都用你的中转站额度跑一小会儿，通常不到一分钱。随时可以在右上角调整或关掉。"
  : "还没接中转站密钥：先只在出成绩、快考试、电费不够、书快到期时发固定提醒，不花钱。接上密钥后它才会自己判断时机、也能跟你聊。"));

const pendingActive = computed(() => {
  const task = thread.value?.pending;
  return Boolean(task && (task.status === "queued" || task.status === "running"));
});
const pendingStuck = computed(() => {
  const task = thread.value?.pending;
  return Boolean(task && (task.status === "paused" || task.status === "failed"));
});
const stuckNeedsSettings = computed(() => ["key", "balance", "model"].includes(thread.value?.pending?.pauseReason ?? ""));
const stuckText = computed(() => {
  const task = thread.value?.pending;
  if (!task) return "";
  if (task.pauseReason === "key") return "中转站密钥用不了了，换一个就能接着办。";
  if (task.pauseReason === "balance") return "中转站余额不够了，充好就能接着办。";
  if (task.pauseReason === "model") return "这个模型用不了，在设置里换一个再接着办。";
  if (task.status === "failed") return task.message || "这件事没办成，换个说法再跟我说一次吧。";
  return task.message || "先停下了，点“接着办”继续。";
});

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

const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" });
const TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false });
function dayOf(at: string) {
  return DAY.format(new Date(at));
}
function dayLabel(day: string) {
  const now = Date.now();
  if (day === DAY.format(new Date(now))) return "今天";
  if (day === DAY.format(new Date(now - 86_400_000))) return "昨天";
  const [, month, date] = day.split("-");
  return `${Number(month)} 月 ${Number(date)} 日`;
}
function clock(at: string) {
  return TIME.format(new Date(at));
}
function render(text: string) {
  return renderMarkdown(normalizeAiTextControlEscapes(text));
}

// ------------------------------------------------------------------ 读取
async function load() {
  const value = await agentTaskApi.xiaojian(quiet);
  thread.value = value;
  loadError.value = "";
  if (value.watch.enabled) void loadToday();
  if (value.pending && (value.pending.status === "queued" || value.pending.status === "running")) startFollow(value.pending.id);
}

async function loadToday() {
  today.value = await searchApi.assistantToday({ suppressErrorMessage: true, cacheTtlMs: 0 }).catch(() => today.value);
}

async function reload() {
  try {
    await load();
    void scrollToEnd(true);
  } catch (error) {
    loadError.value = error instanceof Error && error.message ? error.message : "读不到，稍后再试";
  }
}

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

// ------------------------------------------------------------------ 说话
function sendText(text: string) {
  draft.value = text;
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
            else if (step.kind === "note" && step.label) liveLabel.value = "正在想";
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
    void scrollToEnd(nearBottom.value);
  })();
}

// ------------------------------------------------------------------ 页面
function resizeInput() {
  const el = inputRef.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
}

function onScroll() {
  const el = scrollRef.value;
  nearBottom.value = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 160;
}

async function scrollToEnd(force = false) {
  if (!force && !nearBottom.value) return;
  await nextTick();
  const el = scrollRef.value;
  if (el) el.scrollTop = el.scrollHeight;
}

function openLink(link: string) {
  if (/^\/(?!\/)/u.test(link)) void router.push(link);
}

function leave() {
  if (window.history.state?.back) router.back();
  else void router.push("/search");
}

onMounted(() => {
  void reload();
});

onBeforeUnmount(() => {
  follow?.abort();
});
</script>

<style src="@/views/search/sjTheme.css"></style>
<style scoped>
/* 按钮从零开始画，只在这页里生效；:where 不加权重，下面每个按钮自己的样式照常生效 */
:where(.xj) :where(button) { margin: 0; padding: 0; border: 0; color: inherit; background: none; font: inherit; cursor: pointer; -webkit-appearance: none; appearance: none; }
:where(.xj) :where(button):disabled { cursor: default; }
.xj { --xj-column: 720px; display: flex; flex-direction: column; width: 100%; height: 100%; min-height: 0; overflow: hidden; color: var(--cpu-text); background: var(--cpu-bg); font-size: 14px; line-height: 1.6; }
.xj-column { width: 100%; max-width: var(--xj-column); box-sizing: border-box; margin: 0 auto; padding: 0 20px; }
.xj-gap { flex: 1; }
.xj-head { display: flex; flex: none; align-items: center; gap: 10px; padding: 10px 14px; }
.xj-head-mark { width: 30px; height: 30px; }
.xj-head-copy { display: flex; flex-direction: column; min-width: 0; }
.xj-head-copy h1 { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.3; }
.xj-head-copy small { overflow: hidden; color: var(--cpu-text-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.xj-head-copy small.is-on::before { content: ""; display: inline-block; width: 6px; height: 6px; margin-right: 6px; border-radius: 50%; background: var(--cpu-success, #2e9e6b); vertical-align: 1px; }
.xj-icon-btn { display: grid; width: 36px; height: 36px; flex: none; place-items: center; border-radius: 10px; color: var(--cpu-text-muted); font-size: 18px; transition: background-color 0.2s, color 0.2s; }
.xj-icon-btn:disabled { opacity: 0.35; }

.xj-scroll { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 8px 0 20px; scrollbar-width: thin; scrollbar-color: var(--sj-fill-2) transparent; }
.xj-stage { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 18vh 0 0; color: var(--cpu-text-muted); text-align: center; }
.xj-link { color: var(--cpu-primary); }

/* 还没开始 */
.xj-intro { display: flex; flex-direction: column; align-items: center; padding: 6vh 0 12px; text-align: center; }
.xj-intro-mark { width: 64px; height: 64px; }
.xj-intro h2 { margin: 14px 0 6px; font-family: var(--sj-serif); font-size: 24px; font-weight: 500; letter-spacing: 0.02em; }
.xj-intro-lead { max-width: 30em; margin: 0; color: var(--cpu-text-secondary); font-size: 14px; line-height: 1.75; }
.xj-points { display: flex; flex-direction: column; gap: 12px; width: 100%; max-width: 460px; margin: 22px 0 0; padding: 16px; border-radius: 16px; background: var(--cpu-card); box-shadow: 0 0 0 0.5px var(--cpu-border-soft); list-style: none; text-align: left; }
.xj-points li { display: flex; gap: 10px; }
.xj-points svg { flex: none; margin-top: 3px; color: var(--cpu-primary); font-size: 16px; }
.xj-points span { color: var(--cpu-text-secondary); font-size: 13px; line-height: 1.6; }
.xj-points b { display: block; color: var(--cpu-text); font-size: 14px; font-weight: 500; }
.xj-level { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: 100%; max-width: 460px; margin: 16px 0 0; }
.xj-level button { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 10px 6px; border-radius: 12px; background: var(--sj-fill); transition: background-color 0.2s, box-shadow 0.2s; }
.xj-level button b { font-size: 14px; font-weight: 500; }
.xj-level button small { color: var(--cpu-text-muted); font-size: 12px; }
.xj-level button.is-on { background: var(--cpu-card); box-shadow: 0 0 0 1.5px var(--cpu-primary); }
.xj-primary { height: 40px; margin: 18px 0 0; padding: 0 22px; border-radius: 12px; color: var(--cpu-button-on-primary); background: var(--cpu-button-primary); font-size: 14px; font-weight: 500; }
.xj-primary:disabled { opacity: 0.6; }
.xj-note { max-width: 460px; margin: 10px 0 0; color: var(--cpu-text-muted); font-size: 12px; line-height: 1.6; }

.xj-today { margin: 4px 0 8px; }

/* 时间线 */
.xj-thread { display: flex; flex-direction: column; gap: 10px; margin: 0; padding: 0; list-style: none; }
.xj-day { display: flex; justify-content: center; margin: 12px 0 2px; }
.xj-day span { padding: 1px 10px; border-radius: 999px; color: var(--cpu-text-muted); background: var(--sj-fill); font-size: 12px; }
.xj-msg { display: flex; flex-direction: column; gap: 3px; max-width: 86%; }
.xj-msg time { color: var(--cpu-text-muted); font-size: 12px; }
.xj-msg.is-user { align-self: flex-end; align-items: flex-end; }
.xj-msg.is-xj { align-self: flex-start; align-items: flex-start; }
.xj-bubble { box-sizing: border-box; max-width: 100%; padding: 9px 13px; border-radius: 16px; overflow-wrap: anywhere; font-size: 14px; line-height: 1.65; white-space: pre-wrap; }
.is-user .xj-bubble { border-bottom-right-radius: 6px; background: var(--sj-fill-2); }
.is-xj .xj-bubble { border-bottom-left-radius: 6px; background: var(--cpu-card); box-shadow: 0 0 0 0.5px var(--cpu-border-soft); }
.xj-bubble.is-notice b { display: block; font-size: 14px; font-weight: 600; }
.xj-bubble.is-notice p { margin: 2px 0 0; color: var(--cpu-text-secondary); }
.xj-bubble.is-reply { white-space: normal; }
.xj-bubble.is-reply :deep(p) { margin: 0.4em 0; }
.xj-bubble.is-reply :deep(> :first-child) { margin-top: 0; }
.xj-bubble.is-reply :deep(> :last-child) { margin-bottom: 0; }
.xj-bubble.is-reply :deep(ul), .xj-bubble.is-reply :deep(ol) { margin: 0.4em 0; padding-left: 1.3em; }
.xj-bubble.is-reply :deep(a) { color: var(--cpu-primary); }
.xj-bubble.is-reply :deep(h1), .xj-bubble.is-reply :deep(h2), .xj-bubble.is-reply :deep(h3), .xj-bubble.is-reply :deep(h4) { margin: 0.6em 0 0.2em; font-size: 14px; font-weight: 600; line-height: 1.5; }
.xj-bubble.is-reply :deep(table) { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; font-size: 13px; }
.xj-bubble.is-reply :deep(th), .xj-bubble.is-reply :deep(td) { padding: 4px 8px; border-bottom: 0.5px solid var(--cpu-border-soft); text-align: left; }
.xj-go { display: inline-flex; align-items: center; gap: 2px; margin-top: 6px; color: var(--cpu-primary); font-size: 13px; }
.xj-go svg { font-size: 12px; }
.xj-bubble.is-typing { display: flex; align-items: center; gap: 4px; color: var(--cpu-text-muted); font-size: 13px; }
.xj-bubble.is-typing i { width: 5px; height: 5px; border-radius: 50%; background: var(--cpu-text-muted); animation: xj-dot 1.2s ease-in-out infinite; }
.xj-bubble.is-typing i:nth-child(2) { animation-delay: 0.15s; }
.xj-bubble.is-typing i:nth-child(3) { animation-delay: 0.3s; }
.xj-bubble.is-typing span { margin-left: 6px; }
.xj-bubble.is-stuck p { margin: 0; }
.xj-stuck-actions { display: flex; gap: 8px; margin-top: 8px; }
.xj-chip-btn { flex: none; height: 30px; padding: 0 12px; border-radius: 9px; color: var(--cpu-text); background: var(--sj-fill); font-size: 13px; }
.xj-chip-btn:disabled { opacity: 0.5; }
.xj-empty { margin: 18px 0 0; color: var(--cpu-text-muted); font-size: 13px; text-align: center; }

/* 输入 */
.xj-foot { flex: none; padding: 6px 0 calc(10px + env(safe-area-inset-bottom)); background: linear-gradient(to bottom, transparent, var(--cpu-bg) 14px); }
.xj-suggest { display: flex; gap: 8px; margin-bottom: 8px; overflow-x: auto; scrollbar-width: none; }
.xj-suggest::-webkit-scrollbar { display: none; }
.xj-suggest button { flex: none; padding: 5px 12px; border-radius: 999px; color: var(--cpu-text-secondary); background: var(--sj-fill); font-size: 13px; white-space: nowrap; }
.xj-composer { display: flex; align-items: flex-end; gap: 8px; padding: 8px 8px 8px 14px; border-radius: 18px; background: var(--cpu-card); box-shadow: var(--sj-composer-shadow), 0 0 0 0.5px var(--cpu-border-soft); }
.xj-composer textarea { flex: 1; min-height: 24px; max-height: 160px; padding: 5px 0; border: 0; color: var(--cpu-text); background: transparent; font: inherit; font-size: 14px; line-height: 1.6; resize: none; outline: none; }
.xj-composer textarea::placeholder { color: var(--cpu-text-muted); }
.xj-composer.is-disabled textarea { cursor: not-allowed; }
.xj-send { display: grid; width: 34px; height: 34px; flex: none; place-items: center; border-radius: 11px; color: var(--cpu-button-on-primary); background: var(--cpu-button-primary); font-size: 16px; }
.xj-send:disabled { opacity: 0.4; }
.xj-foot-note { margin: 6px 0 0; color: var(--cpu-text-muted); font-size: 12px; text-align: center; }
.xj-foot-note a { color: inherit; text-decoration: underline; }

@keyframes xj-dot { 0%, 80%, 100% { opacity: 0.25; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-2px); } }

@media (hover: hover) {
  .xj-icon-btn:not(:disabled):hover { color: var(--cpu-text); background: var(--sj-fill); }
  .xj-level button:not(.is-on):hover, .xj-suggest button:hover, .xj-chip-btn:not(:disabled):hover { background: var(--sj-fill-2); }
}

@media (max-width: 640px) {
  .xj-column { padding: 0 14px; }
  .xj-head { padding: 8px 8px; }
  .xj-msg { max-width: 90%; }
  .xj-intro { padding-top: 3vh; }
}

@media (prefers-reduced-motion: reduce) {
  .xj-bubble.is-typing i { animation: none; }
}
</style>
