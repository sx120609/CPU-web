import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { securityRateLimit } from "../middleware/securityRateLimit";
import { validate } from "../middleware/validate";
import { requestSchoolId } from "../schools/modules";
import { isPlatformAdmin } from "../schools/store";
import { deleteUserRelayKey, saveUserRelayKey, setUserRelayEffort, setUserRelayModel } from "../services/agentTask/keys";
import {
  deleteAgentTaskSchedule,
  listAgentTaskSchedules,
  updateAgentTaskSchedule,
} from "../services/agentTask/schedules";
import {
  continueAgentTask,
  createAgentTask,
  getXiaojianThread,
  createAgentTaskScheduleFor,
  setAgentTaskProactive,
  deleteAgentTask,
  getAgentTask,
  getAgentTaskBalance,
  getAgentTaskModels,
  detectAgentTaskModelEffort,
  getAgentTaskOptions,
  listAgentTasks,
  requireAgentTaskEnabled,
  sendAgentTaskMessage,
  sendAgentTaskToComputer,
  setAgentTaskTokenLimit,
  stopAgentTask,
  subscribeAgentTask,
  type AgentTaskActor,
} from "../services/agentTask/service";
import { listAgentActions, listAgentApprovals } from "../services/agentTask/approvals";
import { listAgentFollowUps, updateAgentFollowUp } from "../services/agentTask/followUps";
import { AGENT_PERMISSION_CATEGORIES, describeAgentPermissions, getAgentPermissionLevels, setAgentPermissionLevels } from "../services/agentTask/permissions";
import { approveAgentApproval, completeAgentApproval, denyAgentApproval } from "../services/agentTask/service";
import { describeProactiveKinds, getProactivePrefs, PROACTIVE_KINDS, setProactivePrefs } from "../services/agentTask/proactive";
import { clearAgentProfile, clearMeals, deleteRouteCorrection, describeProfileForView, getAgentProfile, PROFILE_FIELDS, setProfileField, type ProfileKey } from "../services/agentTask/profile";
import { campusPlacesFor } from "../services/agentTask/campusRoute";
import { getPersonalNodeState } from "../services/personalNode/hub";
import { deleteAgentSkill, describeSkillLibrary, installAgentSkill, listAgentSkills, setAgentSkillEnabled } from "../services/agentTask/skills";
import { Errors, ok } from "../utils/response";
import { onDeploymentDrain } from "../utils/deploymentDrain";

/** 拾间AI 任务。挂在 /api/search/assistant/tasks 下，登录和拾间AI 的开关由上一层把关。 */
export const agentTaskRouter = Router();

const taskIdSchema = z.string().uuid();
const HEARTBEAT_MS = 15_000;

const tokenLimitSchema = z.number().int().min(0).max(500_000_000);
const modelSchema = z.string().trim().max(120);
const keySourceSchema = z.enum(["own", "platform"]);
const scheduleRuleShape = {
  kind: z.enum(["daily", "weekly"]),
  timeOfDay: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u, "时间写成 08:00 这样"),
  weekdays: z.array(z.number().int().min(1).max(7)).max(7),
};

function actorOf(req: Request): AgentTaskActor {
  return { userId: req.user!.userId, schoolId: requestSchoolId(req), isAdmin: isPlatformAdmin(req.user) };
}

function idParam(req: Request, message = "任务不存在") {
  const parsed = taskIdSchema.safeParse(req.params.id);
  if (!parsed.success) throw Errors.notFound(message);
  return parsed.data;
}

agentTaskRouter.get("/options", async (req, res, next) => {
  try {
    ok(res, await getAgentTaskOptions(actorOf(req)));
  } catch (error) {
    next(error);
  }
});

// ---------- 密钥和模型 ----------

