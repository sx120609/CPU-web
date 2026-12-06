-- 用自己的中转站密钥跑任务时，记下这次任务大约花了多少美元：
-- relayCostUsd 是任务前后密钥额度的差（中转站实扣的），relayListCostUsd 是按中转站标价估的（分组倍率按 1）。
-- 只加列，不动已有数据。
ALTER TABLE "AgentTask" ADD COLUMN IF NOT EXISTS "relayCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "AgentTask" ADD COLUMN IF NOT EXISTS "relayListCostUsd" DOUBLE PRECISION NOT NULL DEFAULT 0;
