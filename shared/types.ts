export type SessionStatus = "running" | "attention" | "idle" | "closed";

export type AttentionKind = "permission" | "error" | "finished" | null;

export type FilterTab = "all" | "running" | "attention";

export type SortMode = "grouped" | "activity";

export interface SessionDiff {
  readonly additions: number;
  readonly deletions: number;
}

export interface UnifiedSession {
  readonly id: string;
  readonly serverId: string;
  readonly serverLabel: string;
  readonly title: string;
  readonly displayTitle: string;
  readonly isMain: boolean;
  readonly isOpenTab: boolean;
  readonly workspaceId: string;
  readonly workspaceName: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly status: SessionStatus;
  readonly attentionKind: AttentionKind;
  readonly pendingPermissionsCount: number;
  readonly stateText: string;
  readonly provider: string;
  readonly model: string | null;
  readonly updatedAt: number;
  readonly createdAt: number;
  readonly waitingSince: number | null;
  readonly diff: SessionDiff;
  readonly isPinned: boolean;
  readonly parentAgentId: string | null;
}

export interface MainlineEntry {
  readonly id: string;
  readonly session: UnifiedSession;
  readonly children: readonly UnifiedSession[];
  readonly matchedChildren: readonly UnifiedSession[];
  readonly effectiveStatus: SessionStatus;
  readonly effectiveAttentionKind: AttentionKind;
  readonly childRunningCount: number;
  readonly childAttentionCount: number;
  readonly attentionTarget: UnifiedSession | null;
  readonly latestActivityAt: number;
}

export interface ProjectBucket {
  readonly projectId: string;
  readonly projectName: string;
  readonly serverId: string;
  readonly serverLabel: string;
  readonly entries: readonly MainlineEntry[];
  readonly runningCount: number;
  readonly attentionCount: number;
  readonly lastUpdatedAt: number;
}

export interface HubStats {
  readonly total: number;
  readonly mainCount: number;
  readonly running: number;
  readonly attention: number;
  readonly staleSubCount: number;
}
