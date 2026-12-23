<script setup lang="ts">
// 单独成组件：只有文字变了的那一条才重新解析，打字、计时和流式输出不会带着整段对话重算。
import { computed } from "vue";
import { renderMarkdown } from "@/utils/markdown";
import { normalizeAiTextControlEscapes } from "@/utils/markdownNormalize";
const props = defineProps<{ text: string }>();
const html = computed(() => renderMarkdown(normalizeAiTextControlEscapes(props.text)));
</script>
<template>
  <div class="sj-markdown sj-prose" v-html="html"></div>
</template>
