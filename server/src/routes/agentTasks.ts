import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { securityRateLimit } from "../middleware/securityRateLimit";
import { validate } from "../middleware/validate";
import { requestSchoolId } from "../schools/modules";
import { isPlatformAdmin } from "../schools/store";
import {
  continueAgentTask,
  createAgentTask,
  deleteAgentTask,
  getAgentTask,
  getAgentTaskOptions,
  listAgentTasks,
  stopAgentTask,
  subscribeAgentTask,
  type AgentTaskActor,
} from "../services/agentTask/service";
import { Errors, ok } from "../utils/response";

/** 拾间AI 任务。挂在 /api/search/assistant/tasks 下，登录和拾间AI 的开关由上一层把关。 */
export const agentTaskRouter = Router();

const taskIdSchema = z.string().uuid();
const HEARTBEAT_MS = 15_000;

function actorOf(req: Request): AgentTaskActor {
  return { userId: req.user!.userId, schoolId: requestSchoolId(req), isAdmin: isPlatformAdmin(req.user) };
}

function taskId(req: Request) {
  const parsed = taskIdSchema.safeParse(req.params.id);
  if (!parsed.success) throw Errors.notFound("任务不存在");
  return parsed.data;
}

agentTaskRouter.get("/options", async (req, res, next) => {
  try {
    ok(res, await getAgentTaskOptions(actorOf(req)));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.get("/", async (req, res, next) => {
  try {
    ok(res, { tasks: await listAgentTasks(req.user!.userId) });
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post(
  "/",
  securityRateLimit("agent-task-create", 10, 60_000),
  validate(z.object({
    goal: z.string().trim().min(4, "把要做的事写具体一点").max(2_000),
    budgetUnits: z.number().int().min(2).max(10_000),
  }).strict()),
  async (req, res, next) => {
    try {
      ok(res, { task: await createAgentTask(actorOf(req), req.body) });
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.get("/:id", async (req, res, next) => {
  try {
    ok(res, await getAgentTask(req.user!.userId, taskId(req)));
  } catch (error) {
    next(error);
  }
});

function write(res: Response, event: string, payload: unknown) {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  (res as Response & { flush?: () => void }).flush?.();
}

/** 先发当前的全貌，再跟着推；任务停下（做完、暂停、失败）就结束这条流。 */
agentTaskRouter.get("/:id/stream", securityRateLimit("agent-task-stream", 120, 60_000), async (req, res, next) => {
  try {
    const id = taskId(req);
    const userId = req.user!.userId;
    // 先订阅再读，中间发生的变化不会漏
    const buffered: Array<{ event: string; payload: unknown }> = [];
    let ready = false;
    let ended = false;
    const send = (event: string, payload: unknown) => {
      if (ready) write(res, event, payload);
      else buffered.push({ event, payload });
    };
    const heartbeat = setInterval(() => write(res, "heartbeat", { at: Date.now() }), HEARTBEAT_MS);
    heartbeat.unref?.();
    let unsubscribe = () => {};
    const finish = () => {
      clearInterval(heartbeat);
      unsubscribe();
      if (!res.writableEnded && res.headersSent) res.end();
    };
    unsubscribe = subscribeAgentTask(id, (event) => {
      if (event.type === "task") send("task", event.task);
      else if (event.type === "step") send("step", event.step);
      else {
        ended = true;
        if (ready) finish();
      }
    });
    let snapshot: Awaited<ReturnType<typeof getAgentTask>>;
    try {
      snapshot = await getAgentTask(userId, id);
    } catch (error) {
      clearInterval(heartbeat);
      unsubscribe();
      throw error;
    }
    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders();
    res.on("close", finish);
    write(res, "snapshot", snapshot);
    ready = true;
    for (const item of buffered) write(res, item.event, item.payload);
    const active = snapshot.task.status === "running" || snapshot.task.status === "queued";
    if (ended || !active) finish();
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post("/:id/stop", async (req, res, next) => {
  try {
    ok(res, await stopAgentTask(req.user!.userId, taskId(req)));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post(
  "/:id/continue",
  securityRateLimit("agent-task-create", 10, 60_000),
  validate(z.object({
    addUnits: z.number().int().min(0).max(10_000).default(0),
    message: z.string().trim().max(1_000).default(""),
  }).strict()),
  async (req, res, next) => {
    try {
      ok(res, await continueAgentTask(actorOf(req), taskId(req), req.body));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.delete("/:id", async (req, res, next) => {
  try {
    ok(res, await deleteAgentTask(req.user!.userId, taskId(req)));
  } catch (error) {
    next(error);
  }
});
