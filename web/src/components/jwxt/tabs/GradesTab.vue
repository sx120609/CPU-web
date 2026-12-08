<template>
  <JwxtSubViews :views="views" label="成绩" id-prefix="jwxt-grades" :active="active">
    <template #courses><GradesPane :data="data" :loading="loading" :empty-hint="emptyHint" /></template>
    <template #midterm="{ active: shown }"><MidtermGradesPane :active="shown" /></template>
    <template #level-exams="{ active: shown }">
      <RecordPane :sources="levelExamSources" :active="shown" empty-text="没有等级考试记录" />
    </template>
    <template #transcript="{ active: shown }"><TranscriptPane :active="shown" /></template>
  </JwxtSubViews>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent } from "vue";
import { useAcademicViews } from "@/utils/academicSystem";
import JwxtSubViews from "@/components/jwxt/JwxtSubViews.vue";
import type { RecordKind } from "@/components/jwxt/records/recordCards";

const GradesPane = defineAsyncComponent(() => import("@/components/jwxt/GradesPane.vue"));
const MidtermGradesPane = defineAsyncComponent(() => import("@/components/jwxt/MidtermGradesPane.vue"));
const RecordPane = defineAsyncComponent(() => import("@/components/jwxt/records/RecordPane.vue"));
const TranscriptPane = defineAsyncComponent(() => import("@/components/jwxt/records/TranscriptPane.vue"));

defineProps<{ data: unknown; loading?: boolean; active?: boolean }>();

// 子视图按学校档案里的教务视图清单显示；考试安排单独放在「考试」标签。
const academicViews = useAcademicViews();
const views = computed(() => [
  { key: "courses", label: "课程成绩" },
  ...(academicViews.value.has("midtermGrades") ? [{ key: "midterm", label: "期中成绩" }] : []),
  ...(academicViews.value.has("transcript") ? [{ key: "transcript", label: "成绩单" }] : []),
  ...(academicViews.value.has("levelExams") ? [{ key: "level-exams", label: "等级考试" }] : []),
]);
const emptyHint = computed(() => (
  academicViews.value.has("midtermGrades") ? "教务还没有公布期末成绩，已出的期中成绩可以在上方「期中成绩」里查看" : ""
));
const levelExamSources: Array<{ kind: RecordKind }> = [{ kind: "level-exams" }];
</script>
