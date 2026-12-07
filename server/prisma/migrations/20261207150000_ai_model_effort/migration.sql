-- 模型推理强度档位：实测结果和管理员覆盖。只新建表。
CREATE TABLE IF NOT EXISTS "AiModelEffort" (
    "model" TEXT NOT NULL,
    "probed" TEXT,
    "probeStatus" TEXT NOT NULL DEFAULT '',
    "probedAt" TIMESTAMP(3),
    "override" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AiModelEffort_pkey" PRIMARY KEY ("model")
);
