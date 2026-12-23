import axios from "axios";
import { request, type RequestOptions } from "./request";
import type { AccountVerification } from "./accountVerification";

export interface Topic {
  id: number;
  boardId: number;
  authorId: number;
  submissionId?: string | null;
  title: string;
  content: string;
  editableContent?: string;
  metadata: Record<string, any>;
  isAnonymous?: boolean;
  anonymousAlias?: string | null;
  pinned: boolean;
  globalPinned?: boolean;
  locked: boolean;
  hidden: boolean;
  reportHiddenAt?: string | null;
  viewCount: number;
  replyCount: number;
  likeCount: number;
  editCount?: number;
  lastReplyAt?: string;
  aiReviewStatus?: string;
  aiRiskLevel?: string | null;
  aiRiskScore?: number | null;
  aiReviewReason?: string | null;
  aiModel?: string | null;
  tags?: Array<{ id: number; name: string }>;
  createdAt: string;
  updatedAt: string;
  author?: ForumAuthor;
  previewReplies?: Reply[];
  realAuthor?: ForumAuthor & { reputation?: number; reputationLevel?: { level: number; name: string; minReputation: number } };
  board?: { id?: number; slug: string; name: string; color?: string; icon?: string; type?: string; readOnly?: boolean; anonymousEnabled?: boolean };
  lostFoundItem?: { id: number; kind: "found" | "lost"; status: "reviewing" | "active" | "claimed" | "closed" | "hidden" } | null;
  imageReview?: {
    enabled: boolean;
    totalCount: number;
    pendingCount: number;
    rejectedCount: number;
    approvedCount: number;
  };
  videoReview?: {
    enabled: boolean;
    totalCount: number;
    pendingCount: number;
    rejectedCount: number;
    approvedCount: number;
    manualReviewCount: number;
  };
}

export interface Reply {
  id: number;
  topicId: number;
  authorId: number | null;
  submissionId?: string | null;
  content: string;
  editableContent?: string;
  isAnonymous?: boolean;
  anonymousAlias?: string | null;
  parentReplyId?: number | null;
  floor: number;
  hidden?: boolean;
  reportHiddenAt?: string | null;
  aiReviewStatus?: string;
  aiReviewReason?: string | null;
  likeCount: number;
  createdAt: string;
  author?: ForumAuthor;
  realAuthor?: ForumAuthor & { reputation?: number; reputationLevel?: { level: number; name: string; minReputation: number } };
  imageReview?: {
    enabled: boolean;
    totalCount: number;
    pendingCount: number;
    rejectedCount: number;
    approvedCount: number;
  };
  videoReview?: {
    enabled: boolean;
    totalCount: number;
    pendingCount: number;
    rejectedCount: number;
    approvedCount: number;
    manualReviewCount: number;
  };
}

export interface ForumAuthor {
  id: number | null;
  nickname: string;
  username?: string;
  avatar?: string | null;
  role: string;
  bio?: string;
  status?: string;
  mutedUntil?: string | null;
  anonymous?: boolean;
  vipActive?: boolean;
  profileTheme?: string | null;
  profileFrame?: string | null;
  verification?: AccountVerification | null;
  reputation?: number;
  reputationLevel?: {
    level: number;
    name: string;
    minReputation: number;
  };
}

export type ImageReviewSummary = {
  enabled: boolean;
  totalCount: number;
  pendingCount: number;
  rejectedCount: number;
  approvedCount: number;
};

export type VideoReviewSummary = {
  enabled: boolean;
  totalCount: number;
  pendingCount: number;
  rejectedCount: number;
  approvedCount: number;
  manualReviewCount: number;
};

export type ForumSubmissionResult = {
  status: "pending" | "published" | "blocked_ai" | "failed" | string;
  riskLevel?: string;
  riskScore?: number;
  reason?: string;
  replayed?: boolean;
  imageReview?: ImageReviewSummary | null;
  videoReview?: VideoReviewSummary | null;
};

export type TopicSubmissionResponse = Topic & { submissionResult?: ForumSubmissionResult };
export type QuestionAnswerAcceptance = {
  topicId: number;
  replyId: number;
  metadata: Record<string, any>;
  rewardPoints: number;
  recipientBalance: number;
  replayed: boolean;
};
export type ReplySubmissionResponse = Reply & {
  blocked?: boolean;
  submissionResult?: ForumSubmissionResult;
  imageReview?: ImageReviewSummary | null;
  videoReview?: VideoReviewSummary | null;
};

