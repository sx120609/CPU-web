// 抽奖码和开奖算法。开奖只依赖公开的随机种子和按发放先后排好的码表，
// 种子、码的总数和码表摘要在开奖后公布，任何人拿到码表都能按同样的步骤算出同样的结果。
import { createHash, createHmac, randomBytes, randomInt } from "node:crypto";

/** 去掉了容易看混的 0/O、1/I/L。 */
const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const LUCKY_DRAW_CODE_LENGTH = 6;

export function generateTicketCode() {
  let code = "";
  for (let i = 0; i < LUCKY_DRAW_CODE_LENGTH; i += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

/** 打卡点二维码里的口令，猜不出来即可。 */
export function generateCheckpointToken() {
  return randomBytes(9).toString("base64url");
}

export function generateDrawSeed() {
  return randomBytes(32).toString("hex");
}

/** 码表摘要：按发放先后（id 从小到大）每行一个码，SHA-256。 */
export function ticketListHash(codes: readonly string[]) {
  return createHash("sha256").update(codes.join("\n"), "utf8").digest("hex");
}

/**
 * 第 drawIndex 次抽取在 size 个候选里选中第几个：HMAC-SHA256(种子, 序号) 取前 8 字节当无符号整数，对 size 取余。
 * size 远小于 2^64，取余带来的偏差可以忽略。
 */
export function pickIndex(seed: string, drawIndex: number, size: number) {
  if (!Number.isInteger(size) || size <= 0) throw new Error("没有可抽的码");
  const digest = createHmac("sha256", seed).update(String(drawIndex), "utf8").digest();
  return Number(digest.readBigUInt64BE(0) % BigInt(size));
}

export type DrawTicket = { id: number; userId: number; code: string };
export type DrawPrize = { id: number; rank: number; quantity: number };
export type DrawResult = { prizeId: number; ticketId: number; userId: number; code: string; drawIndex: number };

/**
 * 按奖项从一等奖开始逐个抽：每抽中一个，这个人的其他码都退出，一人最多中一个奖。
 * excludedUserIds 里的人（例如已经中过奖的）不参加。码不够时后面的奖品空缺。
 */
export function runDraw(options: {
  seed: string;
  tickets: readonly DrawTicket[];
  prizes: readonly DrawPrize[];
  excludedUserIds?: Iterable<number>;
  startIndex?: number;
}): DrawResult[] {
  const excluded = new Set(options.excludedUserIds ?? []);
  let pool = [...options.tickets].sort((left, right) => left.id - right.id).filter((ticket) => !excluded.has(ticket.userId));
  const prizes = [...options.prizes].sort((left, right) => left.rank - right.rank || left.id - right.id);
  const results: DrawResult[] = [];
  let drawIndex = options.startIndex ?? 1;
  for (const prize of prizes) {
    for (let unit = 0; unit < prize.quantity; unit += 1) {
      if (!pool.length) return results;
      const ticket = pool[pickIndex(options.seed, drawIndex, pool.length)];
      results.push({ prizeId: prize.id, ticketId: ticket.id, userId: ticket.userId, code: ticket.code, drawIndex });
      pool = pool.filter((candidate) => candidate.userId !== ticket.userId);
      drawIndex += 1;
    }
  }
  return results;
}
