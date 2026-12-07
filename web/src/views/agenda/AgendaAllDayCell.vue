<template>
  <!-- 课表周视图“全天”一行里某一天的格子：没写钟点的日程排成小条，多了写“+N”。 -->
  <div class="agenda-allday-cell" :class="{ centered, bare }">
    <button
      v-for="entry in shown"
      :key="`${entry.item.id}:${entry.date}`"
      type="button"
      class="agenda-allday-chip"
      :class="{ done: entry.done }"
      :aria-label="`全天日程，${entry.item.title}${entry.done ? '，已完成' : ''}`"
      :title="entry.item.title + (entry.item.location ? ` @${entry.item.location}` : '')"
      @click.stop="emit('open', entry.item, entry.date)"
    >
      <span>{{ entry.done ? "✓ " : "" }}{{ entry.item.title }}</span>
    </button>
    <button
      v-if="hidden > 0"
      type="button"
      class="agenda-allday-more"
      :aria-label="`还有 ${hidden} 项全天日程，看这一天`"
      @click.stop="emit('more')"
    >+{{ hidden }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { AgendaItem, AgendaOccurrence } from "@/utils/agenda";
import { ALL_DAY_VISIBLE } from "./agendaChips";

// centered：课表样式把课名居中（经典、格子）；bare：样式的课本身没有底色（站牌）。
const props = defineProps<{ entries: AgendaOccurrence[]; centered?: boolean; bare?: boolean }>();

const emit = defineEmits<{
  (event: "open", item: AgendaItem, date: string): void;
  (event: "more"): void;
}>();

// 正好多一条时直接摆出来，免得“+1”比那一条还占地方
const limit = computed(() => (props.entries.length <= ALL_DAY_VISIBLE + 1 ? props.entries.length : ALL_DAY_VISIBLE));
const shown = computed(() => props.entries.slice(0, limit.value));
const hidden = computed(() => props.entries.length - shown.value.length);
</script>

<style scoped lang="scss">
.agenda-allday-cell {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 0;
}
.agenda-allday-chip {
  min-width: 0;
  min-height: 18px;
  box-sizing: border-box;
  padding: 1px 4px;
  // 和格子里有钟点的日程一个画法：虚线框表明这是日程而不是课，字体、圆角、颜色跟着课表样式走。
  border: 1px dashed var(--agenda-ink, var(--schedule-accent, var(--cpu-primary)));
  border-radius: var(--agenda-radius, 6px);
  background: var(--agenda-surface, var(--schedule-surface-bg, var(--cpu-card)));
  background: color-mix(in srgb, var(--agenda-tint, var(--schedule-accent, var(--cpu-primary))) var(--agenda-tint-share, 16%), var(--agenda-surface, var(--schedule-surface-bg, var(--cpu-card))));
  color: var(--agenda-ink, var(--schedule-accent-strong, var(--cpu-primary-dark)));
  font: inherit;
  font-size: 10px;
  line-height: 14px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}
// 手机上一列只有四五个字宽，允许折成两行，免得只剩“期末…”
.agenda-allday-chip span {
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  word-break: break-all;
}
.agenda-allday-chip.done {
  opacity: 0.55;
}
.agenda-allday-chip.done span {
  text-decoration: line-through;
}
.centered .agenda-allday-chip {
  text-align: center;
}
.bare .agenda-allday-chip {
  background: transparent;
}
.agenda-allday-more {
  align-self: center;
  padding: 0 6px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--agenda-ink, var(--schedule-accent-strong, var(--cpu-primary-dark)));
  font: inherit;
  font-size: 10px;
  line-height: 14px;
  font-weight: 600;
  cursor: pointer;
}
</style>
