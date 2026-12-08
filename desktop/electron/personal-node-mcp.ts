import { spawn, type ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";

import { NodeActionError } from "./personal-node-client";
import { killTree } from "./personal-node-system";

// 拾间节点的 MCP 客户端：用户在 mcp.json 里写自己要用的 MCP 服务器（和 Claude Desktop、Cursor 的写法一样），
// 节点按需启动（stdio），把它们的工具交给任务用。服务器是用户自己装、自己配的，跑在这台电脑上；
// 调不调用由主站按“用你电脑上的 MCP 工具”这一档权限决定，默认每次先问。
//
//   {
//     "mcpServers": {
//       "filesystem": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "D:/资料"] }
//     }
//   }

export const MCP_CONFIG_EXAMPLE = `{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "C:/Users/你/Documents"]
    }
  }
}
`;

const PROTOCOL_VERSION = "2025-06-18";
const START_TIMEOUT_MS = 45_000;
const LIST_TIMEOUT_MS = 30_000;
const CALL_TIMEOUT_MS = 120_000;
const MAX_SERVERS = 10;
const RESULT_CHARS = 60_000;

export type McpServerConfig = { name: string; command: string; args: string[]; env: Record<string, string>; cwd?: string };

/** 读 mcp.json；写错了返回原因，不抛。 */
export const parseMcpConfig = (text: string): { servers: McpServerConfig[]; error?: string } => {
  if (!text.trim()) return { servers: [] };
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/u, ""));
  } catch (error) {
    return { servers: [], error: `mcp.json 不是合法的 JSON：${(error as Error).message.slice(0, 120)}` };
  }
  const table = (raw as { mcpServers?: unknown })?.mcpServers;
  if (!table || typeof table !== "object" || Array.isArray(table)) return { servers: [], error: "mcp.json 里要有 mcpServers 这一项" };
  const servers: McpServerConfig[] = [];
  for (const [name, value] of Object.entries(table as Record<string, unknown>)) {
    if (servers.length >= MAX_SERVERS) break;
    const entry = (value ?? {}) as Record<string, unknown>;
    if (entry.disabled === true) continue;
    if (!/^[\w.-]{1,64}$/u.test(name)) return { servers: [], error: `服务器名 ${name.slice(0, 40)} 只能用字母、数字、- _ .` };
    if (typeof entry.command !== "string" || !entry.command.trim()) {
      if (typeof entry.url === "string") return { servers: [], error: `${name}：现在只支持本机命令启动的 MCP 服务器（command），还不支持网址（url）` };
      return { servers: [], error: `${name} 缺少 command` };
    }
    const args = Array.isArray(entry.args) ? entry.args.filter((item): item is string => typeof item === "string") : [];
    const env: Record<string, string> = {};
    if (entry.env && typeof entry.env === "object") {
      for (const [key, item] of Object.entries(entry.env as Record<string, unknown>)) if (typeof item === "string") env[key] = item;
    }
    servers.push({ name, command: entry.command.trim(), args, env, ...(typeof entry.cwd === "string" && entry.cwd.trim() ? { cwd: entry.cwd.trim() } : {}) });
  }
  return { servers };
};

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout };

export type McpTool = { name: string; description: string; inputSchema: unknown };

/** 一个跑着的 MCP 服务器连接（JSON-RPC，一行一条消息）。 */
const connect = (config: McpServerConfig, version: string) => {
  const child: ChildProcess = spawn(config.command, config.args, {
    cwd: config.cwd,
    env: { ...process.env, ...config.env },
    windowsHide: true,
    // Windows 上 npx、uvx 这些是 .cmd，要经过 shell 才找得到
    shell: process.platform === "win32",
    stdio: ["pipe", "pipe", "pipe"]
  });
  let nextId = 1;
  let closed = false;
  let stderr = "";
  let buffer = "";
  const pending = new Map<number, Pending>();

  const failAll = (message: string): void => {
    closed = true;
    for (const [id, item] of pending) {
      clearTimeout(item.timer);
      item.reject(new NodeActionError("MCP_FAILED", message));
      pending.delete(id);
    }
  };

  const send = (message: unknown): void => {
    if (closed || !child.stdin?.writable) return;
    child.stdin.write(`${JSON.stringify(message)}\n`);
  };

  const request = (method: string, params: unknown, timeoutMs: number): Promise<unknown> => {
    if (closed) return Promise.reject(new NodeActionError("MCP_FAILED", `${config.name} 已经退出了${stderr ? `：${stderr.slice(-200)}` : ""}`));
    const id = nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new NodeActionError("MCP_TIMEOUT", `${config.name} 没有在 ${Math.round(timeoutMs / 1000)} 秒内回应 ${method}`));
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      send({ jsonrpc: "2.0", id, method, params });
    });
  };

  const onMessage = (message: Record<string, unknown>): void => {
    if (typeof message.id === "number" && ("result" in message || "error" in message)) {
      const item = pending.get(message.id);
      if (!item) return;
      pending.delete(message.id);
      clearTimeout(item.timer);
      if (message.error) {
        const error = message.error as { message?: string };
        item.reject(new NodeActionError("MCP_FAILED", `${config.name}：${String(error.message ?? "出错了").slice(0, 300)}`));
      } else {
        item.resolve(message.result);
      }
      return;
    }
    // 服务器反过来问的：ping 回空，其他的说不支持
    if (message.id !== undefined && typeof message.method === "string") {
      if (message.method === "ping") send({ jsonrpc: "2.0", id: message.id, result: {} });
      else send({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "拾间节点不支持这个请求" } });
    }
  };

  child.stdout?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    buffer += chunk;
    let newline = buffer.indexOf("\n");
    while (newline >= 0) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (line) {
        try { onMessage(JSON.parse(line)); } catch { /* 服务器往 stdout 打的日志，不是消息 */ }
      }
      newline = buffer.indexOf("\n");
    }
    if (buffer.length > 8 * 1024 * 1024) buffer = "";
  });
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => { stderr = (stderr + chunk).slice(-4000); });
  child.on("error", (error) => failAll(`${config.name} 启动不了：${error.message.slice(0, 160)}`));
  child.on("close", (code) => failAll(`${config.name} 退出了（${code ?? "被结束"}）${stderr ? `：${stderr.trim().slice(-300)}` : ""}`));

  const ready = (async () => {
    await request("initialize", { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "shijian-node", version } }, START_TIMEOUT_MS);
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
  })();
  ready.catch(() => undefined);

  let tools: McpTool[] | null = null;
  const listTools = async (): Promise<McpTool[]> => {
    await ready;
    if (tools) return tools;
    const all: McpTool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 5; page += 1) {
      const result = await request("tools/list", cursor ? { cursor } : {}, LIST_TIMEOUT_MS) as { tools?: unknown[]; nextCursor?: string };
      for (const item of result?.tools ?? []) {
        const tool = item as { name?: unknown; description?: unknown; inputSchema?: unknown };
        if (typeof tool.name === "string") all.push({ name: tool.name, description: String(tool.description ?? ""), inputSchema: tool.inputSchema ?? {} });
      }
      cursor = typeof result?.nextCursor === "string" ? result.nextCursor : undefined;
      if (!cursor) break;
    }
    tools = all;
    return all;
  };

  const callTool = async (name: string, args: Record<string, unknown>) => {
    await ready;
    const result = await request("tools/call", { name, arguments: args }, CALL_TIMEOUT_MS) as { content?: unknown[]; isError?: boolean; structuredContent?: unknown };
    return mcpResultText(result);
  };

  const close = (): void => {
    if (!closed) failAll(`${config.name} 已关闭`);
    killTree(child.pid);
  };

  return { listTools, callTool, close, isClosed: () => closed };
};

