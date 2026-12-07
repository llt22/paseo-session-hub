import type {
  AttentionKind,
  FilterTab,
  HubStats,
  MainlineEntry,
  ProjectBucket,
  SessionDiff,
  SessionStatus,
  SortMode,
  UnifiedSession,
} from "../shared/types";
import type { PaseoApiLike } from "./observation";

const PAGE_LIMIT = 200;
const MAX_PAGES = 10;
const PARENT_AGENT_ID_LABEL = "paseo.parent-agent-id";
const MAIN_LABEL = "paseo.main";
const OPEN_TAB_PREFIX = "paseo.open-agent-tab.";
const MAX_PARENT_DEPTH = 12;

export const STATUS_WEIGHT: Record<SessionStatus, number> = {
  attention: 400,
  running: 300,
  idle: 200,
  closed: 100,
};

export type DisplayRow =
  | {
      readonly type: "section";
      readonly key: string;
      readonly projectBucketId?: string;
      readonly projectName?: string;
      readonly title: string;
      readonly count: number;
      readonly runningCount: number;
      readonly attentionCount: number;
      readonly isPinned?: boolean;
      readonly isSingleBucket?: boolean;
    }
  | {
      readonly type: "grid";
      readonly key: string;
      readonly items: readonly MainlineEntry[];
      readonly showProjectOnCard: boolean;
    };

interface RawAgentSnapshot {
  id: string;
  workspaceId?: string | null;
  provider?: string;
  model?: string | null;
  title?: string | null;
  status?: string;
  cwd?: string | null;
  requiresAttention?: boolean;
  attentionReason?: string | null;
  attentionTimestamp?: string | null;
  pendingPermissions?: readonly unknown[];
  parentAgentId?: string | null;
  labels?: Record<string, string>;
  updatedAt?: string;
  createdAt?: string;
  diffStat?: { additions?: number; deletions?: number } | null;
}

interface RawAgentEntry {
  agent: RawAgentSnapshot;
  project?: {
    projectId?: string;
    projectName?: string;
    workspaceName?: string | null;
  };
}

interface RawWorkspaceSummary {
  id: string;
  projectId: string;
  projectDisplayName: string;
  name: string;
  pinnedAt?: string | null;
  diffStat?: { additions?: number; deletions?: number } | null;
}

function computeAttentionKind(agent: RawAgentSnapshot): AttentionKind {
  const permissions = agent.pendingPermissions ?? [];
  if (permissions.length > 0) return "permission";
  if (agent.status === "error" || agent.attentionReason === "error") return "error";
  if (agent.requiresAttention) return "finished";
  return null;
}

function computeSessionStatus(agent: RawAgentSnapshot): SessionStatus {
  if (agent.status === "closed") return "closed";
  const permissions = agent.pendingPermissions ?? [];
  if (agent.requiresAttention || agent.status === "error" || permissions.length > 0) {
    return "attention";
  }
  if (agent.status === "running" || agent.status === "initializing") {
    return "running";
  }
  return "idle";
}

function computeStateText(agent: RawAgentSnapshot): string {
  const permissions = agent.pendingPermissions ?? [];
  if (permissions.length > 0) {
    return permissions.length === 1 ? "等待授权" : `${permissions.length} 项授权`;
  }
  if (agent.status === "error") return "执行错误";
  if (agent.requiresAttention) {
    const reason = agent.attentionReason?.trim();
    if (!reason || reason === "finished") return "待查看";
    return reason;
  }
  if (agent.status === "initializing") return "初始化";
  if (agent.status === "running") return "运行中";
  if (agent.status === "closed") return "已休眠";
  return "空闲";
}

