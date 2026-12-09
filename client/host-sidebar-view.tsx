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
import { Icon } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ALL_HOSTS_ID } from "../shared/constants";
import { getProjectLabels } from "../shared/contracts";
import { type HubPreferencesValues, hubPreferences } from "../shared/settings";

type SidebarSortMode = "grouped" | "activity";
type ClassifiedStatus = "attention" | "running" | "idle" | "closed";

const HAS_CHINESE_RE = /[\u4e00-\u9fff]/;
const RECENT_PROJECT_LIMIT = 6;

const PROJECT_BADGE_COLORS = [
  "#5B7CFA",
  "#2F9E77",
  "#D97736",
  "#9B6DF3",
  "#3898B8",
  "#C75C7A",
] as const;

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
  return null;
}

function stripMainSuffix(title: string): string {
  const stripped = title.replace(/\s*[·•]\s*主\s*$/, "").trim();
  return stripped.length > 0 ? stripped : title;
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

function getProjectBadgeColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return PROJECT_BADGE_COLORS[Math.abs(hash) % PROJECT_BADGE_COLORS.length]!;
}

function getProjectInitial(displayName: string): string {
  const trimmed = displayName.trim();
  if (!trimmed) return "P";
  return trimmed.slice(0, 1).toUpperCase();
}

interface WorkspaceProjectMeta {
  readonly hostId: string;
  readonly projectKey: string;
  readonly projectId: string;
  readonly projectName: string;
}

interface ProjectBucketData {
  readonly bucketKey: string;
  readonly hostId: string;
  readonly hostLabel: string;
  readonly projectKey: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly displayName: string;
  readonly projectRef: ProjectRef | null;
  readonly pinned: boolean;
  readonly hasActive: boolean;
  readonly agents: AgentRef[];
}

type ActionMenuTarget =
  | { readonly type: "agent"; readonly reference: AgentRef; readonly title: string }
  | {
      readonly type: "project";
      readonly bucketKey: string;
      readonly projectName: string;
      readonly displayName: string;
      readonly pinned: boolean;
      readonly projectRef: ProjectRef | null;
    };

interface AgentRowProps {
  readonly reference: AgentRef;
  readonly activeAgentKey: string | null;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly subtitle?: string | null;
  readonly childRefs?: readonly AgentRef[];
  readonly isChildrenExpanded?: boolean;
  readonly onToggleChildren?: () => void;
  readonly onOpenMenu: (target: ActionMenuTarget) => void;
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
  onOpenMenu,
  indented = false,
}: AgentRowProps) {
  const agent = useAgent(reference);
  const workspace = useWorkspace(agent?.workspace ?? "", (ws) => ({
    title: ws.title,
    name: ws.name,
  }));
  const [hovered, setHovered] = useState(false);

  if (!agent) return null;

  const isActive = activeAgentKey === reference.key;
  const kind = classifyAgentStatus(agent);
  const dotColor = getAgentStatusColor(agent, theme.colors);
  const isMutedDot = kind === "closed" || kind === "idle";
  const badgeText = getAgentBadgeText(agent);
  const rawTitle =
    agent.title?.trim() || workspace?.title?.trim() || workspace?.name || "未命名会话";
  const title = stripMainSuffix(rawTitle);
  const timeText = formatCompactTime(agent.lastActivityAt);
  const childCount = childRefs?.length ?? 0;

  const openAgentMenu = () =>
    onOpenMenu({
      type: "agent",
      reference,
      title,
    });

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`打开会话 ${title}`}
        onPress={() => navigation.openAgent(reference)}
        onLongPress={openAgentMenu}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={({ pressed }) => [
          styles.agentRow,
          indented && styles.agentRowIndented,
          isActive && { backgroundColor: theme.colors.surface2 },
          (pressed || (hovered && !isActive)) && { backgroundColor: theme.colors.surface1 },
        ]}
      >
        <View style={styles.leadingSlot}>
          <View
            style={[
              styles.statusDot,
              { backgroundColor: dotColor, opacity: isMutedDot ? 0.28 : 1 },
            ]}
          />
        </View>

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
              style={styles.childToggleBtn}
            >
              <Text style={[styles.childToggleText, { color: theme.colors.foregroundMuted }]}>
                {isChildrenExpanded ? `▾ ${childCount}` : `▸ ${childCount}`}
              </Text>
            </Pressable>
          ) : null}

          {hovered ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`会话 ${title} 操作菜单`}
              onPress={(e) => {
                e.stopPropagation?.();
                openAgentMenu();
              }}
              hitSlop={6}
              style={styles.rowMenuBtn}
            >
              <Icon name="MoreHorizontal" size={14} color={theme.colors.foregroundMuted} />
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
              onOpenMenu={onOpenMenu}
              indented
            />
          ))}
        </View>
      ) : null}
    </View>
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
  readonly onOpenMenu: (target: ActionMenuTarget) => void;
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
  onOpenMenu,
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
      onOpenMenu={onOpenMenu}
    />
  );
}

