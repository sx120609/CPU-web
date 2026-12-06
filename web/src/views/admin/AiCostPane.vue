<template>
  <div class="ai-cost-pane">
    <el-alert v-if="loadError" type="error" :closable="false" show-icon :title="loadError">
      <template #default><el-button size="small" :loading="loading" @click="load">重试</el-button></template>
    </el-alert>
    <el-alert v-else-if="data?.state.stopped" type="error" :closable="false" show-icon title="今天的总花费已到上限，除内容审核外的 AI 都停了，明天 00:00 恢复。" />
    <el-alert v-else-if="data?.state.freePaused" type="warning" :closable="false" show-icon title="今天平台自担的预算已用完，免费额度停发，有点数的用户照常使用。" />

    <div class="overview-grid" v-loading="loading">
      <div class="overview-card">
        <span>今天平台自担</span>
        <strong>{{ yuan(data?.state.freeYuan) }}</strong>
        <small v-if="form && form.freeDailyYuan">预算 {{ yuan(form.freeDailyYuan) }}，用了 {{ percent(data?.state.freeYuan, form.freeDailyYuan) }}</small>
        <small v-else>没设预算</small>
      </div>
      <div class="overview-card">
        <span>今天总花费</span>
        <strong>{{ yuan(data?.state.totalYuan) }}</strong>
        <small v-if="form && form.hardDailyYuan">上限 {{ yuan(form.hardDailyYuan) }}</small>
        <small v-else>没设上限</small>
      </div>
      <div class="overview-card">
        <span>近 {{ data?.days ?? 14 }} 天</span>
        <strong>{{ yuan(totalYuan) }}</strong>
        <small>{{ totalCalls }} 次调用，平均 {{ yuan(totalCalls ? totalYuan / totalCalls : 0, 3) }}</small>
      </div>
      <div class="overview-card">
        <span>每点成本</span>
        <strong>{{ data?.pointsSpent ? yuan(data.paidYuan / data.pointsSpent, 3) : "—" }}</strong>
        <small>{{ data?.pointsPerYuan ? `赞助每点收 ${yuan(1 / data.pointsPerYuan, 3)}` : "没开赞助换点数" }}</small>
      </div>
    </div>

    <section class="settings-card">
      <div class="section-head"><div><h3>每天花费</h3><p>深色是平台自担，浅色是点数支付。按上游报的 token 数和下面的单价算，上游没报时按字数估。</p></div></div>
      <div class="bars" role="img" :aria-label="`近 ${daily.length} 天每天的 AI 花费`">
        <div v-for="day in daily" :key="day.key" class="bar" :title="`${day.key}：自担 ${yuan(day.free)}，点数 ${yuan(day.paid)}，${day.calls} 次`">
          <span class="bar-value">{{ day.total >= 0.005 ? day.total.toFixed(day.total < 10 ? 1 : 0) : "" }}</span>
          <i class="paid" :style="{ height: height(day.paid) }"></i>
          <i class="free" :style="{ height: height(day.free) }"></i>
          <em>{{ day.key.slice(8) }}</em>
        </div>
      </div>
    </section>

    <section class="settings-card">
      <div class="section-head"><div><h3>花在哪里</h3><p>近 {{ data?.days ?? 14 }} 天，按场景和模型。</p></div></div>
      <div class="table-wrap">
        <el-table :data="groups" size="small" empty-text="还没有记录">
          <el-table-column label="场景" min-width="120"><template #default="{ row }">{{ SCENES[row.scene] || row.scene }}</template></el-table-column>
          <el-table-column prop="model" label="模型" min-width="150" show-overflow-tooltip />
          <el-table-column label="调用" width="80" align="right" prop="calls" />
          <el-table-column label="输入 / 缓存 / 输出（千 token）" min-width="190" align="right">
            <template #default="{ row }">{{ k(row.inputTokens) }} / {{ k(row.cachedTokens) }} / {{ k(row.outputTokens) }}</template>
          </el-table-column>
          <el-table-column label="花费" width="100" align="right"><template #default="{ row }">{{ yuan(row.cost) }}</template></el-table-column>
          <el-table-column label="每次" width="90" align="right"><template #default="{ row }">{{ yuan(row.calls ? row.cost / row.calls : 0, 3) }}</template></el-table-column>
        </el-table>
      </div>
    </section>

    <template v-if="form">
      <section class="settings-card">
        <div class="section-head"><div><h3>每天的预算</h3><p>填 0 表示不限。平台自担到了预算：网页、客户端、QQ、微信和免登录答题的免费额度停发，点数照常用。总花费到了上限：全部停。内容审核一直开着。</p></div></div>
        <div class="field-grid">
          <label><span>平台自担（元 / 天）</span><el-input-number v-model="form.freeDailyYuan" :min="0" :max="100000" :precision="1" /></label>
          <label><span>总花费上限（元 / 天）</span><el-input-number v-model="form.hardDailyYuan" :min="0" :max="100000" :precision="1" /></label>
        </div>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>一次提问扣几次</h3><p>和智慧发帖一样：先扣一次，跑完按实际用量补扣，先扣当天的次数，不够的扣点数（1 次 = 1 点），点数可以欠。用量按花费折算成输入 token：命中缓存的、输出、联网、生图都按下面的单价算进去。机理核对没过时的修改不另扣，没答成的退回。</p></div></div>
        <div class="field-grid">
          <label><span>每次额度折算 token</span><el-input-number v-model="form.tokensPerQuota" :min="256" :max="1000000" :step="1000" /></label>
          <label><span>一次提问最多扣</span><el-input-number v-model="form.maxUnitsPerQuestion" :min="1" :max="100" :precision="0" /></label>
          <p v-if="quotaYuan" class="field-note">现在一次约合 {{ yuan(quotaYuan, 2) }}（按拾间AI 近来用的模型）。</p>
        </div>
      </section>

      <section class="settings-card">
        <div class="section-head"><div><h3>单价</h3><p>元 / 百万 token，照中转站的账单填。模型名包含左边的文字就用那一行，越长越优先；同一个模型在不同线路上价格不一样时，写成“模型名@域名”（例如 sonnet@relay.example.com），只对那条线路生效。最后一行是默认价，删不掉。默认填的是偏高的估计。</p></div></div>
        <div class="price-head"><span>模型名包含</span><span>输入</span><span>命中缓存</span><span>输出</span><span></span></div>
        <div v-for="(row, index) in form.prices" :key="index" class="price-row">
          <el-input v-if="row.match || index < form.prices.length - 1" v-model="row.match" placeholder="例如 sonnet" maxlength="80" />
          <span v-else class="price-default">默认</span>
          <el-input-number v-model="row.input" :min="0" :max="100000" :controls="false" />
          <el-input-number v-model="row.cached" :min="0" :max="100000" :controls="false" />
          <el-input-number v-model="row.output" :min="0" :max="100000" :controls="false" />
          <el-button v-if="index < form.prices.length - 1" text @click="form.prices.splice(index, 1)">删除</el-button>
        </div>
        <div class="field-grid">
          <label><span>生图（元 / 张）</span><el-input-number v-model="form.imageYuan" :min="0" :max="1000" :precision="2" /></label>
          <label><span>联网（元 / 次）</span><el-input-number v-model="form.webSearchYuan" :min="0" :max="1000" :precision="3" /></label>
        </div>
        <div class="actions">
          <el-button @click="form.prices.splice(form.prices.length - 1, 0, { match: '', input: 0, cached: 0, output: 0 })">加一行</el-button>
          <el-button type="primary" :loading="saving" @click="save">保存</el-button>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { adminApi, type AiCostConfig, type AiCostOverview } from "@/api/admin";

