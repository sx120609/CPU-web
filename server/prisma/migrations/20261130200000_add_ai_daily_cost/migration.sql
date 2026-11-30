ALTER TABLE "AiReviewLog" ADD COLUMN IF NOT EXISTS "inputTokens" INTEGER;
ALTER TABLE "AiReviewLog" ADD COLUMN IF NOT EXISTS "cachedTokens" INTEGER;
ALTER TABLE "AiReviewLog" ADD COLUMN IF NOT EXISTS "outputTokens" INTEGER;
ALTER TABLE "AiReviewLog" ADD COLUMN IF NOT EXISTS "costMicros" INTEGER;

CREATE TABLE IF NOT EXISTS "AiDailyCost" (
    "id" SERIAL NOT NULL,
    "dateKey" TEXT NOT NULL,
    "scene" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "paid" BOOLEAN NOT NULL DEFAULT false,
    "calls" INTEGER NOT NULL DEFAULT 0,
    "inputTokens" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cachedTokens" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "outputTokens" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "costMicros" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AiDailyCost_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "AiDailyCost_dateKey_scene_model_paid_key" ON "AiDailyCost"("dateKey", "scene", "model", "paid");
CREATE INDEX IF NOT EXISTS "AiDailyCost_dateKey_idx" ON "AiDailyCost"("dateKey");
