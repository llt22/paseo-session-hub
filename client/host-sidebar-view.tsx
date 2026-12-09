import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import {
  type AgentRef,
  type PluginHostSummary,
  type PluginSidebarViewProps,
  type ProjectRef,
  useAgent,
  useAgents,
  useHosts,
  usePaseo,
  useProjects,
  useRpc,
  useSettings,
  useWorkspace,
  useWorkspaces,
} from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { ALL_HOSTS_ID } from "../shared/constants";
import { getProjectLabels } from "../shared/contracts";
import { type HubPreferencesValues, hubPreferences } from "../shared/settings";

type StatusFilter = "all" | "running" | "attention";
type SidebarSortMode = "grouped" | "activity";
type ClassifiedStatus = "attention" | "running" | "idle" | "closed";

const HAS_CHINESE_RE = /[\u4e00-\u9fff]/;

const DEFAULT_SIDEBAR_PREFS: HubPreferencesValues = {
  selectedHostId: null,
  onlyMain: true,
  sortMode: "grouped",
  projectAliases: {},
  pinnedProjects: [],
  selectedProject: null,
  sidebarCollapsedHosts: [],
  sidebarCollapsedProjects: [],
  sidebarFocusCollapsed: false,
  sidebarSelectedHostId: null,
  sidebarSortMode: "grouped",
  sidebarOnlyMain: true,
};

function classifyAgentStatus(agent: PluginAgentSnapshot): ClassifiedStatus {
  if (agent.status === "closed") return "closed";
  if (
    agent.status === "error" ||
    agent.requiresAttention ||
    agent.attentionReason === "permission" ||
    agent.attentionReason === "error"
  ) {
    return "attention";
  }
  if (agent.status === "running" || agent.status === "initializing") {
    return "running";
  }
  return "idle";
}

function getAgentBadgeText(agent: PluginAgentSnapshot): string | null {
  const kind = classifyAgentStatus(agent);
  if (kind === "closed" || kind === "idle") return null;
  if (agent.attentionReason === "permission") return "待授权";
  if (agent.status === "error" || agent.attentionReason === "error") return "报错";
  if (kind === "attention") return "待查看";
  if (agent.status === "initializing") return "初始化";
  return "运行中";
}

function matchesStatusFilter(agent: PluginAgentSnapshot, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  return classifyAgentStatus(agent) === filter;
}

function formatCompactTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!ts || Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "刚刚";
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour}h`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day}d`;
  const date = new Date(ts);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function getAgentStatusColor(
  agent: PluginAgentSnapshot,
  colors: PluginSidebarViewProps["theme"]["colors"],
): string {
  const kind = classifyAgentStatus(agent);
  if (kind === "closed" || kind === "idle") return colors.foregroundMuted;
  if (agent.status === "error" || agent.attentionReason === "error") {
    return colors.statusDanger;
  }
  if (kind === "attention") return colors.statusWarning;
  return colors.statusSuccess;
}

function getHostStatusColor(
  status: PluginHostSummary["status"],
  colors: PluginSidebarViewProps["theme"]["colors"],
): string {
  if (status === "online") return colors.statusSuccess;
  if (status === "connecting") return colors.statusWarning;
  if (status === "error") return colors.statusDanger;
  return colors.foregroundMuted;
}

interface WorkspaceProjectMeta {
  readonly hostId: string;
  readonly projectKey: string;
  readonly projectId: string;
  readonly projectName: string;
}

interface AgentRowProps {
  readonly reference: AgentRef;
  readonly activeAgentKey: string | null;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly subtitle?: string | null;
  readonly childRefs?: readonly AgentRef[];
  readonly isChildrenExpanded?: boolean;
  readonly onToggleChildren?: () => void;
  readonly indented?: boolean;
}

