-- 拾间AI “主动找我”：定时任务上标一下是不是主动关心那一条。只加列，不动已有数据。
ALTER TABLE "AgentTaskSchedule" ADD COLUMN IF NOT EXISTS "proactive" BOOLEAN NOT NULL DEFAULT false;
