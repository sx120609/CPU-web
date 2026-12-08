<template>
  <div class="at at-settings-host">
    <div class="at-sheet-scrim" @click.self="emit('close')">
      <section class="at-sheet" role="dialog" aria-label="拾间AI 设置">
        <header>
          <h3>设置</h3>
          <button type="button" class="at-icon-btn" aria-label="关闭" @click="emit('close')"><SjIcon name="x" /></button>
        </header>
        <div class="at-sheet-body">
          <p v-if="!options" class="at-sheet-lead">{{ loadError || "正在读取…" }}</p>

          <template v-else>
            <!-- ---------------------------------------------------- 主动找我 -->
            <section ref="proactiveRef" class="at-set is-first">
              <h4>拾小间<RouterLink v-if="showXiaojianLink" class="at-set-link" to="/xiaojian" @click="emit('close')">打开拾小间</RouterLink></h4>
              <div class="at-seg" role="radiogroup" aria-label="主动程度">
                <button
                  v-for="choice in WATCH_CHOICES"
                  :key="choice.value"
                  type="button"
                  role="radio"
                  :aria-checked="watchChoice === choice.value"
                  :class="{ 'is-on': watchChoice === choice.value }"
                  :disabled="watchBusy"
                  @click="pickWatch(choice.value)"
                >{{ choice.label }}</button>
              </div>
              <p class="at-set-text">{{ watchText }}</p>
              <label v-if="watch.enabled" class="at-set-switch">
                <span>
                  <b>交给 AI 判断什么时候找我</b>
                  <small v-if="options.key">它会时不时自己醒来看一眼你的课表、日程、考试和新情况，判断现在要不要找你、下次什么时候再看。每次用你的{{ options.relay.name }}额度跑一小会儿，通常不到一分钱。</small>
                  <small v-else>填上{{ options.relay.name }}密钥后才能打开。现在只按固定规则提醒：成绩、考试、电费、借阅有变化，明显要你去办的学校公告（点名你的学院年级、快截止），换楼来不及。不花额度。</small>
                </span>
                <input type="checkbox" role="switch" :checked="watch.useModel && Boolean(options.key)" :disabled="watchBusy || !options.key" @change="toggleUseModel(($event.target as HTMLInputElement).checked)" />
              </label>
              <AgentProactiveKinds v-if="watch.enabled" />
            </section>

            <!-- ---------------------------------------------------- 它记住的关于我 -->
            <AgentProfile ref="profileRef" />

            <!-- ---------------------------------------------------- 能做的事、跟进、操作记录 -->
            <AgentAbilities ref="abilitiesRef" @changed="emit('changed')" />

            <!-- ---------------------------------------------------- 技能 -->
            <AgentSkills v-if="options.enabled" />

            <!-- ---------------------------------------------------- 模型与密钥 -->
            <section v-if="options.enabled" ref="keyRefSection" class="at-set">
              <h4>模型与密钥</h4>
              <p class="at-sheet-lead">任务和拾小间用你自己在{{ options.relay.name }}的额度调用模型；对话默认用拾间的额度，点对话输入框下面的“站内模型”可以换成这把密钥。用了多少 token 就由{{ options.relay.name }}扣多少，钱不经过拾间，拾间也不另外收。</p>

              <div v-if="options.key" class="at-keycard">
                <div>
                  <b>{{ options.relay.name }}密钥 {{ options.key.hint }}</b>
                  <small v-if="keyStatusText || keyExpiryText">{{ keyStatusText }}<template v-if="keyStatusText && keyExpiryText"> · </template><em :class="{ 'is-warn': keyExpiringSoon }">{{ keyExpiryText }}</em></small>
                  <small v-if="options.key.model">默认模型 {{ options.key.model }}<template v-if="defaultEffortLabel"> · 推理强度{{ defaultEffortLabel }}</template>（在输入框下面的模型名那里换）</small>
                </div>
                <span class="at-keycard-links">
                  <a :href="options.relay.topupUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.topupUrl)">充值<SjIcon name="out" /></a>
                  <a :href="options.relay.keyUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.keyUrl)">管理密钥<SjIcon name="out" /></a>
                </span>
                <p v-if="walletHidden">想在这里看到钱包余额：在{{ options.relay.name }}编辑这把密钥，打开“允许查询用户额度”。</p>
              </div>

              <ol v-else class="at-steps">
                <li>
                  <b>注册{{ options.relay.name }}</b>
                  <span>已经有账号的跳过这一步。</span>
                  <a class="at-btn is-quiet" :href="options.relay.signupUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.signupUrl)">去注册<SjIcon name="out" /></a>
                </li>
                <li>
                  <b>充值，再建一个密钥</b>
                  <span>充多少用多少。密钥在“令牌”页里新建，建好后复制“sk-”开头的那一串。</span>
                  <span class="at-steps-links">
                    <a class="at-btn is-quiet" :href="options.relay.topupUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.topupUrl)">去充值<SjIcon name="out" /></a>
                    <a class="at-btn is-quiet" :href="options.relay.keyUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.keyUrl)">建密钥<SjIcon name="out" /></a>
                  </span>
                </li>
                <li><b>把密钥贴到下面</b></li>
              </ol>
              <p v-if="outsideNote" class="at-sheet-fine">{{ outsideNote }}</p>

              <form class="at-keyform" @submit.prevent="saveKey">
                <label for="as-key-input">{{ options.key ? "换一个密钥" : "密钥" }}</label>
                <div>
                  <input id="as-key-input" ref="keyRef" v-model="keyInput" type="password" autocomplete="off" spellcheck="false" placeholder="sk-…" />
                  <button type="submit" class="at-btn" :disabled="busy || keyInput.trim().length < 16">{{ busy ? "正在检查…" : "保存" }}</button>
                </div>
              </form>
              <p class="at-sheet-fine">保存前会用它向{{ options.relay.name }}要一次模型列表，确认能用。密钥加密存在拾间，只在替你跑任务、回答你选了用它的对话、读取模型和余额时使用，页面上只显示首尾几位，随时可以删掉。</p>
              <button v-if="options.key" type="button" class="at-link-btn is-danger" :disabled="busy" @click="removeKey">删除已保存的密钥</button>
            </section>

            <section v-if="options.enabled && options.platform" class="at-set">
              <h4>任务用谁的额度</h4>
              <div class="at-seg" role="radiogroup" aria-label="用谁的额度">
                <button type="button" role="radio" :aria-checked="keySource === 'own'" :class="{ 'is-on': keySource === 'own' }" @click="pickSource('own')">我的{{ options.relay.name }}密钥</button>
                <button type="button" role="radio" :aria-checked="keySource === 'platform'" :class="{ 'is-on': keySource === 'platform' }" @click="pickSource('platform')">站内线路（仅管理员）</button>
              </div>
            </section>

            <!-- ---------------------------------------------------- 个人模式 -->
            <section v-if="personal" class="at-set">
              <h4>个人模式</h4>
              <p class="at-set-text">{{ personal.on ? `开着：只在你提问时读取你授权的 ${personal.scopes} 项数据。拾间AI 记着你交代的 ${personal.memories} 件事。` : "关着：不会读取你的课表、成绩等个人数据。" }}</p>
              <div class="at-set-actions">
                <template v-if="personal.on">
                  <button type="button" class="at-btn is-quiet" @click="emit('personal', 'permissions')">管理授权</button>
                  <button type="button" class="at-btn is-quiet" @click="emit('personal', 'memories')">它记着的事</button>
                </template>
                <button v-else type="button" class="at-btn" @click="emit('personal', 'enable')">开启个人模式</button>
              </div>
            </section>

            <!-- ---------------------------------------------------- 这台电脑 -->
            <section v-if="options.enabled" class="at-set">
              <h4>这台电脑</h4>
              <template v-if="options.node.online">
                <p class="at-set-text"><b>{{ options.node.deviceName || "这台电脑" }}</b>{{ nodeAbilities }}</p>
                <div v-if="localNodeOnline" class="at-set-actions">
                  <button type="button" class="at-btn is-quiet" @click="desktopNode.showBrowser">打开 AI 浏览器</button>
                  <button type="button" class="at-btn is-quiet" @click="desktopNode.openWorkspace">打开工作文件夹</button>
                </div>
                <div class="at-set-rule"></div>
                <template v-if="nodeFullAccess">
                  <p class="at-set-text"><b>完全权限已开启</b>任务可以在这台电脑上运行命令，读写任何你能打开的文件。</p>
                  <div v-if="localNodeOnline" class="at-set-actions"><button type="button" class="at-btn is-quiet" @click="desktopNode.openSettings">去关闭</button></div>
                </template>
                <template v-else-if="nodeFullAccessAvailable">
                  <p class="at-set-text"><b>完全权限没开</b>现在任务只能用 AI 浏览器和工作文件夹。开启后可以运行命令、装依赖、跑脚本，读写别处的文件。</p>
                  <div v-if="localNodeOnline && desktopNode.canEnableFullAccess" class="at-set-actions"><button type="button" class="at-btn" :disabled="nodeEnabling || fullAccessSyncing" @click="enableFullAccess">{{ nodeEnabling ? "等你确认…" : fullAccessSyncing ? "正在开启…" : "开启完全权限" }}</button></div>
                  <p v-else class="at-set-note">在那台电脑的桌面端“工具 → 拾间节点”里打开。</p>
                </template>
                <p v-else class="at-set-note">桌面端更新到新版后，可以给任务开“完全权限”：运行命令、读写任意位置的文件。</p>
                <p v-if="options.node.features && !options.node.features.includes('files.patch')" class="at-set-note">这台电脑上的桌面版早于 {{ options.desktopExtrasVersion }}，任务用不了补丁改文件、后台命令和 MCP 工具。<a href="/download" target="_blank" rel="noopener">去更新</a></p>
              </template>
              <template v-else-if="nodeState && !nodeState.enabled">
                <p class="at-set-text">这台电脑还没接上，任务只能用站内数据。开启拾间节点后可以上网查资料、读文档、点页面填表单、把结果存成文件。</p>
                <div class="at-set-actions"><button type="button" class="at-btn" :disabled="nodeEnabling" @click="enableNode">{{ nodeEnabling ? "等你确认…" : "开启拾间节点" }}</button></div>
              </template>
              <p v-else-if="nodeState && localNodeConnecting" class="at-set-text">正在连接这台电脑…</p>
              <template v-else-if="nodeState">
                <p class="at-set-text">{{ nodeState.message || "这台电脑没连上" }}，任务只能用站内数据。</p>
                <div class="at-set-actions"><button type="button" class="at-btn is-quiet" @click="desktopNode.openSettings">去设置</button></div>
              </template>
              <p v-else class="at-set-text">电脑没有连接，任务只能用站内数据。要上网查资料、读文档、存文件，在电脑上打开桌面客户端，进“工具 → 拾间节点”开启。</p>
            </section>

            <p class="at-sheet-fine"><a href="/privacy.html#ai" target="_blank" rel="noopener noreferrer">隐私说明</a></p>
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  AGENT_TASK_EFFORT_LABELS,
  agentTaskApi,
  readAgentTaskKeySource,
  saveAgentTaskKeySource,
  type AgentTaskBalance,
  type AgentTaskKeySource,
  type AgentTaskOptions,
  type AssistantWatchLevel,
  type AssistantWatchSettings,
} from "@/api/agentTask";
import { getDesktopBridge } from "@/utils/clientInfo";
import { useDesktopNode } from "@/utils/desktopNode";
import SjIcon from "./SjIcon.vue";
import AgentAbilities from "./AgentAbilities.vue";
import AgentSkills from "./AgentSkills.vue";
import AgentProactiveKinds from "./AgentProactiveKinds.vue";
import AgentProfile from "./AgentProfile.vue";