/** MCP 工具结果 → 给模型看的文字。 */
export const mcpResultText = (result: { content?: unknown[]; isError?: boolean; structuredContent?: unknown } | null | undefined) => {
  const parts: string[] = [];
  for (const item of result?.content ?? []) {
    const entry = item as { type?: string; text?: string; resource?: { uri?: string; text?: string }; mimeType?: string };
    if (entry.type === "text" && typeof entry.text === "string") parts.push(entry.text);
    else if (entry.type === "resource") parts.push(entry.resource?.text ?? `[资源 ${entry.resource?.uri ?? ""}]`);
    else if (entry.type === "image") parts.push(`[图片 ${entry.mimeType ?? ""}，没有转成文字]`);
    else if (entry.type === "resource_link") parts.push(`[链接 ${(entry as { uri?: string }).uri ?? ""}]`);
  }
  if (!parts.length && result?.structuredContent !== undefined) parts.push(JSON.stringify(result.structuredContent));
  const text = parts.join("\n");
  return { isError: result?.isError === true, content: text.slice(0, RESULT_CHARS), truncated: text.length > RESULT_CHARS };
};

/** 节点里的 MCP：读配置、按需启动、全部停掉。 */
export const createMcpManager = (options: { configPath: string; version: string }) => {
  let servers: McpServerConfig[] = [];
  let configError = "";
  const running = new Map<string, ReturnType<typeof connect>>();

  const stopAll = (): void => {
    for (const connection of running.values()) connection.close();
    running.clear();
  };

  /** 重新读 mcp.json；跑着的全部停掉，下次用到再起。 */
  const reload = async (): Promise<{ count: number; error: string }> => {
    stopAll();
    let text = "";
    try {
      text = await readFile(options.configPath, "utf8");
    } catch {
      text = "";
    }
    const parsed = parseMcpConfig(text);
    servers = parsed.servers;
    configError = parsed.error ?? "";
    return { count: servers.length, error: configError };
  };

  const ensure = (config: McpServerConfig) => {
    const existing = running.get(config.name);
    if (existing && !existing.isClosed()) return existing;
    const connection = connect(config, options.version);
    running.set(config.name, connection);
    return connection;
  };

  const list = async () => {
    if (!servers.length) {
      throw new NodeActionError("NODE_UNSUPPORTED", configError || "这台电脑还没有配置 MCP 服务器");
    }
    const out = await Promise.all(servers.map(async (config) => {
      try {
        return { name: config.name, ok: true, tools: await ensure(config).listTools() };
      } catch (error) {
        return { name: config.name, ok: false, error: (error as Error).message.slice(0, 300), tools: [] };
      }
    }));
    return { servers: out };
  };

  const call = async (input: { server?: unknown; tool?: unknown; args?: unknown }) => {
    const config = servers.find((item) => item.name === input.server);
    if (!config) throw new NodeActionError("NOT_FOUND", `没有叫 ${String(input.server ?? "").slice(0, 40)} 的 MCP 服务器`);
    if (typeof input.tool !== "string" || !input.tool) throw new NodeActionError("NODE_ACTION_FAILED", "没给工具名");
    const args = input.args && typeof input.args === "object" && !Array.isArray(input.args) ? input.args as Record<string, unknown> : {};
    return ensure(config).callTool(input.tool, args);
  };

  return {
    reload,
    list,
    call,
    stopAll,
    status: () => ({ count: servers.length, error: configError, running: [...running.keys()] }),
    configured: () => servers.length > 0
  };
};