function AgentRow({
  reference,
  activeAgentKey,
  navigation,
  theme,
  subtitle,
  childRefs,
  isChildrenExpanded,
  onToggleChildren,
  indented = false,
}: AgentRowProps) {
  const agent = useAgent(reference);
  const workspace = useWorkspace(agent?.workspace ?? "", (ws) => ({
    title: ws.title,
    name: ws.name,
  }));
  const paseo = usePaseo();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const handleArchivePress = useCallback(async () => {
    if (archiving) return;
    if (!confirmArchive) {
      setConfirmArchive(true);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => setConfirmArchive(false), 3000);
      return;
    }
    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    setArchiving(true);
    try {
      await paseo.agents.ref(reference).archive();
    } catch {
      setConfirmArchive(false);
    } finally {
      setArchiving(false);
    }
  }, [archiving, confirmArchive, paseo, reference]);

  if (!agent) return null;

  const isActive = activeAgentKey === reference.key;
  const kind = classifyAgentStatus(agent);
  const dotColor = getAgentStatusColor(agent, theme.colors);
  const isMutedDot = kind === "closed" || kind === "idle";
  const badgeText = getAgentBadgeText(agent);
  const rawTitle =
    agent.title?.trim() || workspace?.title?.trim() || workspace?.name || "未命名会话";
  const title = agent.parentAgent && !indented ? `↳ ${rawTitle}` : rawTitle;
  const timeText = formatCompactTime(agent.lastActivityAt);
  const childCount = childRefs?.length ?? 0;

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`打开会话 ${rawTitle}`}
        onPress={() => navigation.openAgent(reference)}
        style={({ pressed }) => [
          styles.agentRow,
          indented && styles.agentRowIndented,
          isActive && { backgroundColor: theme.colors.surface2 },
          pressed && !isActive && { backgroundColor: theme.colors.surface1 },
        ]}
      >
        <View
          style={[
            styles.statusDot,
            { backgroundColor: dotColor, opacity: isMutedDot ? 0.3 : 1 },
          ]}
        />

        <View style={styles.agentTextWrap}>
          <Text
            numberOfLines={1}
            style={[
              styles.agentTitle,
              {
                color: theme.colors.foreground,
                fontWeight: isActive || kind === "attention" ? "600" : "400",
              },
            ]}
          >
            {title}
          </Text>

          {subtitle || badgeText ? (
            <View style={styles.agentSubLine}>
              {badgeText ? (
                <Text style={[styles.statusBadge, { color: dotColor }]}>{badgeText}</Text>
              ) : null}
              {subtitle ? (
                <Text
                  numberOfLines={1}
                  style={[styles.agentSubtitle, { color: theme.colors.foregroundMuted }]}
                >
                  {subtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.agentRight}>
          {childCount > 0 && onToggleChildren ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isChildrenExpanded ? "收起子会话" : `展开 ${childCount} 个子会话`
              }
              onPress={(e) => {
                e.stopPropagation?.();
                onToggleChildren();
              }}
              hitSlop={4}
              style={[styles.childBadge, { backgroundColor: theme.colors.surface1 }]}
            >
              <Text style={[styles.childBadgeText, { color: theme.colors.foregroundMuted }]}>
                {isChildrenExpanded ? `▾${childCount}` : `+${childCount}`}
              </Text>
            </Pressable>
          ) : null}

          {isActive || confirmArchive ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmArchive ? "确认归档会话" : "归档会话"}
              onPress={(e) => {
                e.stopPropagation?.();
                void handleArchivePress();
              }}
              hitSlop={4}
              style={[
                styles.archivePill,
                {
                  backgroundColor: confirmArchive
                    ? theme.colors.statusDanger
                    : theme.colors.surface1,
                },
              ]}
            >
              <Text
                style={[
                  styles.archivePillText,
                  {
                    color: confirmArchive
                      ? theme.colors.accentForeground
                      : theme.colors.foregroundMuted,
                  },
                ]}
              >
                {archiving ? "…" : confirmArchive ? "确认归档" : "归档"}
              </Text>
            </Pressable>
          ) : timeText ? (
            <Text style={[styles.timeText, { color: theme.colors.foregroundMuted }]}>
              {timeText}
            </Text>
          ) : null}
        </View>
      </Pressable>

      {childCount > 0 && isChildrenExpanded && childRefs ? (
        <View style={[styles.childrenWrap, { borderLeftColor: theme.colors.border }]}>
          {childRefs.map((childRef) => (
            <AgentRow
              key={childRef.key}
              reference={childRef}
              activeAgentKey={activeAgentKey}
              navigation={navigation}
              theme={theme}
              indented
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

interface HostTabButtonProps {
  readonly host: PluginHostSummary;
  readonly selected: boolean;
  readonly onlyMain: boolean;
  readonly theme: PluginSidebarViewProps["theme"];
  readonly onSelect: () => void;
}

function HostTabButton({ host, selected, onlyMain, theme, onSelect }: HostTabButtonProps) {
  const hostFilter = useMemo(() => [host.serverId], [host.serverId]);
  const count = useAgents({
    hosts: hostFilter,
    where: (agent) => !agent.background && (!onlyMain || agent.parentAgent === null),
  }).length;
  const attentionCount = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      (!onlyMain || agent.parentAgent === null) &&
      classifyAgentStatus(agent) === "attention",
  }).length;
  const runningCount = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      (!onlyMain || agent.parentAgent === null) &&
      classifyAgentStatus(agent) === "running",
  }).length;

  const dotColor =
    attentionCount > 0
      ? theme.colors.statusWarning
      : runningCount > 0
        ? theme.colors.statusSuccess
        : getHostStatusColor(host.status, theme.colors);

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={`切换到主机 ${host.label}`}
      onPress={onSelect}
      style={[
        styles.hostTab,
        {
          backgroundColor: selected ? theme.colors.surface2 : theme.colors.surface1,
        },
      ]}
    >
      <View
        style={[
          styles.hostTabDot,
          { backgroundColor: dotColor, opacity: host.status === "online" ? 1 : 0.35 },
        ]}
      />
      <Text
        numberOfLines={1}
        style={[
          styles.hostTabText,
          {
            color: selected ? theme.colors.foreground : theme.colors.foregroundMuted,
            fontWeight: selected ? "600" : "400",
          },
        ]}
      >
        {host.label}
      </Text>
      {count > 0 ? (
        <Text style={[styles.hostTabCount, { color: theme.colors.foregroundMuted }]}>{count}</Text>
      ) : null}
    </Pressable>
  );
}

