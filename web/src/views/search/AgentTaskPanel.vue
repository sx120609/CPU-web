<template>
  <section class="at">
    <header class="at-head">
      <button type="button" class="at-icon-btn" :aria-label="view === 'list' ? '回到对话' : '返回'" @click="goBack"><SjIcon name="back" /></button>
      <h2>{{ headTitle }}</h2>
      <span class="at-gap"></span>
      <button v-if="view === 'detail' && current && !isActive(current.status)" type="button" class="at-icon-btn" aria-label="删除这个任务" title="删除" :disabled="busy" @click="removeCurrent"><SjIcon name="trash" /></button>
      <button v-if="(view === 'list' || view === 'detail') && options?.enabled" type="button" class="at-pill" @click="openNew"><SjIcon name="plus" />新任务</button>
    </header>

    <div ref="bodyRef" class="at-body">
      <div class="at-inner">
        <p v-if="loadError" class="at-notice" role="alert">{{ loadError }}<button type="button" @click="reload">重试</button></p>

        <p v-else-if="!options" class="at-empty">正在读取…</p>

        <!-- ------------------------------------------------------ 接上模型 -->
        <form v-else-if="view === 'key'" class="at-new" @submit.prevent="saveKey">
          <h3 class="at-title">{{ options.key ? `换一个${options.relay.name}密钥` : "先接上模型" }}</h3>
          <p class="at-lead">任务用你自己在{{ options.relay.name }}的额度调用模型：用了多少 token 就由{{ options.relay.name }}扣多少，钱不经过拾间，拾间也不另外收。</p>
          <ol class="at-setup">
            <li>
              <b>注册{{ options.relay.name }}</b>
              <span>已经有账号的跳过这一步。</span>
              <a class="at-link" :href="options.relay.signupUrl" target="_blank" rel="noopener">去注册<SjIcon name="out" /></a>
            </li>
            <li>
              <b>充值，再建一个密钥</b>
              <span>充多少用多少。密钥在“令牌”页里新建，建好后复制“sk-”开头的那一串。</span>
              <span class="at-links">
                <a class="at-link" :href="options.relay.topupUrl" target="_blank" rel="noopener">去充值<SjIcon name="out" /></a>
                <a class="at-link" :href="options.relay.keyUrl" target="_blank" rel="noopener">建密钥<SjIcon name="out" /></a>
              </span>
            </li>
            <li>
              <b>把密钥贴到这里</b>
              <input
                ref="keyRef"
                v-model="keyInput"
                class="at-input is-line"
                type="password"
                autocomplete="off"
                spellcheck="false"
                aria-label="密钥"
                placeholder="sk-…"
              />
            </li>
          </ol>
          <div class="at-submit">
            <button type="submit" class="at-primary" :disabled="busy || keyInput.trim().length < 16">{{ busy ? "正在检查…" : "保存" }}</button>
            <button v-if="options.key" type="button" class="at-text-btn is-danger" :disabled="busy" @click="removeKey">删除已保存的密钥</button>
          </div>
          <p class="at-fine">保存前会用它向{{ options.relay.name }}要一次模型列表，确认能用。密钥加密存在拾间，只在替你跑任务时使用，页面上只显示首尾几位，随时可以删掉。</p>
        </form>

        <!-- ---------------------------------------------------------- 新任务 -->
        <form v-else-if="view === 'new'" class="at-new" @submit.prevent="create">
          <h3 class="at-title">交给拾间AI 一件事</h3>
          <p class="at-lead">它在后台一步步做：查你授权过的站内数据，借你的电脑上网查资料、读文档、点页面填表单、把结果存成文件。做完在这里交成果，中途可以关掉页面。</p>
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

          <template v-if="options.platform">
            <h4 class="at-label">用谁的额度</h4>
            <div class="at-choices is-two" role="radiogroup" aria-label="用谁的额度">
              <button type="button" role="radio" :aria-checked="keySource === 'own'" :class="{ 'is-on': keySource === 'own' }" @click="keySource = 'own'">
                <b>我的{{ options.relay.name }}密钥</b><small>{{ options.key ? options.key.hint : "还没有填" }}</small>
              </button>
              <button type="button" role="radio" :aria-checked="keySource === 'platform'" :class="{ 'is-on': keySource === 'platform' }" @click="keySource = 'platform'">
                <b>站内线路</b><small>仅管理员 · {{ options.platform.model }}</small>
              </button>
            </div>
          </template>

          <template v-if="keySource === 'own'">
            <div v-if="!options.key" class="at-card">
              <p>还没有接上模型。任务用你自己在{{ options.relay.name }}的额度，按 token 计费。</p>
              <button type="button" class="at-secondary" @click="openKey('new')">去接上</button>
            </div>
            <template v-else>
              <h4 class="at-label">模型</h4>
              <div class="at-row">
                <select v-model="model" class="at-select" aria-label="模型" :disabled="!models.length">
                  <option v-if="!models.length" :value="model">{{ model || "正在读取…" }}</option>
                  <option v-for="item in models" :key="item" :value="item">{{ modelLabel(item) }}</option>
                </select>
                <button type="button" class="at-icon-btn" aria-label="重新读取模型列表" title="重新读取" :disabled="modelsLoading" @click="loadModels(true)"><SjIcon name="repeat" /></button>
              </div>
              <p v-if="modelsMessage" class="at-fine is-warn">{{ modelsMessage }}</p>
              <p v-else-if="modelPriceText" class="at-fine">{{ modelPriceText }}</p>
            </template>
          </template>

          <h4 class="at-label">这次最多用</h4>
          <div class="at-choices" :class="`is-n${Math.min(4, options.tokenLimitChoices.length)}`" role="radiogroup" aria-label="这次最多用多少 token">
            <button
              v-for="choice in options.tokenLimitChoices"
              :key="choice"
              type="button"
              role="radio"
              :aria-checked="tokenLimit === choice"
              :class="{ 'is-on': tokenLimit === choice }"
              @click="tokenLimit = choice"
            ><b>{{ choice ? formatTokens(choice) : "不设上限" }}</b><small>{{ choice ? "token" : "用多少算多少" }}</small></button>
          </div>
          <p class="at-fine">{{ keySource === "own" ? `用掉的 token 由${options.relay.name}按它的价格扣。` : "站内线路的花费记在站点账上。" }}到了上限会先停下来问你，不会自己往上加。</p>

          <label class="at-check">
            <input v-model="repeat" type="checkbox" />
            <span>定时重复做</span>
          </label>
          <div v-if="repeat" class="at-repeat">
            <div class="at-choices is-two" role="radiogroup" aria-label="多久一次">
              <button type="button" role="radio" :aria-checked="repeatKind === 'daily'" :class="{ 'is-on': repeatKind === 'daily' }" @click="repeatKind = 'daily'"><b>每天</b></button>
              <button type="button" role="radio" :aria-checked="repeatKind === 'weekly'" :class="{ 'is-on': repeatKind === 'weekly' }" @click="repeatKind = 'weekly'"><b>每周几</b></button>
            </div>
            <div v-if="repeatKind === 'weekly'" class="at-days" role="group" aria-label="每周哪几天">
              <button v-for="(name, index) in weekdayNames" :key="name" type="button" :aria-pressed="repeatDays.includes(index + 1)" :class="{ 'is-on': repeatDays.includes(index + 1) }" @click="toggleDay(index + 1)">{{ name }}</button>
            </div>
            <label class="at-time">
              <span>几点开始（北京时间）</span>
              <input v-model="repeatTime" type="time" required />
            </label>
            <p class="at-fine">到点自动开一个任务，做完发站内通知。那时电脑没开的话，要用电脑的步骤会等电脑上线再做。</p>
          </div>

          <ul class="at-facts">
            <li :class="options.node.online ? 'is-ok' : localNodeConnecting ? 'is-warn' : 'is-off'">
              <i></i>
              <span v-if="options.node.online">
                电脑已连接{{ options.node.deviceName ? `（${options.node.deviceName}）` : "" }}：{{ nodeAbilities }}
                <button v-if="localNodeOnline" type="button" class="at-text-btn" @click="desktopNode.openWorkspace">打开工作文件夹</button>
              </span>
              <!-- 页面开在新版桌面端里：这台电脑的节点状态直接读得到，也能在这里开 -->
              <span v-else-if="nodeState && !nodeState.enabled">
                这台电脑还没接上，这次只能用站内数据。开启拾间节点后可以上网查资料、读文档、存文件
                <button type="button" class="at-text-btn" :disabled="nodeEnabling" @click="enableNode">{{ nodeEnabling ? "等你确认…" : "开启" }}</button>
              </span>
              <span v-else-if="nodeState && localNodeConnecting && nodeUnseen">
                这台电脑的节点开着，但这个账号下没看到它。确认桌面端登录的是同一个账号
                <button type="button" class="at-text-btn" @click="desktopNode.openSettings">去设置</button>
              </span>
              <span v-else-if="nodeState && localNodeConnecting">正在连接这台电脑…</span>
              <span v-else-if="nodeState">
                {{ nodeState.message || "这台电脑没连上" }}，这次只能用站内数据
                <button type="button" class="at-text-btn" @click="desktopNode.openSettings">去设置</button>
              </span>
              <span v-else>电脑没有连接，这次只能用站内数据。要上网查资料，在桌面端“工具 → 拾间节点”里开启</span>
            </li>
            <li v-if="keySource === 'own' && options.key" class="is-ok">
              <i></i>
              <span>
                {{ options.relay.name }}密钥 {{ options.key.hint }}<template v-if="keyStatusText"> · {{ keyStatusText }}</template><template v-if="keyExpiryText"> · <em class="at-key-date" :class="{ 'is-warn': keyExpiringSoon }">{{ keyExpiryText }}</em></template>
                <button type="button" class="at-text-btn" @click="openKey('new')">更换</button>
                <a class="at-text-btn" :href="options.relay.topupUrl" target="_blank" rel="noopener">充值</a>
                <small v-if="walletHidden" class="at-key-tip">
                  想在这里看到钱包余额：在{{ options.relay.name }}编辑这把密钥，打开“允许查询用户额度”。
                  <a :href="options.relay.keyUrl" target="_blank" rel="noopener">去设置</a>
                </small>
              </span>
            </li>
          </ul>

          <div class="at-submit">
            <button type="submit" class="at-primary" :disabled="!canCreate">{{ busy ? "正在保存…" : repeat ? "保存定时任务" : "开始" }}</button>
            <span v-if="!repeat && options.openTasks >= options.maxOpenTasks" class="at-fine">已有 {{ options.openTasks }} 个任务在进行，等一个做完再开</span>
            <span v-else-if="repeat && schedules.length >= options.maxSchedules" class="at-fine">定时任务最多 {{ options.maxSchedules }} 个</span>
          </div>
        </form>

        <!-- ------------------------------------------------------------ 列表 -->
        <template v-else-if="view === 'list'">
          <div v-if="!options.enabled" class="at-empty">
            <p>任务功能暂未对你的账号开放。</p>
          </div>
          <div v-else-if="!tasks.length && !schedules.length" class="at-empty">
            <h3 class="at-title">还没有任务</h3>
            <p>要做很多步的事交给任务：查资料、读文档、汇总、整理成文件。它在后台做，做完告诉你。</p>
            <button type="button" class="at-primary" @click="openNew">开一个任务</button>
          </div>
          <template v-else>
            <ul v-if="tasks.length" class="at-list">
              <li v-for="task in tasks" :key="task.id">
                <button type="button" class="at-item" @click="openTask(task.id)">
                  <i class="at-dot" :class="`is-${task.status}`"></i>
                  <span class="at-item-copy">
                    <strong>{{ task.title || task.goal }}</strong>
                    <small>{{ statusText(task) }} · {{ usageText(task) }} · {{ relativeTime(task.updatedAt) }}<template v-if="task.scheduled"> · 定时</template></small>
                  </span>
                  <SjIcon name="chev" />
                </button>
              </li>
            </ul>

            <template v-if="schedules.length">
              <h4 class="at-label">定时任务</h4>
              <ul class="at-list is-sched">
                <li v-for="item in schedules" :key="item.id" :class="{ 'is-off': !item.enabled }">
                  <span class="at-sched-mark"><SjIcon name="history" /></span>
                  <span class="at-item-copy">
                    <strong>{{ item.goal }}</strong>
                    <small>{{ item.when }} · {{ item.enabled ? `下次 ${formatWhen(item.nextRunAt)}` : "已停用" }}<template v-if="item.tokenLimit"> · 每次最多 {{ formatTokens(item.tokenLimit) }} token</template></small>
                    <small v-if="item.lastError" class="is-warn">{{ item.lastError }}</small>
                  </span>
                  <button type="button" class="at-text-btn" :disabled="busy" @click="toggleSchedule(item)">{{ item.enabled ? "停用" : "启用" }}</button>
                  <button type="button" class="at-icon-btn" aria-label="删除这个定时任务" title="删除" :disabled="busy" @click="removeSchedule(item)"><SjIcon name="trash" /></button>
                </li>
              </ul>
            </template>
          </template>
        </template>

        <!-- ------------------------------------------------------------ 详情 -->
        <template v-else-if="current">
          <p class="at-goal">{{ current.goal }}</p>

          <div class="at-state" :class="`is-${current.status}`">
            <span class="at-state-line">
              <i class="at-dot" :class="`is-${current.status}`"></i>
              <b>{{ statusText(current) }}</b>
              <span class="at-gap"></span>
              <span class="at-usage" :title="usageTitle(current)">{{ usageText(current) }}</span>
            </span>
            <span v-if="current.tokenLimit > 0" class="at-meter" aria-hidden="true"><i :style="{ width: `${usagePercent}%` }"></i></span>
            <p v-if="current.message">{{ current.message }}</p>
            <p v-else-if="current.status === 'queued'">排队中，马上开始。可以先关掉页面。</p>
            <p class="at-state-meta">{{ current.keySource === "platform" ? "站内线路" : options.relay.name }} · {{ current.model }}</p>
          </div>

          <div v-if="isActive(current.status) && localNodeOnline && nodeState" class="at-card is-browser">
            <p>{{ nodeState.browsing ? `正在用浏览器${nodeState.activity ? `：${nodeState.activity}` : ""}` : "要上网时，它用的是这个窗口里的浏览器标签页" }}</p>
            <button type="button" class="at-secondary" @click="desktopNode.showBrowser">看它操作</button>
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
            <button v-if="current.tokenLimit > 0" type="button" class="at-text-btn" :disabled="busy" @click="liftLimit">改成不设上限</button>
            <span class="at-fine">停止后不再产生新的用量</span>
          </div>

          <form v-else-if="canResume" class="at-resume" @submit.prevent="resumeCurrent">
            <h4 class="at-label">{{ current.status === "paused" ? "接着做" : "还要它做什么" }}</h4>

            <div v-if="current.pauseReason === 'key' || current.pauseReason === 'balance'" class="at-card">
              <p>{{ current.pauseReason === "key" ? `换上新的${options.relay.name}密钥后，从停下的地方接着做。` : `到${options.relay.name}充值后，从停下的地方接着做。` }}</p>
              <button v-if="current.pauseReason === 'key'" type="button" class="at-secondary" @click="openKey('detail')">更换密钥</button>
              <a v-else class="at-secondary" :href="options.relay.topupUrl" target="_blank" rel="noopener">去充值</a>
            </div>

            <div v-if="current.pauseReason === 'node' && nodeState && !localNodeOnline" class="at-card">
              <template v-if="!nodeState.enabled">
                <p>这一步要用电脑，这台电脑的拾间节点还没开。开启后会从停下的地方接着做。</p>
                <button type="button" class="at-secondary" :disabled="nodeEnabling" @click="enableNode">{{ nodeEnabling ? "等你确认…" : "开启这台电脑的节点" }}</button>
              </template>
              <template v-else-if="localNodeConnecting">
                <p>正在连接这台电脑，连上后会从停下的地方接着做。</p>
              </template>
              <template v-else>
                <p>{{ nodeState.message || "这台电脑没连上" }}。连上后会从停下的地方接着做。</p>
                <button type="button" class="at-secondary" @click="desktopNode.openSettings">去设置</button>
              </template>
            </div>

            <div v-if="current.pauseReason === 'model' && current.keySource === 'own'" class="at-row">
              <select v-model="resumeModel" class="at-select" aria-label="换一个模型" :disabled="!models.length">
                <option v-if="!models.length" :value="resumeModel">{{ resumeModel || "正在读取…" }}</option>
                <option v-for="item in models" :key="item" :value="item">{{ modelLabel(item) }}</option>
              </select>
            </div>

            <textarea
              v-model="followUp"
              class="at-input"
              rows="2"
              maxlength="1000"
              aria-label="补充要求"
              :placeholder="current.status === 'paused' ? '可以补一句要求，也可以直接接着做' : '例如：再补上 2024 年之后的文献，重新整理一份'"
            ></textarea>

            <div v-if="current.tokenLimit > 0" class="at-choices" :class="`is-n${Math.min(4, raiseChoices.length + (limitReached ? 0 : 1))}`" role="radiogroup" aria-label="token 上限">
              <button v-if="!limitReached" type="button" role="radio" :aria-checked="resumeLimit === current.tokenLimit" :class="{ 'is-on': resumeLimit === current.tokenLimit }" @click="resumeLimit = current.tokenLimit">
                <b>上限不变</b><small>还剩 {{ formatTokens(Math.max(0, current.tokenLimit - current.usedTokens)) }}</small>
              </button>
              <button
                v-for="choice in raiseChoices"
                :key="choice"
                type="button"
                role="radio"
                :aria-checked="resumeLimit === choice"
                :class="{ 'is-on': resumeLimit === choice }"
                @click="resumeLimit = choice"
              ><b>{{ choice ? `上限到 ${formatTokens(choice)}` : "不设上限" }}</b><small>{{ choice ? "token" : "用多少算多少" }}</small></button>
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
  formatTokens,
  type AgentTask,
  type AgentTaskBalance,
  type AgentTaskKeySource,
  type AgentTaskModelDetail,
  type AgentTaskOptions,
  type AgentTaskSchedule,
  type AgentTaskStep,
} from "@/api/agentTask";
import { useDesktopNode } from "@/utils/desktopNode";
import SjIcon from "./SjIcon.vue";