export type TopicAutoFormatResult = {
  content: string;
  provider: "ai" | "fallback";
  model: string | null;
  summary: string;
};

export type SmartPostOperation = "compose" | "polish" | "format";

export type SmartPostDraftResult = {
  title: string;
  content: string;
  summary: string;
  provider: string;
  model: string;
  source: "text" | "file" | "text-and-file";
  usage: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    tokensPerQuota: number;
    chargedQuota: number;
  };
  quota: {
    remaining: number;
    points: number;
    totalRemaining: number;
    nextResetAt: string;
  };
};

export type SmartPostJobState = "queued" | "running" | "completed" | "failed";

export type SmartPostJobSnapshot = {
  jobId: string;
  state: SmartPostJobState;
  progress: number;
  message: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  result: SmartPostDraftResult | null;
  error: string | null;
  returnPath: string;
  operation?: SmartPostOperation;
};

export type SmartPostQuotaEstimate = {
  minTokens: number;
  maxTokens: number;
  minQuota: number;
  maxQuota: number;
  tokensPerQuota: number;
};

export type SmartPostComposePayload = {
  title?: string;
  content?: string;
  instruction?: string;
  operation: SmartPostOperation;
  boardSlug?: string;
  returnPath?: string;
  files?: File[];
  /** Backward-compatible single attachment. */
  file?: File | null;
};

export const topicApi = {
  list: (params: {
    board?: string;
    /** 不指定板块时，只列公告类板块的帖子（未登录也可读）。 */
    type?: "announce";
    /** 配合 type=announce：只列这些公告板块（逗号分隔的 slug）。 */
    boards?: string;
    page?: number;
    size?: number;
    sort?: "new" | "hot";
    pinned?: "only" | "exclude";
    q?: string;
    marketKind?: "sell" | "wanted" | "discuss";
    category?: string;
    campus?: string;
  }, options?: RequestOptions) =>
    request.get<{ page: number; size: number; total: number; list: Topic[] }>("/topics", params, { cacheTtlMs: 0, ...options }),
  recordImpressions: (ids: number[]) =>
    request.post<{ views: Array<{ id: number; viewCount: number }> }>("/topics/impressions", { ids }, {
      preserveResponseCache: true,
      suppressAuthMessage: true,
      suppressAuthRedirect: true,
      suppressErrorMessage: true,
    }),
  detail: (id: number, options?: RequestOptions) => request.get<Topic>(`/topics/${id}`, undefined, options),
  replies: (id: number, options?: RequestOptions) => request.get<Reply[]>(`/topics/${id}/replies`, undefined, options),
  create: (payload: { boardSlug: string; title: string; content: string; metadata?: any; tags?: string[]; anonymous?: boolean; submissionId?: string }) =>
    request.post<TopicSubmissionResponse>("/topics", payload, { timeout: 12_000, suppressErrorMessage: true }),
  submissionStatus: (submissionId: string) =>
    request.get<TopicSubmissionResponse>(`/topics/submissions/${encodeURIComponent(submissionId)}`, undefined, {
      cacheTtlMs: 0,
      timeout: 8_000,
      suppressErrorMessage: true,
    }),
  update: (id: number, payload: Partial<Topic>) =>
    request.patch<TopicSubmissionResponse>(`/topics/${id}`, payload, { timeout: 12_000, suppressErrorMessage: true }),
  autoFormat: (payload: { title?: string; content: string; boardSlug?: string; editorMode?: "visual" | "markup" }) =>
    request.post<TopicAutoFormatResult>("/topics/format", payload, { timeout: 60000 }),
  startSmartCompose: (payload: SmartPostComposePayload) => {
    const body = new FormData();
    if (payload.title) body.append("title", payload.title);
    if (payload.content) body.append("content", payload.content);
    if (payload.instruction) body.append("instruction", payload.instruction);
    if (payload.boardSlug) body.append("boardSlug", payload.boardSlug);
    if (payload.returnPath) body.append("returnPath", payload.returnPath);
    body.append("operation", payload.operation);
    for (const file of payload.files || []) body.append("files", file, file.name);
    if (payload.file) body.append("file", payload.file, payload.file.name);
    return request.post<SmartPostJobSnapshot>("/topics/smart-compose", body, {
      timeout: 180_000,
      suppressErrorMessage: true,
    });
  },
  smartComposeStatus: (jobId: string) =>
    request.get<SmartPostJobSnapshot>(`/topics/smart-compose/${encodeURIComponent(jobId)}`, undefined, {
      cacheTtlMs: 0,
      timeout: 10_000,
      suppressErrorMessage: true,
    }),
  currentSmartCompose: () =>
    request.get<SmartPostJobSnapshot | null>("/topics/smart-compose/current", undefined, {
      cacheTtlMs: 0,
      timeout: 10_000,
      suppressErrorMessage: true,
    }),
  acknowledgeSmartCompose: (jobId: string) =>
    request.post<{ acknowledged: boolean }>(`/topics/smart-compose/${encodeURIComponent(jobId)}/acknowledge`, undefined, {
      timeout: 10_000,
      suppressErrorMessage: true,
    }),
  estimateSmartCompose: (payload: { textLength: number; operation: SmartPostOperation; files: Array<{ name: string; size: number }> }) =>
    request.post<SmartPostQuotaEstimate>("/topics/smart-compose/estimate", payload, {
      timeout: 10_000,
      suppressErrorMessage: true,
    }),
  remove: (id: number) => request.delete<any>(`/topics/${id}`),
  requestManualReview: (id: number) => request.post<{ ok: true }>(`/topics/${id}/request-manual-review`),
  acceptAnswer: (topicId: number, replyId: number) =>
    request.post<QuestionAnswerAcceptance>(`/topics/${topicId}/accept-answer`, { replyId }, { suppressErrorMessage: true }),
  aiAnswer: (topicId: number) =>
    request.get<TopicAiAnswer>(`/topics/${topicId}/ai-answer`, undefined, {
      cacheTtlMs: 0,
      timeout: 10_000,
      suppressErrorMessage: true,
      suppressAuthMessage: true,
      suppressAuthRedirect: true,
    }),
  dismissAiAnswer: (topicId: number) =>
    request.post<TopicAiAnswer>(`/topics/${topicId}/ai-answer/dismiss`, undefined, { suppressErrorMessage: true }),
  regenerateAiAnswer: (topicId: number) =>
    request.post<TopicAiAnswer>(`/topics/${topicId}/ai-answer/regenerate`, undefined, { suppressErrorMessage: true }),
};

