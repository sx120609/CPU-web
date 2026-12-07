-- 每个模型各自的推理强度；“主动找我”的主动程度、交给模型判断的开关和模型定的下次醒来时间。只加列和索引。
ALTER TABLE "UserAiKey" ADD COLUMN IF NOT EXISTS "efforts" TEXT NOT NULL DEFAULT '{}';
ALTER TABLE "AgentWatch" ADD COLUMN IF NOT EXISTS "level" TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE "AgentWatch" ADD COLUMN IF NOT EXISTS "useModel" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AgentWatch" ADD COLUMN IF NOT EXISTS "nextWakeAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "AgentWatch_enabled_useModel_nextWakeAt_idx" ON "AgentWatch"("enabled", "useModel", "nextWakeAt");
