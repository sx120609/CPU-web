<template>
  <div class="agent-task-pane">
    <el-alert v-if="loadError" type="error" :closable="false" show-icon :title="loadError">
      <template #default><el-button size="small" :loading="loading" @click="load">重试</el-button></template>
    </el-alert>
    <el-alert v-else-if="data && !data.pricing.ready" type="warning" :closable="false" show-icon title="现在没有可用的线路：拾间AI 没开，或选的服务缺地址、密钥。用户看不到任务入口。" />

    <div class="overview-grid" v-loading="loading">
      <div class="overview-card">
        <span>现在走的线路</span>
        <strong class="is-text">{{ data?.pricing.serviceName || "—" }}</strong>
        <small>{{ data?.pricing.model || "没有可用的模型" }}</small>
      </div>
      <div class="overview-card">
        <span>扣一次约合</span>
        <strong>{{ yuan(data?.pricing.unitYuan, 3) }}</strong>
        <small v-if="data">{{ data.pricing.tokensPerUnit }} 折算 token，输入价 ¥{{ data.pricing.price.input }} / 百万{{ data.pricing.price.match ? `（${data.pricing.price.match}）` : "（默认价）" }}</small>
      </div>
      <div class="overview-card">
        <span>最近 {{ rows.length }} 个任务花了</span>
        <strong>{{ yuan(totalCost) }}</strong>
        <small>向用户扣了 {{ totalCharged }} 次，其中点数 {{ totalPoints }}</small>
      </div>
      <div class="overview-card">
        <span>每个任务平均</span>
        <strong>{{ yuan(rows.length ? totalCost / rows.length : 0) }}</strong>
        <small>{{ rows.length ? (totalCharged / rows.length).toFixed(1) : 0 }} 次，{{ rows.length ? Math.round(totalSteps / rows.length) : 0 }} 步</small>
      </div>
    </div>

    <template v-if="form && data">
      <section class="settings-card">
        <div class="section-head"><div><h3>谁能用</h3><p>任务是让拾间AI 在后台连续做很多步的功能，花费比一次提问高得多。先只给管理员试，稳了再放开。</p></div></div>
        <el-radio-group v-model="form.audience">
          <el-radio-button value="off">关闭</el-radio-button>
          <el-radio-button value="admin">只有管理员</el-radio-button>
          <el-radio-button value="all">所有登录用户</el-radio-button>
        </el-radio-group>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>线路和模型</h3><p>默认跟拾间AI 走同一条线路、同一个模型。要让任务单独走中转站：先在“服务线路”里把中转站加成一个服务，再在这里选它、填它那边的模型名；它不通时会退回拾间AI 的线路。中转站的价格在“成本与预算 → 单价”里用“模型名@域名”单独填。</p></div></div>
        <div class="field-grid">
          <label>
            <span>AI 服务</span>
            <el-select v-model="form.serviceId" placeholder="跟随拾间AI">
              <el-option value="" label="跟随拾间AI" />
              <el-option v-for="service in data.services" :key="service.id" :value="service.id" :label="service.disabled ? `${service.name}（已停用）` : service.name" :disabled="service.disabled" />
            </el-select>
          </label>
          <label>
            <span>模型</span>
            <el-input v-model="form.model" maxlength="200" :placeholder="`跟随拾间AI（${data.assistantModel || '未设置'}）`" />
          </label>
        </div>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>怎么扣</h3><p>和提问用同一种“次”：先扣当天的免费次数，不够的扣点数。用户开任务时自己选一个上限，按实际用量边做边扣，最多扣到上限，不会欠账；做完、停止时没用到的退回。实际用量 = 上游花费 × 加收系数 ÷ 输入单价 ÷ 每次折算的 token。</p></div></div>
        <div class="field-grid">
          <label><span>每次折算 token（0 = 和提问一样）</span><el-input-number v-model="form.tokensPerUnit" :min="0" :max="1000000" :step="1000" /></label>
          <label><span>加收系数（1 = 按成本）</span><el-input-number v-model="form.markup" :min="0.1" :max="20" :step="0.1" :precision="2" /></label>
          <label><span>每次模型调用至少算（次）</span><el-input-number v-model="form.minUnitsPerCall" :min="0" :max="5" :step="0.05" :precision="2" /></label>
          <label><span>留着收尾的次数</span><el-input-number v-model="form.reserveUnits" :min="0" :max="50" :step="1" :precision="1" /></label>
        </div>
        <p class="field-note">“每次模型调用至少算”是上游不报用量、或单价填成 0 时的底线。“留着收尾”是离上限还剩这么多次时不再查新资料，让它用手头的东西交结果，保证上限内有成果。</p>
        <div class="field-grid">
          <label v-for="(_, index) in form.budgetChoices" :key="index"><span>可选上限 {{ index + 1 }}（次）</span><el-input-number v-model="form.budgetChoices[index]" :min="2" :max="2000" :precision="0" /></label>
          <label><span>追加后最多到（次）</span><el-input-number v-model="form.maxBudgetUnits" :min="2" :max="10000" :precision="0" /></label>
        </div>
        <p class="field-note">按现在的线路，三档上限最多分别花掉上游 {{ form.budgetChoices.map((units) => yuan(units * data!.pricing.unitYuan)).join("、") }}。</p>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>限度</h3><p>防止一个任务没完没了，或者同时跑太多把线路占满。</p></div></div>
        <div class="field-grid">
          <label><span>一个任务最多几步</span><el-input-number v-model="form.maxSteps" :min="4" :max="400" :precision="0" /></label>
          <label><span>一个任务最多做多久（分钟）</span><el-input-number v-model="form.maxMinutes" :min="2" :max="1440" :precision="0" /></label>
          <label><span>全站同时在做的任务数</span><el-input-number v-model="form.maxConcurrent" :min="1" :max="50" :precision="0" /></label>
          <label><span>每人每天最多开几个（0 = 不限）</span><el-input-number v-model="form.dailyTasksPerUser" :min="0" :max="1000" :precision="0" /></label>
        </div>
        <div class="actions"><el-button type="primary" :loading="saving" @click="save">保存</el-button></div>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>最近的任务</h3><p>花费是上游账单口径；“扣了”是向用户收的次数。花费明显高于扣的次数 × 每次约合的钱，说明该调单价或加收系数。</p></div></div>
        <div class="table-wrap">
          <el-table :data="rows" size="small" empty-text="还没有任务">
            <el-table-column label="时间" width="96"><template #default="{ row }">{{ time(row.createdAt) }}</template></el-table-column>
            <el-table-column label="用户" min-width="90" show-overflow-tooltip><template #default="{ row }">{{ row.user.nickname }}</template></el-table-column>
            <el-table-column label="任务" min-width="160" show-overflow-tooltip><template #default="{ row }">{{ row.title || "（没起标题）" }}</template></el-table-column>
            <el-table-column label="状态" width="92"><template #default="{ row }">{{ STATUS[row.status] || row.status }}{{ row.usesNode ? " · 电脑" : "" }}</template></el-table-column>
            <el-table-column prop="model" label="模型" min-width="130" show-overflow-tooltip />
            <el-table-column label="步 / 调用" width="84" align="right"><template #default="{ row }">{{ row.stepCount }} / {{ row.modelCalls }}</template></el-table-column>
            <el-table-column label="输入 / 缓存 / 输出（千）" min-width="160" align="right">
              <template #default="{ row }">{{ k(row.inputTokens) }} / {{ k(row.cachedTokens) }} / {{ k(row.outputTokens) }}</template>
            </el-table-column>
            <el-table-column label="花费" width="78" align="right"><template #default="{ row }">{{ yuan(row.costYuan) }}</template></el-table-column>
            <el-table-column label="用量 / 扣了 / 上限" width="130" align="right"><template #default="{ row }">{{ row.usedUnits }} / {{ row.chargedUnits }} / {{ row.budgetUnits }}</template></el-table-column>
          </el-table>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { adminApi, type AgentTaskAdminConfig, type AgentTaskAdminOverview } from "@/api/admin";