const props = defineProps<{
  /** 从通知点进来：直接打开这个任务。 */
  initialTaskId?: string;
}>();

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
const weekdayNames = ["一", "二", "三", "四", "五", "六", "日"];

type View = "list" | "new" | "detail" | "key";

const view = ref<View>("list");
const keyReturn = ref<View>("new");
const options = ref<AgentTaskOptions | null>(null);
const tasks = ref<AgentTask[]>([]);
const schedules = ref<AgentTaskSchedule[]>([]);
const current = ref<AgentTask | null>(null);
const steps = ref<AgentTaskStep[]>([]);
const loadError = ref("");
const busy = ref(false);
const goal = ref("");
const keySource = ref<AgentTaskKeySource>("own");
const tokenLimit = ref(-1);
const model = ref("");
const models = ref<string[]>([]);
const modelsMessage = ref("");
const modelsLoading = ref(false);
const balance = ref<number | null>(null);
const keyStatus = ref<AgentTaskBalance | null>(null);
const modelDetails = ref<Record<string, AgentTaskModelDetail>>({});
const keyInput = ref("");
const repeat = ref(false);
const repeatKind = ref<"daily" | "weekly">("daily");
const repeatDays = ref<number[]>([1, 2, 3, 4, 5]);
const repeatTime = ref("08:00");
const followUp = ref("");
const resumeLimit = ref(0);
const resumeModel = ref("");
const stepsOpen = ref(true);
const copied = ref(false);
const bodyRef = ref<HTMLElement | null>(null);
const goalRef = ref<HTMLTextAreaElement | null>(null);
const keyRef = ref<HTMLInputElement | null>(null);

