import type { Request, Router } from "express";
import { securityRateLimit } from "../middleware/securityRateLimit";
import { isPlatformAdmin } from "../schools/store";
import { agentTaskAllowedFor, getAgentTaskConfig } from "../services/agentTask/config";
import { attachPersonalNode, handlePersonalNodeResult } from "../services/personalNode/hub";
import { deploymentDraining } from "../utils/deploymentDrain";
import {
  PERSONAL_NODE_PROTOCOL_VERSION,
  personalNodeHelloSchema,
  personalNodeResultSchema,
} from "../services/personalNode/protocol";
import { Errors, ok } from "../utils/response";

/** 一条连接最多留这么久，到点让节点重连，顺带重新验一次令牌。 */
const MAX_STREAM_MS = 6 * 60 * 60_000;

interface NodeToken {
  userId: number;
  scope: string;
  user: { role?: string | null; schoolId?: string | null };
}

/**
 * 拾间节点（桌面端里的）连主站用的两个接口，挂在 /api/oauth/node 下，凭桌面端登录时拿到的 OAuth 令牌认人。
 * 节点只收本人任务的指令。
 */
export function registerPersonalNodeRoutes(router: Router, loadAccessToken: (req: Request) => Promise<NodeToken>) {
  const authorize = async (req: Request) => {
    const token = await loadAccessToken(req);
    if (!token.scope.split(/\s+/u).includes("ai")) throw Errors.forbidden("token 没有 ai scope");
    return token;
  };

  router.post("/node/stream", securityRateLimit("personal-node", 30, 60_000), async (req, res, next) => {
    try {
      const token = await authorize(req);
      // 这个实例正在被新版本替换：不再接新的长连接，节点稍后重连会连到新实例
      if (deploymentDraining()) throw Errors.unavailable("主站正在更新，节点稍后会自动连回来");
      const config = await getAgentTaskConfig();
      if (!agentTaskAllowedFor(config, isPlatformAdmin(token.user))) throw Errors.forbidden("拾间AI 任务暂未开放");
      const hello = personalNodeHelloSchema.safeParse(req.body);
      if (!hello.success) throw Errors.badRequest("节点信息不完整，请更新桌面端");
      if (hello.data.protocol !== PERSONAL_NODE_PROTOCOL_VERSION) throw Errors.badRequest("桌面端版本和主站对不上，请更新桌面端");
      attachPersonalNode(token.userId, hello.data, res);
      const timer = setTimeout(() => { if (!res.writableEnded) res.end(); }, MAX_STREAM_MS);
      timer.unref?.();
      res.on("close", () => clearTimeout(timer));
    } catch (error) {
      next(error);
    }
  });

  router.post("/node/result", securityRateLimit("personal-node-result", 600, 60_000), async (req, res, next) => {
    try {
      const token = await authorize(req);
      const result = personalNodeResultSchema.safeParse(req.body);
      if (!result.success) throw Errors.badRequest("结果格式不对");
      ok(res, { accepted: handlePersonalNodeResult(token.userId, result.data) });
    } catch (error) {
      next(error);
    }
  });
}
