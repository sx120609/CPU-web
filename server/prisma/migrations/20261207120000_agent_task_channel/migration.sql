-- 拾小间：在它那儿说的话也按任务跑，用 channel 区分，不进任务列表。只加列和索引。
ALTER TABLE "AgentTask" ADD COLUMN IF NOT EXISTS "channel" TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS "AgentTask_userId_channel_createdAt_idx" ON "AgentTask"("userId", "channel", "createdAt");