let follow: AbortController | null = null;
let listTimer = 0;
let copiedTimer = 0;

const isActive = (status: string) => status === "queued" || status === "running";

const headTitle = computed(() => {
  if (view.value === "new") return "新任务";
  if (view.value === "key") return "接上模型";
  if (view.value === "detail") return current.value?.title || "任务";
  return "任务";
});
const sourceReady = computed(() => {
  const value = options.value;
  if (!value) return false;
  return keySource.value === "platform" ? Boolean(value.platform) : Boolean(value.key && model.value);
});
const canCreate = computed(() => {
  const value = options.value;
  if (!value?.enabled || busy.value || goal.value.trim().length < 4 || tokenLimit.value < 0 || !sourceReady.value) return false;
  if (repeat.value) {
    return schedules.value.length < value.maxSchedules && /^\d{2}:\d{2}$/u.test(repeatTime.value) && (repeatKind.value === "daily" || repeatDays.value.length > 0);
  }
  return value.openTasks < value.maxOpenTasks;
});
// 页面开在新版桌面端里时，这台电脑的节点状态由桌面端直接给，不用等服务器那边的在线状态。
// 旧版桌面端和普通浏览器里 nodeState 一直是 null，界面照原样。
let nodeSyncTimer = 0;
const nodeUnseen = ref(false);
const desktopNode = useDesktopNode((next, previous) => {
  // 节点刚连上或刚断开：服务器记的在线状态要重新读一次才跟着变
  const online = next.phase === "online";
  if (previous && (previous.phase === "online") === online) return;
  syncNodeOptions(online, 3);
});

