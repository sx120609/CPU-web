CREATE TABLE IF NOT EXISTS "CpuLifeSave" (
  "userId" INTEGER NOT NULL,
  "data" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "bestScore" INTEGER NOT NULL DEFAULT 0,
  "bestCredits" INTEGER NOT NULL DEFAULT 0,
  "bestDay" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CpuLifeSave_pkey" PRIMARY KEY ("userId")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CpuLifeSave_userId_fkey') THEN
    ALTER TABLE "CpuLifeSave" ADD CONSTRAINT "CpuLifeSave_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "CpuLifeSave_bestScore_bestDay_idx" ON "CpuLifeSave"("bestScore", "bestDay");

CREATE TABLE IF NOT EXISTS "CpuLifeAchievement" (
  "id" SERIAL NOT NULL,
  "userId" INTEGER NOT NULL,
  "code" TEXT NOT NULL,
  "unlockedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CpuLifeAchievement_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CpuLifeAchievement_userId_fkey') THEN
    ALTER TABLE "CpuLifeAchievement" ADD CONSTRAINT "CpuLifeAchievement_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "CpuLifeAchievement_userId_code_key" ON "CpuLifeAchievement"("userId", "code");
CREATE INDEX IF NOT EXISTS "CpuLifeAchievement_userId_unlockedAt_idx" ON "CpuLifeAchievement"("userId", "unlockedAt");
CREATE INDEX IF NOT EXISTS "CpuLifeAchievement_code_unlockedAt_idx" ON "CpuLifeAchievement"("code", "unlockedAt");