interface FlatAgentRowProps {
  readonly reference: AgentRef;
  readonly showHost: boolean;
  readonly hostLabel: string;
  readonly activeAgentKey: string | null;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly childRefs?: readonly AgentRef[];
  readonly isChildrenExpanded?: boolean;
  readonly onToggleChildren?: () => void;
  readonly formatProjectName: (projectId: string, projectName: string) => string;
}

function FlatAgentRow({
  reference,
  showHost,
  hostLabel,
  activeAgentKey,
  navigation,
  theme,
  childRefs,
  isChildrenExpanded,
  onToggleChildren,
  formatProjectName,
}: FlatAgentRowProps) {
  const agent = useAgent(reference);
  const workspace = useWorkspace(agent?.workspace ?? "", (ws) => ({
    projectId: ws.projectId,
    projectDisplayName: ws.projectDisplayName,
  }));

  if (!agent) return null;

  const projectLabel = workspace
    ? formatProjectName(workspace.projectId, workspace.projectDisplayName)
    : "";
  const subtitle = showHost
    ? projectLabel
      ? `${hostLabel} · ${projectLabel}`
      : hostLabel
    : projectLabel || null;

  return (
    <AgentRow
      reference={reference}
      activeAgentKey={activeAgentKey}
      navigation={navigation}
      theme={theme}
      subtitle={subtitle}
      childRefs={childRefs}
      isChildrenExpanded={isChildrenExpanded}
      onToggleChildren={onToggleChildren}
    />
  );
}

