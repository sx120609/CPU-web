import initRDKit from "@rdkit/rdkit";
import { depict, gradeStep, runMechanism, type RD } from "./index";
import { routeArrows } from "./route";

let rd: RD | null = null;
type Msg = { id: number; op: string; args: unknown[] };
const ops: Record<string, (...a: never[]) => unknown> = {
  run: (input: never, opts?: never) => runMechanism(rd!, input, opts),
  depict: (smi: never) => depict(rd!, smi),
  grade: (input: never, i: never, arrows: never) => gradeStep(rd!, input, i, arrows),
  route: (scene: never, arrows: never) => routeArrows(scene, arrows),
};
self.onmessage = async (e: MessageEvent<Msg>) => {
  const { id, op, args } = e.data;
  try {
    if (op === "init") {
      const t = performance.now();
      rd = (await (initRDKit as unknown as (o: object) => Promise<RD>)({
        // 主线程已经把 wasm 下载好了，这里直接用，不让胶水代码自己去取
        instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
          WebAssembly.instantiate(args[0] as ArrayBuffer, imports).then((r) => done(r.instance, r.module), (e) => self.postMessage({ id, ok: false, error: String(e) }));
          return {};
        },
        locateFile: () => "rdkit.wasm",
      }));
      self.postMessage({ id, ok: true, value: { ms: performance.now() - t, version: rd.version() } });
      return;
    }
    self.postMessage({ id, ok: true, value: ops[op](...(args as never[])) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
