<template>
  <form class="site-search-bar" role="search" @submit.prevent="submitSearch">
    <el-icon class="site-search-icon" aria-hidden="true"><Search /></el-icon>
    <input
      v-model="keyword"
      type="search"
      enterkeyhint="search"
      maxlength="100"
      :aria-label="scope === 'services' ? '搜索校园服务' : '搜索站内内容'"
      :placeholder="placeholder"
    />
    <button v-if="keyword.trim()" data-cpu-button="surface" type="submit">搜索</button>
  </form>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { Search } from "@element-plus/icons-vue";

const props = withDefaults(defineProps<{
  placeholder?: string;
  scope?: "all" | "services";
}>(), {
  placeholder: "搜索帖子标题、正文、课程或校园服务",
  scope: "all",
});

const router = useRouter();
const keyword = ref("");

function submitSearch() {
  const query = keyword.value.trim().slice(0, 100);
  if (!query) return;
  router.push({
    name: "site-search",
    query: props.scope === "services" ? { q: query, scope: "services" } : { q: query },
  });
}
</script>

<style scoped>
.site-search-bar { display: flex; width: 100%; min-height: 48px; align-items: center; gap: 10px; padding: 3px 5px 3px 14px; border: 1px solid var(--cpu-border); border-radius: var(--cpu-radius-l); background: var(--cpu-card); }
.site-search-bar:focus-within { border-color: var(--cpu-primary); box-shadow: 0 0 0 3px var(--cpu-primary-soft); }
.site-search-icon { flex: none; color: var(--cpu-text-muted); font-size: 17px; }
.site-search-bar input { min-width: 0; min-height: 40px; flex: 1; padding: 0; border: 0; outline: 0; background: none; color: var(--cpu-text); font: inherit; font-size: var(--cpu-fs-m); -webkit-appearance: none; appearance: none; }
.site-search-bar input::placeholder { color: var(--cpu-text-muted); opacity: 1; }
.site-search-bar input::-webkit-search-cancel-button { -webkit-appearance: none; appearance: none; }
.site-search-bar button { min-height: 38px; flex: none; padding: 0 14px; border: 0; border-radius: 8px; background: var(--cpu-primary); color: var(--cpu-on-primary); font: inherit; font-size: var(--cpu-fs-s); font-weight: 500; cursor: pointer; }
@media (pointer: coarse), (max-width: 768px) {
  .site-search-bar input { font-size: 16px; }
  .site-search-bar input, .site-search-bar button { min-height: 44px; }
}
</style>