/** 服务器那边认到这台电脑可能比桌面端晚一拍，没对上就隔一会儿再读，最多几次。 */
function syncNodeOptions(online: boolean, attempts: number) {
  window.clearTimeout(nodeSyncTimer);
  if (!options.value || options.value.node.online === online) {
    nodeUnseen.value = false;
    return;
  }
  if (attempts <= 0) {
    // 桌面端说连上了，读了几次服务器都没认到：多半是桌面端登录的不是这个账号
    nodeUnseen.value = online;
    return;
  }
  nodeSyncTimer = window.setTimeout(() => {
    void loadOptions().catch(() => undefined).then(() => {
      if ((nodeState.value?.phase === "online") === online) syncNodeOptions(online, attempts - 1);
    });
  }, attempts === 3 ? 800 : 2500);
}
const nodeState = desktopNode.state;
const nodeEnabling = desktopNode.enabling;
const localNodeOnline = computed(() => nodeState.value?.phase === "online");
// 桌面端说连上了、服务器还没认到的那一小会儿也算“正在连接”
const localNodeConnecting = computed(() => Boolean(nodeState.value?.enabled) && (nodeState.value?.phase === "connecting" || nodeState.value?.phase === "online"));
// 选项是后读到的（面板刚打开）：那时桌面端早就连上了，不会再有状态变化来触发核对，这里补上
const nodeMismatch = computed(() => Boolean(options.value) && localNodeOnline.value && !options.value?.node.online);
watch(nodeMismatch, (mismatch) => {
  if (mismatch) syncNodeOptions(true, 3);
  else nodeUnseen.value = false;
});

async function enableNode() {
  await desktopNode.enable();
}

