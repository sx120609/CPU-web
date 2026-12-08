-- 管理员给某个模型指定的默认推理强度（用户没选档位时用）；"auto" 表示什么都不发、用模型自己的默认；null 表示按代码里的推荐表
ALTER TABLE "AiModelEffort" ADD COLUMN IF NOT EXISTS "defaultEffort" TEXT;
