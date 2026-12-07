<template>
  <!-- 拾小间的标志：一个圆圆的小家伙，醒着时眨眼。 -->
  <svg class="xj-mark" :class="{ 'is-awake': awake }" viewBox="0 0 64 64" aria-hidden="true">
    <rect x="4" y="6" width="56" height="50" rx="22" class="xj-mark-body" />
    <path d="M18 54l-4 8 12-6" class="xj-mark-body" />
    <ellipse cx="24" cy="30" rx="3.6" ry="4.6" class="xj-mark-eye" />
    <ellipse cx="40" cy="30" rx="3.6" ry="4.6" class="xj-mark-eye" />
    <path d="M27 40c3 2.400 7 2.400 10 0" class="xj-mark-smile" />
    <circle cx="50" cy="14" r="4" class="xj-mark-spark" />
  </svg>
</template>

<script setup lang="ts">
defineProps<{ awake?: boolean }>();
</script>

<style scoped>
.xj-mark { display: block; flex: none; overflow: visible; }
.xj-mark-body { fill: var(--cpu-primary); }
.xj-mark-eye { fill: var(--cpu-button-on-primary, #fff); transform-box: fill-box; transform-origin: center; }
.xj-mark-smile { fill: none; stroke: var(--cpu-button-on-primary, #fff); stroke-width: 2.6; stroke-linecap: round; }
.xj-mark-spark { fill: #f2b84b; opacity: 0; }
.xj-mark.is-awake .xj-mark-spark { opacity: 1; }
.xj-mark.is-awake .xj-mark-eye { animation: xj-blink 5s ease-in-out infinite; }

@keyframes xj-blink { 0%, 92%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.15); } }

@media (prefers-reduced-motion: reduce) {
  .xj-mark.is-awake .xj-mark-eye { animation: none; }
}
</style>
