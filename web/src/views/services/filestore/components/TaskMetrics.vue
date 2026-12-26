<template>
  <section v-if="detail" class="fs-metrics" aria-label="提交统计">
    <div class="fs-progress">
      <template v-if="stats?.expected">
        <span>名单内已提交</span>
        <strong>{{ stats.inListSubmitted ?? 0 }}<small> / {{ stats.expected }}</small></strong>
        <div class="fs-rate">
          <el-progress :percentage="completionRate" :stroke-width="5" :show-text="false" :status="completionRate >= 100 ? 'success' : undefined" />
          <small>{{ completionRate }}%</small>
        </div>
      </template>
      <template v-else>
        <span>已提交</span>
        <strong>{{ stats?.submitted || 0 }}</strong>
        <small>未导入名单，无法计算完成率</small>
      </template>
    </div>
    <dl>
      <div v-if="stats?.expected">
        <dt>总提交</dt>
        <dd>{{ stats.submitted || 0 }}</dd>
      </div>
      <div :class="{ 'is-warn': stats?.missing?.length }">
        <dt>未提交</dt>
        <dd>{{ stats?.expected ? stats.missing?.length || 0 : "—" }}</dd>
      </div>
      <div>
        <dt>名单外</dt>
        <dd>{{ stats?.expected ? stats.unexpected?.length || 0 : "—" }}</dd>
      </div>
      <div>
        <dt>文件</dt>
        <dd>{{ fileTotal(detail) }}</dd>
      </div>
    </dl>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { fileTotal } from "../shared";
import { useInjectedFilestoreWorkspace } from "../workspace";

const { detail, completionRate } = useInjectedFilestoreWorkspace();
const stats = computed(() => detail.value?.stats);
</script>

<style scoped>
.fs-metrics {
  display: flex;
  align-items: center;
  padding: 16px 0;
  border: 1px solid var(--cpu-border-soft);
  border-radius: 16px;
  background: var(--cpu-card);
  font-variant-numeric: tabular-nums;
  font-size: 12px;
  color: var(--cpu-text-secondary);
}
.fs-progress { display: flex; flex: 1; min-width: 212px; flex-direction: column; gap: 4px; padding: 0 20px; }
.fs-progress strong { font-size: 26px; font-weight: 600; line-height: 1.25; color: var(--cpu-text); }
.fs-progress small { font-size: 12px; font-weight: 400; color: var(--cpu-text-secondary); }
.fs-progress strong small { font-size: 16px; }
.fs-rate { display: flex; align-items: center; gap: 8px; }
.fs-rate .el-progress { flex: 1; }
.fs-metrics dl { flex: 3; display: flex; margin: 0; }
.fs-metrics dl > div { flex: 1; text-align: center; border-left: 1px solid var(--cpu-border-soft); }
.fs-metrics dd { margin: 3px 0 0; font-size: 20px; color: var(--cpu-text); font-weight: 600; }
.fs-metrics .is-warn dd { color: var(--cpu-warn); }
@media (max-width: 640px) {
  .fs-metrics { flex-direction: column; align-items: stretch; gap: 12px; padding: 14px 0; }
  .fs-progress { flex-direction: row; align-items: center; flex-wrap: wrap; gap: 4px 8px; padding-inline: 14px; }
  .fs-progress strong { font-size: 20px; }
  .fs-rate { flex: 1; min-width: 96px; }
  .fs-metrics dl > div:first-child { border-left: none; }
  .fs-metrics dd { margin: 0; font-size: 16px; }
}
</style>
