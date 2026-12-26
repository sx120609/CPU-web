<template>
  <div v-if="data" class="td">
    <template v-if="data.watch.enabled">
      <p v-if="summary" class="td-line">{{ summary }}</p>
      <p v-else-if="data.watch.refreshing && !data.snapshot" class="td-line is-quiet">正在看你今天的安排…</p>

      <ul v-if="rows.length" class="td-rows">
        <li v-for="row in rows" :key="row.key">
          <button type="button" :class="`is-${row.tone}`" @click="choose(row)">
            <i></i>
            <span>{{ row.text }}</span>
            <small>{{ row.meta }}</small>
          </button>
        </li>
      </ul>

      <p v-if="note" class="td-note">{{ note }}</p>
    </template>

    <p v-else class="td-offer">
      <span>让<RouterLink to="/xiaojian">拾小间</RouterLink>替你留意吗？出成绩、快考试、电费不够、书快到期，或者安排里有要提醒的，它会主动找你。</span>
      <button type="button" :disabled="busy" @click="emit('enable')">{{ busy ? "正在打开…" : "好的" }}</button>
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import type { AssistantToday, AssistantTodaySnapshot } from "@/api/search";

const props = defineProps<{ data: AssistantToday | null; busy?: boolean }>();
const emit = defineEmits<{ ask: [prompt: string]; enable: []; open: [link: string] }>();

type Row = { key: string; text: string; meta: string; tone: "warn" | "plain" | "done"; prompt?: string; link?: string };

const SHANGHAI_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" });
const SHANGHAI_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false });

// 一分钟走一次：下课了、过了日程时间，概括跟着变
const now = ref(new Date());
let clock = 0;
onMounted(() => { clock = window.setInterval(() => { now.value = new Date(); }, 60_000); });
onBeforeUnmount(() => window.clearInterval(clock));

const todayDate = computed(() => SHANGHAI_DATE.format(now.value));
const nowTime = computed(() => SHANGHAI_TIME.format(now.value));

function addDays(date: string, days: number) {
  const value = new Date(`${date}T12:00:00+08:00`);
  value.setUTCDate(value.getUTCDate() + days);
  return SHANGHAI_DATE.format(value);
}

function span(time: string) {
  const match = time.match(/(\d{1,2}):(\d{2})(?:\s*[-~–至]\s*(\d{1,2}):(\d{2}))?/u);
  if (!match) return { start: "", end: "" };
  const start = `${match[1].padStart(2, "0")}:${match[2]}`;
  const end = match[3] ? `${match[3].padStart(2, "0")}:${match[4]}` : "";
  return { start, end };
}

function dayOf(snapshot: AssistantTodaySnapshot, date: string) {
  return snapshot.days.find((day) => day.date === date) ?? null;
}

const snapshot = computed(() => props.data?.snapshot ?? null);

/** 一句话：现在在上什么课、下一节是什么，或者明天第一节。 */
const summary = computed(() => {
  const value = snapshot.value;
  if (!value || !value.week) return "";
  const today = dayOf(value, todayDate.value);
  const tomorrow = dayOf(value, addDays(todayDate.value, 1));
  const time = nowTime.value;
  const courses = (today?.courses ?? []).map((course) => ({ ...course, ...span(course.time) })).filter((course) => course.start);
  const ongoing = courses.find((course) => course.start <= time && course.end && time < course.end);
  const later = courses.filter((course) => course.start > time);
  const place = (location: string) => (location ? `，在${location}` : "");
  if (ongoing) {
    const next = later[0];
    return `现在是${ongoing.name}，${ongoing.end} 下课。${next ? `下一节 ${next.start} ${next.name}${place(next.location)}。` : "上完今天就没课了。"}`;
  }
  if (later.length) {
    const next = later[0];
    return `今天还有 ${later.length} 节课，下一节 ${next.start} ${next.name}${place(next.location)}。`;
  }
  const head = courses.length ? "今天的课上完了。" : today ? "今天没课。" : "";
  if (!tomorrow) return head;
  const first = tomorrow.courses.map((course) => ({ ...course, ...span(course.time) })).filter((course) => course.start)[0];
  return `${head}${first ? `明天 ${first.start} 第一节是${first.name}${place(first.location)}。` : "明天也没课。"}`;
});

function when(days: number) {
  if (days <= 0) return "今天";
  if (days === 1) return "明天";
  if (days === 2) return "后天";
  return `${days} 天后`;
}