const nodeAbilities = computed(() => {
  const features = options.value?.node.features ?? [];
  const list = ["上网查资料", "存文件"];
  if (features.includes("files.binary")) list.push("读 PDF 和文档");
  if (features.includes("files.download")) list.push("下载");
  if (features.includes("browser.act")) list.push("点击和填写网页");
  const text = `可以${list.join("、")}`;
  if (features.length && !features.includes("files.binary")) return `${text}。桌面端更新后还能读文档、操作网页`;
  if (features.includes("files.binary") && !features.includes("browser.act")) return `${text}。“允许操作网页”在节点里关着`;
  return text;
});
const usagePercent = computed(() => {
  const task = current.value;
  if (!task || task.tokenLimit <= 0) return 0;
  return Math.min(100, Math.round((task.usedTokens / task.tokenLimit) * 100));
});
const toolStepCount = computed(() => steps.value.filter((step) => step.kind === "tool").length || steps.value.length);
const limitReached = computed(() => {
  const task = current.value;
  return Boolean(task && task.tokenLimit > 0 && task.usedTokens >= task.tokenLimit);
});
/** 接着做时能调到的上限：翻一倍、后台给的更高几档、不设上限。 */
const raiseChoices = computed(() => {
  const task = current.value;
  if (!task || task.tokenLimit <= 0) return [];
  const higher = (options.value?.tokenLimitChoices ?? []).filter((choice) => choice > task.tokenLimit);
  const list = [...new Set([task.tokenLimit * 2, ...higher])].sort((a, b) => a - b).slice(0, 2);
  return [...list, 0];
});
const canResume = computed(() => Boolean(options.value?.enabled && current.value && ["paused", "done", "stopped"].includes(current.value.status)));
const canSubmitResume = computed(() => {
  const task = current.value;
  if (!task || busy.value) return false;
  if (limitReached.value && resumeLimit.value === task.tokenLimit) return false;
  if (task.status === "paused") return true;
  return followUp.value.trim().length > 0;
});

function formatUsd(value: number) {
  if (value >= 100) return `$${Math.round(value)}`;
  if (value >= 0.01) return `$${value.toFixed(2)}`;
  return value > 0 ? `$${value.toFixed(4)}` : "$0";
}

function formatPrice(value: number) {
  return `$${Number(value.toFixed(value < 1 ? 3 : 2))}`;
}

/** 这次任务花了多少：中转站实际扣的优先，其次按标价估。 */
function costText(task: AgentTask) {
  if (task.keySource !== "own") return "";
  if (task.costUsd && task.costUsd > 0) return `约 ${formatUsd(task.costUsd)}`;
  if (task.listCostUsd && task.listCostUsd > 0) return `标价约 ${formatUsd(task.listCostUsd)}`;
  return "";
}

function usageText(task: AgentTask) {
  const used = `用了 ${formatTokens(task.usedTokens)} token`;
  const text = task.tokenLimit > 0 && (isActive(task.status) || task.status === "paused") ? `${used} / 上限 ${formatTokens(task.tokenLimit)}` : used;
  const cost = costText(task);
  return cost ? `${text} · ${cost}` : text;
}

function usageTitle(task: AgentTask) {
  const tokens = `输入 ${formatTokens(task.inputTokens)}（其中命中缓存 ${formatTokens(task.cachedTokens)}），输出 ${formatTokens(task.outputTokens)}`;
  if (task.keySource !== "own") return tokens;
  const relayName = options.value?.relay.name ?? "中转站";
  if (task.costUsd && task.costUsd > 0) return `${tokens}。花费按${relayName}密钥额度的前后变化算，同一把密钥同时在别处用会算多`;
  if (task.listCostUsd && task.listCostUsd > 0) return `${tokens}。花费按${relayName}的标价估，实际以它按你密钥所在分组扣的为准`;
  return tokens;
}

/** 认得出密钥所在分组时，价钱都按那个分组的倍率折好再给人看。 */
function appliedRatio(id: string) {
  return modelDetails.value[id]?.applied?.ratio ?? 1;
}

function modelLabel(id: string) {
  const price = modelDetails.value[id]?.price;
  if (!price) return id;
  const ratio = appliedRatio(id);
  if (price.input !== null && price.output !== null) return `${id} · ${formatPrice(price.input * ratio)} / ${formatPrice(price.output * ratio)}`;
  if (price.perRequest !== null) return `${id} · ${formatPrice(price.perRequest * ratio)} 每次请求`;
  return id;
}

function appliedGroupText(detail: AgentTaskModelDetail) {
  const applied = detail.applied;
  if (!applied) return "";
  const times = applied.ratio === 1 ? "按标价" : `标价的 ${applied.ratio} 倍`;
  if (applied.source === "key") return `密钥在“${applied.group}”分组，${times}`;
  if (applied.source === "recent") return `这把密钥上次用它走的是“${applied.group}”分组，${times}`;
  const highest = Math.max(...detail.groups.map((group) => group.ratio));
  const other = highest > applied.ratio ? `；这个分组不通时会换到别的，最高 ${highest} 倍` : "";
  return `自动分组，先走“${applied.group}”，${times}${other}`;
}

const modelPriceText = computed(() => {
  const detail = modelDetails.value[model.value];
  const price = detail?.price;
  if (!price || !options.value) return "";
  const ratio = detail.applied?.ratio ?? 1;
  const parts: string[] = [];
  if (price.input !== null) parts.push(`输入 ${formatPrice(price.input * ratio)}`);
  if (price.output !== null) parts.push(`输出 ${formatPrice(price.output * ratio)}`);
  if (price.cacheRead !== null) parts.push(`命中缓存 ${formatPrice(price.cacheRead * ratio)}`);
  if (!parts.length && price.perRequest === null) return "";
  const base = parts.length ? `${parts.join("，")}，每百万 token` : `每次请求 ${formatPrice((price.perRequest ?? 0) * ratio)}`;
  const extra = parts.length && price.perRequest !== null ? `，另加每次请求 ${formatPrice(price.perRequest * ratio)}` : "";
  const varies = price.varies ? "，长上下文或分时段价格不同" : "";
  if (detail.applied) return `你的实际价格：${base}${extra}${varies}（${appliedGroupText(detail)}）。`;
  const ratios = [...new Set(detail.groups.map((group) => group.ratio))];
  const ratioText = ratios.length && ratios.some((value) => value !== 1)
    ? `，再乘密钥所在分组的倍率（${ratios.length > 1 ? `${ratios[0]}–${ratios[ratios.length - 1]}` : ratios[0]}）`
    : "";
  return `${options.value.relay.name}标价：${base}${extra}${varies}${ratioText}。`;
});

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
  return `密钥 ${date.getMonth() + 1} 月 ${date.getDate()} 日到期`;
});