const SCENES: Record<string, string> = {
  assistant: "拾间AI",
  "agent-task": "拾间AI 任务（站内线路）",
  "agent-task-own": "拾间AI 任务（用户自带密钥，不花本站的钱）",
  "learning-assistant": "学习通答题",
  "smart-post": "智慧发帖",
  "song-review": "歌曲审核",
  "ai-review": "内容审核与论坛 AI",
  "qq-group-ad": "QQ 群广告",
  "image-review": "图片审核",
  "video-review": "视频审核",
  other: "其他",
};
/** 一次额度约合多少钱：用近来花得最多的拾间AI 模型的输入单价算。 */
const quotaYuan = computed(() => {
  if (!form.value) return 0;
  const model = groups.value.find((row) => row.scene === "assistant")?.model.toLowerCase();
  if (!model) return 0;
  const price = [...form.value.prices].sort((a, b) => b.match.length - a.match.length).find((row) => !row.match || model.includes(row.match.toLowerCase()));
  return price ? (price.input * form.value.tokensPerQuota) / 1e6 : 0;
});

const data = ref<AiCostOverview | null>(null);
const form = ref<AiCostConfig | null>(null);
const loading = ref(false);
const saving = ref(false);
const loadError = ref("");

const yuan = (value?: number, digits = 2) => `¥${(value ?? 0).toFixed(digits)}`;
const k = (value: number) => (value / 1000).toFixed(value < 10_000 ? 1 : 0);
const percent = (value: number | undefined, total: number) => `${Math.round(((value ?? 0) / total) * 100)}%`;

