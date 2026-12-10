import { request, type RequestOptions } from "./request";

export type LuckyDrawPhase = "draft" | "upcoming" | "running" | "ended" | "drawn";

export interface LuckyDrawPrize {
  rank: number;
  rankLabel: string;
  name: string;
  quantity: number;
  note: string;
  imageUrl: string | null;
}

export interface LuckyDrawTask {
  key: string;
  title: string;
  detail: string;
  link: string | null;
}

export interface LuckyDrawWin {
  prizeName: string;
  prizeRank: number;
  prizeRankLabel: string;
  code: string;
  status: "pending" | "submitted" | "delivered" | "forfeited";
  claimMethod: "mail" | "pickup" | null;
  recipientName: string | null;
  recipientPhone: string | null;
  recipientAddress: string | null;
  claimNote: string | null;
  deliveryNote: string | null;
  claimDeadline: string;
}

export interface LuckyDrawCampaign {
  slug: string;
  title: string;
  summary: string;
  rules: string;
  phase: LuckyDrawPhase;
  startsAt: string;
  endsAt: string;
  drawAt: string;
  claimDays: number;
  checkpointBonusAt: number;
  maxTicketsPerUser: number;
  participants: number;
  ticketCount: number;
  prizes: LuckyDrawPrize[];
  tasks: LuckyDrawTask[];
  checkpoints: Array<{ id: number; name: string; place: string }>;
  me: {
    eligible: boolean;
    tickets: Array<{ code: string; source: string; label: string; createdAt: string }>;
    doneTasks: string[];
    doneCheckpoints: number[];
    win: LuckyDrawWin | null;
  } | null;
  results: {
    drawnAt: string;
    seed: string;
    ticketCount: number;
    listHash: string;
    winners: Array<{ drawIndex: number; prizeRank: number; prizeRankLabel: string; prizeName: string; code: string; name: string; forfeited: boolean }>;
  } | null;
}

export interface LuckyDrawCheckinResult {
  slug: string;
  checkpoint: string;
  granted: boolean;
  already: boolean;
  bonus: boolean;
}

export interface LuckyDrawClaimInput {
  method: "mail" | "pickup";
  name: string;
  phone: string;
  address?: string | null;
  note?: string | null;
}

export const luckyDrawApi = {
  get: (slug: string | null, options?: RequestOptions) =>
    request.get<LuckyDrawCampaign>(slug ? `/campaigns/${encodeURIComponent(slug)}` : "/campaigns/current", undefined, { suppressErrorMessage: true, ...options }),
  checkin: (token: string, slug: string | null) =>
    request.post<LuckyDrawCheckinResult>("/campaigns/checkin", { token, ...(slug ? { slug } : {}) }, { suppressErrorMessage: true }),
  claim: (slug: string, input: LuckyDrawClaimInput) =>
    request.post<LuckyDrawCampaign>(`/campaigns/${encodeURIComponent(slug)}/claim`, input),
};

// ---- 后台 ----

export interface LuckyDrawAdminPrize {
  rank: number;
  name: string;
  quantity: number;
  note: string;
  imageUrl: string | null;
}

export interface LuckyDrawAdminCampaign {
  id: number;
  slug: string;
  title: string;
  summary: string;
  rules: string;
  status: "draft" | "published" | "drawn";
  phase: LuckyDrawPhase;
  startsAt: string;
  endsAt: string;
  drawAt: string;
  claimDays: number;
  tasks: string[];
  schoolIds: string[];
  checkpointBonusAt: number;
  maxTicketsPerUser: number;
  drawnAt: string | null;
  prizes: LuckyDrawAdminPrize[];
  participants: number;
  tickets: number;
}

export type LuckyDrawCampaignInput = Omit<LuckyDrawAdminCampaign, "id" | "status" | "phase" | "drawnAt" | "participants" | "tickets">;

export interface LuckyDrawAdminCheckpoint {
  id: number;
  name: string;
  place: string;
  schoolId: string | null;
  token: string;
  enabled: boolean;
  sortOrder: number;
  checkins: number;
}

export interface LuckyDrawAdminWinner {
  id: number;
  drawIndex: number;
  prizeRankLabel: string;
  prizeName: string;
  code: string;
  user: { id: number; nickname: string; username: string; schoolId: string };
  status: LuckyDrawWin["status"];
  claimMethod: "mail" | "pickup" | null;
  recipientName: string | null;
  recipientPhone: string | null;
  recipientAddress: string | null;
  claimNote: string | null;
  submittedAt: string | null;
  deliveredAt: string | null;
  deliveryNote: string | null;
  claimDeadline: string;
}

export type LuckyDrawCheckpointInput = Pick<LuckyDrawAdminCheckpoint, "name" | "place" | "schoolId" | "enabled" | "sortOrder">;

export const luckyDrawAdminApi = {
  list: () => request.get<{ campaigns: LuckyDrawAdminCampaign[]; tasks: Array<{ key: string; title: string; detail: string }> }>("/admin/lucky-draws"),
  create: (input: LuckyDrawCampaignInput) => request.post<{ id: number }>("/admin/lucky-draws", input),
  update: (id: number, input: LuckyDrawCampaignInput) => request.put<{ id: number }>(`/admin/lucky-draws/${id}`, input),
  publish: (id: number, published: boolean) => request.post<boolean>(`/admin/lucky-draws/${id}/publish`, { published }),
  remove: (id: number) => request.delete<boolean>(`/admin/lucky-draws/${id}`),
  stats: (id: number) => request.get<{
    sources: Array<{ source: string; label: string; count: number }>;
    dailyNewParticipants: Array<{ date: string; count: number }>;
  }>(`/admin/lucky-draws/${id}/stats`),
  checkpoints: (id: number) => request.get<LuckyDrawAdminCheckpoint[]>(`/admin/lucky-draws/${id}/checkpoints`),
  createCheckpoint: (id: number, input: LuckyDrawCheckpointInput) => request.post<LuckyDrawAdminCheckpoint>(`/admin/lucky-draws/${id}/checkpoints`, input),
  updateCheckpoint: (id: number, spotId: number, input: LuckyDrawCheckpointInput) => request.put<boolean>(`/admin/lucky-draws/${id}/checkpoints/${spotId}`, input),
  rotateCheckpoint: (id: number, spotId: number) => request.post<boolean>(`/admin/lucky-draws/${id}/checkpoints/${spotId}/rotate`),
  removeCheckpoint: (id: number, spotId: number) => request.delete<boolean>(`/admin/lucky-draws/${id}/checkpoints/${spotId}`),
  draw: (id: number) => request.post<{ winners: number; tickets: number }>(`/admin/lucky-draws/${id}/draw`),
  winners: (id: number) => request.get<LuckyDrawAdminWinner[]>(`/admin/lucky-draws/${id}/winners`),
  deliver: (id: number, winnerId: number, note: string | null) => request.post<boolean>(`/admin/lucky-draws/${id}/winners/${winnerId}/deliver`, { note }),
  redraw: (id: number, winnerId: number) => request.post<{ replaced: boolean }>(`/admin/lucky-draws/${id}/winners/${winnerId}/redraw`),
};

/** 打卡点二维码里的地址。 */
export function luckyDrawCheckinUrl(origin: string, slug: string, token: string) {
  return `${origin.replace(/\/+$/u, "")}/campaign/${encodeURIComponent(slug)}?spot=${encodeURIComponent(token)}`;
}
