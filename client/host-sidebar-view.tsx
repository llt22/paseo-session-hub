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
import { getProjectLabels } from "../shared/contracts";
import { type HubPreferencesValues, hubPreferences } from "../shared/settings";

type StatusFilter = "all" | "running" | "attention";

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
};

function isRunningAgent(agent: PluginAgentSnapshot): boolean {
  return agent.status === "running" || agent.status === "initializing";
}

function isAttentionAgent(agent: PluginAgentSnapshot): boolean {
  return (
    agent.status === "error" ||
    agent.requiresAttention ||
    agent.attentionReason === "permission" ||
    agent.attentionReason === "error"
  );
}

function matchesStatusFilter(agent: PluginAgentSnapshot, filter: StatusFilter): boolean {
  if (filter === "running") return isRunningAgent(agent);
  if (filter === "attention") return isAttentionAgent(agent);
  return true;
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
  if (agent.status === "error" || agent.attentionReason === "error") {
    return colors.statusDanger;
  }
  if (agent.requiresAttention || agent.attentionReason === "permission") {
    return colors.statusWarning;
  }
  if (isRunningAgent(agent)) {
    return colors.statusSuccess;
  }
  return colors.foregroundMuted;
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
  const dotColor = getAgentStatusColor(agent, theme.colors);
  const isMutedDot =
    !isRunningAgent(agent) && !isAttentionAgent(agent) && agent.status !== "error";
  const title = agent.title?.trim() || workspace?.title?.trim() || workspace?.name || "未命名会话";
  const timeText = formatCompactTime(agent.lastActivityAt);
  const childCount = childRefs?.length ?? 0;

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`打开会话 ${title}`}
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
            { backgroundColor: dotColor, opacity: isMutedDot ? 0.35 : 1 },
          ]}
        />
        <View style={styles.agentTextWrap}>
          <Text
            numberOfLines={1}
            style={[
              styles.agentTitle,
              {
                color: theme.colors.foreground,
                fontWeight: isActive || isAttentionAgent(agent) ? "600" : "400",
              },
            ]}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text
              numberOfLines={1}
              style={[styles.agentSubtitle, { color: theme.colors.foregroundMuted }]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>

        {childCount > 0 && onToggleChildren ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isChildrenExpanded ? "收起子会话" : `展开 ${childCount} 个子会话`}
            onPress={(e) => {
              e.stopPropagation?.();
              onToggleChildren();
            }}
            style={[
              styles.childBadge,
              {
                borderColor: theme.colors.border,
                backgroundColor: isChildrenExpanded ? theme.colors.surface2 : theme.colors.surface1,
              },
            ]}
          >
            <Text style={[styles.childBadgeText, { color: theme.colors.foregroundMuted }]}>
              {isChildrenExpanded ? `▾${childCount}` : `+${childCount}`}
            </Text>
          </Pressable>
        ) : null}

        {timeText ? (
          <Text style={[styles.timeText, { color: theme.colors.foregroundMuted }]}>{timeText}</Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={confirmArchive ? "确认归档会话" : "归档会话"}
          onPress={(e) => {
            e.stopPropagation?.();
            void handleArchivePress();
          }}
          hitSlop={4}
          style={[
            styles.archiveBtn,
            confirmArchive && {
              backgroundColor: theme.colors.statusDanger,
              paddingHorizontal: 5,
            },
          ]}
        >
          <Text
            style={[
              styles.archiveBtnText,
              {
                color: confirmArchive ? theme.colors.accentForeground : theme.colors.foregroundMuted,
              },
            ]}
          >
            {archiving ? "…" : confirmArchive ? "归档" : "×"}
          </Text>
        </Pressable>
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

interface FocusAgentRowProps {
  readonly reference: AgentRef;
  readonly hostLabel: string;
  readonly activeAgentKey: string | null;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly formatProjectName: (projectId: string, projectName: string) => string;
}

function FocusAgentRow({
  reference,
  hostLabel,
  activeAgentKey,
  navigation,
  theme,
  formatProjectName,
}: FocusAgentRowProps) {
  const agent = useAgent(reference);
  const workspace = useWorkspace(agent?.workspace ?? "", (ws) => ({
    projectId: ws.projectId,
    projectDisplayName: ws.projectDisplayName,
  }));

  if (!agent) return null;

  const projectLabel = workspace
    ? formatProjectName(workspace.projectId, workspace.projectDisplayName)
    : "";
  const subtitle = projectLabel ? `${hostLabel} · ${projectLabel}` : hostLabel;

  return (
    <AgentRow
      reference={reference}
      activeAgentKey={activeAgentKey}
      navigation={navigation}
      theme={theme}
      subtitle={subtitle}
    />
  );
}

interface HostSectionProps {
  readonly host: PluginHostSummary;
  readonly statusFilter: StatusFilter;
  readonly searchQuery: string;
  readonly collapsed: boolean;
  readonly collapsedProjects: ReadonlySet<string>;
  readonly pinnedProjects: ReadonlySet<string>;
  readonly expandedParents: ReadonlySet<string>;
  readonly activeAgentKey: string | null;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly formatProjectName: (projectId: string, projectName: string) => string;
  readonly onToggleHost: (hostId: string) => void;
  readonly onToggleProject: (projectToggleKey: string) => void;
  readonly onToggleParent: (parentKey: string) => void;
}

function HostSection({
  host,
  statusFilter,
  searchQuery,
  collapsed,
  collapsedProjects,
  pinnedProjects,
  expandedParents,
  activeAgentKey,
  navigation,
  theme,
  formatProjectName,
  onToggleHost,
  onToggleProject,
  onToggleParent,
}: HostSectionProps) {
  const hostFilter = useMemo(() => [host.serverId], [host.serverId]);
  const queryLower = searchQuery.trim().toLowerCase();
  const hostNameMatches = queryLower.length > 0 && host.label.toLowerCase().includes(queryLower);

  const projectRefs = useProjects({ hosts: hostFilter });
  const workspaceGroups = useWorkspaces({
    hosts: hostFilter,
    where: (ws) => !ws.background,
    groupBy: (ws) => ({
      key: `${ws.project.key}\0${ws.projectId}\0${ws.projectDisplayName}`,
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
      const [projectKey = "", projectId = "", projectName = ""] = group.key.split("\0");
      for (const wsRef of group.items) {
        map.set(wsRef.key, {
          projectKey,
          projectId,
          projectName: projectName || group.title || "未命名项目",
        });
      }
    }
    return map;
  }, [workspaceGroups]);

  const mainlineByWorkspace = useAgents({
    hosts: hostFilter,
    where: (agent) => {
      if (agent.background || agent.parentAgent !== null) return false;
      if (!matchesStatusFilter(agent, statusFilter)) return false;
      if (!queryLower || hostNameMatches) return true;
      const meta = workspaceMetaByKey.get(agent.workspace.key);
      const displayProject = meta
        ? formatProjectName(meta.projectId, meta.projectName).toLowerCase()
        : "";
      const title = (agent.title ?? "").toLowerCase();
      const cwd = (agent.cwd ?? "").toLowerCase();
      return (
        title.includes(queryLower) ||
        displayProject.includes(queryLower) ||
        cwd.includes(queryLower)
      );
    },
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) => agent.workspace.key,
  });

  const childrenByParent = useAgents({
    hosts: hostFilter,
    where: (agent) => !agent.background && agent.parentAgent !== null,
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) => agent.parentAgent!.key,
  });

  const runningCount = useAgents({
    hosts: hostFilter,
    where: (agent) => !agent.background && !agent.parentAgent && isRunningAgent(agent),
  }).length;

  const attentionCount = useAgents({
    hosts: hostFilter,
    where: (agent) => !agent.background && !agent.parentAgent && isAttentionAgent(agent),
  }).length;

  const childrenMap = useMemo(() => {
    const map = new Map<string, readonly AgentRef[]>();
    for (const group of childrenByParent) {
      map.set(group.key, group.items);
    }
    return map;
  }, [childrenByParent]);

  const { projectBuckets, totalMainlines } = useMemo(() => {
    const bucketMap = new Map<
      string,
      {
        readonly projectKey: string;
        readonly projectId: string;
        readonly projectName: string;
        readonly displayName: string;
        readonly projectRef: ProjectRef | null;
        readonly pinned: boolean;
        readonly agents: AgentRef[];
      }
    >();

    let total = 0;
    for (const wsGroup of mainlineByWorkspace) {
      const meta = workspaceMetaByKey.get(wsGroup.key) ?? {
        projectKey: `orphan:${wsGroup.key}`,
        projectId: "",
        projectName: "其他工作区",
      };
      let bucket = bucketMap.get(meta.projectKey);
      if (!bucket) {
        const displayName = formatProjectName(meta.projectId, meta.projectName);
        const pinned =
          pinnedProjects.has(`${host.serverId}::${meta.projectName}`) ||
          pinnedProjects.has(meta.projectName);
        bucket = {
          projectKey: meta.projectKey,
          projectId: meta.projectId,
          projectName: meta.projectName,
          displayName,
          projectRef: projectRefByKey.get(meta.projectKey) ?? null,
          pinned,
          agents: [],
        };
        bucketMap.set(meta.projectKey, bucket);
      }
      for (const agentRef of wsGroup.items) {
        bucket.agents.push(agentRef);
        total += 1;
      }
    }

    const list = Array.from(bucketMap.values());
    list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return 0; // Keep orderBy: lastActivityAt desc first-appearance order.
    });

    return { projectBuckets: list, totalMainlines: total };
  }, [
    formatProjectName,
    host.serverId,
    mainlineByWorkspace,
    pinnedProjects,
    projectRefByKey,
    workspaceMetaByKey,
  ]);

  const hasActiveFilter = statusFilter !== "all" || queryLower.length > 0;
  if (hasActiveFilter && totalMainlines === 0) {
    return null;
  }

  const hostDotColor = getHostStatusColor(host.status, theme.colors);

  return (
    <View style={styles.hostSection}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${collapsed ? "展开" : "折叠"}主机 ${host.label}`}
        onPress={() => onToggleHost(host.serverId)}
        style={({ pressed }) => [
          styles.hostHeader,
          { borderBottomColor: theme.colors.border },
          pressed && { backgroundColor: theme.colors.surface1 },
        ]}
      >
        <Text style={[styles.chevron, { color: theme.colors.foregroundMuted }]}>
          {collapsed ? "▸" : "▾"}
        </Text>
        <View style={[styles.hostDot, { backgroundColor: hostDotColor }]} />
        <Text numberOfLines={1} style={[styles.hostLabel, { color: theme.colors.foreground }]}>
          {host.label}
        </Text>
        {host.status !== "online" ? (
          <Text style={[styles.offlineTag, { color: theme.colors.foregroundMuted }]}>离线</Text>
        ) : null}
        <View style={styles.hostMetaRight}>
          {attentionCount > 0 ? (
            <View
              style={[styles.miniDot, { backgroundColor: theme.colors.statusWarning }]}
            />
          ) : null}
          {runningCount > 0 ? (
            <View
              style={[styles.miniDot, { backgroundColor: theme.colors.statusSuccess }]}
            />
          ) : null}
          <Text style={[styles.countText, { color: theme.colors.foregroundMuted }]}>
            {totalMainlines}
          </Text>
        </View>
      </Pressable>

      {!collapsed ? (
        totalMainlines === 0 ? (
          <Text style={[styles.emptyHint, { color: theme.colors.foregroundMuted }]}>
            {host.status === "online" ? "暂无活跃主线会话" : "主机未连接"}
          </Text>
        ) : (
          <View style={styles.hostBody}>
            {projectBuckets.map((bucket) => {
              const toggleKey = `${host.serverId}::${bucket.projectKey}`;
              const isProjectCollapsed = !hasActiveFilter && collapsedProjects.has(toggleKey);

              return (
                <View key={bucket.projectKey} style={styles.projectGroup}>
                  <View style={styles.projectHeaderRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${isProjectCollapsed ? "展开" : "折叠"}项目 ${bucket.displayName}`}
                      onPress={() => onToggleProject(toggleKey)}
                      style={({ pressed }) => [
                        styles.projectHeaderMain,
                        pressed && { backgroundColor: theme.colors.surface1 },
                      ]}
                    >
                      <Text style={[styles.projectChevron, { color: theme.colors.foregroundMuted }]}>
                        {isProjectCollapsed ? "▸" : "▾"}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.projectName, { color: theme.colors.foregroundMuted }]}
                      >
                        {bucket.pinned ? `★ ${bucket.displayName}` : bucket.displayName}
                      </Text>
                      <Text style={[styles.projectCount, { color: theme.colors.foregroundMuted }]}>
                        {bucket.agents.length}
                      </Text>
                    </Pressable>

                    {bucket.projectRef ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`在 ${bucket.displayName} 中新建工作区`}
                        onPress={() => navigation.openProject(bucket.projectRef!)}
                        hitSlop={4}
                        style={({ pressed }) => [
                          styles.newWsBtn,
                          pressed && { backgroundColor: theme.colors.surface2 },
                        ]}
                      >
                        <Text
                          style={[styles.newWsBtnText, { color: theme.colors.foregroundMuted }]}
                        >
                          +
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {!isProjectCollapsed ? (
                    <View>
                      {bucket.agents.map((agentRef) => (
                        <AgentRow
                          key={agentRef.key}
                          reference={agentRef}
                          activeAgentKey={activeAgentKey}
                          navigation={navigation}
                          theme={theme}
                          childRefs={childrenMap.get(agentRef.key)}
                          isChildrenExpanded={expandedParents.has(agentRef.key)}
                          onToggleChildren={() => onToggleParent(agentRef.key)}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )
      ) : null}
    </View>
  );
}