const props = defineProps<{
  /** 打开时先滚到哪一节。 */
  section?: "proactive" | "key" | "abilities" | "profile" | "";
  /** 没给就不显示“个人模式”一节（比如在拾小间里打开时）。 */
  personal?: { on: boolean; scopes: number; memories: number };
  /** 在拾小间页面里就不用再给“打开拾小间”的链接。 */
  inXiaojian?: boolean;
}>();
const showXiaojianLink = computed(() => !props.inXiaojian);

const emit = defineEmits<{
  (event: "close"): void;
  /** 密钥、额度来源或“主动找我”改了：用到这些的页面重新读一次。 */
  (event: "changed"): void;
  (event: "personal", action: "permissions" | "memories" | "enable"): void;
}>();

const quiet = { suppressErrorMessage: true } as const;
const WATCH_CHOICES: Array<{ value: AssistantWatchLevel | "off"; label: string }> = [
  { value: "off", label: "关" },
  { value: "low", label: "少" },
  { value: "normal", label: "适中" },
  { value: "high", label: "多" },
];

const options = ref<AgentTaskOptions | null>(null);
const loadError = ref("");
const keyStatus = ref<AgentTaskBalance | null>(null);
const keyInput = ref("");
const busy = ref(false);
const outsideNote = ref("");
const keySource = ref<AgentTaskKeySource>(readAgentTaskKeySource());
const watch = ref<AssistantWatchSettings>({ enabled: false, level: "normal", useModel: true });
const watchBusy = ref(false);
const keyRef = ref<HTMLInputElement | null>(null);
const proactiveRef = ref<HTMLElement | null>(null);
const abilitiesRef = ref<InstanceType<typeof AgentAbilities> | null>(null);
const profileRef = ref<InstanceType<typeof AgentProfile> | null>(null);
const keyRefSection = ref<HTMLElement | null>(null);