const totalYuan = computed(() => (data.value?.rows ?? []).reduce((sum, row) => sum + row.costMicros, 0) / 1e6);
const totalCalls = computed(() => (data.value?.rows ?? []).reduce((sum, row) => sum + row.calls, 0));
const daily = computed(() => {
  if (!data.value) return [];
  const end = new Date(`${data.value.today}T00:00:00Z`).getTime();
  return Array.from({ length: data.value.days }, (_, index) => {
    const key = new Date(end - (data.value!.days - 1 - index) * 86_400_000).toISOString().slice(0, 10);
    const rows = data.value!.rows.filter((row) => row.dateKey === key);
    const sum = (paid: boolean) => rows.filter((row) => row.paid === paid).reduce((total, row) => total + row.costMicros, 0) / 1e6;
    const free = sum(false);
    const paid = sum(true);
    return { key, free, paid, total: free + paid, calls: rows.reduce((total, row) => total + row.calls, 0) };
  });
});
const peak = computed(() => Math.max(0.01, ...daily.value.map((day) => day.total)));
const height = (value: number) => `${(value / peak.value) * 110}px`;
const groups = computed(() => {
  const map = new Map<string, { scene: string; model: string; calls: number; inputTokens: number; cachedTokens: number; outputTokens: number; cost: number }>();
  for (const row of data.value?.rows ?? []) {
    const key = `${row.scene}|${row.model}`;
    const item = map.get(key) ?? { scene: row.scene, model: row.model, calls: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0, cost: 0 };
    item.calls += row.calls;
    item.inputTokens += row.inputTokens;
    item.cachedTokens += row.cachedTokens;
    item.outputTokens += row.outputTokens;
    item.cost += row.costMicros / 1e6;
    map.set(key, item);
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost);
});

function fill(config: AiCostConfig) {
  // 默认行固定放最后
  const prices = config.prices.map((row) => ({ ...row })).sort((a, b) => Number(!a.match) - Number(!b.match));
  form.value = { ...config, prices };
}

async function load() {
  loading.value = true;
  loadError.value = "";
  try {
    data.value = await adminApi.aiCost();
    fill(data.value.config);
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : "读取失败";
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!form.value) return;
  const last = form.value.prices.length - 1;
  if (form.value.prices.some((row, index) => !row.match.trim() && index < last)) {
    ElMessage.warning("新加的行要填模型名");
    return;
  }
  saving.value = true;
  try {
    fill(await adminApi.saveAiCost(form.value));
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
.ai-cost-pane { display: flex; flex-direction: column; gap: 16px; }
.overview-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
.overview-card { display: flex; flex-direction: column; gap: 2px; padding: 14px 16px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: var(--cpu-card); }
.overview-card span, .overview-card small { color: var(--cpu-text-muted); font-size: 12px; }
.overview-card strong { font-size: 22px; font-weight: 600; font-variant-numeric: tabular-nums; }
.settings-card { display: flex; flex-direction: column; gap: 14px; padding: 16px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: var(--cpu-card); }
.section-head h3 { margin: 0; font-size: 15px; }
.section-head p { margin: 4px 0 0; color: var(--cpu-text-muted); font-size: 13px; line-height: 1.6; }
.bars { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 6px; align-items: end; min-height: 150px; }
.bar { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; }
.bar i { display: block; width: 100%; max-width: 34px; }
.bar i.free { border-radius: 0 0 3px 3px; background: var(--cpu-primary); min-height: 1px; }
.bar i.paid { border-radius: 3px 3px 0 0; background: color-mix(in srgb, var(--cpu-primary) 35%, transparent); }
.bar em, .bar-value { color: var(--cpu-text-muted); font-size: 11px; font-style: normal; font-variant-numeric: tabular-nums; }
.bar em { margin-top: 4px; }
.table-wrap { overflow-x: auto; }
.field-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
.field-grid label { display: flex; flex-direction: column; gap: 6px; font-size: 13px; color: var(--cpu-text-secondary); }
.field-grid :deep(.el-input-number) { width: 100%; }
.price-head, .price-row { display: grid; grid-template-columns: minmax(110px, 1.6fr) repeat(3, minmax(64px, 1fr)) 60px; gap: 8px; align-items: center; }
.price-head { color: var(--cpu-text-muted); font-size: 12px; }
.price-row :deep(.el-input-number) { width: 100%; }
.price-default { color: var(--cpu-text-secondary); font-size: 13px; padding-left: 4px; }
.actions { display: flex; justify-content: flex-end; gap: 10px; }
@media (max-width: 640px) {
  .price-head, .price-row { grid-template-columns: minmax(80px, 1.3fr) repeat(3, minmax(48px, 1fr)) 44px; gap: 4px; }
}
</style>
