<template>
  <ol class="ob" aria-label="开始使用任务">
    <li class="ob-step" :class="{ 'is-done': keyReady }">
      <span class="ob-mark" aria-hidden="true"><SjIcon v-if="keyReady" name="check" /><b v-else>1</b></span>
      <div class="ob-body">
        <strong>{{ keyReady ? "模型密钥已接上" : "接上你的模型密钥" }}</strong>
        <p v-if="!keyReady">在{{ relayName }}注册、复制密钥、粘贴进来，三步就好。任务按 token 用你自己的额度，本站不收钱。</p>
      </div>
      <button v-if="!keyReady" type="button" class="at-btn" @click="emit('settings', 'key')">去接上</button>
    </li>

    <li class="ob-step" :class="{ 'is-done': online }">
      <span class="ob-mark" aria-hidden="true"><SjIcon v-if="online" name="check" /><b v-else>2</b></span>
      <div class="ob-body">
        <strong v-if="online">电脑已连接<em v-if="deviceName"> · {{ deviceName }}</em></strong>
        <strong v-else>连上你的电脑 <em>可选</em></strong>
        <p v-if="!online && inDesktop">读网页、下载文件、填表、整理文件，都在这台电脑上做。打开节点就能用。</p>
        <p v-else-if="!online">读网页、下载文件、填表、整理文件，要在你自己的电脑上做：装上拾间桌面版、登录同一个账号，会自动连上。不连也能查你的课表成绩、排计划、定时提醒。</p>
        <p v-if="sent" class="ob-sent">{{ sent }}</p>
      </div>
      <template v-if="!online">
        <button v-if="inDesktop" type="button" class="at-btn" :disabled="enabling" @click="emit('enable-node')">{{ enabling ? "等你确认…" : "打开节点" }}</button>
        <div v-else class="ob-actions">
          <button type="button" class="at-btn" :class="{ 'is-quiet': !onPhone }" :disabled="sending" @click="sendToComputer">{{ sending ? "正在发…" : "发到我的电脑" }}</button>
          <a v-if="!onPhone" class="at-btn" href="/download" target="_blank" rel="noopener">下载桌面版</a>
        </div>
      </template>
    </li>
  </ol>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { agentTaskApi } from "@/api/agentTask";
import SjIcon from "./SjIcon.vue";

const props = defineProps<{
  relayName: string;
  keyReady: boolean;
  /** 服务器或桌面端认到的在线状态。 */
  nodeOnline: boolean;
  /** 页面开在新版桌面端里：节点由这台电脑直接开。 */
  inDesktop: boolean;
  enabling?: boolean;
  /** 输入框里正写着的那句话，一起发到电脑上。 */
  draft: string;
}>();

const emit = defineEmits<{
  (event: "settings", section: "key"): void;
  (event: "enable-node"): void;
  /** 轮询发现节点连上了：父组件重新读一次选项。 */
  (event: "online"): void;
}>();

const polled = ref<{ online: boolean; deviceName: string } | null>(null);
const online = computed(() => props.nodeOnline || Boolean(polled.value?.online));
const deviceName = computed(() => polled.value?.deviceName || "");
const sending = ref(false);
const sent = ref("");
const onPhone = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse) and (max-width: 900px)").matches;

// 等着用户在电脑上装好：只问服务器内存里的连接表，每 8 秒一次，最多 15 分钟，页面在后台时不问。
const POLL_MS = 8_000;
const POLL_FOR_MS = 15 * 60_000;
let timer = 0;
let startedAt = 0;

async function poll() {
  if (online.value || props.inDesktop) return stop();
  if (Date.now() - startedAt > POLL_FOR_MS) return stop();
  if (document.visibilityState === "visible") {
    try {
      const state = await agentTaskApi.node();
      polled.value = { online: state.online, deviceName: state.deviceName };
      if (state.online) {
        emit("online");
        return stop();
      }
    } catch {
      // 读不到就下次再问
    }
  }
  timer = window.setTimeout(() => void poll(), POLL_MS);
}

function start() {
  if (timer || online.value || props.inDesktop) return;
  startedAt = Date.now();
  timer = window.setTimeout(() => void poll(), POLL_MS);
}

function stop() {
  window.clearTimeout(timer);
  timer = 0;
}

async function sendToComputer() {
  sending.value = true;
  try {
    const result = await agentTaskApi.sendToComputer(props.draft.trim(), { suppressErrorMessage: true });
    sent.value = result.wechat
      ? "已发到你的站内通知和微信。在电脑上打开它，装好登录后这里会自动显示已连接。"
      : "已发到你的站内通知。在电脑上登录拾间打开它，装好后这里会自动显示已连接。";
    start();
  } catch {
    sent.value = "没发出去，过一会儿再试，或者直接在电脑上打开拾间的下载页。";
  } finally {
    sending.value = false;
  }
}

watch(() => props.nodeOnline, (value) => { if (value) stop(); });
onMounted(start);
onBeforeUnmount(stop);
</script>

<style scoped src="./agentTask.css"></style>
<style scoped>
/* 根元素也带着父组件 .at :where(ol) 的重置，加一层选择器压过它 */
ol.ob.ob { display: flex; flex-direction: column; gap: 0; width: 100%; max-width: 520px; margin: 18px auto 0; padding: 4px 14px; border-radius: 16px; background: var(--sj-inset); text-align: left; }
.ob .ob-step { display: flex; align-items: center; gap: 12px; padding: 10px 0; }
.ob .ob-step + .ob-step { border-top: 0.5px solid var(--cpu-border-soft); }
.ob .ob-mark { display: grid; flex: none; place-items: center; width: 22px; height: 22px; border-radius: 50%; color: var(--cpu-text-secondary); background: var(--sj-fill-2); font-size: 12px; }
.ob .ob-mark b { font-weight: 600; }
.ob .is-done .ob-mark { color: var(--cpu-button-on-primary); background: var(--cpu-primary); }
.ob .ob-body { flex: 1; min-width: 0; }
.ob .ob-body strong { display: block; color: var(--cpu-text); font-size: 14px; font-weight: 500; }
.ob .ob-body em { color: var(--cpu-text-muted); font-size: 12px; font-style: normal; font-weight: 400; }
.ob .ob-body p { margin-top: 2px; color: var(--cpu-text-secondary); font-size: 12px; line-height: 1.5; }
.ob .ob-body .ob-sent { color: var(--cpu-primary); }
.ob .is-done .ob-body strong { color: var(--cpu-text-secondary); }
/* agentTask.css 在这里也会被注入一遍，.at :where(button) 的重置排在后面会把按钮洗白，按钮样式再写一层 */
.ob .ob-step .at-btn { padding: 0 14px; color: var(--cpu-button-on-primary); background: var(--cpu-button-primary); }
.ob .ob-step .at-btn.is-quiet { color: var(--cpu-text); background: var(--sj-fill); }
.ob .ob-actions { display: flex; flex: none; flex-direction: column; gap: 6px; }
@media (max-width: 560px) {
  .ob .ob-step { flex-wrap: wrap; }
  .ob .ob-body { flex: 1 1 calc(100% - 34px); }
  .ob .ob-step > .at-btn, .ob .ob-actions { margin-left: 34px; }
  .ob .ob-actions { flex-direction: row; }
}
</style>
