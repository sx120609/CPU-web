<template>
  <div class="agent-task-pane">
    <el-alert v-if="loadError" type="error" :closable="false" show-icon :title="loadError">
      <template #default><el-button size="small" :loading="loading" @click="load">重试</el-button></template>
    </el-alert>

    <div class="overview-grid" v-loading="loading">
      <div class="overview-card">
        <span>用户的模型走</span>
        <strong class="is-text">{{ data?.setup.relay.name || "—" }}</strong>
        <small>{{ relayHost }}</small>
      </div>
      <div class="overview-card">
        <span>已保存密钥的用户</span>
        <strong>{{ data?.setup.savedKeys ?? 0 }}</strong>
        <small>开着的定时任务 {{ data?.setup.activeSchedules ?? 0 }} 个</small>
      </div>
      <div class="overview-card">
        <span>最近 {{ rows.length }} 个任务用了</span>
        <strong>{{ tokens(totalTokens) }}</strong>
        <small>其中用户自带密钥 {{ tokens(ownTokens) }}</small>
      </div>
      <div class="overview-card">
        <span>站内线路花了</span>
        <strong>{{ yuan(platformCost) }}</strong>
        <small>{{ data?.setup.platform.ready ? `${data.setup.platform.serviceName || "拾间AI 线路"} · ${data.setup.platform.model}` : "站内线路现在不可用" }}</small>
      </div>
    </div>

    <template v-if="form && data">
      <section class="settings-card">
        <div class="section-head"><div><h3>谁能用</h3><p>任务是让拾间AI 在后台连续做很多步的功能。模型费用由用户自己在中转站的密钥承担，本站不出这笔钱，也不扣次数和点数。</p></div></div>
        <el-radio-group v-model="form.audience">
          <el-radio-button value="off">关闭</el-radio-button>
          <el-radio-button value="admin">只有管理员</el-radio-button>
          <el-radio-button value="all">所有登录用户</el-radio-button>
        </el-radio-group>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>中转站</h3><p>用户在这家中转站注册、充值、建密钥，再把密钥贴到拾间。要兼容 OpenAI 的 /v1/chat/completions 和 /v1/models（new-api、one-api 一类都行）；Claude 系列模型会自动改走 /v1/messages。“注册链接”填你自己的邀请链接，用户从任务页点过去注册。</p></div></div>
        <div class="field-grid">
          <label><span>名字（给用户看）</span><el-input v-model="form.relay.name" maxlength="24" /></label>
          <label><span>接口地址（不带 /v1）</span><el-input v-model="form.relay.baseUrl" maxlength="300" placeholder="https://api.mugua.link" /></label>
        </div>
        <div class="field-grid is-wide">
          <label><span>注册链接（填邀请链接）</span><el-input v-model="form.relay.signupUrl" maxlength="300" placeholder="https://api.mugua.link/register?aff=你的邀请码" /></label>
          <label><span>建密钥的页面</span><el-input v-model="form.relay.keyUrl" maxlength="300" /></label>
          <label><span>充值的页面</span><el-input v-model="form.relay.topupUrl" maxlength="300" /></label>
        </div>
        <el-alert v-if="!/[?&]aff=/u.test(form.relay.signupUrl)" type="warning" :closable="false" show-icon title="注册链接里还没有邀请码（?aff=…）：用户从这里注册不会算到你名下。" />
        <div class="field-grid is-wide">
          <label>
            <span>推荐的模型（一行一个，排在用户的列表最前面）</span>
            <el-input v-model="modelsText" type="textarea" :rows="4" placeholder="claude-sonnet-5-5&#10;gpt-6-sol&#10;deepseek-v4-pro" />
          </label>
          <div class="field-stack">
            <label><span>默认模型（空着用推荐的第一个）</span><el-input v-model="form.relay.defaultModel" maxlength="120" /></label>
            <el-checkbox v-model="form.relay.restrictModels">只许用推荐列表里的模型</el-checkbox>
          </div>
        </div>
        <p class="field-note">模型列表是拿用户自己的密钥向中转站要的，生图、向量、语音这类非对话模型自动去掉。任务要求模型按固定的 JSON 格式回复，太弱的模型会做不下去，建议把试过好用的填进推荐。</p>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>站内线路（管理员）</h3><p>管理员可以不填密钥、直接走站里的 AI 线路试用和演示，花费记在“成本与预算”里。普通用户看不到这个选项。</p></div></div>
        <el-checkbox v-model="form.platformForAdmins">允许管理员走站内线路</el-checkbox>
        <div class="field-grid">
          <label>
            <span>AI 服务</span>
            <el-select v-model="form.serviceId" placeholder="跟随拾间AI" :disabled="!form.platformForAdmins">
              <el-option value="" label="跟随拾间AI" />
              <el-option v-for="service in data.services" :key="service.id" :value="service.id" :label="service.disabled ? `${service.name}（已停用）` : service.name" :disabled="service.disabled" />
            </el-select>
          </label>
          <label>
            <span>模型</span>
            <el-input v-model="form.model" maxlength="200" :disabled="!form.platformForAdmins" :placeholder="`跟随拾间AI（${data.assistantModel || '未设置'}）`" />
          </label>
        </div>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>用量上限和限度</h3><p>用户开任务时选一个 token 上限，到了就停下来问，不会自己往上加。填 0 的那一格是“不设上限”这个选项，不想给就把它改成别的数。</p></div></div>
        <div class="field-grid">
          <label v-for="(_, index) in form.tokenLimitChoices" :key="index"><span>可选上限 {{ index + 1 }}（万 token，0 = 不设上限）</span><el-input-number v-model="limitWan[index]" :min="0" :max="100000" :precision="0" /></label>
        </div>
        <div class="field-grid">
          <label><span>一个任务最多几步</span><el-input-number v-model="form.maxSteps" :min="4" :max="2000" :precision="0" /></label>
          <label><span>一个任务最多做多久（分钟）</span><el-input-number v-model="form.maxMinutes" :min="2" :max="1440" :precision="0" /></label>
          <label><span>全站同时在做的任务数</span><el-input-number v-model="form.maxConcurrent" :min="1" :max="100" :precision="0" /></label>
          <label><span>每人每天最多开几个（0 = 不限）</span><el-input-number v-model="form.dailyTasksPerUser" :min="0" :max="1000" :precision="0" /></label>
          <label><span>每人最多几个定时任务</span><el-input-number v-model="form.maxSchedulesPerUser" :min="0" :max="50" :precision="0" /></label>
        </div>
        <div class="actions"><el-button type="primary" :loading="saving" @click="save">保存</el-button></div>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>最近的任务</h3><p>用户自带密钥的任务只有 token 数，钱由中转站和用户结算；站内线路的任务才有花费。</p></div></div>
        <div class="table-wrap">
          <el-table :data="rows" size="small" empty-text="还没有任务">
            <el-table-column label="时间" width="96"><template #default="{ row }">{{ time(row.createdAt) }}</template></el-table-column>
            <el-table-column label="用户" min-width="90" show-overflow-tooltip><template #default="{ row }">{{ row.user.nickname }}</template></el-table-column>
            <el-table-column label="任务" min-width="160" show-overflow-tooltip><template #default="{ row }">{{ row.title || "（没起标题）" }}{{ row.scheduled ? " · 定时" : "" }}</template></el-table-column>
            <el-table-column label="状态" width="110"><template #default="{ row }">{{ statusOf(row) }}{{ row.usesNode ? " · 电脑" : "" }}</template></el-table-column>
            <el-table-column label="线路" width="84"><template #default="{ row }">{{ row.keySource === "platform" ? "站内" : "自带密钥" }}</template></el-table-column>
            <el-table-column prop="model" label="模型" min-width="130" show-overflow-tooltip />
            <el-table-column label="步 / 调用" width="84" align="right"><template #default="{ row }">{{ row.stepCount }} / {{ row.modelCalls }}</template></el-table-column>
            <el-table-column label="输入 / 缓存 / 输出（千）" min-width="160" align="right">
              <template #default="{ row }">{{ k(row.inputTokens) }} / {{ k(row.cachedTokens) }} / {{ k(row.outputTokens) }}</template>
            </el-table-column>
            <el-table-column label="用量 / 上限" width="130" align="right"><template #default="{ row }">{{ tokens(row.usedTokens) }} / {{ row.tokenLimit ? tokens(row.tokenLimit) : "不限" }}</template></el-table-column>
            <el-table-column label="花费" width="78" align="right"><template #default="{ row }">{{ row.keySource === "platform" ? yuan(row.costYuan) : "—" }}</template></el-table-column>
          </el-table>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { adminApi, type AgentTaskAdminConfig, type AgentTaskAdminOverview, type AgentTaskAdminRow } from "@/api/admin";

