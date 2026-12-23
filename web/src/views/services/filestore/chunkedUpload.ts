// 分片直传到可续传的上传会话：一片没传上去就先问会话收到了哪里，再从那里接着传，不必整份重来。
const CHUNK_SIZE = 5 * 1024 * 1024;
const RETRY_DELAYS = [1000, 2000, 4000];

export type ChunkedUploadOptions = {
  url: string;
  contentType: string;
  /** 报错时用的文件名。 */
  name: string;
  /** 每次回报新确认的字节数，同一段不会重复计。 */
  onProgress: (bytes: number) => void;
  request?: (url: string, init?: RequestInit) => Promise<Response>;
  wait?: (ms: number) => Promise<void>;
};

const isRetryable = (status: number) => status === 408 || status === 416 || status === 429 || status >= 500;

/** 会话还等着的第一段从哪里开始；没给或格式不对时返回 null。 */
export function nextExpectedOffset(payload: unknown, size: number) {
  const ranges = (payload as { nextExpectedRanges?: unknown } | null)?.nextExpectedRanges;
  const match = Array.isArray(ranges) ? /^(\d+)-/u.exec(String(ranges[0] ?? "")) : null;
  const offset = match ? Number(match[1]) : Number.NaN;
  return Number.isSafeInteger(offset) && offset < size ? offset : null;
}

export async function uploadInChunks(file: Blob, options: ChunkedUploadOptions) {
  const request = options.request ?? ((url: string, init?: RequestInit) => fetch(url, init));
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); }));
  let start = 0;
  let confirmed = 0;
  let failures = 0;
  // 最后一片发出去了却没等到回应：文件可能已经合并完成，会话随之消失（404）。
  let finalResponseLost = false;

  const confirm = (offset: number) => {
    start = offset;
    if (offset <= confirmed) return;
    options.onProgress(offset - confirmed);
    confirmed = offset;
    failures = 0;
  };

  while (start < file.size) {
    const end = Math.min(start + CHUNK_SIZE, file.size);
    const response = await request(options.url, {
      method: "PUT",
      headers: {
        "Content-Range": `bytes ${start}-${end - 1}/${file.size}`,
        "Content-Type": options.contentType,
      },
      body: file.slice(start, end),
    }).catch(() => null);
    if (response && [200, 201, 202].includes(response.status)) {
      confirm(end);
      continue;
    }
    // 交给提交接口核对文件是否真的到了。
    if (response?.status === 404 && finalResponseLost) return;
    if (!response && end === file.size) finalResponseLost = true;
    if (response && (!isRetryable(response.status) || failures >= RETRY_DELAYS.length)) {
      const detail = await response.text().catch(() => "");
      throw new Error(detail ? `${options.name} 上传失败：${detail.slice(0, 160)}` : `${options.name} 上传失败`);
    }
    if (failures >= RETRY_DELAYS.length) throw new Error("网络错误，提交失败");
    await wait(RETRY_DELAYS[failures]);
    failures += 1;

    const session = await request(options.url, { cache: "no-store" }).catch(() => null);
    if (session?.status === 404 && finalResponseLost) return;
    const offset = session?.ok ? nextExpectedOffset(await session.json().catch(() => null), file.size) : null;
    if (offset !== null) confirm(offset);
  }
}
