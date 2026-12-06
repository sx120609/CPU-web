-- 任务改为按 token 计量、用用户自己的中转站密钥：去掉按“次”扣费的列，加上密钥来源、token 上限、定时任务。
ALTER TABLE "AgentTask" DROP COLUMN IF EXISTS "budgetUnits";
ALTER TABLE "AgentTask" DROP COLUMN IF EXISTS "chargedUnits";
ALTER TABLE "AgentTask" DROP COLUMN IF EXISTS "chargedPoints";
ALTER TABLE "AgentTask" ADD COLUMN IF NOT EXISTS "keySource" TEXT NOT NULL DEFAULT 'own';
ALTER TABLE "AgentTask" ADD COLUMN IF NOT EXISTS "tokenLimit" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "AgentTask" ADD COLUMN IF NOT EXISTS "scheduleId" TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS "UserAiKey" (
    "userId" INTEGER NOT NULL,
    "keyCipher" TEXT NOT NULL,
    "hint" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserAiKey_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE IF NOT EXISTS "AgentTaskSchedule" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT '',
    "goal" TEXT NOT NULL,
    "model" TEXT NOT NULL DEFAULT '',
    "keySource" TEXT NOT NULL DEFAULT 'own',
    "tokenLimit" INTEGER NOT NULL DEFAULT 0,
    "kind" TEXT NOT NULL DEFAULT 'daily',
    "timeOfDay" TEXT NOT NULL DEFAULT '08:00',
    "weekdays" TEXT NOT NULL DEFAULT '',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "lastTaskId" TEXT NOT NULL DEFAULT '',
    "lastError" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AgentTaskSchedule_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AgentTaskSchedule_enabled_nextRunAt_idx" ON "AgentTaskSchedule"("enabled", "nextRunAt");
CREATE INDEX IF NOT EXISTS "AgentTaskSchedule_userId_idx" ON "AgentTaskSchedule"("userId");

DO $$ BEGIN
    ALTER TABLE "UserAiKey" ADD CONSTRAINT "UserAiKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    ALTER TABLE "AgentTaskSchedule" ADD CONSTRAINT "AgentTaskSchedule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
