<template>
  <section v-if="detail" class="fs-share" aria-label="分享链接">
    <div v-for="link in links" :key="link.kind" class="fs-share-row">
      <SjIcon :name="link.icon" />
      <a :href="link.url" target="_blank" rel="noopener" :title="link.url">
        <b>{{ link.label }}</b>
        <span>{{ link.url }}</span>
      </a>
      <button class="ws-icon" type="button" :aria-label="'复制' + link.label" :title="'复制' + link.label" @click="copyLink(link.kind)">
        <SjIcon name="copy" />
      </button>
    </div>
    <p>提交无需登录。成功名单只展示提交记录和文件名，不公开文件内容。</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from "vue";
import SjIcon from "@/views/search/SjIcon.vue";
import { useInjectedFilestoreWorkspace } from "../workspace";

const { detail, submitUrl, statusUrl, copyLink } = useInjectedFilestoreWorkspace();
const links = computed(() => [
  { kind: "submit" as const, label: "提交链接", url: submitUrl.value, icon: "link" },
  { kind: "status" as const, label: "成功名单", url: statusUrl.value, icon: "task" },
]);
</script>

<style scoped>
.fs-share { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 14px; }
.fs-share-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 14px;
  border-radius: 14px;
  background: var(--sj-hover);
  box-shadow: inset 0 0 0 1px var(--cpu-border-soft);
}
.fs-share-row > svg { flex: none; color: var(--cpu-primary); font-size: 18px; }
.fs-share-row a { display: flex; flex: 1; flex-direction: column; min-width: 0; color: var(--cpu-text); font-size: 13px; text-decoration: none; }
.fs-share-row b { font-weight: 500; }
.fs-share-row span { overflow: hidden; color: var(--cpu-text-secondary); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.fs-share-row a:hover span { color: var(--cpu-primary); text-decoration: underline; }
.fs-share p { grid-column: 1 / -1; margin: 0 2px; color: var(--cpu-text-muted); font-size: 12px; }
@media (max-width: 640px) {
  .fs-share { gap: 6px 8px; }
  .fs-share-row { gap: 2px; padding: 2px 4px 2px 10px; }
  .fs-share-row a { min-height: 44px; justify-content: center; }
  .fs-share-row > svg, .fs-share-row span { display: none; }
}
</style>
