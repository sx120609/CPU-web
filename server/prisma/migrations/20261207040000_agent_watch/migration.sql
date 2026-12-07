-- 拾间AI “帮我盯着”单独一张表：人人可开，不再挂在“主动找我”上。只新建，不改已有数据。
CREATE TABLE IF NOT EXISTS "AgentWatch" (
    "userId" INTEGER NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "watchedAt" TIMESTAMP(3),
    "watchState" TEXT NOT NULL DEFAULT '',
    "snapshot" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AgentWatch_pkey" PRIMARY KEY ("userId")
);

CREATE INDEX IF NOT EXISTS "AgentWatch_enabled_watchedAt_idx" ON "AgentWatch"("enabled", "watchedAt");

DO $$ BEGIN
    ALTER TABLE "AgentWatch" ADD CONSTRAINT "AgentWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 已经开着“主动找我”的人，事件提醒照旧开着，见过的成绩和发过的提醒一并带过来
INSERT INTO "AgentWatch" ("userId", "enabled", "watchedAt", "watchState", "updatedAt")
SELECT DISTINCT ON ("userId") "userId", true, "watchedAt", "watchState", CURRENT_TIMESTAMP
FROM "AgentTaskSchedule"
WHERE "proactive" = true AND "enabled" = true
ORDER BY "userId", "updatedAt" DESC
ON CONFLICT ("userId") DO NOTHING;
