<template>
  <div class="rr-sheet" :aria-busy="loading">
    <ul v-if="items.length" class="rr-list">
      <li v-for="item in items" :key="item.slug">
        <router-link class="rr-entry" :to="`${RED_RESOURCES_PATH}/${item.slug}`">
          <span class="rr-entry-title">{{ item.title }}</span>
          <span v-if="item.summary" class="rr-entry-summary">{{ item.summary }}</span>
          <span class="rr-meta">
            <b v-if="item.category">{{ item.category }}</b>
            <time v-if="item.publishedOn" :datetime="item.publishedOn">{{ formatPublishedOn(item.publishedOn) }}</time>
          </span>
        </router-link>
      </li>
    </ul>
    <div v-else-if="loading" class="rr-skeleton" role="status">
      <i /><i /><i /><span class="rr-sr">正在加载红色资源</span>
    </div>
    <div v-else-if="error" class="rr-state" role="alert">
      <b>{{ error }}</b>
      <p>检查网络后再试一次。</p>
      <button data-cpu-button="surface" type="button" class="rr-action" @click="emit('retry')">重新加载</button>
    </div>
    <div v-else class="rr-state">
      <b>还没有内容</b>
      <p>发布后会显示在这里。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RedResourceSummary } from "@/api/redResources";
import { RED_RESOURCES_PATH, formatPublishedOn } from "./redResources";
import "./red-resources.css";

defineProps<{ items: RedResourceSummary[]; loading: boolean; error: string }>();
const emit = defineEmits<{ retry: [] }>();
</script>