// ------------------------------------------------------------------ 主动找我
const watchChoice = computed<AssistantWatchLevel | "off">(() => (watch.value.enabled ? watch.value.level : "off"));
const watchText = computed(() => {
  if (!watch.value.enabled) return "关着。拾小间是你的全天候小助理：打开后它替你留意课、日程、考试、成绩、电费和借阅，觉得该说的时候主动找你，没事不打扰。";
  const how = {
    low: "只在要紧的时候找你：出成绩、马上要考试、电费快断、书今天到期。",
    normal: "要紧的事都会说，再加上有用的提前提醒，比如明天一早就有课、今天日程和课撞了。",
    high: "勤一些：早上说说今天的安排、课前提醒地点、到期前提醒，但不说空话。",
  }[watch.value.level];
  return `${how}消息出现在拾小间和站内通知里，绑了微信的也会推到微信。`;
});

async function applyWatch(input: { enabled: boolean; level?: AssistantWatchLevel; useModel?: boolean }) {
  if (watchBusy.value) return;
  watchBusy.value = true;
  const before = watch.value;
  watch.value = { ...before, enabled: input.enabled, ...(input.level ? { level: input.level } : {}), ...(typeof input.useModel === "boolean" ? { useModel: input.useModel } : {}) };
  try {
    const result = await agentTaskApi.setWatch(input, quiet);
    watch.value = result.watch;
    emit("changed");
  } catch {
    watch.value = before;
    ElMessage.error("没改成，稍后再试");
  } finally {
    watchBusy.value = false;
  }
}