export function HostSessionsSidebarView({
  active,
  navigation,
  theme,
}: PluginSidebarViewProps) {
  const hosts = useHosts();
  const prefs = useSettings(hubPreferences);
  const fetchProjectLabels = useRpc(getProjectLabels);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [expandedParents, setExpandedParents] = useState<ReadonlySet<string>>(() => new Set());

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
      if (HAS_CHINESE_RE.test(projectName)) return projectName;
      const override = prefValues.projectAliases[projectName]?.trim();
      if (override) return `${projectName}（${override}）`;
      const fromId = rpcProjectLabels?.byId?.[projectId]?.trim();
      if (fromId) return `${projectName}（${fromId}）`;
      const fromName = rpcProjectLabels?.byName?.[projectName]?.trim();
      if (fromName) return `${projectName}（${fromName}）`;
      return projectName;
    },
    [prefValues.projectAliases, rpcProjectLabels],
  );

  const runningRefs = useAgents({
    where: (agent) => !agent.background && !agent.parentAgent && isRunningAgent(agent),
    orderBy: ["lastActivityAt", "desc"],
  });

  const attentionRefs = useAgents({
    where: (agent) => !agent.background && !agent.parentAgent && isAttentionAgent(agent),
    orderBy: ["lastActivityAt", "desc"],
  });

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

  const collapsedHosts = useMemo(
    () => new Set(prefValues.sidebarCollapsedHosts),
    [prefValues.sidebarCollapsedHosts],
  );
  const collapsedProjects = useMemo(
    () => new Set(prefValues.sidebarCollapsedProjects),
    [prefValues.sidebarCollapsedProjects],
  );
  const pinnedProjects = useMemo(
    () => new Set(prefValues.pinnedProjects),
    [prefValues.pinnedProjects],
  );

  const toggleHost = useCallback(
    (hostId: string) => {
      const next = collapsedHosts.has(hostId)
        ? prefValues.sidebarCollapsedHosts.filter((id) => id !== hostId)
        : [...prefValues.sidebarCollapsedHosts, hostId];
      savePrefs({ sidebarCollapsedHosts: next });
    },
    [collapsedHosts, prefValues.sidebarCollapsedHosts, savePrefs],
  );

  const toggleProject = useCallback(
    (projectToggleKey: string) => {
      const next = collapsedProjects.has(projectToggleKey)
        ? prefValues.sidebarCollapsedProjects.filter((k) => k !== projectToggleKey)
        : [...prefValues.sidebarCollapsedProjects, projectToggleKey];
      savePrefs({ sidebarCollapsedProjects: next });
    },
    [collapsedProjects, prefValues.sidebarCollapsedProjects, savePrefs],
  );

  const toggleFocusCollapsed = useCallback(() => {
    savePrefs({ sidebarFocusCollapsed: !prefValues.sidebarFocusCollapsed });
  }, [prefValues.sidebarFocusCollapsed, savePrefs]);

  const toggleParent = useCallback((parentKey: string) => {
    setExpandedParents((prev) => {
      const next = new Set(prev);
      if (next.has(parentKey)) {
        next.delete(parentKey);
      } else {
        next.add(parentKey);
      }
      return next;
    });
  }, []);

  const trimmedQuery = searchQuery.trim();
  const showFocusSection =
    statusFilter === "all" && trimmedQuery.length === 0 && focusRefs.length > 0;
  const activeAgentKey = active.agent?.key ?? null;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surface0 }]}>
      {/* 顶部固定搜索与状态快筛 */}
      <View style={[styles.topBar, { borderBottomColor: theme.colors.border }]}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: theme.colors.surface1,
              borderColor: theme.colors.border,
            },
          ]}
        >
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="搜索会话 / 项目 / 主机..."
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
              <Text style={[styles.clearBtnText, { color: theme.colors.foregroundMuted }]}>×</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.filterRow}>
          {(
            [
              { id: "all", label: "全部", count: null, dot: null },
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
                accessibilityRole="button"
                accessibilityLabel={`筛选 ${item.label}`}
                onPress={() => setStatusFilter(item.id)}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: selected ? theme.colors.accent : theme.colors.surface1,
                    borderColor: selected ? theme.colors.accent : theme.colors.border,
                  },
                ]}
              >
                {item.dot && !selected ? (
                  <View style={[styles.pillDot, { backgroundColor: item.dot }]} />
                ) : null}
                <Text
                  style={[
                    styles.filterPillText,
                    {
                      color: selected ? theme.colors.accentForeground : theme.colors.foreground,
                    },
                  ]}
                >
                  {item.count !== null && item.count > 0
                    ? `${item.label} ${item.count}`
                    : item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {/* 置顶焦点区：需处理与运行中 */}
        {showFocusSection ? (
          <View style={[styles.focusSection, { borderBottomColor: theme.colors.border }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                prefValues.sidebarFocusCollapsed ? "展开需处理与运行中" : "折叠需处理与运行中"
              }
              onPress={toggleFocusCollapsed}
              style={({ pressed }) => [
                styles.focusHeader,
                pressed && { backgroundColor: theme.colors.surface1 },
              ]}
            >
              <Text style={[styles.chevron, { color: theme.colors.foregroundMuted }]}>
                {prefValues.sidebarFocusCollapsed ? "▸" : "▾"}
              </Text>
              <Text style={[styles.focusTitle, { color: theme.colors.foregroundMuted }]}>
                需处理与运行中
              </Text>
              <Text style={[styles.countText, { color: theme.colors.foregroundMuted }]}>
                {focusRefs.length}
              </Text>
            </Pressable>

            {!prefValues.sidebarFocusCollapsed ? (
              <View>
                {focusRefs.map((ref) => (
                  <FocusAgentRow
                    key={`focus:${ref.key}`}
                    reference={ref}
                    hostLabel={hostLabelMap.get(ref.hostId) ?? ref.hostId}
                    activeAgentKey={activeAgentKey}
                    navigation={navigation}
                    theme={theme}
                    formatProjectName={formatProjectName}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {/* 按 Host 分组 */}
        {sortedHosts.map((host) => (
          <HostSection
            key={host.serverId}
            host={host}
            statusFilter={statusFilter}
            searchQuery={trimmedQuery}
            collapsed={
              trimmedQuery.length === 0 &&
              statusFilter === "all" &&
              collapsedHosts.has(host.serverId)
            }
            collapsedProjects={collapsedProjects}
            pinnedProjects={pinnedProjects}
            expandedParents={expandedParents}
            activeAgentKey={activeAgentKey}
            navigation={navigation}
            theme={theme}
            formatProjectName={formatProjectName}
            onToggleHost={toggleHost}
            onToggleProject={toggleProject}
            onToggleParent={toggleParent}
          />
        ))}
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
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    height: 28,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    paddingVertical: 0,
  },
  clearBtn: {
    paddingLeft: 4,
  },
  clearBtnText: {
    fontSize: 14,
    lineHeight: 16,
  },
  filterRow: {
    flexDirection: "row",
    gap: 6,
  },
  filterPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: "500",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 16,
  },
  focusSection: {
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  focusHeader: {
    flexDirection: "row",
    alignItems: "center",
    height: 28,
    paddingHorizontal: 12,
    gap: 6,
  },
  focusTitle: {
    flex: 1,
    fontSize: 11,
    fontWeight: "600",
  },
  hostSection: {
    marginTop: 4,
  },
  hostHeader: {
    flexDirection: "row",
    alignItems: "center",
    height: 30,
    paddingHorizontal: 12,
    gap: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chevron: {
    fontSize: 10,
    width: 10,
    textAlign: "center",
  },
  hostDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  hostLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
  },
  offlineTag: {
    fontSize: 10,
  },
  hostMetaRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  miniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  countText: {
    fontSize: 11,
  },
  hostBody: {
    paddingTop: 2,
  },
  emptyHint: {
    fontSize: 11,
    paddingHorizontal: 24,
    paddingVertical: 6,
  },
  projectGroup: {
    marginTop: 2,
  },
  projectHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingRight: 8,
  },
  projectHeaderMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    height: 24,
    paddingLeft: 16,
    paddingRight: 6,
    gap: 5,
  },
  projectChevron: {
    fontSize: 9,
    width: 9,
    textAlign: "center",
  },
  projectName: {
    flex: 1,
    fontSize: 11,
    fontWeight: "600",
  },
  projectCount: {
    fontSize: 10,
  },
  newWsBtn: {
    width: 20,
    height: 20,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  newWsBtnText: {
    fontSize: 14,
    lineHeight: 16,
    fontWeight: "500",
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 28,
    paddingVertical: 4,
    paddingLeft: 24,
    paddingRight: 8,
    gap: 7,
    borderRadius: 6,
    marginHorizontal: 4,
  },
  agentRowIndented: {
    paddingLeft: 12,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  agentTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  agentTitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  agentSubtitle: {
    fontSize: 11,
    lineHeight: 14,
  },
  childBadge: {
    paddingHorizontal: 5,
    height: 18,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  childBadgeText: {
    fontSize: 10,
    lineHeight: 12,
  },
  timeText: {
    fontSize: 10,
  },
  archiveBtn: {
    minWidth: 18,
    height: 18,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  archiveBtnText: {
    fontSize: 11,
    lineHeight: 13,
  },
  childrenWrap: {
    marginLeft: 26,
    borderLeftWidth: StyleSheet.hairlineWidth,
    paddingLeft: 4,
    marginBottom: 2,
  },
});