export type TopicAiAnswerSource = {
  n: number;
  kind: "school-doc" | "announce" | "forum" | "coursereview" | "site";
  title: string;
  where: string;
  date: string | null;
  /** 站内路径（/forum/topic/…、站内入口）或学校原文链接；没有公开链接时为 null。 */
  url: string | null;
  topicId?: number;
};

export type TopicAiAnswer = {
  status: "none" | "pending" | "answered" | "dismissed";
  answer?: string;
  confidence?: number;
  sources?: TopicAiAnswerSource[];
  createdAt?: string;
  canDismiss?: boolean;
  canRegenerate?: boolean;
  review?: { status: string; reason: string; confidence: number; model: string | null };
};

export const replyApi = {
  create: (payload: { topicId: number; content: string; parentReplyId?: number; anonymous?: boolean; submissionId?: string }) =>
    request.post<ReplySubmissionResponse>("/replies", payload, { timeout: 12_000, suppressErrorMessage: true }),
  submissionStatus: (submissionId: string) =>
    request.get<ReplySubmissionResponse>(`/replies/submissions/${encodeURIComponent(submissionId)}`, undefined, {
      cacheTtlMs: 0,
      timeout: 8_000,
      suppressErrorMessage: true,
    }),
  update: (id: number, payload: { content: string }) =>
    request.patch<Reply & { imageReview?: ImageReviewSummary | null; videoReview?: VideoReviewSummary | null }>(`/replies/${id}`, payload, { timeout: 75_000, suppressErrorMessage: true }),
  remove: (id: number) => request.delete<any>(`/replies/${id}`),
  requestManualReview: (id: number) => request.post<{ ok: true }>(`/replies/${id}/request-manual-review`),
};

export const likeApi = {
  toggleTopic: (id: number) => request.post<{ liked: boolean; likeCount: number }>(`/likes/topic/${id}`),
  toggleReply: (id: number) => request.post<{ liked: boolean; likeCount: number }>(`/likes/reply/${id}`),
  mine: (topicIds: number[], replyIds: number[] = [], options?: RequestOptions) =>
    request.get<{ topics: number[]; replies: number[] }>("/likes/mine", {
      topics: topicIds.join(","), replies: replyIds.join(","),
    }, options),
};