/** 最多三条：考试、电费、借阅、过期待办、今天还没到的日程、没看过的提醒。 */
const rows = computed<Row[]>(() => {
  const value = snapshot.value;
  const list: Row[] = [];
  if (value) {
    for (const exam of value.exams.filter((item) => item.daysUntil <= 7)) {
      list.push({ key: `exam:${exam.courseName}`, text: `${exam.courseName}考试`, meta: `${when(exam.daysUntil)}${exam.location ? ` · ${exam.location}` : ""}`, tone: exam.daysUntil <= 2 ? "warn" : "plain", prompt: `帮我排一下${exam.courseName}的复习` });
    }
    if (value.electric?.low) {
      const left = value.electric.balance !== null ? `只剩 ${value.electric.balance} 元` : value.electric.remainKwh !== null ? `只剩 ${value.electric.remainKwh} 度` : "快用完了";
      list.push({ key: "electric", text: `宿舍电费${left}`, meta: value.electric.dorm, tone: "warn", link: "/services?open=electric" });
    }
    for (const loan of value.loans.filter((item) => item.days <= 3)) {
      list.push({ key: `loan:${loan.title}`, text: `《${loan.title}》`, meta: loan.days < 0 ? "已超期" : `${when(loan.days)}到期`, tone: "warn", prompt: `《${loan.title}》能续借吗？` });
    }
    for (const todo of value.todos.items.filter((item) => item.overdue)) {
      list.push({ key: `todo:${todo.title}`, text: todo.title, meta: "待办 · 过期了", tone: "warn", prompt: "我的待办先做哪件？" });
    }
    const today = dayOf(value, todayDate.value);
    for (const item of (today?.agenda ?? []).filter((entry) => !entry.done && (!entry.time || span(entry.time).start >= nowTime.value))) {
      list.push({ key: `agenda:${item.title}:${item.time}`, text: item.title, meta: item.time ? `今天 ${span(item.time).start || item.time}` : "今天", tone: "plain", prompt: `${item.title}要准备什么？` });
    }
  }
  for (const notice of props.data?.recent.filter((item) => !item.read) ?? []) {
    list.push({ key: `notice:${notice.id}`, text: notice.title, meta: "我提醒过你", tone: "done", link: notice.link || "/notifications" });
  }
  return list.slice(0, 3);
});

const note = computed(() => snapshot.value?.notes[0] ?? "");

function choose(row: Row) {
  if (row.link) emit("open", row.link);
  else if (row.prompt) emit("ask", row.prompt);
}
</script>

<style scoped>
.td { display: flex; flex-direction: column; align-items: center; gap: 12px; width: 100%; max-width: 460px; margin-top: 14px; }
.td-line { margin: 0; color: var(--cpu-text-secondary); font-size: 14px; line-height: 1.6; text-wrap: balance; }
.td-line.is-quiet { color: var(--cpu-text-muted); }
.td-rows { display: flex; flex-direction: column; gap: 2px; width: 100%; margin: 0; padding: 0; list-style: none; }
.td-rows button { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 38px; box-sizing: border-box; padding: 0 12px; border-radius: 10px; color: var(--cpu-text); font-size: 13px; text-align: left; transition: background-color 0.15s; }
.td-rows i { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--cpu-text-muted); }
.td-rows .is-warn i { background: var(--cpu-danger); }
.td-rows .is-done i { background: var(--cpu-primary); }
.td-rows span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.td-rows small { flex: none; max-width: 45%; overflow: hidden; color: var(--cpu-text-muted); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.td-note { margin: 0; color: var(--cpu-text-muted); font-size: 12px; line-height: 1.55; }
.td-offer { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px 10px; margin: 0; color: var(--cpu-text-muted); font-size: 13px; line-height: 1.6; text-wrap: balance; }
.td-offer button { padding: 3px 12px; border-radius: 999px; color: var(--cpu-text); background: var(--sj-fill); font-size: 13px; transition: background-color 0.15s; }
.td-offer button:disabled { opacity: 0.6; }
@media (hover: hover) {
  .td-rows button:hover { background: var(--sj-hover); }
  .td-offer button:not(:disabled):hover { background: var(--sj-fill-2); }
}

@media (max-width: 768px), (pointer: coarse) {
  .td-offer button { min-height: 40px; }
}
</style>