const STATUS: Record<string, string> = { queued: "排队", running: "在做", paused: "停着", done: "做完", failed: "失败", stopped: "已停止" };
const PAUSE: Record<string, string> = { limit: "到上限", key: "密钥失效", balance: "余额不够", model: "模型不可用", node: "等电脑", upstream: "模型没响应", restart: "等接上" };
const LIMIT_SLOTS = 4;

const data = ref<AgentTaskAdminOverview | null>(null);
const form = ref<AgentTaskAdminConfig | null>(null);
/** 上限按“万 token”填。 */
const limitWan = ref<number[]>([]);
const modelsText = ref("");
const loading = ref(false);
const saving = ref(false);
const loadError = ref("");

const rows = computed(() => data.value?.tasks ?? []);
const totalTokens = computed(() => rows.value.reduce((sum, row) => sum + row.usedTokens, 0));
const ownTokens = computed(() => rows.value.filter((row) => row.keySource === "own").reduce((sum, row) => sum + row.usedTokens, 0));
const platformCost = computed(() => rows.value.filter((row) => row.keySource === "platform").reduce((sum, row) => sum + row.costYuan, 0));
const relayHost = computed(() => {
  try { return new URL(data.value?.setup.relay.baseUrl || "").hostname; } catch { return "地址没填对"; }
});

