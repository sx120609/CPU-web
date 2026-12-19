-- Logins from the WeChat mini program were stored as "web" until now and cannot be told apart.
-- Only logins and visits after this release set the new flags.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "usedWechatMiniProgramClient" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AdminDailyLogin" ADD COLUMN IF NOT EXISTS "wechatMiniProgram" BOOLEAN NOT NULL DEFAULT false;