function parseTime(isoString?: string | null, fallback: number = Date.now()): number {
  if (!isoString) return fallback;
  const parsed = Date.parse(isoString);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function extractProjectName(entry: RawAgentEntry, workspace?: RawWorkspaceSummary): string {
  const fromProject = entry.project?.projectName?.trim();
  if (fromProject && fromProject.length > 0) return fromProject;

  const fromWorkspace = workspace?.projectDisplayName?.trim();
  if (fromWorkspace && fromWorkspace.length > 0) return fromWorkspace;

  if (entry.agent.cwd) {
    const cleaned = entry.agent.cwd.replace(/\/+$/, "");
    const parts = cleaned.split("/");
    const last = parts[parts.length - 1];
    if (last && last !== "~" && last !== "." && last !== "") return last;
  }

  return "default";
}

function stripMainSuffix(title: string): string {
  const stripped = title.replace(/\s*[·•]\s*主\s*$/, "").trim();
  return stripped.length > 0 ? stripped : title;
}

export function normalizeSession(
  entry: RawAgentEntry,
  workspacesMap: ReadonlyMap<string, RawWorkspaceSummary>,
  serverId: string,
  serverLabel: string,
): UnifiedSession {
  const { agent, project } = entry;
  const workspace = agent.workspaceId ? workspacesMap.get(agent.workspaceId) : undefined;
  const status = computeSessionStatus(agent);
  const attentionKind = computeAttentionKind(agent);
  const stateText = computeStateText(agent);

  const rawTitle = agent.title?.trim();
  const title = rawTitle && rawTitle.length > 0 ? rawTitle : `会话 ${agent.id.slice(0, 7)}`;

  const labels = agent.labels ?? {};
  const isMain =
    labels[MAIN_LABEL] === "1" ||
    labels[MAIN_LABEL] === "true" ||
    /(?:^|\s|[·•])主$/.test(title);
  const displayTitle = isMain ? stripMainSuffix(title) : title;
  const isOpenTab = Object.keys(labels).some(
    (key) => key.startsWith(OPEN_TAB_PREFIX) && labels[key] === "true",
  );

  const projectName = extractProjectName(entry, workspace);
  const projectId = project?.projectId || workspace?.projectId || projectName;

  const diff: SessionDiff = {
    additions: agent.diffStat?.additions ?? workspace?.diffStat?.additions ?? 0,
    deletions: agent.diffStat?.deletions ?? workspace?.diffStat?.deletions ?? 0,
  };

  const parentAgentId = agent.parentAgentId || labels[PARENT_AGENT_ID_LABEL] || null;

  return {
    id: agent.id,
    serverId,
    serverLabel,
    title,
    displayTitle,
    isMain,
    isOpenTab,
    workspaceId: agent.workspaceId ?? "",
    workspaceName: project?.workspaceName?.trim() || workspace?.name || projectName,
    projectId,
    projectName,
    status,
    attentionKind,
    pendingPermissionsCount: (agent.pendingPermissions ?? []).length,
    stateText,
    provider: agent.provider ?? "unknown",
    model: agent.model ?? null,
    updatedAt: parseTime(agent.updatedAt),
    createdAt: parseTime(agent.createdAt),
    waitingSince: agent.attentionTimestamp ? parseTime(agent.attentionTimestamp) : null,
    diff,
    isPinned: Boolean(workspace?.pinnedAt),
    parentAgentId,
  };
}

export interface FetchHostOptions {
  readonly onProgress?: (sessions: readonly UnifiedSession[]) => void;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export async function fetchSingleHostSessions(
  api: PaseoApiLike,
  serverId: string,
  serverLabel: string,
  options: FetchHostOptions = {},
): Promise<readonly UnifiedSession[]> {
  const { onProgress, signal, timeoutMs } = options;
  const requestOptions = {
    ...(signal ? { signal } : {}),
    ...(timeoutMs ? { timeout: timeoutMs } : {}),
  };

  const fetchPage = (cursor?: string) =>
    api.agents.list({
      ...requestOptions,
      sort: [{ key: "updated_at", direction: "desc" }],
      page: { limit: PAGE_LIMIT, ...(cursor ? { cursor } : {}) },
    });

  const [firstPage, workspacesRes] = await Promise.all([
    fetchPage(),
    api.workspaces.list(requestOptions),
  ]);

  const workspacesMap = new Map<string, RawWorkspaceSummary>();
  for (const ws of (workspacesRes.entries ?? []) as unknown as RawWorkspaceSummary[]) {
    workspacesMap.set(ws.id, ws);
  }

  const sessions: UnifiedSession[] = [];
  let res = firstPage;
  for (let page = 0; ; page += 1) {
    for (const entry of (res.entries ?? []) as unknown as RawAgentEntry[]) {
      sessions.push(normalizeSession(entry, workspacesMap, serverId, serverLabel));
    }
    const cursor = res.pageInfo?.hasMore ? (res.pageInfo.nextCursor ?? undefined) : undefined;
    if (!cursor || page + 1 >= MAX_PAGES) break;
    onProgress?.(sessions);
    res = await fetchPage(cursor);
  }

  return sessions;
}

function sessionKey(serverId: string, id: string): string {
  return `${serverId}:${id}`;
}

function compareChildren(a: UnifiedSession, b: UnifiedSession): number {
  const aUrgent = a.attentionKind === "permission" || a.attentionKind === "error" ? 1 : 0;
  const bUrgent = b.attentionKind === "permission" || b.attentionKind === "error" ? 1 : 0;
  if (aUrgent !== bUrgent) return bUrgent - aUrgent;

  const aRun = a.status === "running" ? 1 : 0;
  const bRun = b.status === "running" ? 1 : 0;
  if (aRun !== bRun) return bRun - aRun;

  return b.updatedAt - a.updatedAt;
}

function entryTierWeight(entry: MainlineEntry): number {
  if (entry.effectiveStatus === "attention") {
    return entry.effectiveAttentionKind === "permission" || entry.effectiveAttentionKind === "error"
      ? 400
      : 200;
  }
  if (entry.effectiveStatus === "running") return 300;
  if (entry.effectiveStatus === "idle") return 150;
  return 100;
}

function compareEntries(a: MainlineEntry, b: MainlineEntry): number {
  const diff = entryTierWeight(b) - entryTierWeight(a);
  if (diff !== 0) return diff;
  return b.latestActivityAt - a.latestActivityAt;
}

/**
 * Collapses derived child sessions under their nearest main-session (or active root) ancestor.
 * - Sessions marked `isMain` ALWAYS stay roots (even if they carry `parentAgentId` from handoff/fork).
 * - Non-main sessions whose parent is missing/archived remain independent roots so they are never lost.
 * - Child `finished` attention does NOT bubble up as `attention`; only `permission` / `error` bubble.
 */
export function buildMainlines(sessions: readonly UnifiedSession[]): readonly MainlineEntry[] {
  const byKey = new Map<string, UnifiedSession>();
  for (const s of sessions) {
    byKey.set(sessionKey(s.serverId, s.id), s);
  }

  const resolveRootKey = (session: UnifiedSession): string => {
    const selfKey = sessionKey(session.serverId, session.id);
    if (session.isMain || !session.parentAgentId) return selfKey;

    const visited = new Set<string>([selfKey]);
    let current: UnifiedSession = session;

    for (let depth = 0; depth < MAX_PARENT_DEPTH; depth += 1) {
      if (!current.parentAgentId) break;
      const parentKey = sessionKey(current.serverId, current.parentAgentId);
      if (visited.has(parentKey)) break;
      const parent = byKey.get(parentKey);
      if (!parent) break;

      visited.add(parentKey);
      if (parent.isMain) return parentKey;
      current = parent;
    }

    return sessionKey(current.serverId, current.id);
  };

  const childrenByRoot = new Map<string, UnifiedSession[]>();
  const roots: UnifiedSession[] = [];

  for (const s of sessions) {
    const selfKey = sessionKey(s.serverId, s.id);
    const rootKey = resolveRootKey(s);
    if (rootKey === selfKey) {
      roots.push(s);
    } else {
      const list = childrenByRoot.get(rootKey) ?? [];
      list.push(s);
      childrenByRoot.set(rootKey, list);
    }
  }

  const entries: MainlineEntry[] = roots.map((root) => {
    const rootKey = sessionKey(root.serverId, root.id);
    const children = (childrenByRoot.get(rootKey) ?? []).sort(compareChildren);

    let childRunningCount = 0;
    let childAttentionCount = 0;
    let childUrgentTarget: UnifiedSession | null = null;
    let latestActivityAt = root.updatedAt;

    for (const child of children) {
      if (child.updatedAt > latestActivityAt) {
        latestActivityAt = child.updatedAt;
      }
      if (child.status === "running") {
        childRunningCount += 1;
      }
      if (child.attentionKind === "permission" || child.attentionKind === "error") {
        childAttentionCount += 1;
        if (!childUrgentTarget) childUrgentTarget = child;
      }
    }

    // Mainline's own attentionKind only stays attention if permission/error OR explicit non-child finished
    const rootIsUrgent = root.attentionKind === "permission" || root.attentionKind === "error";
    const rootNeedsAttention = root.status === "attention";

    let effectiveStatus: SessionStatus = root.status;
    let effectiveAttentionKind: AttentionKind = root.attentionKind;
    let attentionTarget: UnifiedSession | null = null;

    if (rootIsUrgent) {
      effectiveStatus = "attention";
      effectiveAttentionKind = root.attentionKind;
      attentionTarget = root;
    } else if (childUrgentTarget) {
      effectiveStatus = "attention";
      effectiveAttentionKind = childUrgentTarget.attentionKind;
      attentionTarget = childUrgentTarget;
    } else if (rootNeedsAttention) {
      effectiveStatus = "attention";
      effectiveAttentionKind = root.attentionKind;
      attentionTarget = root;
    } else if (root.status === "running" || childRunningCount > 0) {
      effectiveStatus = "running";
      effectiveAttentionKind = null;
    }

    return {
      id: rootKey,
      session: root,
      children,
      matchedChildren: [],
      effectiveStatus,
      effectiveAttentionKind,
      childRunningCount,
      childAttentionCount,
      attentionTarget,
      latestActivityAt,
    };
  });

  return entries.sort(compareEntries);
}

/**
 * Unfolded entries for "全部会话" mode when user turns off `仅主线`.
 */
export function buildFlatEntries(sessions: readonly UnifiedSession[]): readonly MainlineEntry[] {
  return sessions
    .map((session): MainlineEntry => {
      // Even in flat view, don't let child "finished" hijack attention status
      const isChild = !session.isMain && Boolean(session.parentAgentId);
      const suppressedFinished = isChild && session.attentionKind === "finished";
      const effectiveStatus: SessionStatus = suppressedFinished ? "idle" : session.status;
      const effectiveAttentionKind: AttentionKind = suppressedFinished ? null : session.attentionKind;
      return {
        id: sessionKey(session.serverId, session.id),
        session,
        children: [],
        matchedChildren: [],
        effectiveStatus,
        effectiveAttentionKind,
        childRunningCount: 0,
        childAttentionCount: 0,
        attentionTarget: effectiveStatus === "attention" ? session : null,
        latestActivityAt: session.updatedAt,
      };
    })
    .sort(compareEntries);
}

export function getStaleSubSessions(sessions: readonly UnifiedSession[]): readonly UnifiedSession[] {
  return sessions.filter(
    (s) =>
      !s.isMain &&
      Boolean(s.parentAgentId) &&
      !s.isPinned &&
      s.status === "closed" &&
      s.pendingPermissionsCount === 0,
  );
}

export function computeHubStats(
  entries: readonly MainlineEntry[],
  allSessions: readonly UnifiedSession[],
): HubStats {
  let mainCount = 0;
  let running = 0;
  let attention = 0;

  for (const e of entries) {
    if (e.session.isMain) mainCount += 1;
    if (e.effectiveStatus === "running") running += 1;
    if (e.effectiveStatus === "attention") attention += 1;
  }

  return {
    total: entries.length,
    mainCount,
    running,
    attention,
    staleSubCount: getStaleSubSessions(allSessions).length,
  };
}

function sessionMatchesQuery(s: UnifiedSession, q: string): boolean {
  return (
    s.title.toLowerCase().includes(q) ||
    s.projectName.toLowerCase().includes(q) ||
    s.workspaceName.toLowerCase().includes(q) ||
    s.serverLabel.toLowerCase().includes(q) ||
    s.id.toLowerCase().includes(q) ||
    (s.model !== null && s.model.toLowerCase().includes(q)) ||
    s.provider.toLowerCase().includes(q) ||
    s.stateText.toLowerCase().includes(q)
  );
}

export function filterEntries(
  entries: readonly MainlineEntry[],
  query: string,
  tab: FilterTab,
): readonly MainlineEntry[] {
  const normalizedQuery = query.trim().toLowerCase();
  const result: MainlineEntry[] = [];

  for (const entry of entries) {
    if (tab !== "all" && entry.effectiveStatus !== tab) {
      continue;
    }

    if (normalizedQuery.length === 0) {
      result.push(entry);
      continue;
    }

    const rootMatches = sessionMatchesQuery(entry.session, normalizedQuery);
    const matchedChildren = entry.children.filter((c) => sessionMatchesQuery(c, normalizedQuery));

    if (rootMatches || matchedChildren.length > 0) {
      result.push({
        ...entry,
        matchedChildren,
      });
    }
  }

  return result;
}

export function projectBucketKey(
  session: UnifiedSession,
  showHostInGroupName: boolean,
): string {
  const rawProject = (session.projectName || "其他项目").trim();
  return showHostInGroupName ? `${session.serverId}:${rawProject}` : rawProject;
}

export function isBucketPinned(
  bucket: Pick<ProjectBucket, "projectId" | "projectName">,
  pinnedSet: ReadonlySet<string>,
): boolean {
  return pinnedSet.has(bucket.projectId) || pinnedSet.has(bucket.projectName);
}

export function buildProjectBuckets(
  entries: readonly MainlineEntry[],
  showHostInGroupName: boolean = false,
  pinnedProjects: readonly string[] = [],
): readonly ProjectBucket[] {
  const pinnedSet = new Set(pinnedProjects);
  const map = new Map<
    string,
    {
      projectId: string;
      projectName: string;
      serverId: string;
      serverLabel: string;
      entries: MainlineEntry[];
      runningCount: number;
      attentionCount: number;
      lastUpdatedAt: number;
    }
  >();

  for (const entry of entries) {
    const rawProject = (entry.session.projectName || "其他项目").trim();
    const key = projectBucketKey(entry.session, showHostInGroupName);

    let bucket = map.get(key);
    if (!bucket) {
      bucket = {
        projectId: key,
        projectName: rawProject,
        serverId: entry.session.serverId,
        serverLabel: entry.session.serverLabel,
        entries: [],
        runningCount: 0,
        attentionCount: 0,
        lastUpdatedAt: entry.latestActivityAt,
      };
      map.set(key, bucket);
    }

    bucket.entries.push(entry);
    if (entry.effectiveStatus === "running") bucket.runningCount += 1;
    if (entry.effectiveStatus === "attention") bucket.attentionCount += 1;
    if (entry.latestActivityAt > bucket.lastUpdatedAt) {
      bucket.lastUpdatedAt = entry.latestActivityAt;
    }
  }

  for (const bucket of map.values()) {
    bucket.entries.sort(compareEntries);
  }

  return Array.from(map.values()).sort((a, b) => {
    const aPinned = isBucketPinned(a, pinnedSet) ? 1 : 0;
    const bPinned = isBucketPinned(b, pinnedSet) ? 1 : 0;
    if (aPinned !== bPinned) return bPinned - aPinned;

    const aWeight = a.attentionCount * 1000 + a.runningCount * 500;
    const bWeight = b.attentionCount * 1000 + b.runningCount * 500;
    if (aWeight !== bWeight) return bWeight - aWeight;
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });
}

function chunkIntoGridRows(
  entries: readonly MainlineEntry[],
  columns: number,
  prefix: string,
  showProjectOnCard: boolean,
): DisplayRow[] {
  const cols = Math.max(1, columns);
  const rows: DisplayRow[] = [];
  for (let i = 0; i < entries.length; i += cols) {
    const slice = entries.slice(i, i + cols);
    rows.push({
      type: "grid",
      key: `${prefix}:r:${slice[0]?.id ?? i}`,
      items: slice,
      showProjectOnCard,
    });
  }
  return rows;
}

/**
 * Produces a flat virtualizable list of section headers and multi-column grid rows.
 * Urgent attention entries are surfaced in their own top section using the exact same
 * card grid (and excluded from lower sections so nothing duplicates).
 * Single-entry projects are merged into a compact grid so wide screens stay balanced.
 */
export function buildDisplayRows(
  buckets: readonly ProjectBucket[],
  filteredEntries: readonly MainlineEntry[],
  sortMode: SortMode,
  columns: number,
  promoteAttentionSection: boolean = false,
  pinnedProjects: readonly string[] = [],
): readonly DisplayRow[] {
  if (sortMode === "activity") {
    const sorted = [...filteredEntries].sort((a, b) => b.latestActivityAt - a.latestActivityAt);
    return chunkIntoGridRows(sorted, columns, "activity", true);
  }

  const pinnedSet = new Set(pinnedProjects);
  const rows: DisplayRow[] = [];
  const promotedIds = new Set<string>();

  if (promoteAttentionSection) {
    const runningEntries = filteredEntries
      .filter((e) => e.effectiveStatus === "running")
      .sort((a, b) => b.latestActivityAt - a.latestActivityAt);
    if (runningEntries.length > 0) {
      for (const e of runningEntries) promotedIds.add(e.id);
      rows.push({
        type: "section",
        key: "sec:__running__",
        title: "运行中",
        count: runningEntries.length,
        runningCount: runningEntries.length,
        attentionCount: 0,
      });
      rows.push(...chunkIntoGridRows(runningEntries, columns, "sec:__running__", true));
    }

    const attentionEntries = filteredEntries
      .filter((e) => e.effectiveStatus === "attention")
      .sort(compareEntries);
    if (attentionEntries.length > 0) {
      for (const e of attentionEntries) promotedIds.add(e.id);
      rows.push({
        type: "section",
        key: "sec:__attention__",
        title: "需处理",
        count: attentionEntries.length,
        runningCount: 0,
        attentionCount: attentionEntries.length,
      });
      rows.push(...chunkIntoGridRows(attentionEntries, columns, "sec:__attention__", true));
    }
  }

  const pinnedBuckets: ProjectBucket[] = [];
  const multiBuckets: ProjectBucket[] = [];
  const singleEntries: MainlineEntry[] = [];

  for (const bucket of buckets) {
    const remaining =
      promotedIds.size > 0
        ? bucket.entries.filter((e) => !promotedIds.has(e.id))
        : bucket.entries;
    if (remaining.length === 0) continue;

    const pinned = isBucketPinned(bucket, pinnedSet);
    const updatedBucket: ProjectBucket = {
      ...bucket,
      entries: remaining,
      runningCount: remaining.filter((e) => e.effectiveStatus === "running").length,
      attentionCount: remaining.filter((e) => e.effectiveStatus === "attention").length,
      lastUpdatedAt: remaining.reduce(
        (maxAt, entry) => Math.max(maxAt, entry.latestActivityAt),
        0,
      ),
    };

    if (pinned) {
      pinnedBuckets.push(updatedBucket);
    } else if (remaining.length === 1) {
      singleEntries.push(remaining[0]);
    } else {
      multiBuckets.push(updatedBucket);
    }
  }

  multiBuckets.sort((a, b) => b.lastUpdatedAt - a.lastUpdatedAt);
  singleEntries.sort(compareEntries);

  for (const bucket of pinnedBuckets) {
    rows.push({
      type: "section",
      key: `sec:${bucket.projectId}`,
      projectBucketId: bucket.projectId,
      projectName: bucket.projectName,
      title: bucket.projectName,
      count: bucket.entries.length,
      runningCount: bucket.runningCount,
      attentionCount: bucket.attentionCount,
      isPinned: true,
    });
    rows.push(...chunkIntoGridRows(bucket.entries, columns, `sec:${bucket.projectId}`, false));
  }

  for (const bucket of multiBuckets) {
    rows.push({
      type: "section",
      key: `sec:${bucket.projectId}`,
      projectBucketId: bucket.projectId,
      projectName: bucket.projectName,
      title: bucket.projectName,
      count: bucket.entries.length,
      runningCount: bucket.runningCount,
      attentionCount: bucket.attentionCount,
      isPinned: false,
    });
    rows.push(...chunkIntoGridRows(bucket.entries, columns, `sec:${bucket.projectId}`, false));
  }

  if (singleEntries.length > 0) {
    let runningCount = 0;
    let attentionCount = 0;
    for (const entry of singleEntries) {
      if (entry.effectiveStatus === "running") runningCount += 1;
      if (entry.effectiveStatus === "attention") attentionCount += 1;
    }
    rows.push({
      type: "section",
      key: "sec:__single_projects__",
      title: "单主线项目",
      count: singleEntries.length,
      runningCount,
      attentionCount,
      isSingleBucket: true,
    });
    rows.push(...chunkIntoGridRows(singleEntries, columns, "sec:__single_projects__", true));
  }

  return rows;
}

/**
 * 单个项目标签下的卡片行：只保留属于该项目的条目，不再分组，直接铺成网格。
 * 「按时间」按最近活动排序，「按项目」沿用项目内的默认排序（需处理、运行中优先）。
 */
export function buildSingleProjectRows(
  filteredEntries: readonly MainlineEntry[],
  bucketKey: string,
  showHostInGroupName: boolean,
  sortMode: SortMode,
  columns: number,
): readonly DisplayRow[] {
  const entries = filteredEntries.filter(
    (e) => projectBucketKey(e.session, showHostInGroupName) === bucketKey,
  );
  const sorted =
    sortMode === "activity"
      ? [...entries].sort((a, b) => b.latestActivityAt - a.latestActivityAt)
      : [...entries].sort(compareEntries);
  return chunkIntoGridRows(sorted, columns, `proj:${bucketKey}`, false);
}
