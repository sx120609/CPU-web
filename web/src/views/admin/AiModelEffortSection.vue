<template>
  <section class="settings-card">
    <div class="section-head">
      <div>
        <h3>推理强度档位</h3>
        <p>每个模型认哪几档不写死在代码里：用户第一次选到某个模型时，用他自己的密钥发几次极小的请求实测（每次最多 16 个输出 token），结果全站共用，30 天后再有人选到会重测。代码里按官方文档写的表只作默认。测得不对可以在这里手动指定，指定后不再实测；“重测”清掉实测结果，下次有人选到就重新测。</p>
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
        <el-table-column label="手动指定" min-width="250">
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
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { adminApi, type ModelEffortAdminRow } from "@/api/admin";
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

async function save(row: ModelEffortAdminRow, input: { override?: AgentTaskEffort[] | null; clearProbe?: boolean }) {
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
</style>
