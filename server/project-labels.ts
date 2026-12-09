import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { ProjectLabel } from "../shared/contracts";

type Paseo = PluginHandlerContext["paseo"];

const CACHE_TTL_MS = 60_000;
const MAX_HEAD_BYTES = 4096;
const MAX_PACKAGE_JSON_BYTES = 64 * 1024;
const MAX_LABEL_LENGTH = 24;

/** Files read, in order, from each project root. Only the first few KB of each file are read. */
const MARKDOWN_CANDIDATES = ["一页纸.md", "docs/一页纸.md", "README.md"] as const;

const HAS_CJK_RE = /[一-鿿]/;
const CJK_GLOBAL_RE = /[一-鿿]/g;
const GENERIC_LABELS = new Set(["介绍", "简介", "概览", "概述", "说明", "使用说明", "目录结构", "项目", "工具", "系统"]);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function countCjk(value: string): number {
  return value.match(CJK_GLOBAL_RE)?.length ?? 0;
}

/**
 * Turns a markdown heading or package description into a short Chinese project label,
 * or returns null when the text carries no useful Chinese name.
 */
export function cleanChineseLabel(raw: string, repoName: string): string | null {
  let label = raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_~]/g, "")
    .trim();
  if (!HAS_CJK_RE.test(label)) return null;

  if (repoName) {
    const prefix = new RegExp(`^${escapeRegExp(repoName)}(?![A-Za-z0-9_])\\s*[：:·—\\-/]?\\s*`, "i");
    const stripped = label.replace(prefix, "").trim();
    if (stripped !== label) {
      if (!HAS_CJK_RE.test(stripped) || GENERIC_LABELS.has(stripped)) return null;
      label = stripped;
    }
  }

  label = label.replace(/^(?:项目名称|项目)\s*[：:]\s*/, "").trim();
  // Trailing "(2024-05 …)" notes or "(english-name)" repeats add nothing to a label.
  label = label.replace(/[（(](?:[^）)]*\d{4}[-/]\d{1,2}[^）)]*|[A-Za-z0-9\s._-]+)[）)]\s*$/, "").trim();

  // "Brand — 中文说明" keeps the Chinese side.
  const dashParts = label.split(/\s+[—–-]{1,2}\s+/);
  if (dashParts.length >= 2 && !HAS_CJK_RE.test(dashParts[0]!) && HAS_CJK_RE.test(dashParts[1]!)) {
    label = dashParts.slice(1).join(" · ").trim();
  }

  label = label.replace(/^\d+[.、]\s*/, "").trim();
  if (/^[（(].+[）)]$/.test(label)) label = label.slice(1, -1).trim();

  if (countCjk(label) < 2 || GENERIC_LABELS.has(label) || label === repoName) return null;

  if (label.length > MAX_LABEL_LENGTH) {
    const firstClause = label.split(/[：:，,;；。]/)[0]?.trim();
    label =
      firstClause && countCjk(firstClause) >= 3 && firstClause.length <= MAX_LABEL_LENGTH
        ? firstClause
        : `${label.slice(0, MAX_LABEL_LENGTH - 2).trim()}…`;
  }
  return label;
}

/** The first level-1 ATX heading outside fenced code blocks. */
export function extractFirstHeading(markdown: string): string | null {
  let fence: string | null = null;
  for (const rawLine of markdown.split("\n")) {
    const line = rawLine.trim();
    const fenceMatch = /^(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1]!.charAt(0);
      if (fence === null) fence = marker;
      else if (fence === marker) fence = null;
      continue;
    }
    if (fence !== null) continue;
    if (line.startsWith("# ")) {
      const text = line.slice(2).trim();
      if (text) return text;
    }
  }
  return null;
}

async function readHead(filePath: string, maxBytes: number): Promise<string | null> {
  let handle: fs.FileHandle | null = null;
  try {
    handle = await fs.open(filePath, "r");
    const buffer = Buffer.alloc(maxBytes);
    const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0);
    return buffer.subarray(0, bytesRead).toString("utf8");
  } catch {
    // Missing or unreadable files are expected: most projects have only some candidates.
    return null;
  } finally {
    await handle?.close();
  }
}

async function detectLabel(rootPath: string, repoName: string): Promise<string | null> {
  for (const rel of MARKDOWN_CANDIDATES) {
    const content = await readHead(path.join(rootPath, rel), MAX_HEAD_BYTES);
    const heading = content ? extractFirstHeading(content) : null;
    const label = heading ? cleanChineseLabel(heading, repoName) : null;
    if (label) return label;
  }

  const pkg = await readHead(path.join(rootPath, "package.json"), MAX_PACKAGE_JSON_BYTES);
  if (pkg) {
    try {
      const description = (JSON.parse(pkg) as { description?: unknown }).description;
      const label = typeof description === "string" ? cleanChineseLabel(description, repoName) : null;
      if (label) return label;
    } catch {
      // A package.json larger than the read limit or with invalid JSON has no usable description.
    }
  }

  const pyproject = await readHead(path.join(rootPath, "pyproject.toml"), MAX_HEAD_BYTES);
  const pyDescription = pyproject?.match(/^description\s*=\s*["']([^"']+)["']/m)?.[1];
  return pyDescription ? cleanChineseLabel(pyDescription, repoName) : null;
}

/**
 * Reads short Chinese names for this host's projects from their README-like files.
 * Results are cached for a minute and concurrent callers share one scan.
 */
export class ProjectLabelsScanner {
  private cache: { at: number; labels: ProjectLabel[] } | null = null;
  private inFlight: Promise<ProjectLabel[]> | null = null;

  getLabels(paseo: Paseo): Promise<ProjectLabel[]> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) {
      return Promise.resolve(this.cache.labels);
    }
    if (!this.inFlight) {
      this.inFlight = this.scan(paseo)
        .then((labels) => {
          this.cache = { at: Date.now(), labels };
          return labels;
        })
        .finally(() => {
          this.inFlight = null;
        });
    }
    return this.inFlight;
  }

  clear(): void {
    this.cache = null;
  }

  private async scan(paseo: Paseo): Promise<ProjectLabel[]> {
    const { projects } = await paseo.projects.list();
    const results = await Promise.all(
      projects.map(async (project): Promise<ProjectLabel | null> => {
        const rootPath = project.projectRootPath ?? "";
        const repoName = project.projectDisplayName?.trim() || (rootPath ? path.basename(rootPath) : "");
        // A project whose name is already Chinese needs no second name.
        if (HAS_CJK_RE.test(repoName)) return null;

        const custom = project.projectCustomName?.trim();
        const label =
          custom && HAS_CJK_RE.test(custom) ? custom : rootPath ? await detectLabel(rootPath, repoName) : null;
        return label ? { projectId: project.projectId, rootPath, label } : null;
      }),
    );
    return results.filter((item): item is ProjectLabel => item !== null);
  }
}