export const uploadApi = {
  image: (image: string) => request.post<{ url: string }>("/uploads/images", { image }),
  media: async (
    file: Blob,
    fileName: string,
    options?: {
      onProgress?: (state: {
        stage: "preparing" | "uploading" | "processing";
        loaded: number;
        total: number;
        percent: number;
      }) => void;
    },
  ) => {
    const reportProgress = (
      stage: "preparing" | "uploading" | "processing",
      loaded: number,
      total: number,
    ) => {
      const safeTotal = Math.max(0, Number(total) || 0);
      const safeLoaded = Math.max(0, Math.min(Number(loaded) || 0, safeTotal || Number(loaded) || 0));
      const percent = safeTotal > 0 ? Math.max(0, Math.min(100, Math.round((safeLoaded / safeTotal) * 100))) : 0;
      options?.onProgress?.({
        stage,
        loaded: safeLoaded,
        total: safeTotal,
        percent,
      });
    };

    const init = await request.post<{
      mode: "direct" | "proxy";
      kind: "image";
      url?: string;
      uploadUrl?: string;
      uploadToken?: string;
      expiresAt?: string;
      uploadStrategy?: "chunked" | "single-put";
      mimeType?: string;
    }>("/uploads/media/init", {
      fileName,
      mimeType: file.type || "",
      fileSize: file.size,
    }, { timeout: 30000 });

    if (init.mode === "direct" && init.uploadUrl && init.uploadToken) {
      if (init.uploadStrategy === "single-put") {
        await uploadFileToSinglePutSession(init.uploadUrl, file, file.type || init.mimeType || "application/octet-stream", reportProgress);
      } else {
        await uploadFileToOneDriveSession(init.uploadUrl, file, file.type || init.mimeType || "application/octet-stream", reportProgress);
      }
      reportProgress("processing", file.size, file.size);
      return request.post<{
        kind: "image";
        url: string;
        posterUrl?: string;
        mimeType?: string;
      }>("/uploads/media/complete", {
        uploadToken: init.uploadToken,
      }, { timeout: 180000 });
    }

    const formData = new FormData();
    formData.append("file", file, fileName);
    return request.post<{
      kind: "image";
      url: string;
      posterUrl?: string;
      mimeType?: string;
    }>("/uploads/media", formData, {
      timeout: 180000,
      onUploadProgress: (event) => {
        const total = Number(event.total || file.size || 0);
        const loaded = Math.min(Number(event.loaded || 0), total || Number(event.loaded || 0));
        reportProgress(loaded >= total && total > 0 ? "processing" : "uploading", loaded, total);
      },
    });
  },
};

const ONEDRIVE_UPLOAD_CHUNK_BYTES = 32 * 320 * 1024;

async function uploadFileToSinglePutSession(
  uploadUrl: string,
  file: Blob,
  contentType: string,
  reportProgress: (stage: "preparing" | "uploading" | "processing", loaded: number, total: number) => void,
) {
  reportProgress("uploading", 0, file.size);
  await axios.put(uploadUrl, file, {
    headers: { "Content-Type": contentType || "application/octet-stream" },
    timeout: 180000,
    onUploadProgress: (event) => {
      reportProgress("uploading", Math.min(Number(event.loaded || 0), file.size), file.size);
    },
  });
  reportProgress("uploading", file.size, file.size);
}

async function uploadFileToOneDriveSession(
  uploadUrl: string,
  file: Blob,
  contentType: string,
  reportProgress: (stage: "preparing" | "uploading" | "processing", loaded: number, total: number) => void,
) {
  const total = file.size;
  let uploaded = 0;
  reportProgress("uploading", 0, total);
  while (uploaded < total) {
    const end = Math.min(uploaded + ONEDRIVE_UPLOAD_CHUNK_BYTES, total);
    const chunk = file.slice(uploaded, end);
    await axios.put(uploadUrl, chunk, {
      headers: {
        "Content-Type": contentType || "application/octet-stream",
        "Content-Range": `bytes ${uploaded}-${end - 1}/${total}`,
      },
      timeout: 180000,
      onUploadProgress: (event) => {
        const currentLoaded = uploaded + Math.min(Number(event.loaded || 0), chunk.size);
        reportProgress("uploading", currentLoaded, total);
      },
    });
    uploaded = end;
    reportProgress("uploading", uploaded, total);
  }
}
