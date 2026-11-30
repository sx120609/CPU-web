import { Router } from "express";
import { authRequired } from "../middleware/auth";
import { Errors, ok } from "../utils/response";
import { getHarmonyLiveViewConfig } from "../services/harmonyPush";
import { harmonyLiveViewAudience, revokeHarmonyLiveView, syncHarmonyLiveView } from "../services/harmonyLiveView";

// 鸿蒙「上课实况窗」，规则见 docs/harmony-live-view.md。
export const harmonyLiveViewRouter = Router();

// An opaque encrypted capability: it switches off its own device and nothing else, signed in or not.
harmonyLiveViewRouter.post("/revoke", async (req, res, next) => {
  try { await revokeHarmonyLiveView(req.body?.revoke); ok(res, { revoked: true }); }
  catch { next(Errors.badRequest("撤销凭据无效")); }
});

harmonyLiveViewRouter.use(authRequired);

harmonyLiveViewRouter.get("/", async (req, res, next) => {
  try {
    const config = await getHarmonyLiveViewConfig();
    const available = harmonyLiveViewAudience(config, req.user!.role);
    ok(res, { available, remote: available && config.configured });
  } catch (error) { next(error); }
});

harmonyLiveViewRouter.put("/plan", async (req, res, next) => {
  try {
    const config = await getHarmonyLiveViewConfig();
    if (!harmonyLiveViewAudience(config, req.user!.role)) throw Errors.forbidden("实况窗尚未开放");
    if (!config.configured) { ok(res, { remote: false }); return; }
    let result: Awaited<ReturnType<typeof syncHarmonyLiveView>>;
    try { result = await syncHarmonyLiveView(req.user!.userId, req.body); }
    catch (error) {
      // Only its own refusals carry Chinese text; anything else is a fault of ours.
      if (error instanceof Error && /^[\u4e00-\u9fff]/.test(error.message)) throw Errors.badRequest(error.message);
      throw error;
    }
    ok(res, { remote: true, ...result });
  } catch (error) { next(error); }
});
