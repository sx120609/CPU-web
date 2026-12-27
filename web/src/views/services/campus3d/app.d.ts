export type CampusDetails = { p: number; a: number; r: number; l: boolean; b: boolean };
export interface Campus3DOptions {
  emblemUrl: string;
  calliUrl: string;
  data: unknown;
  outer: unknown;
  presence?: {
    join(): Promise<{ sid: string; key: string; pid: string; name: string; capabilities?: { details?: number } }>;
    sync(body: { sid: string; key: string; s: number[]; h?: boolean; e?: CampusDetails }): Promise<{ t: number; n: number; p: Array<[string, string, number, number, number, number, number, number, number]>; extras?: Record<string, CampusDetails> }>;
    leave(body: { sid: string; key: string }): unknown;
  } | null;
}
export function mountCampus3D(root: ShadowRoot, opts: Campus3DOptions): () => void;
