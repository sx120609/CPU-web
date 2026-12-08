-- 拾小间：主动消息的分类开关和每天上限（AgentWatch.prefs），以及用户画像（AgentProfile）。只加列、新建表。
ALTER TABLE "AgentWatch" ADD COLUMN IF NOT EXISTS "prefs" TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS "AgentProfile" (
    "userId" INTEGER NOT NULL,
    "data" TEXT NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AgentProfile_pkey" PRIMARY KEY ("userId")
);

DO $$ BEGIN
    ALTER TABLE "AgentProfile" ADD CONSTRAINT "AgentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