interface HostMenuItemProps {
  readonly host: PluginHostSummary;
  readonly selected: boolean;
  readonly theme: PluginSidebarViewProps["theme"];
  readonly onSelect: () => void;
}

function HostMenuItem({ host, selected, theme, onSelect }: HostMenuItemProps) {
  const hostFilter = useMemo(() => [host.serverId], [host.serverId]);
  const totalCount = useAgents({
    hosts: hostFilter,
    where: (agent) => !agent.background && agent.parentAgent === null,
  }).length;
  const attentionCount = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      agent.parentAgent === null &&
      classifyAgentStatus(agent) === "attention",
  }).length;
  const runningCount = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      agent.parentAgent === null &&
      classifyAgentStatus(agent) === "running",
  }).length;

  const dotColor = getHostStatusColor(host.status, theme.colors);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onSelect}
      style={({ pressed }) => [
        styles.popoverRow,
        selected && { backgroundColor: theme.colors.surface2 },
        pressed && !selected && { backgroundColor: theme.colors.surface1 },
      ]}
    >
      <View
        style={[
          styles.hostMenuDot,
          { backgroundColor: dotColor, opacity: host.status === "online" ? 1 : 0.35 },
        ]}
      />
      <Text
        numberOfLines={1}
        style={[
          styles.popoverRowTitle,
          { color: theme.colors.foreground, fontWeight: selected ? "600" : "400" },
        ]}
      >
        {host.label}
      </Text>
      {attentionCount > 0 ? (
        <Text style={[styles.popoverBadge, { color: theme.colors.statusWarning }]}>
          {attentionCount} 待处理
        </Text>
      ) : runningCount > 0 ? (
        <Text style={[styles.popoverBadge, { color: theme.colors.statusSuccess }]}>
          {runningCount} 运行中
        </Text>
      ) : null}
      <Text style={[styles.popoverCount, { color: theme.colors.foregroundMuted }]}>
        {totalCount}
      </Text>
    </Pressable>
  );
}

interface ProjectSectionProps {
  readonly bucket: ProjectBucketData;
  readonly showHostTag: boolean;
  readonly collapsed: boolean;
  readonly activeAgentKey: string | null;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly childrenMap: ReadonlyMap<string, readonly AgentRef[]>;
  readonly expandedParents: ReadonlySet<string>;
  readonly onToggleCollapse: () => void;
  readonly onToggleParent: (parentKey: string) => void;
  readonly onOpenMenu: (target: ActionMenuTarget) => void;
}