export function HostSessionsSidebarView({
  active,
  navigation,
  theme,
}: PluginSidebarViewProps) {
  const hosts = useHosts();
  const paseo = usePaseo();
  const prefs = useSettings(hubPreferences);
  const fetchProjectLabels = useRpc(getProjectLabels);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [expandedParents, setExpandedParents] = useState<ReadonlySet<string>>(() => new Set());
  const [confirmSweep, setConfirmSweep] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const sweepTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
    };
  }, []);

  const prefValues = prefs.status === "ready" ? prefs.values : DEFAULT_SIDEBAR_PREFS;

  const savePrefs = useCallback(
    (patch: Partial<HubPreferencesValues>) => {
      if (prefs.status !== "ready") return;
      void prefs.save({ ...prefs.values, ...patch }, prefs.revision).catch(() => {});
    },
    [prefs],
  );

  const { data: rpcProjectLabels } = useQuery({
    queryKey: ["session-hub", "project-labels"],
    queryFn: () => fetchProjectLabels({}),
    staleTime: 60_000,
    retry: false,
  });

  const formatProjectName = useCallback(
    (projectId: string, projectName: string): string => {
      const override = prefValues.projectAliases[projectName]?.trim();
      if (override) return override;
      if (HAS_CHINESE_RE.test(projectName)) return projectName;
      const fromId = rpcProjectLabels?.byId?.[projectId]?.trim();
      if (fromId) return fromId;
      const fromName = rpcProjectLabels?.byName?.[projectName]?.trim();
      if (fromName) return fromName;
      return projectName;
    },
    [prefValues.projectAliases, rpcProjectLabels],
  );

  const sortedHosts = useMemo(() => {
    return [...hosts].sort((a, b) => {
      const aOnline = a.status === "online" ? 0 : 1;
      const bOnline = b.status === "online" ? 0 : 1;
      return aOnline - bOnline;
    });
  }, [hosts]);

  const hostLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of hosts) {
      map.set(h.serverId, h.label);
    }
    return map;
  }, [hosts]);

  const selectedHostId = useMemo(() => {
    const saved = prefValues.sidebarSelectedHostId;
    if (!saved || saved === ALL_HOSTS_ID) return ALL_HOSTS_ID;
    if (hosts.some((h) => h.serverId === saved)) return saved;
    return ALL_HOSTS_ID;
  }, [hosts, prefValues.sidebarSelectedHostId]);

  const isAllHosts = selectedHostId === ALL_HOSTS_ID;
  const hostFilter = useMemo(
    () => (isAllHosts ? undefined : [selectedHostId]),
    [isAllHosts, selectedHostId],
  );

  const onlyMain = prefValues.sidebarOnlyMain;
  const sortMode: SidebarSortMode = prefValues.sidebarSortMode;
  const queryLower = searchQuery.trim().toLowerCase();

  const projectRefs = useProjects({ hosts: hostFilter });
  const workspaceGroups = useWorkspaces({
    hosts: hostFilter,
    where: (ws) => !ws.background,
    groupBy: (ws) => ({
      key: `${ws.hostId}\0${ws.project.key}\0${ws.projectId}\0${ws.projectDisplayName}`,
      title: ws.projectDisplayName,
    }),
  });

  const projectRefByKey = useMemo(() => {
    const map = new Map<string, ProjectRef>();
    for (const ref of projectRefs) {
      map.set(ref.key, ref);
    }
    return map;
  }, [projectRefs]);

  const workspaceMetaByKey = useMemo(() => {
    const map = new Map<string, WorkspaceProjectMeta>();
    for (const group of workspaceGroups) {
      const [hostId = "", projectKey = "", projectId = "", projectName = ""] =
        group.key.split("\0");
      for (const wsRef of group.items) {
        map.set(wsRef.key, {
          hostId,
          projectKey,
          projectId,
          projectName: projectName || group.title || "未命名项目",
        });
      }
    }
    return map;
  }, [workspaceGroups]);

  const allHostsTotalCount = useAgents({
    where: (agent) => !agent.background && (!onlyMain || agent.parentAgent === null),
  }).length;

  const scopedTotalCount = useAgents({
    hosts: hostFilter,
    where: (agent) => !agent.background && (!onlyMain || agent.parentAgent === null),
  }).length;

  const runningRefs = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      (!onlyMain || agent.parentAgent === null) &&
      classifyAgentStatus(agent) === "running",
    orderBy: ["lastActivityAt", "desc"],
  });

  const attentionRefs = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      (!onlyMain || agent.parentAgent === null) &&
      classifyAgentStatus(agent) === "attention",
    orderBy: ["lastActivityAt", "desc"],
  });

  const closedSubSessionRefs = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background && agent.parentAgent !== null && agent.status === "closed",
  });

  const childrenByParent = useAgents({
    hosts: hostFilter,
    where: (agent) => !agent.background && agent.parentAgent !== null,
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) => agent.parentAgent!.key,
  });

  const childrenMap = useMemo(() => {
    const map = new Map<string, readonly AgentRef[]>();
    for (const group of childrenByParent) {
      map.set(group.key, group.items);
    }
    return map;
  }, [childrenByParent]);

  const matchesSearch = useCallback(
    (agent: PluginAgentSnapshot): boolean => {
      if (!queryLower) return true;
      const hostLabel = (hostLabelMap.get(agent.hostId) ?? "").toLowerCase();
      if (hostLabel.includes(queryLower)) return true;
      const meta = workspaceMetaByKey.get(agent.workspace.key);
      const rawProject = meta ? meta.projectName.toLowerCase() : "";
      const displayProject = meta
        ? formatProjectName(meta.projectId, meta.projectName).toLowerCase()
        : "";
      const title = (agent.title ?? "").toLowerCase();
      const cwd = (agent.cwd ?? "").toLowerCase();
      return (
        title.includes(queryLower) ||
        rawProject.includes(queryLower) ||
        displayProject.includes(queryLower) ||
        cwd.includes(queryLower)
      );
    },
    [formatProjectName, hostLabelMap, queryLower, workspaceMetaByKey],
  );

  const flatAgentRefs = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      (!onlyMain || agent.parentAgent === null) &&
      matchesStatusFilter(agent, statusFilter) &&
      matchesSearch(agent),
    orderBy: ["lastActivityAt", "desc"],
  });

  const groupedByWorkspace = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      (!onlyMain || agent.parentAgent === null) &&
      matchesStatusFilter(agent, statusFilter) &&
      matchesSearch(agent),
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) => agent.workspace.key,
  });

  const pinnedSet = useMemo(() => new Set(prefValues.pinnedProjects), [prefValues.pinnedProjects]);
  const collapsedProjects = useMemo(
    () => new Set(prefValues.sidebarCollapsedProjects),
    [prefValues.sidebarCollapsedProjects],
  );

  const focusRefs = useMemo(() => {
    const seen = new Set<string>();
    const list: AgentRef[] = [];
    for (const ref of attentionRefs) {
      seen.add(ref.key);
      list.push(ref);
    }
    for (const ref of runningRefs) {
      if (!seen.has(ref.key)) {
        seen.add(ref.key);
        list.push(ref);
      }
    }
    return list;
  }, [attentionRefs, runningRefs]);

  const hasFilterOrSearch = statusFilter !== "all" || queryLower.length > 0;
  const showFocusSection =
    sortMode === "grouped" && !hasFilterOrSearch && focusRefs.length > 0;

  const focusKeySet = useMemo(
    () => (showFocusSection ? new Set(focusRefs.map((ref) => ref.key)) : null),
    [focusRefs, showFocusSection],
  );

  const projectBuckets = useMemo(() => {
    const map = new Map<
      string,
      {
        readonly bucketKey: string;
        readonly hostId: string;
        readonly hostLabel: string;
        readonly projectKey: string;
        readonly projectId: string;
        readonly projectName: string;
        readonly displayName: string;
        readonly projectRef: ProjectRef | null;
        readonly pinned: boolean;
        readonly agents: AgentRef[];
      }
    >();

    for (const wsGroup of groupedByWorkspace) {
      const visibleItems = focusKeySet
        ? wsGroup.items.filter((ref) => !focusKeySet.has(ref.key))
        : wsGroup.items;
      if (visibleItems.length === 0) continue;

      const meta = workspaceMetaByKey.get(wsGroup.key);
      const hostId = meta?.hostId ?? visibleItems[0]?.hostId ?? "";
      const projectKey = meta?.projectKey ?? `orphan:${wsGroup.key}`;
      const projectId = meta?.projectId ?? "";
      const projectName = meta?.projectName ?? "其他工作区";
      const bucketKey = `${hostId}::${projectName}`;

      let bucket = map.get(projectKey);
      if (!bucket) {
        const displayName = formatProjectName(projectId, projectName);
        const pinned = pinnedSet.has(bucketKey) || pinnedSet.has(projectName);
        bucket = {
          bucketKey,
          hostId,
          hostLabel: hostLabelMap.get(hostId) ?? hostId,
          projectKey,
          projectId,
          projectName,
          displayName,
          projectRef: projectRefByKey.get(projectKey) ?? null,
          pinned,
          agents: [],
        };
        map.set(projectKey, bucket);
      }

      for (const ref of visibleItems) {
        bucket.agents.push(ref);
      }
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return 0;
    });
    return list;
  }, [
    focusKeySet,
    formatProjectName,
    groupedByWorkspace,
    hostLabelMap,
    pinnedSet,
    projectRefByKey,
    workspaceMetaByKey,
  ]);

  const toggleProjectCollapsed = useCallback(
    (toggleKey: string) => {
      const next = collapsedProjects.has(toggleKey)
        ? prefValues.sidebarCollapsedProjects.filter((k) => k !== toggleKey)
        : [...prefValues.sidebarCollapsedProjects, toggleKey];
      savePrefs({ sidebarCollapsedProjects: next });
    },
    [collapsedProjects, prefValues.sidebarCollapsedProjects, savePrefs],
  );

  const toggleProjectPin = useCallback(
    (bucketKey: string, projectName: string) => {
      const isPinned = pinnedSet.has(bucketKey) || pinnedSet.has(projectName);
      const next = isPinned
        ? prefValues.pinnedProjects.filter((k) => k !== bucketKey && k !== projectName)
        : [bucketKey, ...prefValues.pinnedProjects];
      savePrefs({ pinnedProjects: next });
    },
    [pinnedSet, prefValues.pinnedProjects, savePrefs],
  );

  const toggleParent = useCallback((parentKey: string) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentKey)) next.delete(parentKey);
      else next.add(parentKey);
      return next;
    });
  }, []);

  const handleSweepSubSessions = useCallback(async () => {
    if (sweeping || closedSubSessionRefs.length === 0) return;
    if (!confirmSweep) {
      setConfirmSweep(true);
      if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
      sweepTimerRef.current = setTimeout(() => setConfirmSweep(false), 3500);
      return;
    }
    if (sweepTimerRef.current) clearTimeout(sweepTimerRef.current);
    setSweeping(true);
    try {
      await Promise.allSettled(
        closedSubSessionRefs.map((ref) => paseo.agents.ref(ref).archive()),
      );
    } finally {
      setSweeping(false);
      setConfirmSweep(false);
    }
  }, [closedSubSessionRefs, confirmSweep, paseo, sweeping]);

  const activeAgentKey = active.agent?.key ?? null;
  const hasNonDefaultOptions = sortMode !== "grouped" || !onlyMain;
  const showStatusBar =
    statusFilter !== "all" || runningRefs.length > 0 || attentionRefs.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surface0 }]}>
      {/* 顶部控制区：主机换行完整展示，不横向遮挡 */}
      <View style={[styles.topBar, { borderBottomColor: theme.colors.border }]}>
        {/* 1. 主机 Tab（自动换行平铺，每台主机完整可见） */}
        {sortedHosts.length > 1 ? (
          <View style={styles.hostTabsWrap}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: isAllHosts }}
              accessibilityLabel="切换到全部主机"
              onPress={() => savePrefs({ sidebarSelectedHostId: ALL_HOSTS_ID })}
              style={[
                styles.hostTab,
                {
                  backgroundColor: isAllHosts ? theme.colors.surface2 : theme.colors.surface1,
                },
              ]}
            >
              <Text
                style={[
                  styles.hostTabText,
                  {
                    color: isAllHosts ? theme.colors.foreground : theme.colors.foregroundMuted,
                    fontWeight: isAllHosts ? "600" : "400",
                  },
                ]}
              >
                全部
              </Text>
              <Text style={[styles.hostTabCount, { color: theme.colors.foregroundMuted }]}>
                {allHostsTotalCount}
              </Text>
            </Pressable>

            {sortedHosts.map((host) => (
              <HostTabButton
                key={host.serverId}
                host={host}
                selected={selectedHostId === host.serverId}
                onlyMain={onlyMain}
                theme={theme}
                onSelect={() => savePrefs({ sidebarSelectedHostId: host.serverId })}
              />
            ))}
          </View>
        ) : null}

        {/* 2. 搜索框 + 折叠选项按钮 */}
        <View style={styles.searchRow}>
          <View style={[styles.searchBox, { backgroundColor: theme.colors.surface1 }]}>
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="搜索会话或项目..."
              placeholderTextColor={theme.colors.foregroundMuted}
              style={[styles.searchInput, { color: theme.colors.foreground }]}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {searchQuery.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空搜索"
                onPress={() => setSearchQuery("")}
                hitSlop={6}
                style={styles.clearBtn}
              >
                <Text style={[styles.clearBtnText, { color: theme.colors.foregroundMuted }]}>
                  ×
                </Text>
              </Pressable>
            ) : null}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="视图选项"
            onPress={() => setOptionsOpen((v) => !v)}
            style={[
              styles.optionsToggleBtn,
              {
                backgroundColor: optionsOpen ? theme.colors.surface2 : theme.colors.surface1,
              },
            ]}
          >
            <Text
              style={[
                styles.optionsToggleText,
                {
                  color:
                    optionsOpen || hasNonDefaultOptions
                      ? theme.colors.foreground
                      : theme.colors.foregroundMuted,
                },
              ]}
            >
              ⋯
            </Text>
            {hasNonDefaultOptions && !optionsOpen ? (
              <View style={[styles.optionsDot, { backgroundColor: theme.colors.accent }]} />
            ) : null}
          </Pressable>
        </View>

        {/* 3. 状态快筛（有运行中/需处理或已筛选时展示） */}
        {showStatusBar ? (
          <View style={styles.filterRow}>
            {(
              [
                { id: "all", label: "全部", count: scopedTotalCount, dot: null },
                {
                  id: "running",
                  label: "运行中",
                  count: runningRefs.length,
                  dot: theme.colors.statusSuccess,
                },
                {
                  id: "attention",
                  label: "需处理",
                  count: attentionRefs.length,
                  dot: theme.colors.statusWarning,
                },
              ] as const
            ).map((item) => {
              const selected = statusFilter === item.id;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`筛选 ${item.label}`}
                  onPress={() => setStatusFilter(item.id)}
                  style={[
                    styles.filterTab,
                    selected && { backgroundColor: theme.colors.surface2 },
                  ]}
                >
                  {item.dot ? (
                    <View style={[styles.pillDot, { backgroundColor: item.dot }]} />
                  ) : null}
                  <Text
                    style={[
                      styles.filterTabText,
                      {
                        color: selected ? theme.colors.foreground : theme.colors.foregroundMuted,
                        fontWeight: selected ? "600" : "400",
                      },
                    ]}
                  >
                    {item.count > 0 || item.id === "all"
                      ? `${item.label} ${item.count}`
                      : item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* 4. 展开的视图选项面板（平时收起不占空间） */}
        {optionsOpen ? (
          <View style={[styles.optionsPanel, { backgroundColor: theme.colors.surface1 }]}>
            <View style={styles.optionRow}>
              <Text style={[styles.optionLabel, { color: theme.colors.foregroundMuted }]}>
                排序
              </Text>
              <View style={styles.optionPills}>
                {(
                  [
                    { id: "grouped", label: "按项目" },
                    { id: "activity", label: "按时间" },
                  ] as const
                ).map((opt) => {
                  const selected = sortMode === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => savePrefs({ sidebarSortMode: opt.id })}
                      style={[
                        styles.optionPill,
                        selected && { backgroundColor: theme.colors.surface2 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionPillText,
                          {
                            color: selected
                              ? theme.colors.foreground
                              : theme.colors.foregroundMuted,
                            fontWeight: selected ? "600" : "400",
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.optionRow}>
              <Text style={[styles.optionLabel, { color: theme.colors.foregroundMuted }]}>
                范围
              </Text>
              <View style={styles.optionPills}>
                {(
                  [
                    { value: true, label: "仅主线" },
                    { value: false, label: "全部会话" },
                  ] as const
                ).map((opt) => {
                  const selected = onlyMain === opt.value;
                  return (
                    <Pressable
                      key={opt.label}
                      onPress={() => savePrefs({ sidebarOnlyMain: opt.value })}
                      style={[
                        styles.optionPill,
                        selected && { backgroundColor: theme.colors.surface2 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.optionPillText,
                          {
                            color: selected
                              ? theme.colors.foreground
                              : theme.colors.foregroundMuted,
                            fontWeight: selected ? "600" : "400",
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {closedSubSessionRefs.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSweepSubSessions()}
                style={[
                  styles.sweepRowBtn,
                  {
                    backgroundColor: confirmSweep
                      ? theme.colors.statusDanger
                      : theme.colors.surface2,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sweepRowText,
                    {
                      color: confirmSweep
                        ? theme.colors.accentForeground
                        : theme.colors.foreground,
                    },
                  ]}
                >
                  {sweeping
                    ? "正在归档已结束子会话..."
                    : confirmSweep
                      ? `再次点击确认归档 ${closedSubSessionRefs.length} 个已结束子会话`
                      : `清理 ${closedSubSessionRefs.length} 个已结束子会话`}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* 列表主体 */}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {/* 置顶焦点区：仅真正的需处理与运行中 */}
        {showFocusSection ? (
          <View style={styles.sectionBlock}>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                savePrefs({ sidebarFocusCollapsed: !prefValues.sidebarFocusCollapsed })
              }
              style={styles.sectionHeader}
            >
              <Text style={[styles.chevron, { color: theme.colors.foregroundMuted }]}>
                {prefValues.sidebarFocusCollapsed ? "▸" : "▾"}
              </Text>
              <Text style={[styles.sectionTitle, { color: theme.colors.foregroundMuted }]}>
                需处理与运行中
              </Text>
              <Text style={[styles.sectionCount, { color: theme.colors.foregroundMuted }]}>
                {focusRefs.length}
              </Text>
            </Pressable>

            {!prefValues.sidebarFocusCollapsed ? (
              <View style={styles.sectionList}>
                {focusRefs.map((ref) => (
                  <FlatAgentRow
                    key={`focus:${ref.key}`}
                    reference={ref}
                    showHost={isAllHosts}
                    hostLabel={hostLabelMap.get(ref.hostId) ?? ref.hostId}
                    activeAgentKey={activeAgentKey}
                    navigation={navigation}
                    theme={theme}
                    childRefs={onlyMain ? childrenMap.get(ref.key) : undefined}
                    isChildrenExpanded={expandedParents.has(ref.key)}
                    onToggleChildren={() => toggleParent(ref.key)}
                    formatProjectName={formatProjectName}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 模式 A：按项目分组 */}
        {sortMode === "grouped" ? (
          projectBuckets.length === 0 ? (
            <Text style={[styles.emptyHint, { color: theme.colors.foregroundMuted }]}>
              {hasFilterOrSearch ? "没有匹配的会话" : "当前主机暂无活跃会话"}
            </Text>
          ) : (
            projectBuckets.map((bucket) => {
              const toggleKey = `${bucket.hostId}::${bucket.projectKey}`;
              const isCollapsed = !hasFilterOrSearch && collapsedProjects.has(toggleKey);

              return (
                <View key={bucket.projectKey} style={styles.sectionBlock}>
                  <View style={styles.projectHeaderRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${isCollapsed ? "展开" : "折叠"}项目 ${bucket.displayName}，长按可置顶`}
                      onPress={() => toggleProjectCollapsed(toggleKey)}
                      onLongPress={() => toggleProjectPin(bucket.bucketKey, bucket.projectName)}
                      style={styles.projectHeaderMain}
                    >
                      <Text style={[styles.chevron, { color: theme.colors.foregroundMuted }]}>
                        {isCollapsed ? "▸" : "▾"}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.projectName, { color: theme.colors.foregroundMuted }]}
                      >
                        {bucket.pinned ? `★ ${bucket.displayName}` : bucket.displayName}
                      </Text>
                      {isAllHosts && bucket.hostLabel ? (
                        <Text
                          numberOfLines={1}
                          style={[styles.projectHostTag, { color: theme.colors.foregroundMuted }]}
                        >
                          {bucket.hostLabel}
                        </Text>
                      ) : null}
                      <Text style={[styles.sectionCount, { color: theme.colors.foregroundMuted }]}>
                        {bucket.agents.length}
                      </Text>
                    </Pressable>

                    {bucket.projectRef ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`在 ${bucket.displayName} 中新建工作区`}
                        onPress={() => navigation.openProject(bucket.projectRef!)}
                        hitSlop={6}
                        style={({ pressed }) => [
                          styles.newWsBtn,
                          pressed && { backgroundColor: theme.colors.surface2 },
                        ]}
                      >
                        <Text style={[styles.newWsText, { color: theme.colors.foregroundMuted }]}>
                          +
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {!isCollapsed ? (
                    <View style={styles.sectionList}>
                      {bucket.agents.map((agentRef) => (
                        <AgentRow
                          key={agentRef.key}
                          reference={agentRef}
                          activeAgentKey={activeAgentKey}
                          navigation={navigation}
                          theme={theme}
                          childRefs={onlyMain ? childrenMap.get(agentRef.key) : undefined}
                          isChildrenExpanded={expandedParents.has(agentRef.key)}
                          onToggleChildren={() => toggleParent(agentRef.key)}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })
          )
        ) : /* 模式 B：按时间平铺 */
        flatAgentRefs.length === 0 ? (
          <Text style={[styles.emptyHint, { color: theme.colors.foregroundMuted }]}>
            {hasFilterOrSearch ? "没有匹配的会话" : "当前主机暂无活跃会话"}
          </Text>
        ) : (
          <View style={[styles.sectionList, styles.flatTopSpacing]}>
            {flatAgentRefs.map((ref) => (
              <FlatAgentRow
                key={ref.key}
                reference={ref}
                showHost={isAllHosts}
                hostLabel={hostLabelMap.get(ref.hostId) ?? ref.hostId}
                activeAgentKey={activeAgentKey}
                navigation={navigation}
                theme={theme}
                childRefs={onlyMain ? childrenMap.get(ref.key) : undefined}
                isChildrenExpanded={expandedParents.has(ref.key)}
                onToggleChildren={() => toggleParent(ref.key)}
                formatProjectName={formatProjectName}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
  },
  topBar: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  hostTabsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  hostTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    height: 26,
    borderRadius: 7,
  },
  hostTabDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  hostTabText: {
    fontSize: 12,
    lineHeight: 16,
  },
  hostTabCount: {
    fontSize: 11,
    lineHeight: 14,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    height: 32,
    borderRadius: 8,
    paddingHorizontal: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  clearBtn: {
    paddingLeft: 6,
  },
  clearBtnText: {
    fontSize: 15,
    lineHeight: 17,
  },
  optionsToggleBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  optionsToggleText: {
    fontSize: 16,
    lineHeight: 18,
    fontWeight: "600",
  },
  optionsDot: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  filterTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    height: 26,
    borderRadius: 6,
  },
  pillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  filterTabText: {
    fontSize: 12,
    lineHeight: 16,
  },
  optionsPanel: {
    borderRadius: 8,
    padding: 8,
    gap: 8,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  optionLabel: {
    fontSize: 12,
  },
  optionPills: {
    flexDirection: "row",
    gap: 4,
  },
  optionPill: {
    paddingHorizontal: 8,
    height: 24,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  optionPillText: {
    fontSize: 12,
  },
  sweepRowBtn: {
    height: 28,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  sweepRowText: {
    fontSize: 12,
    fontWeight: "500",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 6,
    paddingBottom: 24,
  },
  sectionBlock: {
    marginTop: 10,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    height: 28,
    paddingHorizontal: 12,
    gap: 6,
  },
  sectionTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  sectionCount: {
    fontSize: 11,
  },
  sectionList: {
    gap: 2,
    paddingTop: 2,
  },
  flatTopSpacing: {
    paddingTop: 6,
  },
  chevron: {
    fontSize: 10,
    width: 10,
    textAlign: "center",
  },
  emptyHint: {
    fontSize: 13,
    paddingHorizontal: 16,
    paddingVertical: 20,
  },
  projectHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 10,
  },
  projectHeaderMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    height: 28,
    paddingLeft: 12,
    paddingRight: 6,
    gap: 6,
  },
  projectName: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  projectHostTag: {
    fontSize: 11,
    maxWidth: 72,
    opacity: 0.75,
  },
  newWsBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  newWsText: {
    fontSize: 15,
    lineHeight: 17,
    fontWeight: "400",
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 34,
    paddingVertical: 6,
    paddingLeft: 14,
    paddingRight: 10,
    gap: 9,
    borderRadius: 8,
    marginHorizontal: 8,
  },
  agentRowIndented: {
    paddingLeft: 10,
    minHeight: 30,
    paddingVertical: 5,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  agentTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  agentTitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  agentSubLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  statusBadge: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "500",
  },
  agentSubtitle: {
    flex: 1,
    fontSize: 11,
    lineHeight: 14,
  },
  agentRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  childBadge: {
    paddingHorizontal: 6,
    height: 20,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  childBadgeText: {
    fontSize: 11,
    lineHeight: 13,
  },
  timeText: {
    fontSize: 11,
  },
  archivePill: {
    paddingHorizontal: 7,
    height: 22,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  archivePillText: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: "500",
  },
  childrenWrap: {
    marginLeft: 22,
    borderLeftWidth: StyleSheet.hairlineWidth,
    paddingLeft: 4,
    marginTop: 2,
    marginBottom: 4,
    gap: 2,
  },
});
