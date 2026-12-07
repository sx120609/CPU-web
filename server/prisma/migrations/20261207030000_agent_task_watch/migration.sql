-- 拾间AI “主动找我”的事件提醒：记下上次查的时间和见过的成绩、发过的提醒。只加列，不动已有数据。
ALTER TABLE "AgentTaskSchedule" ADD COLUMN IF NOT EXISTS "watchedAt" TIMESTAMP(3);
ALTER TABLE "AgentTaskSchedule" ADD COLUMN IF NOT EXISTS "watchState" TEXT NOT NULL DEFAULT '';