function pickWatch(choice: AssistantWatchLevel | "off") {
  if (choice === watchChoice.value) return;
  if (choice === "off") void applyWatch({ enabled: false });
  else void applyWatch({ enabled: true, level: choice });
}

function toggleUseModel(on: boolean) {
  void applyWatch({ enabled: true, useModel: on });
}

// ------------------------------------------------------------------ 密钥
const defaultEffortLabel = computed(() => {
  const key = options.value?.key;
  const effort = key?.model ? key.efforts?.[key.model] : undefined;
  return effort ? AGENT_TASK_EFFORT_LABELS[effort] : "";
});

function formatUsd(value: number) {
  if (value >= 100) return `$${Math.round(value)}`;
  if (value >= 0.01) return `$${value.toFixed(2)}`;
  return value > 0 ? `$${value.toFixed(4)}` : "$0";
}

/** 密钥不限额、又没让查账户余额：这里显示不出钱包里还有多少，告诉用户去哪打开。 */
const walletHidden = computed(() => {
  const status = keyStatus.value;
  return Boolean(status?.unlimited && (status.accountRemainingUsd ?? null) === null);
});

const keyStatusText = computed(() => {
  const status = keyStatus.value;
  if (!status) return "";
  const account = status.accountRemainingUsd ?? null;
  const own = status.keyRemainingUsd ?? null;
  const parts: string[] = [];
  if (status.unlimited) parts.push(account !== null ? `钱包余额约 ${formatUsd(account)}` : "密钥不限额");
  else if (own !== null && account !== null && Math.abs(own - account) >= 0.01) parts.push(`密钥额度剩约 ${formatUsd(own)}`, `钱包余额约 ${formatUsd(account)}`);
  else if (own !== null) parts.push(`密钥额度剩约 ${formatUsd(own)}`);
  else if (status.remainingUsd !== null) parts.push(`余额约 ${formatUsd(status.remainingUsd)}`);
  if (status.modelLimits?.length) parts.push(`只能用 ${status.modelLimits.length} 个模型`);
  return parts.join(" · ");
});

