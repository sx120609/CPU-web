import { request, type RequestOptions } from "./request";

export interface CpuLifeRankingEntry {
  rank: number;
  userId: number;
  name: string;
  avatar?: string | null;
  bestScore: number;
  bestCredits: number;
  bestDay: number;
}

export interface CpuLifeAchievement {
  code: string;
  title: string;
  description: string;
  icon: string;
  target: number;
  progress: number;
  unlocked: boolean;
}

export interface CpuLifeLeaderboard {
  leaderboard: CpuLifeRankingEntry[];
  me: CpuLifeRankingEntry | null;
  totalPlayers: number;
  achievements: CpuLifeAchievement[];
}

export interface CpuLifeCloudSave {
  data: unknown;
  revision: number;
  savedAt: string;
}

export interface CpuLifeSaveReceipt {
  revision: number;
  savedAt: string;
  bestScore: number;
  newlyUnlocked: Array<{ code: string; title: string; icon: string }>;
}

const quiet: RequestOptions = { suppressErrorMessage: true, suppressAuthRedirect: true, suppressAuthMessage: true };

export const cpuLifeApi = {
  leaderboard: () => request.get<CpuLifeLeaderboard>("/tools/cpu-life/leaderboard", undefined, { ...quiet, cacheTtlMs: 0, cacheStaleTtlMs: 0 }),
  load: () => request.get<CpuLifeCloudSave | null>("/tools/cpu-life/save", undefined, { ...quiet, cacheTtlMs: 0, cacheStaleTtlMs: 0 }),
  save: (revision: number, data: unknown) => request.put<CpuLifeSaveReceipt>("/tools/cpu-life/save", { revision, data }, quiet),
};
