-- 区分“用户自己选的模型”和“系统给的默认”，默认模型改了只换后者
ALTER TABLE "UserAiKey" ADD COLUMN IF NOT EXISTS "modelPicked" BOOLEAN;
