import { extractSmartPostFileText } from "../topicSmartPost";

/**
 * 把节点取回来的文档读成文字。类型按文件内容认（PDF 头、压缩包里的目录），不信扩展名和服务器报的类型。
 */

export type DocumentKind = "pdf" | "docx" | "pptx" | "xlsx" | "text";

export class DocumentTextError extends Error {}

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const MAX_SHEETS = 6;
const MAX_SHEET_ROWS = 3_000;

function decodeXml(text: string) {
  return text
    .replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&quot;/gu, '"').replace(/&apos;/gu, "'")
    .replace(/&#(\d+);/gu, (_all, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/giu, (_all, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/gu, "&");
}

function textRuns(xml: string) {
  return [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/gu)].map((match) => decodeXml(match[1])).join("");
}

function columnIndex(ref: string) {
  let index = 0;
  for (const char of ref.replace(/\d+/gu, "")) index = index * 26 + (char.charCodeAt(0) - 64);
  return Math.max(0, index - 1);
}

type Zip = { file: (name: string) => { async: (type: "string") => Promise<string> } | null; files: Record<string, unknown> };

async function xlsxText(zip: Zip) {
  const sharedXml = await zip.file("xl/sharedStrings.xml")?.async("string") ?? "";
  const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/gu)].map((match) => textRuns(match[1]));
  const workbook = await zip.file("xl/workbook.xml")?.async("string") ?? "";
  const names = [...workbook.matchAll(/<sheet\b[^>]*\bname="([^"]*)"/gu)].map((match) => decodeXml(match[1]));
  const sheetFiles = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/u.test(name))
    .sort((a, b) => Number(a.match(/\d+/u)?.[0]) - Number(b.match(/\d+/u)?.[0]))
    .slice(0, MAX_SHEETS);
  const parts: string[] = [];
  for (const [index, file] of sheetFiles.entries()) {
    const xml = await zip.file(file)!.async("string");
    const rows: string[] = [];
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/gu)) {
      const cells: string[] = [];
      for (const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gu)) {
        const attrs = cell[1];
        const body = cell[2] ?? "";
        const ref = attrs.match(/\br="([A-Z]+)\d+"/u)?.[1] ?? "";
        const type = attrs.match(/\bt="(\w+)"/u)?.[1] ?? "";
        const raw = body.match(/<v>([\s\S]*?)<\/v>/u)?.[1] ?? "";
        const value = type === "s" ? shared[Number(raw)] ?? "" : type === "inlineStr" ? textRuns(body) : decodeXml(raw);
        const column = ref ? columnIndex(ref) : cells.length;
        while (cells.length < column) cells.push("");
        cells[column] = value.replace(/\s+/gu, " ").trim();
      }
      if (cells.some(Boolean)) rows.push(cells.join("\t").replace(/\t+$/u, ""));
      if (rows.length >= MAX_SHEET_ROWS) break;
    }
    if (rows.length) parts.push(`【工作表：${names[index] || `Sheet${index + 1}`}】\n${rows.join("\n")}`);
  }
  if (!parts.length) throw new DocumentTextError("表格里没有读到内容");
  return parts.join("\n\n");
}

function plainText(buffer: Buffer) {
  if (buffer.subarray(0, 4_000).includes(0)) throw new DocumentTextError("这个文件不是能读出文字的类型（支持 PDF、Word .docx、PPT .pptx、Excel .xlsx 和纯文本）");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    // 不是合法的 UTF-8：国内不少表格、文本还是 GBK
    text = new TextDecoder("gb18030").decode(buffer);
  }
  text = text.replace(/^﻿/u, "").replace(/\r\n?/gu, "\n").trim();
  if (!text) throw new DocumentTextError("文件是空的");
  return text;
}

export async function extractDocumentText(file: { buffer: Buffer; name: string }): Promise<{ kind: DocumentKind; text: string }> {
  const { buffer } = file;
  if (!buffer.length) throw new DocumentTextError("文件是空的");
  const head = buffer.subarray(0, 8);
  try {
    if (head.subarray(0, 5).toString("latin1") === "%PDF-") {
      return { kind: "pdf", text: await extractSmartPostFileText({ buffer, originalname: file.name, mimetype: "application/pdf" }) };
    }
    if (head[0] === 0x50 && head[1] === 0x4b) {
      const { default: JSZip } = await import("jszip");
      const zip = await JSZip.loadAsync(buffer) as unknown as Zip;
      const names = Object.keys(zip.files);
      if (names.some((name) => name.startsWith("xl/"))) return { kind: "xlsx", text: await xlsxText(zip) };
      if (names.some((name) => name.startsWith("ppt/"))) {
        return { kind: "pptx", text: await extractSmartPostFileText({ buffer, originalname: file.name, mimetype: PPTX_MIME }) };
      }
      if (names.some((name) => name.startsWith("word/"))) {
        return { kind: "docx", text: await extractSmartPostFileText({ buffer, originalname: file.name, mimetype: DOCX_MIME }) };
      }
      throw new DocumentTextError("这是一个压缩包，不是文档，读不出文字");
    }
    if (head.readUInt32BE(0) === 0xd0cf11e0) {
      throw new DocumentTextError("这是老格式的 Office 文件（.doc .xls .ppt），读不出文字；可以下载下来请用户自己打开");
    }
    return { kind: "text", text: plainText(buffer) };
  } catch (error) {
    if (error instanceof DocumentTextError) throw error;
    throw new DocumentTextError(error instanceof Error ? error.message.slice(0, 160) : "文档读取失败");
  }
}