const yuan = (value?: number, digits = 2) => `¥${(value ?? 0).toFixed(digits)}`;
const k = (value: number) => (value / 1000).toFixed(value < 10_000 ? 1 : 0);
const tokens = (value: number) => (value < 10_000 ? String(Math.round(value)) : `${value >= 1_000_000 ? Math.round(value / 10_000) : Math.round(value / 1_000) / 10} 万`);
const statusOf = (row: AgentTaskAdminRow) => (row.status === "paused" && PAUSE[row.pauseReason] ? PAUSE[row.pauseReason] : STATUS[row.status] || row.status);
const time = (iso: string) => {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getMonth() + 1}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

function fill(config: AgentTaskAdminConfig) {
  form.value = { ...config, relay: { ...config.relay, models: [...config.relay.models] }, tokenLimitChoices: [...config.tokenLimitChoices] };
  const wan = config.tokenLimitChoices.map((value) => Math.round(value / 10_000));
  // 固定给四格，少的用最后一档补上，保存时服务端会去重排序
  while (wan.length < LIMIT_SLOTS) wan.push(wan[wan.length - 1] ?? 100);
  limitWan.value = wan.slice(0, LIMIT_SLOTS);
  form.value.tokenLimitChoices = limitWan.value.map((value) => value * 10_000);
  modelsText.value = config.relay.models.join("\n");
}

async function load() {
  loading.value = true;
  loadError.value = "";
  try {
    data.value = await adminApi.aiAgentTasks();
    fill(data.value.config);
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : "读取失败";
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!form.value || !data.value) return;
  const relay = form.value.relay;
  for (const [label, url] of [["接口地址", relay.baseUrl], ["注册链接", relay.signupUrl], ["建密钥的页面", relay.keyUrl], ["充值的页面", relay.topupUrl]] as const) {
    if (!/^https:\/\/\S+$/u.test(url.trim())) {
      ElMessage.warning(`${label}要填 https:// 开头的网址`);
      return;
    }
  }
  const models = [...new Set(modelsText.value.split(/\r?\n/u).map((item) => item.trim()).filter(Boolean))].slice(0, 40);
  saving.value = true;
  try {
    const saved = await adminApi.saveAiAgentTaskConfig({
      ...form.value,
      model: form.value.model.trim(),
      tokenLimitChoices: limitWan.value.map((value) => Math.max(0, Math.round(value || 0)) * 10_000),
      relay: {
        ...relay,
        name: relay.name.trim(),
        baseUrl: relay.baseUrl.trim(),
        signupUrl: relay.signupUrl.trim(),
        keyUrl: relay.keyUrl.trim(),
        topupUrl: relay.topupUrl.trim(),
        defaultModel: relay.defaultModel.trim(),
        models,
      },
    });
    data.value = { ...data.value, config: saved.config, setup: saved.setup };
    fill(saved.config);
    ElMessage.success("已保存，半分钟内生效");
  } catch {
    // 请求层已经提示过原因
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.agent-task-pane { display: flex; flex-direction: column; gap: 16px; }
.overview-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
.overview-card { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 14px 16px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: var(--cpu-card); }
.overview-card span, .overview-card small { color: var(--cpu-text-muted); font-size: 12px; overflow-wrap: anywhere; }
.overview-card strong { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; }
.overview-card strong.is-text { overflow: hidden; font-size: 16px; line-height: 33px; text-overflow: ellipsis; white-space: nowrap; }
.settings-card { display: flex; flex-direction: column; gap: 14px; padding: 16px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: var(--cpu-card); }
.section-head h3 { margin: 0; font-size: 15px; }
.section-head p { margin: 4px 0 0; color: var(--cpu-text-muted); font-size: 13px; line-height: 1.6; }
.table-wrap { overflow-x: auto; }
.field-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
.field-grid.is-wide { grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
.field-grid label:not(.el-checkbox) { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--cpu-text-secondary); }
.field-grid :deep(.el-input-number), .field-grid :deep(.el-select) { width: 100%; }
.field-stack { display: flex; flex-direction: column; gap: 10px; }
.field-note { margin: 0; color: var(--cpu-text-muted); font-size: 12px; line-height: 1.6; }
.actions { display: flex; justify-content: flex-end; gap: 10px; }
</style>
