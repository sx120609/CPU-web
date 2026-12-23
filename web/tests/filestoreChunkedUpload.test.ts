import assert from "node:assert/strict";
import test from "node:test";
import { nextExpectedOffset, uploadInChunks } from "../src/views/services/filestore/chunkedUpload";

const MB = 1024 * 1024;
const CHUNK = 5 * MB;

type Reply = number | "drop" | { status: number; next: number };

/** 按顺序回应：PUT 用 puts，查询进度的 GET 用 gets。 */
function fixture(size: number, puts: Reply[], gets: Reply[] = []) {
  const ranges: string[] = [];
  const waits: number[] = [];
  const progress: number[] = [];
  const answer = async (reply: Reply | undefined) => {
    assert.notEqual(reply, undefined, "unexpected request");
    if (reply === "drop") throw new TypeError("Failed to fetch");
    if (typeof reply === "number") return new Response(null, { status: reply });
    return Response.json({ nextExpectedRanges: [`${reply!.next}-`] }, { status: reply!.status });
  };
  const run = uploadInChunks(new Blob([new Uint8Array(size)]), {
    url: "https://upload.example/session",
    contentType: "application/pdf",
    name: "作业.pdf",
    onProgress: (bytes) => progress.push(bytes),
    wait: async (ms) => { waits.push(ms); },
    request: async (_url, init) => {
      if (init?.method !== "PUT") return answer(gets.shift());
      ranges.push(new Headers(init.headers).get("Content-Range") ?? "");
      return answer(puts.shift());
    },
  });
  return { run, ranges, waits, progress, puts, gets };
}

test("分片顺利传完，进度等于文件大小", async () => {
  const f = fixture(12 * MB, [202, 202, 201]);
  await f.run;
  assert.deepEqual(f.ranges, [
    `bytes 0-${CHUNK - 1}/${12 * MB}`,
    `bytes ${CHUNK}-${2 * CHUNK - 1}/${12 * MB}`,
    `bytes ${2 * CHUNK}-${12 * MB - 1}/${12 * MB}`,
  ]);
  assert.deepEqual(f.progress, [CHUNK, CHUNK, 2 * MB]);
  assert.deepEqual(f.waits, []);
});

test("断线后查不到进度就重传同一片", async () => {
  const f = fixture(8 * MB, [202, "drop", 503, 201], ["drop", 500]);
  await f.run;
  assert.deepEqual(f.ranges.slice(1), Array(3).fill(`bytes ${CHUNK}-${8 * MB - 1}/${8 * MB}`));
  assert.deepEqual(f.waits, [1000, 2000]);
  assert.deepEqual(f.progress, [CHUNK, 3 * MB]);
});

test("回应丢了但会话已收下这一片：从会话给的位置接着传，不重复计进度", async () => {
  const f = fixture(12 * MB, [416, 202, 201], [{ status: 200, next: CHUNK }]);
  await f.run;
  assert.equal(f.ranges[1], `bytes ${CHUNK}-${2 * CHUNK - 1}/${12 * MB}`);
  assert.equal(f.progress.reduce((sum, bytes) => sum + bytes, 0), 12 * MB);
});

test("会话要求退回更早的位置时，重传的部分不再计进度", async () => {
  const f = fixture(12 * MB, [202, 503, 202, 202, 201], [{ status: 200, next: 0 }]);
  await f.run;
  assert.equal(f.ranges[2], `bytes 0-${CHUNK - 1}/${12 * MB}`);
  assert.deepEqual(f.progress, [CHUNK, CHUNK, 2 * MB]);
});

test("最后一片的回应丢了、会话随后消失：交给提交接口核对", async () => {
  await fixture(3 * MB, ["drop"], [404]).run;
  await fixture(3 * MB, ["drop", 404], ["drop"]).run;
});

test("会话中途失效或被拒绝时直接报错，不重试", async () => {
  for (const status of [400, 403, 404]) {
    const f = fixture(12 * MB, [202, status]);
    await assert.rejects(f.run, /作业\.pdf 上传失败/u);
    assert.deepEqual(f.waits, []);
  }
});

test("一直连不上时给出中文提示", async () => {
  const f = fixture(3 * MB, ["drop", "drop", "drop", "drop"], ["drop", "drop", "drop"]);
  await assert.rejects(f.run, { message: "网络错误，提交失败" });
  assert.deepEqual(f.waits, [1000, 2000, 4000]);
});

test("读不懂的进度当作未知", () => {
  assert.equal(nextExpectedOffset({ nextExpectedRanges: ["26-99"] }, 100), 26);
  assert.equal(nextExpectedOffset({ nextExpectedRanges: ["200-"] }, 100), null);
  assert.equal(nextExpectedOffset({ nextExpectedRanges: [] }, 100), null);
  assert.equal(nextExpectedOffset({}, 100), null);
  assert.equal(nextExpectedOffset(null, 100), null);
});