const STATUS: Record<string, string> = { queued: "排队", running: "在做", paused: "停着", done: "做完", failed: "失败", stopped: "已停止" };

const data = ref<AgentTaskAdminOverview | null>(null);
const form = ref<AgentTaskAdminConfig | null>(null);
const loading = ref(false);
const saving = ref(false);
const loadError = ref("");

const rows = computed(() => data.value?.tasks ?? []);
const totalCost = computed(() => rows.value.reduce((sum, row) => sum + row.costYuan, 0));
const totalCharged = computed(() => rows.value.reduce((sum, row) => sum + row.chargedUnits, 0));
const totalPoints = computed(() => rows.value.reduce((sum, row) => sum + row.chargedPoints, 0));
const totalSteps = computed(() => rows.value.reduce((sum, row) => sum + row.stepCount, 0));

const yuan = (value?: number, digits = 2) => `¥${(value ?? 0).toFixed(digits)}`;
const k = (value: number) => (value / 1000).toFixed(value < 10_000 ? 1 : 0);
const time = (iso: string) => {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getMonth() + 1}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

function fill(config: AgentTaskAdminConfig) {
  const choices = [...config.budgetChoices];
  // 固定给三格，少的用最后一档补上，保存时服务端会去重
  while (choices.length < 3) choices.push(choices[choices.length - 1] ?? 10);
  form.value = { ...config, budgetChoices: choices.slice(0, 3) };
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
  if (form.value.budgetChoices.some((units) => units > form.value!.maxBudgetUnits)) {
    ElMessage.warning("可选上限不能比“追加后最多到”还大");
    return;
  }
  saving.value = true;
  try {
    const saved = await adminApi.saveAiAgentTaskConfig({ ...form.value, model: form.value.model.trim() });
    data.value = { ...data.value, config: saved.config, pricing: saved.pricing };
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
.field-grid label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--cpu-text-secondary); }
.field-grid :deep(.el-input-number), .field-grid :deep(.el-select) { width: 100%; }
.field-note { margin: 0; color: var(--cpu-text-muted); font-size: 12px; line-height: 1.6; }
.actions { display: flex; justify-content: flex-end; gap: 10px; }
</style>