const keyExpiryDays = computed(() => {
  const expiresAt = keyStatus.value?.expiresAt;
  if (!expiresAt) return null;
  const time = new Date(expiresAt).getTime();
  return Number.isFinite(time) ? (time - Date.now()) / 86_400_000 : null;
});
const keyExpiringSoon = computed(() => keyExpiryDays.value !== null && keyExpiryDays.value < 7);
const keyExpiryText = computed(() => {
  const days = keyExpiryDays.value;
  const expiresAt = keyStatus.value?.expiresAt;
  if (days === null || !expiresAt) return "";
  if (days <= 0) return "密钥已到期";
  const date = new Date(expiresAt);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日到期`;
});

/**
 * 去中转站的链接（注册、充值、建密钥）。在桌面客户端里交给系统浏览器开：
 * 那边有用户自己的登录状态和密码管理器，中转站的人机验证也只在正常浏览器里过得去。
 */
function openOutside(event: Event, url: string) {
  const open = getDesktopBridge()?.openExternalUrl;
  if (typeof open !== "function") return;
  event.preventDefault();
  open(url);
  outsideNote.value = "已经用系统浏览器打开。在那边办完，回到这里接着填。";
}

function pickSource(value: AgentTaskKeySource) {
  keySource.value = value;
  saveAgentTaskKeySource(value);
  emit("changed");
}

async function loadBalance() {
  keyStatus.value = options.value?.key ? await agentTaskApi.balance(quiet).catch(() => null) : null;
}

async function loadOptions() {
  try {
    const value = await agentTaskApi.options(quiet);
    options.value = value;
    if (value.watch) watch.value = value.watch;
    if (!value.platform && keySource.value !== "own") pickSource("own");
    void loadBalance();
  } catch (error) {
    loadError.value = error instanceof Error && error.message ? error.message : "设置读不到，稍后再试";
  }
}

async function saveKey() {
  if (busy.value || keyInput.value.trim().length < 16) return;
  busy.value = true;
  try {
    await agentTaskApi.saveKey(keyInput.value.trim());
    keyInput.value = "";
    pickSource("own");
    await loadOptions();
    ElMessage.success("密钥能用，已经保存");
    emit("changed");
  } catch {
    // 原因已经由请求层提示过
  } finally {
    busy.value = false;
  }
}

async function removeKey() {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm("删掉之后，用这个密钥的任务、定时任务和拾小间的 AI 判断都用不了，直到你再填一个。", "删除已保存的密钥", {
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await agentTaskApi.removeKey();
    await loadOptions();
    emit("changed");
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

// ------------------------------------------------------------------ 这台电脑
let nodeSyncTimer = 0;
const desktopNode = useDesktopNode((next, previous) => {
  const online = next.phase === "online";
  if (previous && (previous.phase === "online") === online) return;
  window.clearTimeout(nodeSyncTimer);
  nodeSyncTimer = window.setTimeout(() => { void loadOptions(); }, 1200);
});
const nodeState = desktopNode.state;
const nodeEnabling = desktopNode.enabling;
const localNodeOnline = computed(() => nodeState.value?.phase === "online");
const localNodeConnecting = computed(() => Boolean(nodeState.value?.enabled) && (nodeState.value?.phase === "connecting" || nodeState.value?.phase === "online"));
const nodeFullAccess = computed(() => Boolean(options.value?.node.online && options.value.node.features?.includes("system")));
const nodeFullAccessAvailable = computed(() => Boolean(options.value?.node.features?.includes("system.available")));
const fullAccessSyncing = ref(false);

async function enableNode() {
  if (await desktopNode.enable()) emit("changed");
}

/** 打开完全权限：桌面端确认后节点会断开重连一次，等服务器认到新的本领再收起“正在开启”。 */
async function enableFullAccess() {
  if (!(await desktopNode.enableFullAccess())) return;
  fullAccessSyncing.value = true;
  try {
    for (let attempt = 0; attempt < 6 && !nodeFullAccess.value; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, attempt ? 1500 : 700));
      await loadOptions();
    }
    emit("changed");
  } finally {
    fullAccessSyncing.value = false;
  }
}

const nodeAbilities = computed(() => {
  const features = options.value?.node.features ?? [];
  const list = ["上网查资料", "存文件"];
  if (features.includes("files.binary")) list.push("读 PDF 和文档");
  if (features.includes("files.download")) list.push("下载");
  if (features.includes("browser.act")) list.push("点击和填写网页");
  const text = `已连接，任务可以${list.join("、")}`;
  if (features.length && !features.includes("files.binary")) return `${text}。桌面端更新后还能读文档、操作网页。`;
  if (features.includes("files.binary") && !features.includes("browser.act")) return `${text}。“允许操作网页”在节点里关着。`;
  return `${text}。`;
});

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") emit("close");
}

onMounted(async () => {
  window.addEventListener("keydown", onKeydown);
  await loadOptions();
  await nextTick();
  if (props.section === "proactive") proactiveRef.value?.scrollIntoView({ block: "start" });
  else if (props.section === "abilities") abilitiesRef.value?.scrollIntoView();
  else if (props.section === "profile") profileRef.value?.scrollIntoView();
  else if (props.section === "key" || (options.value?.enabled && !options.value.key && !options.value.platform)) {
    keyRefSection.value?.scrollIntoView({ block: "start" });
    keyRef.value?.focus();
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  window.clearTimeout(nodeSyncTimer);
});
</script>

<style scoped src="./agentTask.css"></style>
<style scoped>
.at-settings-host { position: fixed; z-index: 2100; inset: 0; display: block; pointer-events: none; }
.at-settings-host .at-sheet-scrim { position: fixed; pointer-events: auto; }
.at-settings-host .at-sheet { width: min(560px, 100%); }
.at-set.is-first { padding-top: 4px; border-top: 0; }
.at-set-switch { display: flex; align-items: flex-start; gap: 12px; cursor: pointer; }
.at-set-switch > span { display: flex; flex: 1; flex-direction: column; gap: 2px; min-width: 0; }
.at-set-switch b { font-size: 13px; font-weight: 500; }
.at-set-switch small { color: var(--cpu-text-muted); font-size: 12px; line-height: 1.55; }
.at-set-switch input { flex: none; width: 36px; height: 20px; margin-top: 2px; accent-color: var(--cpu-primary); cursor: pointer; }
.at-set-switch input:disabled { cursor: not-allowed; opacity: 0.5; }
.at-sheet-fine a { color: var(--cpu-text-muted); text-decoration: underline; }
@media (max-width: 640px) {
  .at-settings-host .at-sheet-scrim { align-items: end; padding: 0; }
  .at-settings-host .at-sheet { width: 100%; max-height: 92%; border-radius: 18px 18px 0 0; }
}
</style>
