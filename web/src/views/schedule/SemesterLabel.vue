<template>
  <span class="semester-label" :title="label">
    <span class="full">{{ label }}</span>
    <span class="short">{{ compactSemesterLabel(label) }}</span>
  </span>
</template>

<script setup lang="ts">
import { compactSemesterLabel } from "./semesterDisplay";

defineProps<{ label: string }>();
</script>

<style scoped>
/* 以选择框内真正可用的宽度为准，兼容小窗和带额外操作按钮的客户端。 */
.semester-label { display: block; width: 100%; min-width: 0; container-type: inline-size; }
.full, .short { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.full { display: block; }
.short { display: none; }
@container (width < 162px) {
  .full { display: none; }
  .short { display: block; }
}
</style>
