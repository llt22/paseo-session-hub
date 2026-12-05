import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import * as fs from "node:fs/promises";
import * as path from "node:path";

type Paseo = PluginHandlerContext["paseo"];

const CACHE_TTL_MS = 60_000;
const MAX_READ_BYTES = 2048;

const HAS_CHINESE_RE = /[\u4e00-\u9fff]/;
const GENERIC_HEADINGS = new Set([
  "仓库协作指引",
  "项目协作约定",
  "项目协作指引",
  "协作指引",
  "开发指南",
  "工作约定",
  "使用说明",
  "目录结构",
  "介绍",
  "简介",
  "概览",
]);

interface ProjectSnapshotLike {
  readonly projectId: string;
  readonly projectRootPath?: string | null;
  readonly projectDisplayName?: string | null;
  readonly projectCustomName?: string | null;
}

export interface ProjectLabelsResult {
  readonly byId: Record<string, string>;
  readonly byName: Record<string, string>;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countChinese(s: string): number {
  const matches = s.match(/[\u4e00-\u9fff]/g);
  return matches ? matches.length : 0;
}

/**
 * Normalizes a raw markdown heading or package description into a concise Chinese label.
 */
export function cleanChineseLabel(raw: string, repoName: string): string | null {
  let s = raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]/g, "")
    .trim();

  if (!HAS_CHINESE_RE.test(s)) return null;

  // Strip leading repo name if repeated (e.g. "my-app：报销审核..." -> "报销审核...")
  if (repoName) {
    const repoPrefix = new RegExp(`^${escapeRegExp(repoName)}\\s*[：:·—\\-/]?\\s*`, "i");
    const stripped = s.replace(repoPrefix, "").trim();
    if (HAS_CHINESE_RE.test(stripped)) {
      s = stripped;
    }
  }

  // Strip generic meta prefixes
  s = s.replace(/^(?:项目名称|项目)\s*[：:]\s*/, "").trim();

  // Strip trailing parentheses with dates, handover notes, or English repo repeats
  s = s
    .replace(/[（(](?:[^）)]*(?:\d{4}[-/]\d{1,2}|交接人|不改线上)[^）)]*|[A-Za-z0-9\s._-]+)[）)]\s*$/gi, "")
    .trim();

  // If the label starts with pure English brand + dash + Chinese (e.g. "Demo App — 核心功能..."), prefer Chinese side
  const dashParts = s.split(/\s+[—–-]{1,2}\s+/);
  if (dashParts.length >= 2 && !HAS_CHINESE_RE.test(dashParts[0]) && HAS_CHINESE_RE.test(dashParts[1])) {
    s = dashParts.slice(1).join(" · ").trim();
  }

  // Strip leading "1. " numbering if any
  s = s.replace(/^\d+[.、]\s*/, "").trim();

  // Unwrap outer full-width/half-width parens if entire string was wrapped after stripping repo prefix
  if (/^[（(].+[）)]$/.test(s)) {
    s = s.slice(1, -1).trim();
  }

  if (countChinese(s) < 2) return null;
  if (GENERIC_HEADINGS.has(s) || /(?:工作约定|协作约定|协作指引)$/.test(s)) return null;
  if (s === repoName) return null;

  // Keep concise for headers & card eyebrows
  if (s.length > 24) {
    const firstClause = s.split(/[：:，,;；]/)[0]?.trim();
    if (firstClause && countChinese(firstClause) >= 3 && firstClause.length <= 24) {
      s = firstClause;
    } else {
      s = `${s.slice(0, 22).trim()}…`;
    }
  }

  return s;
}

async function readHead(filePath: string): Promise<string | null> {
  try {
    const handle = await fs.open(filePath, "r");
    try {
      const buf = Buffer.alloc(MAX_READ_BYTES);
      const { bytesRead } = await handle.read(buf, 0, MAX_READ_BYTES, 0);
      return buf.subarray(0, bytesRead).toString("utf8");
    } finally {
      await handle.close();
    }
  } catch {
    return null;
  }
}

