-- 拾小间：按类别的权限档位、等用户确认的动作、操作记录、跨天跟进。只新建表。
CREATE TABLE IF NOT EXISTS "AgentPermission" (
    "userId" INTEGER NOT NULL,
    "levels" TEXT NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AgentPermission_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE IF NOT EXISTS "AgentApproval" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "taskId" TEXT NOT NULL DEFAULT '',
    "tool" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "args" TEXT NOT NULL DEFAULT '{}',
    "proposal" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "result" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AgentApproval_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AgentApproval_userId_status_createdAt_idx" ON "AgentApproval"("userId", "status", "createdAt");

CREATE TABLE IF NOT EXISTS "AgentActionLog" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "taskId" TEXT NOT NULL DEFAULT '',
    "source" TEXT NOT NULL DEFAULT '',
    "tool" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AgentActionLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AgentActionLog_userId_createdAt_idx" ON "AgentActionLog"("userId", "createdAt");

CREATE TABLE IF NOT EXISTS "AgentFollowUp" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "schoolId" TEXT NOT NULL DEFAULT '',
    "topic" TEXT NOT NULL,
    "how" TEXT NOT NULL DEFAULT '',
    "model" TEXT NOT NULL DEFAULT '',
    "intervalHours" INTEGER NOT NULL DEFAULT 6,
    "until" TIMESTAMP(3) NOT NULL,
    "nextRunAt" TIMESTAMP(3) NOT NULL,
    "lastRunAt" TIMESTAMP(3),
    "lastTaskId" TEXT NOT NULL DEFAULT '',
    "lastSeen" TEXT NOT NULL DEFAULT '',
    "lastError" TEXT NOT NULL DEFAULT '',
    "runs" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AgentFollowUp_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AgentFollowUp_status_nextRunAt_idx" ON "AgentFollowUp"("status", "nextRunAt");
CREATE INDEX IF NOT EXISTS "AgentFollowUp_userId_status_idx" ON "AgentFollowUp"("userId", "status");

DO $$ BEGIN
    ALTER TABLE "AgentPermission" ADD CONSTRAINT "AgentPermission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE "AgentApproval" ADD CONSTRAINT "AgentApproval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE "AgentActionLog" ADD CONSTRAINT "AgentActionLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE "AgentFollowUp" ADD CONSTRAINT "AgentFollowUp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