function ProjectSection({
  bucket,
  showHostTag,
  collapsed,
  activeAgentKey,
  navigation,
  theme,
  childrenMap,
  expandedParents,
  onToggleCollapse,
  onToggleParent,
  onOpenMenu,
}: ProjectSectionProps) {
  const [hovered, setHovered] = useState(false);
  const badgeBg = getProjectBadgeColor(bucket.projectName);
  const initial = getProjectInitial(bucket.displayName);

  const openProjectMenu = () =>
    onOpenMenu({
      type: "project",
      bucketKey: bucket.bucketKey,
      projectName: bucket.projectName,
      displayName: bucket.displayName,
      pinned: bucket.pinned,
      projectRef: bucket.projectRef,
    });

  return (
    <View style={styles.projectGroup}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${collapsed ? "展开" : "折叠"}项目 ${bucket.displayName}`}
        onPress={onToggleCollapse}
        onLongPress={openProjectMenu}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        style={({ pressed }) => [
          styles.projectHeader,
          (pressed || hovered) && { backgroundColor: theme.colors.surface1 },
        ]}
      >
        <View style={styles.leadingSlot}>
          <View style={[styles.projectBadge, { backgroundColor: badgeBg }]}>
            <Text style={styles.projectBadgeText}>{initial}</Text>
          </View>
        </View>

        <Text
          numberOfLines={1}
          style={[styles.projectName, { color: theme.colors.foregroundMuted }]}
        >
          {bucket.displayName}
        </Text>

        {showHostTag && bucket.hostLabel ? (
          <Text numberOfLines={1} style={[styles.projectHostTag, { color: theme.colors.foregroundMuted }]}>
            {bucket.hostLabel}
          </Text>
        ) : null}

        <View style={styles.projectRight}>
          {hovered ? (
            <View style={styles.projectHoverActions}>
              {bucket.projectRef ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`在 ${bucket.displayName} 中新建工作区`}
                  onPress={(e) => {
                    e.stopPropagation?.();
                    navigation.openProject(bucket.projectRef!);
                  }}
                  hitSlop={6}
                  style={styles.rowMenuBtn}
                >
                  <Icon name="Plus" size={14} color={theme.colors.foregroundMuted} />
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`项目 ${bucket.displayName} 菜单`}
                onPress={(e) => {
                  e.stopPropagation?.();
                  openProjectMenu();
                }}
                hitSlop={6}
                style={styles.rowMenuBtn}
              >
                <Icon name="MoreHorizontal" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            </View>
          ) : collapsed ? (
            <Text style={[styles.collapsedCount, { color: theme.colors.foregroundMuted }]}>
              {bucket.agents.length}
            </Text>
          ) : null}
        </View>
      </Pressable>

      {!collapsed ? (
        <View style={styles.projectAgentsList}>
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
              onOpenMenu={onOpenMenu}
            />
          ))}
        </View>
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
  const paseo = usePaseo();
  const prefs = useSettings(hubPreferences);
  const fetchProjectLabels = useRpc(getProjectLabels);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);
  const [olderExpanded, setOlderExpanded] = useState(false);
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const [actionMenu, setActionMenu] = useState<ActionMenuTarget | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [confirmSweep, setConfirmSweep] = useState(false);
  const [sweeping, setSweeping] = useState(false);
  const [expandedParents, setExpandedParents] = useState<ReadonlySet<string>>(() => new Set());
  const searchInputRef = useRef<TextInput | null>(null);

  const prefValues = prefs.status === "ready" ? prefs.values : DEFAULT_SIDEBAR_PREFS;

  const savePrefs = useCallback(
    (patch: Partial<HubPreferencesValues>) => {
      if (prefs.status !== "ready") return;
      void prefs.save({ ...prefs.values, ...patch }, prefs.revision).catch(() => {});
    },
    [prefs],
  );

  useEffect(() => {
    if (searchOpen) {
      const timer = setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
  }, [searchOpen]);

  useEffect(() => {
    setConfirmArchive(false);
    setArchiving(false);
  }, [actionMenu]);

  useEffect(() => {
    if (!optionsMenuOpen) setConfirmSweep(false);
  }, [optionsMenuOpen]);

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
  const currentHost = useMemo(
    () => (isAllHosts ? null : hosts.find((h) => h.serverId === selectedHostId) ?? null),
    [hosts, isAllHosts, selectedHostId],
  );
  const hostFilter = useMemo(
    () => (isAllHosts ? undefined : [selectedHostId]),
    [isAllHosts, selectedHostId],
  );

  const sortMode: SidebarSortMode = prefValues.sidebarSortMode;
  const queryLower = searchQuery.trim().toLowerCase();
  const isSearching = queryLower.length > 0;

  // 搜索时自动放宽范围或保持当前主机，若在单主机搜不到提供跨主机入口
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
    where: (agent) => !agent.background && agent.parentAgent === null,
  }).length;

  const otherHostHasAttention = useAgents({
    where: (agent) =>
      !agent.background &&
      agent.parentAgent === null &&
      !isAllHosts &&
      agent.hostId !== selectedHostId &&
      classifyAgentStatus(agent) === "attention",
  }).length > 0;

  const runningRefs = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      agent.parentAgent === null &&
      classifyAgentStatus(agent) === "running",
  });

  const attentionRefs = useAgents({
    hosts: hostFilter,
    where: (agent) =>
      !agent.background &&
      agent.parentAgent === null &&
      classifyAgentStatus(agent) === "attention",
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

  const activeKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const ref of attentionRefs) set.add(ref.key);
    for (const ref of runningRefs) set.add(ref.key);
    return set;
  }, [attentionRefs, runningRefs]);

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
    where: (agent) => {
      if (agent.background || agent.parentAgent !== null) return false;
      if (onlyActive) {
        const kind = classifyAgentStatus(agent);
        if (kind !== "attention" && kind !== "running") return false;
      }
      return matchesSearch(agent);
    },
    orderBy: ["lastActivityAt", "desc"],
  });

  const groupedByWorkspace = useAgents({
    hosts: hostFilter,
    where: (agent) => {
      if (agent.background || agent.parentAgent !== null) return false;
      if (onlyActive) {
        const kind = classifyAgentStatus(agent);
        if (kind !== "attention" && kind !== "running") return false;
      }
      return matchesSearch(agent);
    },
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) => agent.workspace.key,
  });

  const pinnedSet = useMemo(() => new Set(prefValues.pinnedProjects), [prefValues.pinnedProjects]);
  const collapsedProjects = useMemo(
    () => new Set(prefValues.sidebarCollapsedProjects),
    [prefValues.sidebarCollapsedProjects],
  );

  const { pinnedBuckets, recentBuckets, olderBuckets } = useMemo(() => {
    const map = new Map<string, ProjectBucketData>();

    for (const wsGroup of groupedByWorkspace) {
      const meta = workspaceMetaByKey.get(wsGroup.key);
      const hostId = meta?.hostId ?? wsGroup.items[0]?.hostId ?? "";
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
          hasActive: false,
          agents: [],
        };
        map.set(projectKey, bucket);
      }

      for (const ref of wsGroup.items) {
        bucket.agents.push(ref);
        if (activeKeySet.has(ref.key)) {
          bucket = { ...bucket, hasActive: true };
          map.set(projectKey, bucket);
        }
      }
    }

    const pinnedList: ProjectBucketData[] = [];
    const regularList: ProjectBucketData[] = [];
    for (const bucket of map.values()) {
      if (bucket.pinned) pinnedList.push(bucket);
      else regularList.push(bucket);
    }

    // 筛选或搜索状态下全部作为活跃列表直出，不折叠进「更早的项目」
    if (isSearching || onlyActive) {
      return { pinnedBuckets: pinnedList, recentBuckets: regularList, olderBuckets: [] };
    }

    const recent: ProjectBucketData[] = [];
    const older: ProjectBucketData[] = [];
    for (const bucket of regularList) {
      if (bucket.hasActive || recent.length < RECENT_PROJECT_LIMIT) {
        recent.push(bucket);
      } else {
        older.push(bucket);
      }
    }

    return { pinnedBuckets: pinnedList, recentBuckets: recent, olderBuckets: older };
  }, [
    activeKeySet,
    formatProjectName,
    groupedByWorkspace,
    hostLabelMap,
    isSearching,
    onlyActive,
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

  const handleArchiveAction = useCallback(async () => {
    if (!actionMenu || actionMenu.type !== "agent" || archiving) return;
    if (!confirmArchive) {
      setConfirmArchive(true);
      return;
    }
    setArchiving(true);
    try {
      await paseo.agents.ref(actionMenu.reference).archive();
      setActionMenu(null);
    } catch {
      setConfirmArchive(false);
    } finally {
      setArchiving(false);
    }
  }, [actionMenu, archiving, confirmArchive, paseo]);

  const handleSweepSubSessions = useCallback(async () => {
    if (sweeping || closedSubSessionRefs.length === 0) return;
    if (!confirmSweep) {
      setConfirmSweep(true);
      return;
    }
    setSweeping(true);
    try {
      await Promise.allSettled(
        closedSubSessionRefs.map((ref) => paseo.agents.ref(ref).archive()),
      );
      setOptionsMenuOpen(false);
    } finally {
      setSweeping(false);
      setConfirmSweep(false);
    }
  }, [closedSubSessionRefs, confirmSweep, paseo, sweeping]);

  const activeAgentKey = active.agent?.key ?? null;
  const activeCount = attentionRefs.length + runningRefs.length;
  const hasAnyProjects =
    pinnedBuckets.length > 0 || recentBuckets.length > 0 || olderBuckets.length > 0;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surface0 }]}>
      {/* 1. 单行极简顶栏（40px）：主机下拉选择器 + 搜索 + 视图选项 */}
      <View style={[styles.headerBar, { borderBottomColor: theme.colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="选择主机"
          onPress={() => setHostMenuOpen(true)}
          style={({ pressed }) => [
            styles.hostPickerBtn,
            { backgroundColor: pressed ? theme.colors.surface2 : theme.colors.surface1 },
          ]}
        >
          <View
            style={[
              styles.hostPickerDot,
              {
                backgroundColor: currentHost
                  ? getHostStatusColor(currentHost.status, theme.colors)
                  : theme.colors.accent,
              },
            ]}
          />
          <Text numberOfLines={1} style={[styles.hostPickerLabel, { color: theme.colors.foreground }]}>
            {currentHost ? currentHost.label : "全部主机"}
          </Text>
          {otherHostHasAttention ? (
            <View style={[styles.otherAttentionDot, { backgroundColor: theme.colors.statusWarning }]} />
          ) : null}
          <Icon name="ChevronDown" size={13} color={theme.colors.foregroundMuted} />
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={searchOpen ? "关闭搜索" : "搜索会话或项目"}
            onPress={() => {
              if (searchOpen) {
                setSearchQuery("");
                setSearchOpen(false);
              } else {
                setSearchOpen(true);
              }
            }}
            style={({ pressed }) => [
              styles.headerIconBtn,
              (searchOpen || isSearching) && { backgroundColor: theme.colors.surface2 },
              pressed && { backgroundColor: theme.colors.surface1 },
            ]}
          >
            <Icon
              name="Search"
              size={15}
              color={
                searchOpen || isSearching
                  ? theme.colors.foreground
                  : theme.colors.foregroundMuted
              }
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="视图选项"
            onPress={() => setOptionsMenuOpen(true)}
            style={({ pressed }) => [
              styles.headerIconBtn,
              (sortMode !== "grouped" || onlyActive) && { backgroundColor: theme.colors.surface2 },
              pressed && { backgroundColor: theme.colors.surface1 },
            ]}
          >
            <Icon
              name="SlidersHorizontal"
              size={15}
              color={
                sortMode !== "grouped" || onlyActive
                  ? theme.colors.foreground
                  : theme.colors.foregroundMuted
              }
            />
          </Pressable>
        </View>
      </View>

      {/* 按需展开的搜索框 */}
      {searchOpen || isSearching ? (
        <View style={[styles.searchBarWrap, { borderBottomColor: theme.colors.border }]}>
          <View style={[styles.searchBox, { backgroundColor: theme.colors.surface1 }]}>
            <Icon name="Search" size={13} color={theme.colors.foregroundMuted} />
            <TextInput
              ref={searchInputRef}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={isAllHosts ? "跨主机搜索会话或项目..." : `在 ${currentHost?.label ?? ""} 中搜索...`}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={[styles.searchInput, { color: theme.colors.foreground }]}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭搜索"
              onPress={() => {
                setSearchQuery("");
                setSearchOpen(false);
              }}
              hitSlop={6}
            >
              <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* 轻量活跃提示条（有活跃会话或开启了「只看活跃」时显示，点击直接筛选，不抽走原列表会话） */}
      {activeCount > 0 || onlyActive ? (
        <View style={[styles.activeStrip, { borderBottomColor: theme.colors.border }]}>
          <View style={styles.activeStripCounts}>
            {attentionRefs.length > 0 ? (
              <View style={styles.activeItem}>
                <View style={[styles.tinyDot, { backgroundColor: theme.colors.statusWarning }]} />
                <Text style={[styles.activeText, { color: theme.colors.foregroundMuted }]}>
                  {attentionRefs.length} 需处理
                </Text>
              </View>
            ) : null}
            {runningRefs.length > 0 ? (
              <View style={styles.activeItem}>
                <View style={[styles.tinyDot, { backgroundColor: theme.colors.statusSuccess }]} />
                <Text style={[styles.activeText, { color: theme.colors.foregroundMuted }]}>
                  {runningRefs.length} 运行中
                </Text>
              </View>
            ) : null}
            {activeCount === 0 && onlyActive ? (
              <Text style={[styles.activeText, { color: theme.colors.foregroundMuted }]}>
                当前无活跃会话
              </Text>
            ) : null}
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => setOnlyActive((v) => !v)}
            style={[
              styles.onlyActiveBtn,
              {
                backgroundColor: onlyActive ? theme.colors.surface2 : "transparent",
              },
            ]}
          >
            <Text
              style={[
                styles.onlyActiveText,
                {
                  color: onlyActive ? theme.colors.foreground : theme.colors.foregroundMuted,
                  fontWeight: onlyActive ? "600" : "400",
                },
              ]}
            >
              {onlyActive ? "显示全部" : "只看活跃"}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {/* 2. 渐进分层主体：置顶项目 → 最近活跃项目 → 更早的项目（折叠） */}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {sortMode === "grouped" ? (
          !hasAnyProjects ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyHint, { color: theme.colors.foregroundMuted }]}>
                {isSearching || onlyActive ? "没有匹配的会话" : "当前主机暂无活跃会话"}
              </Text>
              {isSearching && !isAllHosts ? (
                <Pressable
                  onPress={() => savePrefs({ sidebarSelectedHostId: ALL_HOSTS_ID })}
                  style={[styles.crossHostBtn, { backgroundColor: theme.colors.surface1 }]}
                >
                  <Text style={[styles.crossHostText, { color: theme.colors.foreground }]}>
                    在全部主机中搜索
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View>
              {pinnedBuckets.length > 0 ? (
                <View style={styles.tierBlock}>
                  <Text style={[styles.tierLabel, { color: theme.colors.foregroundMuted }]}>
                    已置顶
                  </Text>
                  {pinnedBuckets.map((bucket) => (
                    <ProjectSection
                      key={bucket.projectKey}
                      bucket={bucket}
                      showHostTag={isAllHosts}
                      collapsed={!isSearching && !onlyActive && collapsedProjects.has(`${bucket.hostId}::${bucket.projectKey}`)}
                      activeAgentKey={activeAgentKey}
                      navigation={navigation}
                      theme={theme}
                      childrenMap={childrenMap}
                      expandedParents={expandedParents}
                      onToggleCollapse={() =>
                        toggleProjectCollapsed(`${bucket.hostId}::${bucket.projectKey}`)
                      }
                      onToggleParent={toggleParent}
                      onOpenMenu={setActionMenu}
                    />
                  ))}
                </View>
              ) : null}

              {recentBuckets.length > 0 ? (
                <View style={styles.tierBlock}>
                  {pinnedBuckets.length > 0 || olderBuckets.length > 0 ? (
                    <Text style={[styles.tierLabel, { color: theme.colors.foregroundMuted }]}>
                      最近活跃
                    </Text>
                  ) : null}
                  {recentBuckets.map((bucket) => (
                    <ProjectSection
                      key={bucket.projectKey}
                      bucket={bucket}
                      showHostTag={isAllHosts}
                      collapsed={!isSearching && !onlyActive && collapsedProjects.has(`${bucket.hostId}::${bucket.projectKey}`)}
                      activeAgentKey={activeAgentKey}
                      navigation={navigation}
                      theme={theme}
                      childrenMap={childrenMap}
                      expandedParents={expandedParents}
                      onToggleCollapse={() =>
                        toggleProjectCollapsed(`${bucket.hostId}::${bucket.projectKey}`)
                      }
                      onToggleParent={toggleParent}
                      onOpenMenu={setActionMenu}
                    />
                  ))}
                </View>
              ) : null}

              {olderBuckets.length > 0 ? (
                <View style={styles.tierBlock}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setOlderExpanded((v) => !v)}
                    style={({ pressed }) => [
                      styles.olderToggleRow,
                      pressed && { backgroundColor: theme.colors.surface1 },
                    ]}
                  >
                    <View style={styles.leadingSlot}>
                      <Icon
                        name={olderExpanded ? "ChevronDown" : "ChevronRight"}
                        size={14}
                        color={theme.colors.foregroundMuted}
                      />
                    </View>
                    <Text style={[styles.olderToggleText, { color: theme.colors.foregroundMuted }]}>
                      更早的项目
                    </Text>
                    <Text style={[styles.collapsedCount, { color: theme.colors.foregroundMuted }]}>
                      {olderBuckets.length}
                    </Text>
                  </Pressable>

                  {olderExpanded
                    ? olderBuckets.map((bucket) => (
                        <ProjectSection
                          key={bucket.projectKey}
                          bucket={bucket}
                          showHostTag={isAllHosts}
                          collapsed={collapsedProjects.has(`${bucket.hostId}::${bucket.projectKey}`)}
                          activeAgentKey={activeAgentKey}
                          navigation={navigation}
                          theme={theme}
                          childrenMap={childrenMap}
                          expandedParents={expandedParents}
                          onToggleCollapse={() =>
                            toggleProjectCollapsed(`${bucket.hostId}::${bucket.projectKey}`)
                          }
                          onToggleParent={toggleParent}
                          onOpenMenu={setActionMenu}
                        />
                      ))
                    : null}
                </View>
              ) : null}
            </View>
          )
        ) : flatAgentRefs.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyHint, { color: theme.colors.foregroundMuted }]}>
              {isSearching || onlyActive ? "没有匹配的会话" : "当前主机暂无活跃会话"}
            </Text>
          </View>
        ) : (
          <View style={styles.flatList}>
            {flatAgentRefs.map((ref) => (
              <FlatAgentRow
                key={ref.key}
                reference={ref}
                showHost={isAllHosts}
                hostLabel={hostLabelMap.get(ref.hostId) ?? ref.hostId}
                activeAgentKey={activeAgentKey}
                navigation={navigation}
                theme={theme}
                childRefs={childrenMap.get(ref.key)}
                isChildrenExpanded={expandedParents.has(ref.key)}
                onToggleChildren={() => toggleParent(ref.key)}
                onOpenMenu={setActionMenu}
                formatProjectName={formatProjectName}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {/* 覆盖浮层 1：主机选择菜单 */}
      <Modal
        transparent
        visible={hostMenuOpen}
        animationType="fade"
        onRequestClose={() => setHostMenuOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setHostMenuOpen(false)}>
          <Pressable
            onPress={() => {}}
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.surface0,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.colors.foregroundMuted }]}>
              选择主机
            </Text>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                savePrefs({ sidebarSelectedHostId: ALL_HOSTS_ID });
                setHostMenuOpen(false);
              }}
              style={({ pressed }) => [
                styles.popoverRow,
                isAllHosts && { backgroundColor: theme.colors.surface2 },
                pressed && !isAllHosts && { backgroundColor: theme.colors.surface1 },
              ]}
            >
              <View style={[styles.hostMenuDot, { backgroundColor: theme.colors.accent }]} />
              <Text
                style={[
                  styles.popoverRowTitle,
                  { color: theme.colors.foreground, fontWeight: isAllHosts ? "600" : "400" },
                ]}
              >
                全部主机
              </Text>
              <Text style={[styles.popoverCount, { color: theme.colors.foregroundMuted }]}>
                {allHostsTotalCount}
              </Text>
            </Pressable>

            {sortedHosts.map((host) => (
              <HostMenuItem
                key={host.serverId}
                host={host}
                selected={selectedHostId === host.serverId}
                theme={theme}
                onSelect={() => {
                  savePrefs({ sidebarSelectedHostId: host.serverId });
                  setHostMenuOpen(false);
                }}
              />
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* 覆盖浮层 2：视图选项菜单 */}
      <Modal
        transparent
        visible={optionsMenuOpen}
        animationType="fade"
        onRequestClose={() => setOptionsMenuOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setOptionsMenuOpen(false)}>
          <Pressable
            onPress={() => {}}
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.surface0,
                borderColor: theme.colors.border,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.colors.foregroundMuted }]}>
              视图选项
            </Text>

            <View style={styles.optionRow}>
              <Text style={[styles.optionLabel, { color: theme.colors.foreground }]}>排列方式</Text>
              <View style={[styles.segmentGroup, { backgroundColor: theme.colors.surface1 }]}>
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
                      onPress={() => {
                        savePrefs({ sidebarSortMode: opt.id });
                        setOptionsMenuOpen(false);
                      }}
                      style={[
                        styles.segmentBtn,
                        selected && { backgroundColor: theme.colors.surface2 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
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

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setOnlyActive((v) => !v);
                setOptionsMenuOpen(false);
              }}
              style={({ pressed }) => [
                styles.popoverRow,
                pressed && { backgroundColor: theme.colors.surface1 },
              ]}
            >
              <Icon
                name={onlyActive ? "CheckSquare" : "Square"}
                size={15}
                color={onlyActive ? theme.colors.accent : theme.colors.foregroundMuted}
              />
              <Text style={[styles.popoverRowTitle, { color: theme.colors.foreground }]}>
                只看运行中与需处理
              </Text>
            </Pressable>

            {closedSubSessionRefs.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSweepSubSessions()}
                style={[
                  styles.dangerActionBtn,
                  {
                    backgroundColor: confirmSweep
                      ? theme.colors.statusDanger
                      : theme.colors.surface1,
                  },
                ]}
              >
                <Icon
                  name="Archive"
                  size={14}
                  color={confirmSweep ? theme.colors.accentForeground : theme.colors.foreground}
                />
                <Text
                  style={[
                    styles.dangerActionText,
                    {
                      color: confirmSweep
                        ? theme.colors.accentForeground
                        : theme.colors.foreground,
                    },
                  ]}
                >
                  {sweeping
                    ? "正在清理..."
                    : confirmSweep
                      ? `再次点击确认清理 ${closedSubSessionRefs.length} 个已结束子会话`
                      : `清理 ${closedSubSessionRefs.length} 个已结束子会话`}
                </Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* 覆盖浮层 3：行级操作菜单（会话/项目共用） */}
      <Modal
        transparent
        visible={actionMenu !== null}
        animationType="fade"
        onRequestClose={() => setActionMenu(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setActionMenu(null)}>
          <Pressable
            onPress={() => {}}
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.colors.surface0,
                borderColor: theme.colors.border,
              },
            ]}
          >
            {actionMenu?.type === "agent" ? (
              <View style={styles.menuList}>
                <Text
                  numberOfLines={1}
                  style={[styles.modalTitle, { color: theme.colors.foregroundMuted }]}
                >
                  {actionMenu.title}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    navigation.openAgent(actionMenu.reference);
                    setActionMenu(null);
                  }}
                  style={({ pressed }) => [
                    styles.popoverRow,
                    pressed && { backgroundColor: theme.colors.surface1 },
                  ]}
                >
                  <Icon name="ArrowUpRight" size={15} color={theme.colors.foreground} />
                  <Text style={[styles.popoverRowTitle, { color: theme.colors.foreground }]}>
                    打开会话
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleArchiveAction()}
                  style={[
                    styles.popoverRow,
                    confirmArchive && { backgroundColor: theme.colors.statusDanger },
                  ]}
                >
                  <Icon
                    name="Archive"
                    size={15}
                    color={confirmArchive ? theme.colors.accentForeground : theme.colors.statusDanger}
                  />
                  <Text
                    style={[
                      styles.popoverRowTitle,
                      {
                        color: confirmArchive
                          ? theme.colors.accentForeground
                          : theme.colors.statusDanger,
                        fontWeight: confirmArchive ? "600" : "400",
                      },
                    ]}
                  >
                    {archiving ? "归档中..." : confirmArchive ? "再次点击确认归档" : "归档会话"}
                  </Text>
                </Pressable>
              </View>
            ) : actionMenu?.type === "project" ? (
              <View style={styles.menuList}>
                <Text
                  numberOfLines={1}
                  style={[styles.modalTitle, { color: theme.colors.foregroundMuted }]}
                >
                  {actionMenu.displayName}
                </Text>
                {actionMenu.projectRef ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      navigation.openProject(actionMenu.projectRef!);
                      setActionMenu(null);
                    }}
                    style={({ pressed }) => [
                      styles.popoverRow,
                      pressed && { backgroundColor: theme.colors.surface1 },
                    ]}
                  >
                    <Icon name="Plus" size={15} color={theme.colors.foreground} />
                    <Text style={[styles.popoverRowTitle, { color: theme.colors.foreground }]}>
                      新建工作区
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    toggleProjectPin(actionMenu.bucketKey, actionMenu.projectName);
                    setActionMenu(null);
                  }}
                  style={({ pressed }) => [
                    styles.popoverRow,
                    pressed && { backgroundColor: theme.colors.surface1 },
                  ]}
                >
                  <Icon name="Pin" size={15} color={theme.colors.foreground} />
                  <Text style={[styles.popoverRowTitle, { color: theme.colors.foreground }]}>
                    {actionMenu.pinned ? "取消置顶" : "置顶项目"}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: 0,
  },
  headerBar: {
    height: 42,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  hostPickerBtn: {
    flex: 1,
    minWidth: 0,
    height: 28,
    borderRadius: 7,
    paddingHorizontal: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  hostPickerDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  hostPickerLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  otherAttentionDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  headerIconBtn: {
    width: 28,
    height: 28,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBarWrap: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchBox: {
    height: 30,
    borderRadius: 8,
    paddingHorizontal: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    paddingVertical: 0,
  },
  activeStrip: {
    height: 30,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  activeStripCounts: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  activeItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  tinyDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  activeText: {
    fontSize: 11,
  },
  onlyActiveBtn: {
    paddingHorizontal: 7,
    height: 20,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  onlyActiveText: {
    fontSize: 11,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 6,
    paddingBottom: 28,
  },
  tierBlock: {
    marginTop: 6,
  },
  tierLabel: {
    fontSize: 11,
    fontWeight: "500",
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 2,
    opacity: 0.75,
  },
  projectGroup: {
    marginTop: 10,
  },
  projectHeader: {
    flexDirection: "row",
    alignItems: "center",
    height: 30,
    paddingHorizontal: 18,
    gap: 10,
  },
  leadingSlot: {
    width: 20,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  projectBadge: {
    width: 20,
    height: 20,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  projectBadgeText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "600",
    lineHeight: 13,
  },
  projectName: {
    flex: 1,
    fontSize: 13,
    fontWeight: "500",
    lineHeight: 18,
  },
  projectHostTag: {
    fontSize: 11,
    maxWidth: 68,
    opacity: 0.7,
  },
  projectRight: {
    flexDirection: "row",
    alignItems: "center",
  },
  projectHoverActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  collapsedCount: {
    fontSize: 11,
    opacity: 0.75,
  },
  projectAgentsList: {
    gap: 2,
    marginTop: 2,
  },
  agentRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 34,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginHorizontal: 8,
    borderRadius: 9,
    gap: 10,
  },
  agentRowIndented: {
    minHeight: 30,
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginHorizontal: 0,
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
    fontSize: 13.5,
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
  childToggleBtn: {
    paddingHorizontal: 4,
    height: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  childToggleText: {
    fontSize: 11,
    opacity: 0.75,
  },
  rowMenuBtn: {
    width: 22,
    height: 22,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  timeText: {
    fontSize: 11,
    opacity: 0.7,
  },
  childrenWrap: {
    marginLeft: 28,
    borderLeftWidth: StyleSheet.hairlineWidth,
    paddingLeft: 8,
    marginTop: 2,
    marginBottom: 4,
    gap: 2,
  },
  olderToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 32,
    paddingHorizontal: 18,
    marginTop: 8,
    gap: 10,
  },
  olderToggleText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "500",
  },
  flatList: {
    paddingTop: 4,
    gap: 2,
  },
  emptyWrap: {
    paddingHorizontal: 18,
    paddingVertical: 24,
    alignItems: "flex-start",
    gap: 10,
  },
  emptyHint: {
    fontSize: 13,
  },
  crossHostBtn: {
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  crossHostText: {
    fontSize: 12,
    fontWeight: "500",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.35)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 280,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 10,
    gap: 4,
  },
  modalTitle: {
    fontSize: 11,
    fontWeight: "600",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  menuList: {
    gap: 4,
  },
  popoverRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 8,
    gap: 8,
  },
  hostMenuDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  popoverRowTitle: {
    flex: 1,
    fontSize: 13,
  },
  popoverBadge: {
    fontSize: 11,
    fontWeight: "500",
  },
  popoverCount: {
    fontSize: 12,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  optionLabel: {
    fontSize: 13,
  },
  segmentGroup: {
    flexDirection: "row",
    borderRadius: 7,
    padding: 2,
    gap: 2,
  },
  segmentBtn: {
    paddingHorizontal: 9,
    height: 24,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentText: {
    fontSize: 12,
  },
  dangerActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 34,
    borderRadius: 8,
    paddingHorizontal: 10,
    gap: 6,
    marginTop: 4,
  },
  dangerActionText: {
    fontSize: 12,
    fontWeight: "500",
  },
});
