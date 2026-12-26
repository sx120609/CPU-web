<template>
  <label class="ws-search">
    <SjIcon name="search" />
    <input
      v-model="query"
      type="search"
      :placeholder="label"
      :aria-label="label"
      autocomplete="off"
      enterkeyhint="search"
      @keydown.enter="finishSearch"
    />
  </label>
</template>

<script setup lang="ts">
import SjIcon from "@/views/search/SjIcon.vue";

defineProps<{ label: string }>();
const query = defineModel<string>({ required: true });

function finishSearch(event: KeyboardEvent) {
  if (!event.isComposing) (event.currentTarget as HTMLInputElement).blur();
}
</script>
