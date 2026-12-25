<template>
  <div class="rr rr-index">
    <header class="rr-index-head">
      <router-link class="rr-back" to="/services"><el-icon aria-hidden="true"><ArrowLeft /></el-icon>校园服务</router-link>
      <h1>{{ RED_RESOURCES_TITLE }}</h1>
      <p v-if="items.length">共 {{ items.length }} 篇</p>
    </header>
    <RedResourceEntries :items="items" :loading="loading" :error="error" @retry="load" />
  </div>
</template>

<script setup lang="ts">
import { ArrowLeft } from "@element-plus/icons-vue";
import RedResourceEntries from "./RedResourceEntries.vue";
import { RED_RESOURCES_TITLE, useRedResources } from "./redResources";

const { items, loading, error, load } = useRedResources();
</script>

<style scoped>
.rr-index { container: rr-index / inline-size; max-width: 880px; margin: 0 auto; }
.rr-index-head { padding: 0 2px 16px; }
.rr-index-head h1 { margin: 0; font-family: var(--rr-serif); font-size: 26px; font-weight: 700; line-height: 1.35; }
.rr-index-head p { margin: 4px 0 0; color: var(--cpu-text-secondary); font-size: var(--cpu-fs-s); }

/* 平板和电脑：日期、类别退到左栏，标题对齐成一列，像书的目录 */
@container rr-index (min-width: 640px) {
  .rr-index-head { padding-bottom: 22px; }
  .rr-index-head h1 { font-size: 32px; }
  .rr-index :deep(.rr-sheet)::before { left: 172px; }
  .rr-index :deep(.rr-entry) { display: grid; grid-template-columns: 124px minmax(0, 1fr); gap: 0 48px; padding: 22px 32px 22px 24px; }
  .rr-index :deep(.rr-entry-title) { grid-column: 2; font-size: 20px; }
  .rr-index :deep(.rr-entry-summary) { grid-column: 2; font-size: var(--cpu-fs-m); -webkit-line-clamp: 3; }
  .rr-index :deep(.rr-meta) { flex-direction: column; grid-row: 1 / span 2; grid-column: 1; margin-top: 5px; }
  .rr-index :deep(.rr-state),
  .rr-index :deep(.rr-skeleton) { min-height: 150px; padding-left: 196px; }
}
</style>