function statusText(task: AgentTask) {
  if (task.status === "queued") return "排队中";
  if (task.status === "running") return "正在做";
  if (task.status === "done") return "做完了";
  if (task.status === "failed") return "没做成";
  if (task.status === "stopped") return "已停止";
  if (task.pauseReason === "limit") return "到上限，先停下了";
  if (task.pauseReason === "key") return "密钥用不了，先停下了";
  if (task.pauseReason === "balance") return "余额不够，先停下了";
  if (task.pauseReason === "model") return "模型用不了，先停下了";
  if (task.pauseReason === "node") return "等电脑连上";
  return "先停下了";
}

function stepIcon(step: AgentTaskStep) {
  if (step.kind === "note") return "bulb";
  if (step.status === "done") return "check";
  if (step.status === "running") return "repeat";
  return "x";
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

/** 下一次什么时候跑：今天 / 明天 / 几月几日，加时间。 */
function formatWhen(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000);
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (days === 0) return `今天 ${time}`;
  if (days === 1) return `明天 ${time}`;
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${time}`;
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

async function loadModels(fresh = false) {
  if (!options.value?.key || modelsLoading.value) return;
  modelsLoading.value = true;
  try {
    const result = await agentTaskApi.models(fresh, quiet);
    models.value = result.models;
    modelDetails.value = result.details ?? {};
    modelsMessage.value = result.message;
    if (!model.value || (result.models.length && !result.models.includes(model.value))) model.value = result.model;
  } catch {
    modelsMessage.value = "模型列表暂时读不到，稍后再试";
  } finally {
    modelsLoading.value = false;
  }
}

async function loadBalance() {
  if (!options.value?.key) {
    balance.value = null;
    keyStatus.value = null;
    return;
  }
  const status = await agentTaskApi.balance(quiet).catch(() => null);
  keyStatus.value = status;
  balance.value = status?.remainingUsd ?? null;
}

async function loadOptions() {
  const value = await agentTaskApi.options(quiet);
  options.value = value;
  if (!value.tokenLimitChoices.includes(tokenLimit.value)) tokenLimit.value = value.tokenLimitChoices[0] ?? 0;
  if (!value.key && value.platform) keySource.value = "platform";
  else if (!value.platform) keySource.value = "own";
  if (value.key) {
    if (!model.value) model.value = value.key.model;
    void loadModels();
    void loadBalance();
  } else {
    models.value = [];
    model.value = "";
    balance.value = null;
  }
}

async function loadList() {
  const [list, repeats] = await Promise.all([agentTaskApi.list(quiet), agentTaskApi.schedules(quiet)]);
  tasks.value = list.tasks;
  schedules.value = repeats.schedules;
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
  loadError.value = "";
  stepsOpen.value = !current.value?.result;
  void followTask(id);
}

function openNew() {
  stopFollow();
  void loadOptions().catch(() => undefined);
  // 既没有密钥、也走不了站内线路：先去接上模型
  if (options.value && !options.value.key && !options.value.platform) {
    openKey("new");
    return;
  }
  view.value = "new";
  void nextTick(() => goalRef.value?.focus());
}

function openKey(back: View) {
  stopFollow();
  keyReturn.value = back;
  keyInput.value = "";
  view.value = "key";
  void nextTick(() => keyRef.value?.focus());
}

function goBack() {
  if (view.value === "list") {
    emit("close");
    return;
  }
  if (view.value === "key") {
    if (keyReturn.value === "detail" && current.value) void openTask(current.value.id);
    else if (keyReturn.value === "new" && (options.value?.key || options.value?.platform)) view.value = "new";
    else view.value = "list";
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

function toggleDay(day: number) {
  repeatDays.value = repeatDays.value.includes(day)
    ? repeatDays.value.filter((item) => item !== day)
    : [...repeatDays.value, day].sort((a, b) => a - b);
}

async function saveKey() {
  if (busy.value || keyInput.value.trim().length < 16) return;
  busy.value = true;
  try {
    const saved = await agentTaskApi.saveKey(keyInput.value.trim());
    keyInput.value = "";
    models.value = saved.models;
    model.value = saved.model;
    modelsMessage.value = "";
    keySource.value = "own";
    await loadOptions();
    ElMessage.success("密钥能用，已经保存");
    goBack();
  } catch {
    // 原因已经由请求层提示过
  } finally {
    busy.value = false;
  }
}

async function removeKey() {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm("删掉之后，用这个密钥的任务和定时任务都跑不了，直到你再填一个。", "删除已保存的密钥", {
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
    view.value = "list";
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function create() {
  if (!canCreate.value) return;
  busy.value = true;
  const input = {
    goal: goal.value.trim(),
    tokenLimit: tokenLimit.value,
    keySource: keySource.value,
    ...(keySource.value === "own" && model.value !== options.value?.key?.model ? { model: model.value } : {}),
  };
  try {
    if (repeat.value) {
      const { schedule } = await agentTaskApi.createSchedule({
        ...input,
        kind: repeatKind.value,
        timeOfDay: repeatTime.value,
        weekdays: repeatKind.value === "weekly" ? repeatDays.value : [],
      });
      schedules.value.push(schedule);
      goal.value = "";
      repeat.value = false;
      view.value = "list";
      ElMessage.success(`定时任务已保存：${schedule.when}`);
    } else {
      const { task } = await agentTaskApi.create({ ...input, ...(keySource.value === "own" ? { model: model.value } : {}) });
      // 这次选了别的模型：记成默认，下次不用再选
      const saved = options.value?.key;
      if (keySource.value === "own" && saved && saved.model !== model.value) {
        const chosen = model.value;
        void agentTaskApi.setModel(chosen, quiet).then(() => { saved.model = chosen; }).catch(() => undefined);
      }
      goal.value = "";
      mergeTask(task);
      await openTask(task.id);
    }
  } catch {
    // 原因已经由请求层提示过
    void loadOptions().catch(() => undefined);
  } finally {
    busy.value = false;
  }
}

async function toggleSchedule(item: AgentTaskSchedule) {
  if (busy.value) return;
  busy.value = true;
  try {
    const { schedule } = await agentTaskApi.updateSchedule(item.id, { enabled: !item.enabled });
    schedules.value = schedules.value.map((entry) => (entry.id === schedule.id ? schedule : entry));
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function removeSchedule(item: AgentTaskSchedule) {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm("以后不再自动开这个任务；已经做过的任务和成果都留着。", "删除这个定时任务", {
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await agentTaskApi.removeSchedule(item.id);
    schedules.value = schedules.value.filter((entry) => entry.id !== item.id);
  } catch {
    // 同上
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

async function liftLimit() {
  const task = current.value;
  if (!task || busy.value) return;
  busy.value = true;
  try {
    const updated = await agentTaskApi.setTokenLimit(task.id, 0);
    current.value = updated.task;
    mergeTask(updated.task);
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
    const detail = await agentTaskApi.resume(task.id, {
      message: followUp.value.trim(),
      ...(task.tokenLimit > 0 && resumeLimit.value !== task.tokenLimit ? { tokenLimit: resumeLimit.value } : {}),
      ...(task.keySource === "own" && resumeModel.value && resumeModel.value !== task.model ? { model: resumeModel.value } : {}),
    });
    current.value = detail.task;
    steps.value = detail.steps;
    mergeTask(detail.task);
    followUp.value = "";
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
  if (!task) return;
  const changed = !previous || previous.id !== task.id || previous.status !== task.status || previous.tokenLimit !== task.tokenLimit;
  if (!changed) return;
  // 到上限停下的：默认选调高一档，省得用户再点一次
  resumeLimit.value = task.tokenLimit > 0 && task.usedTokens >= task.tokenLimit ? raiseChoices.value[0] ?? 0 : task.tokenLimit;
  resumeModel.value = task.model;
});

onMounted(async () => {
  await reload();
  if (props.initialTaskId && tasks.value.some((task) => task.id === props.initialTaskId)) {
    void openTask(props.initialTaskId);
  } else {
    // 有正在做的就直接打开它，省一步
    const active = tasks.value.find((task) => isActive(task.status));
    if (active) void openTask(active.id);
    else if (options.value?.enabled && !tasks.value.length && !schedules.value.length) openNew();
  }
  listTimer = window.setInterval(() => {
    if (view.value === "list" && (schedules.value.some((item) => item.enabled) || tasks.value.some((task) => isActive(task.status) || (task.status === "paused" && task.pauseReason === "node")))) {
      void loadList().catch(() => undefined);
    }
  }, 10_000);
});

onBeforeUnmount(() => {
  stopFollow();
  window.clearInterval(listTimer);
  window.clearTimeout(copiedTimer);
  window.clearTimeout(nodeSyncTimer);
});
</script>

<style scoped>
.at { position: relative; display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; }
.at :where(button) { margin: 0; padding: 0; border: 0; color: inherit; background: none; font: inherit; text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.at :where(button:disabled) { cursor: default; }
.at :where(a) { color: inherit; text-decoration: none; }
.at :where(button:focus-visible, a:focus-visible, summary:focus-visible, textarea:focus-visible, input:focus-visible, select:focus-visible) { outline: 2px solid var(--cpu-primary); outline-offset: 2px; }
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
.at-fine.is-warn, .at-item-copy small.is-warn { color: #b7791f; }
.at-key-date { font-style: normal; }
.at-key-tip { display: block; margin-top: 2px; color: var(--cpu-text-muted); font-size: 12px; }
.at-key-tip a { color: var(--cpu-primary); }
.at-key-date.is-warn { color: #b7791f; }
.at-empty { display: flex; flex-direction: column; align-items: center; gap: 12px; margin: 0; padding: 72px 0 0; color: var(--cpu-text-muted); text-align: center; }
.at-empty p { max-width: 380px; }
.at-notice { display: flex; align-items: center; gap: 8px; margin: 0; padding: 10px 14px; border-radius: 12px; color: var(--cpu-text-secondary); background: var(--sj-inset); font-size: 13px; }
.at-notice button { margin-left: auto; color: var(--cpu-primary); font-weight: 500; }

.at-new, .at-resume { display: flex; flex-direction: column; gap: 16px; }
.at-input { display: block; width: 100%; box-sizing: border-box; padding: 14px 16px; border: 0; border-radius: 16px; outline: 0; color: var(--cpu-text); background: var(--cpu-card); box-shadow: 0 0 0 0.5px var(--cpu-border), var(--sj-composer-shadow); font: inherit; line-height: 1.6; resize: vertical; }
.at-input.is-line { height: 40px; margin-top: 8px; padding: 0 14px; border-radius: 12px; box-shadow: 0 0 0 0.5px var(--cpu-border); font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 13px; }
.at-input::placeholder { color: var(--cpu-text-muted); }
.at-examples { display: flex; flex-wrap: wrap; gap: 8px; margin-top: -4px; }
.at-examples button { padding: 5px 12px; border-radius: 999px; color: var(--cpu-text-secondary); background: var(--sj-fill); font-size: 13px; transition: background-color 0.2s; }

.at-setup { display: flex; flex-direction: column; gap: 0; margin: 0; padding: 0; list-style: none; counter-reset: at-step; }
.at-setup li { position: relative; display: flex; flex-direction: column; gap: 4px; padding: 0 0 20px 36px; counter-increment: at-step; }
.at-setup li::before { content: counter(at-step); position: absolute; top: 0; left: 0; display: grid; width: 22px; height: 22px; place-items: center; border-radius: 50%; color: var(--cpu-text-secondary); background: var(--sj-fill); font-size: 12px; font-weight: 600; }
.at-setup li:not(:last-child)::after { content: ""; position: absolute; top: 28px; bottom: 6px; left: 10.5px; width: 1px; background: var(--cpu-border); }
.at-setup b { font-size: 14px; font-weight: 600; line-height: 22px; }
.at-setup span { color: var(--cpu-text-secondary); font-size: 13px; }
.at-links { display: flex; flex-wrap: wrap; gap: 16px; }
.at-link { display: inline-flex; align-items: center; gap: 4px; align-self: flex-start; margin-top: 2px; color: var(--cpu-primary); font-size: 13px; font-weight: 500; }
.at-link svg { font-size: 12px; }
.at-text-btn { margin-left: 10px; color: var(--cpu-primary); font-size: 13px; }
.at-text-btn.is-danger { margin-left: 4px; color: var(--cpu-text-muted); }
.at-text-btn:disabled { opacity: 0.5; }

.at-card { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 14px; border-radius: 14px; background: var(--sj-inset); }
.at-card p { margin: 0; color: var(--cpu-text-secondary); font-size: 13px; }
.at-card .at-secondary { display: inline-flex; flex: none; align-items: center; }
.at-card.is-browser { padding: 10px 14px; }
.at-row { display: flex; align-items: center; gap: 6px; }
.at-select { flex: 1; min-width: 0; height: 40px; padding: 0 12px; border: 0; border-radius: 12px; color: var(--cpu-text); background: var(--cpu-card); box-shadow: 0 0 0 0.5px var(--cpu-border); font: inherit; font-size: 14px; }

.at-choices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.at-choices.is-two, .at-choices.is-n2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.at-choices.is-n4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.at-choices.is-n1 { grid-template-columns: minmax(0, 1fr); }
.at-choices button { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 10px 14px; border-radius: 12px; box-shadow: inset 0 0 0 0.5px var(--cpu-border); transition: background-color 0.2s, box-shadow 0.2s; }
.at-choices button b { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.at-choices button small { overflow: hidden; color: var(--cpu-text-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.at-choices button.is-on { background: color-mix(in srgb, var(--cpu-primary) 8%, transparent); box-shadow: inset 0 0 0 1.5px var(--cpu-primary); }

.at-check { display: inline-flex; align-items: center; gap: 8px; align-self: flex-start; font-size: 14px; cursor: pointer; }
.at-check input { width: 16px; height: 16px; margin: 0; accent-color: var(--cpu-primary); }
.at-repeat { display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: 14px; background: var(--sj-inset); }
.at-days { display: flex; flex-wrap: wrap; gap: 6px; }
.at-days button { display: grid; width: 36px; height: 36px; place-items: center; border-radius: 50%; color: var(--cpu-text-secondary); box-shadow: inset 0 0 0 0.5px var(--cpu-border); font-size: 13px; transition: background-color 0.2s, color 0.2s; }
.at-days button.is-on { color: var(--cpu-button-on-primary); background: var(--cpu-button-primary); box-shadow: none; }
.at-time { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: var(--cpu-text-secondary); font-size: 13px; }
.at-time input { height: 36px; padding: 0 10px; border: 0; border-radius: 10px; color: var(--cpu-text); background: var(--cpu-card); box-shadow: 0 0 0 0.5px var(--cpu-border); font: inherit; font-size: 14px; font-variant-numeric: tabular-nums; }

.at-facts { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; color: var(--cpu-text-secondary); font-size: 13px; list-style: none; }
.at-facts li { display: flex; align-items: baseline; gap: 10px; }
.at-facts i { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--cpu-text-muted); transform: translateY(-1px); }
.at-facts .is-ok i { background: #2e9e6b; }
.at-facts .is-warn i { background: #d99a1c; }
.at-facts .is-off i { background: none; box-shadow: inset 0 0 0 1.5px var(--cpu-text-muted); }

.at-submit, .at-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.at-primary { height: 38px; padding: 0 22px; border-radius: 999px; color: var(--cpu-button-on-primary); background: var(--cpu-button-primary); font-size: 14px; font-weight: 500; transition: filter 0.2s; }
.at-primary:disabled { opacity: 0.4; }
.at-secondary { height: 36px; padding: 0 18px; border-radius: 999px; color: var(--cpu-text); background: var(--sj-fill); font-size: 14px; font-weight: 500; line-height: 36px; transition: background-color 0.2s; }
.at-secondary:disabled { opacity: 0.5; }
.at-actions .at-text-btn { margin-left: 0; }

.at-list { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
.at-list li + li { box-shadow: 0 -0.5px 0 var(--cpu-border-soft); }
.at-item { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 8px; border-radius: 12px; transition: background-color 0.2s; }
.at-item > svg { flex: none; color: var(--cpu-text-muted); font-size: 14px; }
.at-item-copy { display: flex; flex: 1; flex-direction: column; min-width: 0; }
.at-item-copy strong { overflow: hidden; font-size: 14px; font-weight: 500; text-overflow: ellipsis; white-space: nowrap; }
.at-item-copy small { overflow: hidden; color: var(--cpu-text-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.at-list.is-sched { margin-top: 4px; }
.at-list.is-sched li { display: flex; align-items: center; gap: 12px; padding: 10px 0 10px 8px; }
.at-list.is-sched li.is-off .at-item-copy strong { color: var(--cpu-text-muted); }
.at-list.is-sched .at-text-btn { flex: none; margin-left: 0; }
.at-sched-mark { display: grid; width: 8px; flex: none; place-items: center; color: var(--cpu-text-muted); font-size: 14px; }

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
.at-state p.at-state-meta { overflow: hidden; color: var(--cpu-text-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }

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
  .at-choices button:not(.is-on):hover, .at-days button:not(.is-on):hover { background: var(--sj-hover); }
  .at-result-tools button:hover { color: var(--cpu-text); background: var(--sj-fill); }
  .at-link:hover, .at-text-btn:not(:disabled):hover { text-decoration: underline; }
}
@media (prefers-reduced-motion: reduce) {
  .at-dot, .at-steps li.is-running .at-step-mark svg { animation: none; }
}
@media (max-width: 640px) {
  .at-inner { padding: 8px 16px 32px; }
  .at-title { font-size: 18px; }
  .at-choices { gap: 6px; }
  .at-choices.is-n4 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .at-choices button { padding: 8px 10px; }
  .at-goal { max-width: 100%; }
  .at-card { flex-direction: column; align-items: flex-start; }
}
</style>