agentTaskRouter.put(
  "/key",
  securityRateLimit("agent-task-key", 10, 60_000),
  validate(z.object({ key: z.string().trim().min(16, "密钥没贴全，整串复制过来再试").max(300, "这不像一个密钥，整串复制过来再试"), model: modelSchema.default("") }).strict()),
  async (req, res, next) => {
    try {
      await requireAgentTaskEnabled(actorOf(req));
      ok(res, await saveUserRelayKey(req.user!.userId, req.body.key, req.body.model));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.put("/key/model", validate(z.object({ model: modelSchema.min(1) }).strict()), async (req, res, next) => {
  try {
    await requireAgentTaskEnabled(actorOf(req));
    ok(res, await setUserRelayModel(req.user!.userId, req.body.model));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.put(
  "/key/effort",
  validate(z.object({ model: modelSchema.min(1), effort: z.enum(["", "none", "minimal", "low", "medium", "high", "xhigh", "max"]) }).strict()),
  async (req, res, next) => {
    try {
      await requireAgentTaskEnabled(actorOf(req));
      ok(res, await setUserRelayEffort(req.user!.userId, req.body.model, req.body.effort));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.delete("/key", async (req, res, next) => {
  try {
    ok(res, await deleteUserRelayKey(req.user!.userId));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.get("/models", securityRateLimit("agent-task-models", 30, 60_000), async (req, res, next) => {
  try {
    ok(res, await getAgentTaskModels(actorOf(req), req.query.fresh === "1"));
  } catch (error) {
    next(error);
  }
});

// 测一个模型认哪几档推理强度（用户自己的密钥，几次极小的请求）；测过且没过期的直接给结果
agentTaskRouter.post(
  "/models/effort",
  securityRateLimit("agent-task-effort-probe", 12, 60_000),
  validate(z.object({ model: modelSchema.min(1), force: z.boolean().optional() }).strict()),
  async (req, res, next) => {
    try {
      ok(res, await detectAgentTaskModelEffort(actorOf(req), req.body.model, req.body.force === true));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.get("/balance", securityRateLimit("agent-task-models", 30, 60_000), async (req, res, next) => {
  try {
    ok(res, await getAgentTaskBalance(actorOf(req)));
  } catch (error) {
    next(error);
  }
});

// ---------- 定时任务 ----------

agentTaskRouter.get("/schedules", async (req, res, next) => {
  try {
    ok(res, { schedules: await listAgentTaskSchedules(req.user!.userId) });
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post(
  "/schedules",
  securityRateLimit("agent-task-create", 10, 60_000),
  validate(z.object({
    goal: z.string().trim().min(4, "把要做的事写具体一点").max(2_000),
    ...scheduleRuleShape,
    tokenLimit: tokenLimitSchema,
    model: modelSchema.optional(),
    keySource: keySourceSchema.optional(),
  }).strict()),
  async (req, res, next) => {
    try {
      ok(res, { schedule: await createAgentTaskScheduleFor(actorOf(req), req.body) });
    } catch (error) {
      next(error);
    }
  },
);

// “主动找我”：打开、关掉、改主动程度。要写在 /schedules/:id 前面。
// 老页面还会带 timeOfDay / model / keySource：收下但不用了（什么时候找你由模型自己定）
agentTaskRouter.put(
  "/schedules/proactive",
  securityRateLimit("agent-task-create", 10, 60_000),
  validate(z.object({
    enabled: z.boolean(),
    level: z.enum(["low", "normal", "high"]).optional(),
    useModel: z.boolean().optional(),
    timeOfDay: scheduleRuleShape.timeOfDay.optional(),
    model: modelSchema.optional(),
    keySource: keySourceSchema.optional(),
  }).strict()),
  async (req, res, next) => {
    try {
      const watch = await setAgentTaskProactive(actorOf(req), { enabled: req.body.enabled, level: req.body.level, useModel: req.body.useModel });
      ok(res, { schedule: null, watch });
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.put(
  "/schedules/:id",
  validate(z.object({
    goal: z.string().trim().min(4, "把要做的事写具体一点").max(2_000, "写得太长了，精简到 2000 字以内").optional(),
    kind: scheduleRuleShape.kind.optional(),
    timeOfDay: scheduleRuleShape.timeOfDay.optional(),
    weekdays: scheduleRuleShape.weekdays.optional(),
    tokenLimit: tokenLimitSchema.optional(),
    enabled: z.boolean().optional(),
  }).strict()),
  async (req, res, next) => {
    try {
      if (req.body.enabled) await requireAgentTaskEnabled(actorOf(req));
      ok(res, { schedule: await updateAgentTaskSchedule(req.user!.userId, idParam(req, "定时任务不存在"), req.body) });
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.delete("/schedules/:id", async (req, res, next) => {
  try {
    ok(res, await deleteAgentTaskSchedule(req.user!.userId, idParam(req, "定时任务不存在")));
  } catch (error) {
    next(error);
  }
});

// ---------- 任务 ----------

// ---------- 拾小间能做的事（权限）、等你确认的事、操作记录、跟进 ----------

agentTaskRouter.get("/permissions", async (req, res, next) => {
  try {
    ok(res, { categories: describeAgentPermissions(await getAgentPermissionLevels(req.user!.userId)) });
  } catch (error) {
    next(error);
  }
});

const permissionKeys = AGENT_PERMISSION_CATEGORIES.map((item) => item.key) as [string, ...string[]];

agentTaskRouter.put(
  "/permissions",
  validate(z.object({ levels: z.record(z.enum(permissionKeys), z.enum(["allow", "ask", "deny"])) }).strict()),
  async (req, res, next) => {
    try {
      ok(res, { categories: describeAgentPermissions(await setAgentPermissionLevels(req.user!.userId, req.body.levels)) });
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.get("/approvals", async (req, res, next) => {
  try {
    const taskId = typeof req.query.task === "string" && taskIdSchema.safeParse(req.query.task).success ? req.query.task : undefined;
    ok(res, { approvals: await listAgentApprovals(req.user!.userId, taskId ? { taskId } : {}) });
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post("/approvals/:id/approve", securityRateLimit("agent-task-approval", 30, 60_000), async (req, res, next) => {
  try {
    ok(res, await approveAgentApproval(actorOf(req), idParam(req, "没有这件事")));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post("/approvals/:id/deny", async (req, res, next) => {
  try {
    ok(res, await denyAgentApproval(actorOf(req), idParam(req, "没有这件事")));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post(
  "/approvals/:id/done",
  validate(z.object({ ok: z.boolean(), summary: z.string().trim().max(300).default("") }).strict()),
  async (req, res, next) => {
    try {
      ok(res, await completeAgentApproval(actorOf(req), idParam(req, "没有这件事"), req.body));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.get("/actions", async (req, res, next) => {
  try {
    ok(res, { actions: await listAgentActions(req.user!.userId, 100) });
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.get("/follow-ups", async (req, res, next) => {
  try {
    ok(res, { followUps: await listAgentFollowUps(req.user!.userId) });
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.put(
  "/follow-ups/:id",
  validate(z.object({ status: z.enum(["active", "stopped"]) }).strict()),
  async (req, res, next) => {
    try {
      ok(res, { followUp: await updateAgentFollowUp(req.user!.userId, idParam(req, "没有这条跟进"), { status: req.body.status }) });
    } catch (error) {
      next(error);
    }
  },
);

// ---------- 主动找我：按类别开关、每天上限 ----------

agentTaskRouter.get("/proactive", async (req, res, next) => {
  try {
    const { prefs, level } = await getProactivePrefs(req.user!.userId);
    ok(res, describeProactiveKinds(prefs, level));
  } catch (error) {
    next(error);
  }
});

const proactiveKeys = PROACTIVE_KINDS.map((item) => item.key) as [string, ...string[]];

agentTaskRouter.put(
  "/proactive",
  validate(z.object({ kinds: z.record(z.enum(proactiveKeys), z.boolean()).optional(), cap: z.number().int().min(0).max(8).nullable().optional() }).strict()),
  async (req, res, next) => {
    try {
      ok(res, await setProactivePrefs(req.user!.userId, req.body));
    } catch (error) {
      next(error);
    }
  },
);

// ---------- 它记住的关于我 ----------

async function profileView(req: Request) {
  const campus = campusPlacesFor(requestSchoolId(req));
  return { ...describeProfileForView(await getAgentProfile(req.user!.userId), campus), campus: campus ? campus.campus : null };
}

agentTaskRouter.get("/profile", async (req, res, next) => {
  try {
    ok(res, await profileView(req));
  } catch (error) {
    next(error);
  }
});

const profileKeys = PROFILE_FIELDS.map((item) => item.key) as [string, ...string[]];

agentTaskRouter.put(
  "/profile/:key",
  validate(z.object({ value: z.string().max(120) }).strict()),
  async (req, res, next) => {
    try {
      const key = z.enum(profileKeys).safeParse(req.params.key);
      if (!key.success) throw Errors.notFound("没有这一项");
      await setProfileField(req.user!.userId, requestSchoolId(req), key.data as ProfileKey, req.body.value, "user", true);
      ok(res, await profileView(req));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.delete("/profile/route", async (req, res, next) => {
  try {
    const key = typeof req.query.key === "string" ? req.query.key.slice(0, 120) : "";
    await deleteRouteCorrection(req.user!.userId, key);
    ok(res, await profileView(req));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.delete("/profile/meals", async (req, res, next) => {
  try {
    await clearMeals(req.user!.userId);
    ok(res, await profileView(req));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.delete("/profile", async (req, res, next) => {
  try {
    await clearAgentProfile(req.user!.userId);
    ok(res, await profileView(req));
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
  securityRateLimit("agent-task-create", 20, 60_000),
  validate(z.object({
    // 在拾小间里聊天，“好的”“几点了”也算一句；任务的长度下限在服务里按来源查
    goal: z.string().trim().min(1, "说点什么吧").max(2_000),
    tokenLimit: tokenLimitSchema,
    model: modelSchema.optional(),
    keySource: keySourceSchema.optional(),
    channel: z.enum(["", "xiaojian"]).optional(),
  }).strict()),
  async (req, res, next) => {
    try {
      ok(res, { task: await createAgentTask(actorOf(req), req.body) });
    } catch (error) {
      next(error);
    }
  },
);

// 拾小间：它主动发的消息和跟它的对话。要写在 /:id 前面。
// ------------------------------------------------------------ 技能
const skillFileSchema = z.object({ path: z.string().max(200), content: z.string().max(200_000) }).strict();

agentTaskRouter.get("/skills", async (req, res, next) => {
  try {
    await requireAgentTaskEnabled(actorOf(req));
    ok(res, { skills: await listAgentSkills(actorOf(req).userId), library: describeSkillLibrary() });
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post(
  "/skills",
  securityRateLimit("agent-task-skills", 30, 60_000),
  validate(z.object({
    source: z.enum(["upload", "github", "library"]),
    markdown: z.string().max(60_000).optional(),
    files: z.array(skillFileSchema).max(40).optional(),
    sourceUrl: z.string().max(400).optional(),
    libraryId: z.string().max(80).optional(),
  }).strict()),
  async (req, res, next) => {
    try {
      await requireAgentTaskEnabled(actorOf(req));
      ok(res, { skill: await installAgentSkill(actorOf(req).userId, req.body) });
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.put("/skills/:id", validate(z.object({ enabled: z.boolean() }).strict()), async (req, res, next) => {
  try {
    await requireAgentTaskEnabled(actorOf(req));
    ok(res, { skill: await setAgentSkillEnabled(actorOf(req).userId, String(req.params.id), req.body.enabled) });
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.delete("/skills/:id", async (req, res, next) => {
  try {
    await requireAgentTaskEnabled(actorOf(req));
    ok(res, await deleteAgentSkill(actorOf(req).userId, String(req.params.id)));
  } catch (error) {
    next(error);
  }
});

/** 节点连没连上：只读内存里的连接表，新手引导页轮询它来显示“节点已连接”。 */
agentTaskRouter.get("/node", securityRateLimit("agent-task-node", 60, 60_000), async (req, res, next) => {
  try {
    await requireAgentTaskEnabled(actorOf(req));
    const state = getPersonalNodeState(actorOf(req).userId);
    ok(res, { online: state.online, deviceName: state.deviceName || "", appVersion: state.appVersion || "", lastSeenAt: state.lastSeenAt || "" });
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post(
  "/send-to-computer",
  securityRateLimit("agent-task-to-computer", 3, 10 * 60_000),
  validate(z.object({ goal: z.string().trim().max(500).optional() }).strict()),
  async (req, res, next) => {
    try {
      ok(res, await sendAgentTaskToComputer(actorOf(req), { goal: req.body.goal }));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.get("/xiaojian", async (req, res, next) => {
  try {
    ok(res, await getXiaojianThread(actorOf(req)));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.get("/:id", async (req, res, next) => {
  try {
    ok(res, await getAgentTask(req.user!.userId, idParam(req)));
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
    const id = idParam(req);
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
    let offDrain = () => {};
    const finish = () => {
      clearInterval(heartbeat);
      unsubscribe();
      offDrain();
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
    // 任务没停这条流就不结束。主站换版本时由这头结束，页面会自己重新订阅，连到的是新实例
    offDrain = onDeploymentDrain(finish);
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
    ok(res, await stopAgentTask(req.user!.userId, idParam(req)));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.put("/:id/token-limit", validate(z.object({ tokenLimit: tokenLimitSchema }).strict()), async (req, res, next) => {
  try {
    ok(res, await setAgentTaskTokenLimit(req.user!.userId, idParam(req), req.body.tokenLimit));
  } catch (error) {
    next(error);
  }
});

agentTaskRouter.post(
  "/:id/message",
  securityRateLimit("agent-task-message", 20, 60_000),
  validate(z.object({ message: z.string().trim().min(1, "写一句要它做什么").max(2_000) }).strict()),
  async (req, res, next) => {
    try {
      ok(res, await sendAgentTaskMessage(actorOf(req), idParam(req), req.body));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.post(
  "/:id/continue",
  securityRateLimit("agent-task-create", 10, 60_000),
  validate(z.object({
    message: z.string().trim().max(2_000).default(""),
    tokenLimit: tokenLimitSchema.optional(),
    model: modelSchema.optional(),
  }).strict()),
  async (req, res, next) => {
    try {
      ok(res, await continueAgentTask(actorOf(req), idParam(req), req.body));
    } catch (error) {
      next(error);
    }
  },
);

agentTaskRouter.delete("/:id", async (req, res, next) => {
  try {
    ok(res, await deleteAgentTask(req.user!.userId, idParam(req)));
  } catch (error) {
    next(error);
  }
});
