import type { ProjectRef } from "@getpaseo/plugin/client";
import { type ClassifiedStatus, isActiveStatus } from "./agents";
import { isProjectPinned, projectPrefKey } from "./keys";
import type { Mainline } from "./topology";

export type { Mainline };

/** 「最近活跃」层最多展示的普通项目数（活跃或含当前会话的项目不受限）。 */
export const RECENT_PROJECT_LIMIT = 6;
/** 每个项目默认展示的主线行数。 */
export const PROJECT_ROW_LIMIT = 5;
/** 按时间排列时每次展示的行数。 */
export const FLAT_PAGE_SIZE = 30;

export interface WorkspaceProjectMeta {
  readonly hostId: string;
  readonly projectKey: string;
  readonly projectName: string;
  /** 工作区显示名；null 表示默认工作区（main/master 或与项目同名）。 */
  readonly workspaceLabel: string | null;
  readonly isWorktree: boolean;
  /** 原生侧边栏的工作区类型图标：本地 checkout 用 Monitor，worktree 用 FolderGit2，其余用 Folder。 */
  readonly icon: string;
}

/** 项目内一个工作区分组：只在项目的主线分布在多个工作区时出现。 */
export interface WorkspaceGroup {
  readonly workspaceKey: string;
  /** null 表示默认工作区。 */
  readonly label: string | null;
  readonly isWorktree: boolean;
  readonly icon: string;
  readonly mainlines: readonly Mainline[];
}

export interface ProjectBucket {
  /** 偏好 key，也是 React key：hostId::projectKey。 */
  readonly prefKey: string;
  readonly hostId: string;
  readonly projectKey: string;
  /** 项目显示名；孤儿桶（找不到工作区元数据）为 null。 */
  readonly projectName: string | null;
  readonly projectRef: ProjectRef | null;
  readonly pinned: boolean;
  readonly hasActive: boolean;
  readonly hasCurrent: boolean;
  /** 折叠角标用：子行里最紧急的状态。 */
  readonly topStatus: ClassifiedStatus;
  readonly topIsError: boolean;
  readonly mainlines: readonly Mainline[];
  /** 主线来自多个工作区时，每个工作区的标签；只有一个工作区时为 null（不显示分组）。 */
  readonly workspaces: ReadonlyMap<string, Pick<WorkspaceGroup, "label" | "isWorktree" | "icon">> | null;
}

export interface BucketTiers {
  readonly pinned: readonly ProjectBucket[];
  readonly recent: readonly ProjectBucket[];
  readonly older: readonly ProjectBucket[];
}

const GROUP_SEP = "\0";

const DEFAULT_WORKSPACE_NAMES = new Set(["main", "master"]);

export function workspaceGroupKey(ws: {
  readonly hostId: string;
  readonly project: { readonly key: string };
  readonly projectDisplayName: string;
  readonly kind: string;
  readonly name: string;
  readonly title: string | null;
}): string {
  const label = ws.title?.trim() || ws.name.trim();
  const isDefault = !label || DEFAULT_WORKSPACE_NAMES.has(label.toLowerCase()) || label === ws.projectDisplayName;
  return [ws.hostId, ws.project.key, ws.projectDisplayName, ws.kind, isDefault ? "" : label].join(GROUP_SEP);
}

export function decodeWorkspaceGroupKey(key: string): WorkspaceProjectMeta {
  const [hostId = "", projectKey = "", projectName = "", kind = "", label = ""] = key.split(GROUP_SEP);
  return {
    hostId,
    projectKey,
    projectName,
    workspaceLabel: label || null,
    isWorktree: kind === "worktree",
    icon: workspaceIcon(kind),
  };
}

function workspaceIcon(kind: string): string {
  if (kind === "worktree") return "FolderGit2";
  if (kind === "local_checkout") return "Monitor";
  return "Folder";
}

/**
 * 按工作区切分可见行。分组按组内第一行出现的先后排列；行已按最近活动降序，
 * 所以最活跃的工作区在最上面。
 */
export function groupByWorkspace(
  rows: readonly Mainline[],
  workspaces: ReadonlyMap<string, Pick<WorkspaceGroup, "label" | "isWorktree" | "icon">>,
): WorkspaceGroup[] {
  const groups = new Map<string, Mainline[]>();
  for (const row of rows) {
    const list = groups.get(row.workspaceKey);
    if (list) list.push(row);
    else groups.set(row.workspaceKey, [row]);
  }
  return [...groups].map(([workspaceKey, mainlines]) => {
    const info = workspaces.get(workspaceKey);
    return {
      workspaceKey,
      label: info?.label ?? null,
      isWorktree: info?.isWorktree ?? false,
      icon: info?.icon ?? "Folder",
      mainlines,
    };
  });
}

const STATUS_RANK: Record<ClassifiedStatus, number> = {
  attention: 3,
  running: 2,
  idle: 1,
  closed: 0,
};

