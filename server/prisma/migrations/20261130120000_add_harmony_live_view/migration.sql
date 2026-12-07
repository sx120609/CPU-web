CREATE TABLE IF NOT EXISTS "HarmonyLiveViewDevice" (
    "id" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "installationId" TEXT NOT NULL,
    "tokenHash" TEXT,
    "tokenCiphertext" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "leadMinutes" INTEGER NOT NULL DEFAULT 15,
    "generation" INTEGER NOT NULL DEFAULT 0,
    "planCiphertext" TEXT,
    "planThrough" TIMESTAMP(3),
    "active" TEXT,
    "nextAt" TIMESTAMP(3),
    "claimedUntil" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HarmonyLiveViewDevice_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "HarmonyLiveViewDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "HarmonyLiveViewDevice_tokenHash_key" ON "HarmonyLiveViewDevice"("tokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "HarmonyLiveViewDevice_userId_installationId_key" ON "HarmonyLiveViewDevice"("userId", "installationId");
CREATE INDEX IF NOT EXISTS "HarmonyLiveViewDevice_enabled_nextAt_idx" ON "HarmonyLiveViewDevice"("enabled", "nextAt");
