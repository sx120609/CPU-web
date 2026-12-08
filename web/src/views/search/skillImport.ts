/**
 * 装技能时在用户自己的浏览器里取文件：解压 zip、从 GitHub 取 SKILL.md 和附带的文字文件。
 * 服务器只收整理好的文字，不替用户去下载或解压。
 */

export interface SkillBundle { markdown: string; files: Array<{ path: string; content: string }> }

const MAX_FILES = 30;
const MAX_TOTAL_CHARS = 200_000;
const MAX_FILE_BYTES = 120_000;
/** 附带文件只带这些文字格式；图片、压缩包、可执行文件不带。 */
const TEXT_EXTENSIONS = new Set([
  "md", "txt", "py", "js", "mjs", "cjs", "ts", "sh", "ps1", "bat", "json", "yaml", "yml", "toml", "csv", "tsv",
  "html", "css", "xml", "sql", "r", "ipynb", "ini", "cfg", "tex", "rst",
]);

export class SkillImportError extends Error {}

const extensionOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");
const isSkillFile = (name: string) => /(^|\/)skill\.md$/iu.test(name);

/** github.com/owner/repo[/tree|blob/ref/path]，或 raw.githubusercontent.com/owner/repo/ref/path/SKILL.md。 */
export function parseGithubSkillUrl(raw: string): { owner: string; repo: string; ref: string; dir: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new SkillImportError("这不是一个网址");
  }
  const parts = url.pathname.split("/").filter(Boolean).map((part) => decodeURIComponent(part));
  if (url.hostname === "raw.githubusercontent.com") {
    if (parts.length < 4) throw new SkillImportError("链接要指到 SKILL.md");
    const [owner, repo, ref, ...rest] = parts;
    const dir = isSkillFile(rest.join("/")) ? rest.slice(0, -1).join("/") : rest.join("/");
    return { owner, repo, ref, dir };
  }
  if (url.hostname !== "github.com" && url.hostname !== "www.github.com") throw new SkillImportError("只支持 GitHub 上的链接");
  if (parts.length < 2) throw new SkillImportError("链接里要有仓库名，比如 github.com/作者/仓库");
  const [owner, repo, kind, ref, ...rest] = parts;
  if (!kind) return { owner, repo: repo.replace(/\.git$/u, ""), ref: "", dir: "" };
  if (kind !== "tree" && kind !== "blob") throw new SkillImportError("链接要指到仓库里的一个文件夹或 SKILL.md");
  const path = rest.join("/");
  const dir = kind === "blob" ? rest.slice(0, -1).join("/") : path;
  return { owner, repo, ref: ref || "", dir };
}

function decodeText(bytes: Uint8Array) {
  if (bytes.subarray(0, 8000).includes(0)) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function collect(files: Array<{ path: string; content: string }>, path: string, content: string, total: { chars: number }) {
  if (files.length >= MAX_FILES || total.chars + content.length > MAX_TOTAL_CHARS) return false;
  files.push({ path, content });
  total.chars += content.length;
  return true;
}

/** .md 直接读；.zip 找最浅的那个 SKILL.md，带上它所在文件夹里的文字文件。 */
export async function readSkillUpload(file: File): Promise<SkillBundle> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".md")) {
    if (file.size > 80_000) throw new SkillImportError("SKILL.md 太大了");
    return { markdown: await file.text(), files: [] };
  }
  if (!name.endsWith(".zip")) throw new SkillImportError("请选 SKILL.md 或包含它的 .zip");
  if (file.size > 5 * 1024 * 1024) throw new SkillImportError("压缩包太大了（上限 5 MB）");
  const { default: JSZip } = await import("jszip");
  let zip: InstanceType<typeof JSZip>;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new SkillImportError("压缩包打不开");
  }
  const entries = Object.values(zip.files).filter((entry) => !entry.dir && !entry.name.startsWith("__MACOSX/"));
  const skill = entries.filter((entry) => isSkillFile(entry.name)).sort((a, b) => a.name.split("/").length - b.name.split("/").length)[0];
  if (!skill) throw new SkillImportError("压缩包里没有 SKILL.md");
  const root = skill.name.slice(0, skill.name.length - "SKILL.md".length);
  const markdown = await skill.async("string");
  const files: SkillBundle["files"] = [];
  const total = { chars: 0 };
  for (const entry of entries) {
    if (entry === skill || !entry.name.startsWith(root)) continue;
    const relative = entry.name.slice(root.length);
    if (!TEXT_EXTENSIONS.has(extensionOf(relative))) continue;
    const bytes = await entry.async("uint8array");
    if (bytes.length > MAX_FILE_BYTES) continue;
    const text = decodeText(bytes);
    if (text === null) continue;
    if (!collect(files, relative, text, total)) break;
  }
  return { markdown, files };
}

interface GithubEntry { type: "file" | "dir"; name: string; path: string; size: number; download_url: string | null }

async function githubJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { headers: { Accept: "application/vnd.github+json" } });
  if (response.status === 404) throw new SkillImportError("GitHub 上找不到这个位置（仓库要是公开的）");
  if (response.status === 403 || response.status === 429) throw new SkillImportError("GitHub 暂时不让取了（每小时有次数限制），过一会儿再试");
  if (!response.ok) throw new SkillImportError(`GitHub 返回了 ${response.status}`);
  return response.json() as Promise<T>;
}

/** 从 GitHub 取：SKILL.md，加上同一文件夹里（往下两层）的文字文件。 */
export async function fetchGithubSkill(raw: string): Promise<SkillBundle> {
  const { owner, repo, ref, dir } = parseGithubSkillUrl(raw);
  const api = (path: string) => `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}${ref ? `?ref=${encodeURIComponent(ref)}` : ""}`;
  let top: GithubEntry[];
  try {
    top = await githubJson<GithubEntry[]>(api(dir));
  } catch (error) {
    if (error instanceof SkillImportError) throw error;
    throw new SkillImportError("连不上 GitHub，检查一下网络");
  }
  if (!Array.isArray(top)) throw new SkillImportError("链接要指到一个文件夹或 SKILL.md");
  const skill = top.find((entry) => entry.type === "file" && entry.name.toLowerCase() === "skill.md");
  if (!skill?.download_url) throw new SkillImportError("这个文件夹里没有 SKILL.md");
  const markdown = await fetch(skill.download_url).then((response) => {
    if (!response.ok) throw new SkillImportError("SKILL.md 取不下来");
    return response.text();
  });
  const files: SkillBundle["files"] = [];
  const total = { chars: 0 };
  const walk = async (entries: GithubEntry[], depth: number) => {
    for (const entry of entries) {
      if (files.length >= MAX_FILES) return;
      const relative = dir ? entry.path.slice(dir.length + 1) : entry.path;
      if (entry.type === "dir" && depth < 2) {
        await walk(await githubJson<GithubEntry[]>(api(entry.path)).catch(() => []), depth + 1);
        continue;
      }
      if (entry.type !== "file" || entry === skill || !entry.download_url) continue;
      if (!TEXT_EXTENSIONS.has(extensionOf(entry.name)) || entry.size > MAX_FILE_BYTES) continue;
      const bytes = new Uint8Array(await fetch(entry.download_url).then((response) => response.arrayBuffer()).catch(() => new ArrayBuffer(0)));
      const text = decodeText(bytes);
      if (text === null || !text) continue;
      if (!collect(files, relative, text, total)) return;
    }
  };
  await walk(top, 0);
  return { markdown, files };
}