function extractFirstHeading(markdown: string): string | null {
  for (const rawLine of markdown.split("\n")) {
    const line = rawLine.trim();
    if (line.startsWith("# ")) {
      const text = line.slice(2).trim();
      if (text.length > 0) return text;
    }
  }
  return null;
}

async function detectChineseLabelFromDir(rootPath: string, repoName: string): Promise<string | null> {
  // Skip broad container directories such as ~/WebstormProjects
  if (!rootPath || path.basename(rootPath) === "WebstormProjects") {
    return null;
  }

  const mdCandidates = ["一页纸.md", "docs/一页纸.md", "README.md", "CLAUDE.md", "AGENTS.md"];
  for (const rel of mdCandidates) {
    const content = await readHead(path.join(rootPath, rel));
    if (!content) continue;
    const heading = extractFirstHeading(content);
    if (!heading) continue;
    const cleaned = cleanChineseLabel(heading, repoName);
    if (cleaned) return cleaned;
  }

  const pkgRaw = await readHead(path.join(rootPath, "package.json"));
  if (pkgRaw) {
    try {
      const parsed = JSON.parse(pkgRaw) as { description?: unknown };
      if (typeof parsed.description === "string") {
        const cleaned = cleanChineseLabel(parsed.description, repoName);
        if (cleaned) return cleaned;
      }
    } catch {
      // Ignore partial JSON if package.json > 2KB; try full read as fallback
      try {
        const full = await fs.readFile(path.join(rootPath, "package.json"), "utf8");
        const parsed = JSON.parse(full) as { description?: unknown };
        if (typeof parsed.description === "string") {
          const cleaned = cleanChineseLabel(parsed.description, repoName);
          if (cleaned) return cleaned;
        }
      } catch {
        // Ignore
      }
    }
  }

  const pyRaw = await readHead(path.join(rootPath, "pyproject.toml"));
  if (pyRaw) {
    const match = pyRaw.match(/^description\s*=\s*["']([^"']+)["']/m);
    if (match?.[1]) {
      const cleaned = cleanChineseLabel(match[1], repoName);
      if (cleaned) return cleaned;
    }
  }

  return null;
}

export class ProjectLabelsScanner {
  private cache: { at: number; data: ProjectLabelsResult } | null = null;

  async getLabels(paseo: Paseo): Promise<ProjectLabelsResult> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) {
      return this.cache.data;
    }

    const byId: Record<string, string> = {};
    const byName: Record<string, string> = {};

    try {
      const res = (await paseo.projects.list()) as { projects?: readonly ProjectSnapshotLike[] };
      const projects = res.projects ?? [];

      await Promise.allSettled(
        projects.map(async (proj) => {
          const displayName = proj.projectDisplayName?.trim() || "";
          const rootName = proj.projectRootPath ? path.basename(proj.projectRootPath) : "";
          const repoName = displayName || rootName;

          // If the project name itself is already Chinese (e.g. "公众号文章", "杂活"), no parenthetical needed
          if (HAS_CHINESE_RE.test(repoName)) {
            return;
          }

          let zhLabel: string | null = null;
          if (proj.projectCustomName && HAS_CHINESE_RE.test(proj.projectCustomName)) {
            zhLabel = proj.projectCustomName.trim();
          } else if (proj.projectRootPath) {
            zhLabel = await detectChineseLabelFromDir(proj.projectRootPath, repoName);
          }

          if (zhLabel) {
            byId[proj.projectId] = zhLabel;
            if (repoName) byName[repoName] = zhLabel;
            if (rootName && rootName !== repoName) byName[rootName] = zhLabel;
          }
        }),
      );
    } catch (err) {
      console.warn("[session-hub] Failed to scan project Chinese labels:", err);
    }

    const data: ProjectLabelsResult = { byId, byName };
    this.cache = { at: Date.now(), data };
    return data;
  }

  clear() {
    this.cache = null;
  }
}