interface MutableBucket {
  prefKey: string;
  hostId: string;
  projectKey: string;
  projectName: string | null;
  projectRef: ProjectRef | null;
  pinned: boolean;
  hasActive: boolean;
  hasCurrent: boolean;
  topStatus: ClassifiedStatus;
  topIsError: boolean;
  mainlines: Mainline[];
  workspaces: Map<string, Pick<WorkspaceGroup, "label" | "isWorktree" | "icon">>;
}

export function bucketizeMainlines(input: {
  readonly mainlines: readonly Mainline[];
  readonly workspaceMeta: ReadonlyMap<string, WorkspaceProjectMeta>;
  readonly projectRefs: ReadonlyMap<string, ProjectRef>;
  readonly pinned: ReadonlySet<string>;
  readonly activeRootRefKey: string | null;
  /** 搜索或只看活跃时不分「最近 / 更早」。 */
  readonly flatten: boolean;
}): BucketTiers {
  const map = new Map<string, MutableBucket>();
  // mainlines 已按子树最近活动降序，桶的先后即项目的最近活跃顺序。
  for (const item of input.mainlines) {
    const meta = input.workspaceMeta.get(item.workspaceKey);
    const hostId = meta?.hostId ?? item.hostId;
    const projectKey = meta?.projectKey ?? `orphan:${item.workspaceKey}`;
    const prefKey = projectPrefKey(hostId, projectKey);
    let bucket = map.get(prefKey);
    if (!bucket) {
      const projectName = meta ? meta.projectName : null;
      bucket = {
        prefKey,
        hostId,
        projectKey,
        projectName,
        projectRef: input.projectRefs.get(projectKey) ?? null,
        pinned: isProjectPinned(input.pinned, hostId, projectKey, projectName),
        hasActive: false,
        hasCurrent: false,
        topStatus: "closed",
        topIsError: false,
        mainlines: [],
        workspaces: new Map(),
      };
      map.set(prefKey, bucket);
    }
    bucket.mainlines.push(item);
    if (!bucket.workspaces.has(item.workspaceKey)) {
      bucket.workspaces.set(item.workspaceKey, {
        label: meta?.workspaceLabel ?? null,
        isWorktree: meta?.isWorktree ?? false,
        icon: meta?.icon ?? "Folder",
      });
    }
    if (isActiveStatus(item.status)) bucket.hasActive = true;
    if (item.ref.key === input.activeRootRefKey) bucket.hasCurrent = true;
    if (
      STATUS_RANK[item.status] > STATUS_RANK[bucket.topStatus] ||
      (item.status === "attention" && item.isError && !bucket.topIsError)
    ) {
      bucket.topStatus = item.status;
      bucket.topIsError = item.isError;
    }
  }

  const pinned: ProjectBucket[] = [];
  const regular: ProjectBucket[] = [];
  for (const { workspaces, ...rest } of map.values()) {
    const bucket: ProjectBucket = { ...rest, workspaces: workspaces.size > 1 ? workspaces : null };
    (bucket.pinned ? pinned : regular).push(bucket);
  }
  if (input.flatten) return { pinned, recent: regular, older: [] };

  const recent: ProjectBucket[] = [];
  const older: ProjectBucket[] = [];
  let plainRecent = 0;
  for (const bucket of regular) {
    if (bucket.hasActive || bucket.hasCurrent) {
      recent.push(bucket);
    } else if (plainRecent < RECENT_PROJECT_LIMIT) {
      recent.push(bucket);
      plainRecent += 1;
    } else {
      older.push(bucket);
    }
  }
  return { pinned, recent, older };
}

/** 项目内可见行：前 N 行，加上活跃行与当前会话所在行。 */
export function limitProjectRows(
  mainlines: readonly Mainline[],
  activeRootRefKey: string | null,
  expanded: boolean,
): { readonly visible: readonly Mainline[]; readonly hiddenCount: number } {
  if (expanded || mainlines.length <= PROJECT_ROW_LIMIT) {
    return { visible: mainlines, hiddenCount: 0 };
  }
  const visible = mainlines.filter(
    (item, index) =>
      index < PROJECT_ROW_LIMIT || isActiveStatus(item.status) || item.ref.key === activeRootRefKey,
  );
  return { visible, hiddenCount: mainlines.length - visible.length };
}

const PROJECT_BADGE_COLORS = [
  "#7a6aa8", // violet
  "#3d7ea6", // sky
  "#388068", // emerald
  "#a4673a", // orange
  "#b05c80", // pink
  "#6a70b8", // indigo
  "#368080", // teal
  "#b06260", // red
  "#8f7838", // amber
  "#5179b0", // blue
] as const;

/** 原生项目身份色：hash = (hash*31 + charCode) >>> 0，对 10 取模。 */
export function projectBadgeColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return PROJECT_BADGE_COLORS[hash % PROJECT_BADGE_COLORS.length]!;
}

export function projectInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : "P";
}
