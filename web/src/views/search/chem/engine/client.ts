import wasmUrl from "@rdkit/rdkit/RDKit_minimal.wasm?url";
import type { MechanismInput, MechanismResult, Scene } from "./types";

// 引擎（RDKit）有 7 MB，只有真的要画机理或结构式时才下载；算在 Worker 里，不卡页面。
let worker: Worker | null = null;
let ready: Promise<void> | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (value: never) => void; no: (error: Error) => void }>();
const CALL_TIMEOUT_MS = 20_000;

function call<T>(op: string, args: unknown[], transfer: Transferable[] = []): Promise<T> {
  return new Promise((ok, no) => {
    const id = ++seq;
    const timer = window.setTimeout(() => {
      waiting.delete(id);
      // 卡死的输入只能连 Worker 一起丢掉，下次再起一个。
      reset();
      no(new Error("机理太复杂，没有算完"));
    }, CALL_TIMEOUT_MS);
    waiting.set(id, {
      ok: ((value: T) => { window.clearTimeout(timer); ok(value); }) as never,
      no: (error) => { window.clearTimeout(timer); no(error); },
    });
    worker!.postMessage({ id, op, args: op === "init" ? args : JSON.parse(JSON.stringify(args)) }, transfer);
  });
}

function reset() {
  worker?.terminate();
  worker = null;
  ready = null;
}

function failAll(message: string) {
  for (const item of waiting.values()) item.no(new Error(message));
  waiting.clear();
}

async function start() {
  const { default: EngineWorker } = await import("./worker?worker&inline");
  worker = new EngineWorker();
  worker.onmessage = (event) => {
    const item = waiting.get(event.data.id);
    waiting.delete(event.data.id);
    if (event.data.ok) item?.ok(event.data.value as never);
    else item?.no(new Error(event.data.error));
  };
  worker.onerror = (event) => {
    failAll(event.message || "引擎启动失败");
    reset();
  };
  const response = await fetch(wasmUrl);
  if (!response.ok) throw new Error(`引擎下载失败（${response.status}）`);
  const buffer = await response.arrayBuffer();
  await call("init", [buffer], [buffer]);
}

function ensure() {
  ready ??= start().catch((error) => {
    reset();
    throw error;
  });
  return ready;
}

/** 经验规则只提示、不拦（上游的做法）：守恒、电子流和步骤衔接才算没过。 */
export async function runMechanism(input: MechanismInput, opts: { strictRules?: boolean; drawUnverified?: boolean } = { strictRules: false }): Promise<MechanismResult> {
  await ensure();
  return call<MechanismResult>("run", [input, opts]);
}

const drawn = new Map<string, Promise<{ scene: Scene; formula: string }>>();
export function depict(smiles: string) {
  let pending = drawn.get(smiles);
  if (!pending) {
    pending = ensure().then(() => call<{ scene: Scene; formula: string }>("depict", [smiles]));
    pending.catch(() => drawn.delete(smiles));
    drawn.set(smiles, pending);
  }
  return pending;
}
