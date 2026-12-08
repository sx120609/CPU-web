<template>
  <section class="settings-card">
    <div class="section-head">
      <div>
        <h3>推理强度档位</h3>
        <p>“没选时用”是用户没给这个模型选档位时实际发的档：按各家官方文档和实测的推荐表，可以按模型改成别的档或“不传”；用户自己选过的不受影响。每个模型认哪几档不写死在代码里：用户第一次选到某个模型时，用他自己的密钥发几次极小的请求实测（每次最多 16 个输出 token），结果全站共用，30 天后再有人选到会重测。代码里按官方文档写的表只作默认。测得不对可以在这里手动指定，指定后不再实测；“重测”清掉实测结果，下次有人选到就重新测。</p>
      </div>
      <el-button size="small" :loading="loading" @click="load">刷新</el-button>
    </div>
    <el-input v-model="query" size="small" clearable placeholder="搜索模型" class="effort-search" />
    <div class="table-wrap">
      <el-table :data="shown" size="small" :empty-text="loading ? '正在读取…' : '没有模型'" max-height="460">
        <el-table-column label="模型" min-width="170" show-overflow-tooltip><template #default="{ row }">{{ row.model }}</template></el-table-column>
        <el-table-column label="现在用" min-width="190">
          <template #default="{ row }">
            <span v-if="row.levels?.length" class="effort-levels">{{ names(row.levels) }}</span>
            <span v-else class="effort-muted">不能调</span>
          </template>
        </el-table-column>
        <el-table-column label="依据" min-width="150">
          <template #default="{ row }">
            <span>{{ sourceText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="没选时用" min-width="230">
          <template #default="{ row }">
            <div class="effort-default">
              <el-select
                :model-value="row.adminDefault ?? ''"
                size="small"
                :disabled="saving === row.model"
                @change="(value: string) => setDefault(row, value || null)"
              >
                <el-option value="" :label="`推荐（${row.defaultSource === 'admin' ? '—' : row.defaultEffort ? levelName(row.defaultEffort) : '不传'}）`" />
                <el-option value="auto" label="不传（模型自己的默认）" />
                <el-option v-for="level in row.levels ?? []" :key="level" :value="level" :label="levelName(level)" />
              </el-select>
              <small v-if="row.defaultWhy" class="effort-muted">{{ row.defaultWhy }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="手动指定档位" min-width="250">
          <template #default="{ row }">
            <div class="effort-edit">
              <el-select
                :model-value="row.override ?? []"
                multiple
                collapse-tags
                collapse-tags-tooltip
                size="small"
                :placeholder="row.override ? '不能调' : '不指定'"
                :disabled="saving === row.model"
                @change="(value: AgentTaskEffort[]) => setOverride(row, value)"
              >
                <el-option v-for="level in levels" :key="level" :value="level" :label="LABELS[level]" />
              </el-select>
              <el-button v-if="row.override" size="small" link :disabled="saving === row.model" @click="setOverride(row, null)">取消指定</el-button>
              <el-button v-else size="small" link :disabled="saving === row.model" @click="setOverride(row, [])">设为不能调</el-button>
              <el-button v-if="row.probeStatus" size="small" link :disabled="saving === row.model" @click="clearProbe(row)">重测</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <div class="trial">
      <h4>试一下</h4>
      <p>用你自己在拾间AI 里保存的中转站密钥，拿同一道小题（推算星期几＋一道同余题）问一次，看思考没有、答对没有、花了多少。每次是一次普通的模型调用，费用记在你的密钥上；花费按中转站标价估算，没乘分组倍率。</p>
      <div class="trial-form">
        <el-select v-model="trialModel" size="small" filterable placeholder="选模型" class="trial-model">
          <el-option v-for="row in rows" :key="row.model" :value="row.model" :label="row.model" />
        </el-select>
        <el-select v-model="trialEffort" size="small" class="trial-effort" placeholder="档位">
          <el-option v-for="level in trialLevels" :key="level" :value="level" :label="LABELS[level]" />
        </el-select>
        <el-checkbox-group v-model="trialVariants" size="small">
          <el-checkbox value="plain">不传</el-checkbox>
          <el-checkbox value="effort">带档位</el-checkbox>
          <el-checkbox value="thinking">thinking enabled</el-checkbox>
          <el-checkbox value="adaptive">thinking adaptive＋档位</el-checkbox>
        </el-checkbox-group>
        <el-button size="small" type="primary" :loading="trialRunning" :disabled="!trialModel || !trialVariants.length" @click="runTrial">试</el-button>
      </div>
      <el-table v-if="trialResults.length" :data="trialResults" size="small" class="trial-table">
        <el-table-column label="模型" prop="model" min-width="150" show-overflow-tooltip />
        <el-table-column label="写法" min-width="150"><template #default="{ row }">{{ variantName(row.variant) }}{{ row.effort && row.variant !== 'plain' && row.variant !== 'thinking' ? ` · ${levelName(row.effort)}` : "" }}</template></el-table-column>
        <el-table-column label="接口" prop="endpoint" width="90" />
        <el-table-column label="结果" min-width="110"><template #default="{ row }">{{ row.status >= 200 && row.status < 300 ? (row.correct ? "两问都对" : row.correct === false ? "答错" : "没回答") : `HTTP ${row.status}` }}</template></el-table-column>
        <el-table-column label="思考" width="90"><template #default="{ row }">{{ thinkingText(row) }}</template></el-table-column>
        <el-table-column label="输出 token" width="100" prop="outputTokens" />
        <el-table-column label="用时" width="80"><template #default="{ row }">{{ (row.ms / 1000).toFixed(1) }} 秒</template></el-table-column>
        <el-table-column label="约" width="90"><template #default="{ row }">${{ row.costUsd.toFixed(4) }}</template></el-table-column>
        <el-table-column label="回答／报错" min-width="220" show-overflow-tooltip><template #default="{ row }">{{ row.error || row.answer }}</template></el-table-column>
      </el-table>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { adminApi, type ModelEffortAdminRow, type ModelEffortTrialResult, type ModelEffortTrialVariant } from "@/api/admin";
import { AGENT_TASK_EFFORT_LABELS, type AgentTaskEffort } from "@/api/agentTask";

const LABELS = AGENT_TASK_EFFORT_LABELS;
const rows = ref<ModelEffortAdminRow[]>([]);
const levels = ref<AgentTaskEffort[]>([]);
const loading = ref(false);
const saving = ref("");
const query = ref("");

const shown = computed(() => {
  const text = query.value.trim().toLowerCase();
  return text ? rows.value.filter((row) => row.model.includes(text)) : rows.value;
});

const names = (list: AgentTaskEffort[]) => list.map((level) => LABELS[level]).join(" · ");
const day = (iso: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  return `${date.getMonth() + 1}-${String(date.getDate()).padStart(2, "0")}`;
};

function sourceText(row: ModelEffortAdminRow) {
  if (row.source === "admin") return "手动指定";
  if (row.source === "probe") return `实测（${day(row.probedAt)}）`;
  const tail = row.probeStatus === "lenient" ? `；实测时乱填也收，测不出（${day(row.probedAt)}）`
    : row.probeStatus === "ok" ? `；实测一致（${day(row.probedAt)}）` : "；还没实测";
  if (row.source === "builtin") return `官方文档${tail}`;
  return `没有资料${tail}`;
}

async function load() {
  loading.value = true;
  try {
    const data = await adminApi.aiModelEfforts();
    rows.value = data.rows;
    levels.value = data.levels;
  } catch {
    // 请求层已经提示过原因
  } finally {
    loading.value = false;
  }
}

async function save(row: ModelEffortAdminRow, input: { override?: AgentTaskEffort[] | null; clearProbe?: boolean; defaultEffort?: string | null }) {
  saving.value = row.model;
  try {
    await adminApi.saveAiModelEffort({ model: row.model, ...input });
    await load();
    ElMessage.success("已保存，一分钟内各处生效");
  } catch {
    // 请求层已经提示过原因
  } finally {
    saving.value = "";
  }
}

const setOverride = (row: ModelEffortAdminRow, value: AgentTaskEffort[] | null) => save(row, { override: value });
const setDefault = (row: ModelEffortAdminRow, value: string | null) => save(row, { defaultEffort: value });

// ---------------------------------------------------------------- 试一下
const VARIANT_LABELS: Record<ModelEffortTrialVariant, string> = { plain: "不传", effort: "带档位", thinking: "thinking enabled", adaptive: "adaptive＋档位" };
const levelName = (value: string) => LABELS[value as AgentTaskEffort] ?? value;
const variantName = (value: string) => VARIANT_LABELS[value as ModelEffortTrialVariant] ?? value;
const trialModel = ref("");
const trialEffort = ref<AgentTaskEffort | "">("");
const trialVariants = ref<ModelEffortTrialVariant[]>(["plain", "effort"]);
const trialRunning = ref(false);
const trialResults = ref<ModelEffortTrialResult[]>([]);
const trialLevels = computed(() => rows.value.find((row) => row.model === trialModel.value)?.levels ?? levels.value);

function thinkingText(row: ModelEffortTrialResult) {
  if (row.reasoningTokens) return `${row.reasoningTokens} tok`;
  if (row.thinkingChars) return `${row.thinkingChars} 字`;
  return row.status >= 200 && row.status < 300 ? "没有" : "—";
}

async function runTrial() {
  trialRunning.value = true;
  try {
    for (const variant of trialVariants.value) {
      try {
        const result = await adminApi.trialAiModelEffort({ model: trialModel.value, variant, effort: trialEffort.value || undefined });
        trialResults.value = [result, ...trialResults.value].slice(0, 40);
      } catch {
        // 请求层已经提示过原因
      }
    }
  } finally {
    trialRunning.value = false;
  }
}
const clearProbe = (row: ModelEffortAdminRow) => save(row, { clearProbe: true });

onMounted(load);
</script>

<style scoped>
.settings-card { display: flex; flex-direction: column; gap: 12px; padding: 16px; border: 1px solid var(--cpu-border-soft); border-radius: var(--cpu-radius-l); background: var(--cpu-card); }
.section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.section-head h3 { margin: 0; font-size: 16px; }
.section-head p { margin: 4px 0 0; color: var(--cpu-text-muted); font-size: 13px; line-height: 1.6; }
.effort-search { max-width: 260px; }
.table-wrap { overflow-x: auto; }
.effort-levels { font-size: 13px; }
.effort-muted { color: var(--cpu-text-muted); font-size: 13px; }
.effort-edit { display: flex; align-items: center; gap: 6px; }
.effort-edit :deep(.el-select) { width: 150px; }
.effort-default { display: flex; flex-direction: column; gap: 2px; }
.effort-default :deep(.el-select) { width: 180px; }
.effort-default small { font-size: 12px; line-height: 1.5; white-space: normal; }
.trial { display: flex; flex-direction: column; gap: 8px; padding-top: 12px; border-top: 1px solid var(--cpu-border-soft); }
.trial h4 { margin: 0; font-size: 14px; }
.trial p { margin: 0; color: var(--cpu-text-muted); font-size: 13px; line-height: 1.6; }
.trial-form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.trial-model { width: 220px; }
.trial-effort { width: 110px; }
</style>
