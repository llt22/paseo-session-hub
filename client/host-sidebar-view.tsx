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
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ALL_HOSTS_ID } from "../shared/constants";
import { getProjectLabels } from "../shared/contracts";
import {
  DEFAULT_HUB_PREFERENCES,
  type HubPreferencesValues,
  hubPreferences,
} from "../shared/settings";

type SidebarSortMode = "grouped" | "activity";
type ClassifiedStatus = "attention" | "running" | "idle" | "closed";
type DotAnimationMode = "static" | "pulse" | "breathe";

const HAS_CHINESE_RE = /[\u4e00-\u9fff]/;
const MAIN_LABEL = "paseo.main";
const PARENT_AGENT_ID_LABEL = "paseo.parent-agent-id";
const RECENT_PROJECT_LIMIT = 6;
const MAX_PARENT_DEPTH = 12;
const USE_NATIVE_DRIVER = Platform.OS !== "web";

const PROJECT_BADGE_COLORS = [
  "#5869A8",
  "#3F7F6B",
  "#9D6B43",
  "#7B63A6",
  "#437D8C",
  "#9B566E",
] as const;

function stripMainSuffix(title: string): string {
  const stripped = title.replace(/\s*[·•]\s*主\s*$/, "").trim();
  return stripped.length > 0 ? stripped : title;
}

function getParentAgentId(agent: PluginAgentSnapshot): string | null {
  return agent.parentAgentId || agent.labels?.[PARENT_AGENT_ID_LABEL] || null;
}

function isMainAgentSnapshot(agent: PluginAgentSnapshot): boolean {
  const labels = agent.labels ?? {};
  if (labels[MAIN_LABEL] === "1" || labels[MAIN_LABEL] === "true") return true;
  const title = agent.title?.trim() ?? "";
  return /(?:^|\s|[·•])主$/.test(title);
}

function isUrgentAgentSnapshot(agent: PluginAgentSnapshot): boolean {
  if (agent.status === "closed") return false;
  return (
    agent.status === "error" ||
    agent.attentionReason === "permission" ||
    agent.attentionReason === "error"
  );
}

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

function formatCompactTime(iso: string, nowTs: number): string {
  const ts = Date.parse(iso);
  if (!ts || Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((nowTs - ts) / 1000));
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

function getStatusColor(
  status: ClassifiedStatus,
  isError: boolean,
  colors: PluginSidebarViewProps["theme"]["colors"],
): string {
  if (status === "closed" || status === "idle") return colors.foregroundMuted;
  if (isError) return colors.statusDanger;
  if (status === "attention") return colors.statusWarning;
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

function useReduceMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReduceMotion(Boolean(enabled));
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (enabled) => {
      if (mounted) setReduceMotion(Boolean(enabled));
    });

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  return reduceMotion;
}

function AnimatedDotCore({
  color,
  size,
  mode,
}: {
  readonly color: string;
  readonly size: number;
  readonly mode: Exclude<DotAnimationMode, "static">;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    progress.setValue(0);
    const anim =
      mode === "pulse"
        ? Animated.loop(
            Animated.sequence([
              Animated.timing(progress, {
                toValue: 1,
                duration: 1350,
                easing: Easing.out(Easing.cubic),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
              Animated.delay(450),
              Animated.timing(progress, {
                toValue: 0,
                duration: 0,
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
          )
        : Animated.loop(
            Animated.sequence([
              Animated.timing(progress, {
                toValue: 1,
                duration: 800,
                easing: Easing.inOut(Easing.ease),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
              Animated.timing(progress, {
                toValue: 0,
                duration: 800,
                easing: Easing.inOut(Easing.ease),
                useNativeDriver: USE_NATIVE_DRIVER,
              }),
            ]),
          );
    anim.start();
    return () => {
      anim.stop();
    };
  }, [mode, progress]);

  if (mode === "pulse") {
    const ringScale = progress.interpolate({
      inputRange: [0, 1],
      outputRange: [1, 2.35],
    });
    const ringOpacity = progress.interpolate({
      inputRange: [0, 0.25, 1],
      outputRange: [0.55, 0.4, 0],
    });
    return (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
            opacity: ringOpacity,
            transform: [{ scale: ringScale }],
          }}
        />
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: color,
          }}
        />
      </View>
    );
  }

  const breatheOpacity = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.45],
  });
  return (
    <Animated.View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        opacity: breatheOpacity,
      }}
    />
  );
}

function StatusDot({
  color,
  size = 7,
  opacity = 1,
  mode = "static",
  reduceMotion = false,
}: {
  readonly color: string;
  readonly size?: number;
  readonly opacity?: number;
  readonly mode?: DotAnimationMode;
  readonly reduceMotion?: boolean;
}) {
  if (mode === "static" || reduceMotion) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          opacity,
        }}
      />
    );
  }
  return <AnimatedDotCore color={color} size={size} mode={mode} />;
}

function AnimatedRowIndicator({
  color,
  mode,
}: {
  readonly color: string;
  readonly mode: Exclude<DotAnimationMode, "static">;
}) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    progress.setValue(0);
    // 运行中持续平滑旋转；需处理铃铛在出现时轻摇 2 下后停在醒目静态，避免长期晃眼与耗电
    const anim =
      mode === "pulse"
        ? Animated.loop(
            Animated.timing(progress, {
              toValue: 1,
              duration: 1100,
              easing: Easing.linear,
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          )
        : Animated.sequence([
            Animated.timing(progress, {
              toValue: 1,
              duration: 110,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(progress, {
              toValue: -1,
              duration: 160,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(progress, {
              toValue: 0.7,
              duration: 140,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(progress, {
              toValue: -0.5,
              duration: 120,
              easing: Easing.inOut(Easing.ease),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
            Animated.timing(progress, {
              toValue: 0,
              duration: 110,
              easing: Easing.out(Easing.ease),
              useNativeDriver: USE_NATIVE_DRIVER,
            }),
          ]);
    anim.start();
    return () => {
      anim.stop();
    };
  }, [mode, progress]);

  if (mode === "pulse") {
    const rotate = progress.interpolate({
      inputRange: [0, 1],
      outputRange: ["0deg", "360deg"],
    });
    return (
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Icon name="Loader2" size={13} color={color} />
      </Animated.View>
    );
  }

  const bellRotate = progress.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ["-16deg", "0deg", "16deg"],
  });
  return (
    <Animated.View style={{ transform: [{ rotate: bellRotate }] }}>
      <Icon name="Bell" size={12} color={color} />
    </Animated.View>
  );
}

function RowStatusIndicator({
  color,
  opacity,
  mode,
  reduceMotion,
}: {
  readonly color: string;
  readonly opacity: number;
  readonly mode: DotAnimationMode;
  readonly reduceMotion: boolean;
}) {
  if (mode === "static") {
    return (
      <View
        style={{
          width: 7,
          height: 7,
          borderRadius: 3.5,
          backgroundColor: color,
          opacity,
        }}
      />
    );
  }
  if (reduceMotion) {
    return (
      <Icon
        name={mode === "pulse" ? "Loader2" : "Bell"}
        size={mode === "pulse" ? 13 : 12}
        color={color}
      />
    );
  }
  return <AnimatedRowIndicator color={color} mode={mode} />;
}

function useRowHover() {
  const [hovered, setHovered] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const onHoverIn = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHovered(true);
  }, []);

  const onHoverOut = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setHovered(false);
      timerRef.current = null;
    }, 80);
  }, []);

  return { hovered, onHoverIn, onHoverOut };
}

function getAgentDotMode(status: ClassifiedStatus): DotAnimationMode {
  if (status === "running") return "pulse";
  if (status === "attention") return "breathe";
  return "static";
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

interface AgentTopologyNode {
  readonly ref: AgentRef;
  readonly hostId: string;
  readonly id: string;
  readonly parentId: string | null;
  readonly isMain: boolean;
  readonly status: ClassifiedStatus;
  readonly isUrgent: boolean;
  readonly isError: boolean;
  readonly workspaceKey: string;
}

interface ResolvedMainline {
  readonly ref: AgentRef;
  readonly hostId: string;
  readonly workspaceKey: string;
  readonly effectiveStatus: ClassifiedStatus;
  readonly effectiveError: boolean;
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
  readonly hasCurrentAgent: boolean;
  readonly mainlines: ResolvedMainline[];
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
  readonly item: ResolvedMainline;
  readonly activeAgentKey: string | null;
  readonly nowTs: number;
  readonly reduceMotion: boolean;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly subtitle?: string | null;
  readonly onOpenMenu: (target: ActionMenuTarget) => void;
}

function AgentRow({
  item,
  activeAgentKey,
  nowTs,
  reduceMotion,
  navigation,
  theme,
  subtitle,
  onOpenMenu,
}: AgentRowProps) {
  const { reference, effectiveStatus, effectiveError } = {
    reference: item.ref,
    effectiveStatus: item.effectiveStatus,
    effectiveError: item.effectiveError,
  };
  const agent = useAgent(reference);
  const workspace = useWorkspace(agent?.workspace ?? "", (ws) => ({
    title: ws.title,
    name: ws.name,
  }));
  const { hovered, onHoverIn, onHoverOut } = useRowHover();

  if (!agent) return null;

  const isActive = activeAgentKey === reference.key;
  const dotColor = getStatusColor(effectiveStatus, effectiveError, theme.colors);
  const isMutedDot = effectiveStatus === "closed" || effectiveStatus === "idle";
  const rawTitle =
    agent.title?.trim() || workspace?.title?.trim() || workspace?.name || "未命名会话";
  const title = stripMainSuffix(rawTitle);
  const timeText = formatCompactTime(agent.lastActivityAt, nowTs);

  const openAgentMenu = () =>
    onOpenMenu({
      type: "agent",
      reference,
      title,
    });

  return (
    <View
      style={[
        styles.agentRow,
        isActive && { backgroundColor: theme.colors.surface2 },
        hovered && !isActive && { backgroundColor: theme.colors.surface1 },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`打开会话 ${title}`}
        onPress={() => navigation.openAgent(reference)}
        onLongPress={openAgentMenu}
        onHoverIn={onHoverIn}
        onHoverOut={onHoverOut}
        style={styles.rowMainPress}
      >
        <View style={styles.leadingSlot}>
          <RowStatusIndicator
            color={dotColor}
            opacity={isMutedDot ? 0.22 : 1}
            mode={getAgentDotMode(effectiveStatus)}
            reduceMotion={reduceMotion}
          />
        </View>

        <View style={styles.agentTextWrap}>
          <Text
            numberOfLines={1}
            style={[
              styles.agentTitle,
              {
                color: theme.colors.foreground,
                fontWeight: isActive || effectiveStatus === "attention" ? "600" : "400",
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
      </Pressable>

      <View style={styles.agentRight}>
        {hovered ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`会话 ${title} 操作菜单`}
            onPress={openAgentMenu}
            onHoverIn={onHoverIn}
            onHoverOut={onHoverOut}
            hitSlop={6}
            style={({ pressed }) => [
              styles.rowMenuBtn,
              pressed && { backgroundColor: theme.colors.surface2 },
            ]}
          >
            <Icon name="MoreHorizontal" size={14} color={theme.colors.foregroundMuted} />
          </Pressable>
        ) : timeText ? (
          <Text style={[styles.timeText, { color: theme.colors.foregroundMuted }]}>
            {timeText}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

interface FlatAgentRowProps {
  readonly item: ResolvedMainline;
  readonly showHost: boolean;
  readonly hostLabel: string;
  readonly activeAgentKey: string | null;
  readonly nowTs: number;
  readonly reduceMotion: boolean;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly onOpenMenu: (target: ActionMenuTarget) => void;
}

function FlatAgentRow({
  item,
  showHost,
  hostLabel,
  activeAgentKey,
  nowTs,
  reduceMotion,
  navigation,
  theme,
  onOpenMenu,
}: FlatAgentRowProps) {
  const agent = useAgent(item.ref);
  const workspace = useWorkspace(agent?.workspace ?? "", (ws) => ({
    projectDisplayName: ws.projectDisplayName,
  }));

  if (!agent) return null;

  const projectLabel = workspace?.projectDisplayName ?? "";
  const subtitle = showHost
    ? projectLabel
      ? `${hostLabel} · ${projectLabel}`
      : hostLabel
    : projectLabel || null;

  return (
    <AgentRow
      item={item}
      activeAgentKey={activeAgentKey}
      nowTs={nowTs}
      reduceMotion={reduceMotion}
      navigation={navigation}
      theme={theme}
      subtitle={subtitle}
      onOpenMenu={onOpenMenu}
    />
  );
}

function HostChip({
  host,
  selected,
  attentionCount,
  runningCount,
  reduceMotion,
  theme,
  onSelect,
}: {
  readonly host: PluginHostSummary;
  readonly selected: boolean;
  readonly attentionCount: number;
  readonly runningCount: number;
  readonly reduceMotion: boolean;
  readonly theme: PluginSidebarViewProps["theme"];
  readonly onSelect: () => void;
}) {
  const dotColor =
    attentionCount > 0
      ? theme.colors.statusWarning
      : runningCount > 0
        ? theme.colors.statusSuccess
        : host.status !== "online"
          ? getHostStatusColor(host.status, theme.colors)
          : null;

  const dotMode: DotAnimationMode =
    attentionCount > 0 ? "breathe" : runningCount > 0 ? "pulse" : "static";

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={`切换到主机 ${host.label}`}
      onPress={onSelect}
      style={({ pressed }) => [
        styles.hostChip,
        {
          backgroundColor: selected
            ? theme.colors.surface2
            : pressed
              ? theme.colors.surface1
              : "transparent",
        },
      ]}
    >
      {dotColor ? (
        <StatusDot
          color={dotColor}
          size={6}
          opacity={host.status === "online" ? 1 : 0.45}
          mode={dotMode}
          reduceMotion={reduceMotion}
        />
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          styles.hostChipText,
          {
            color: selected ? theme.colors.foreground : theme.colors.foregroundMuted,
            fontWeight: selected ? "600" : "400",
            opacity: host.status === "online" ? 1 : 0.6,
          },
        ]}
      >
        {host.label}
      </Text>
    </Pressable>
  );
}

interface ProjectSectionProps {
  readonly bucket: ProjectBucketData;
  readonly showHostTag: boolean;
  readonly collapsed: boolean;
  readonly isFirstInSection?: boolean;
  readonly activeAgentKey: string | null;
  readonly nowTs: number;
  readonly reduceMotion: boolean;
  readonly navigation: PluginSidebarViewProps["navigation"];
  readonly theme: PluginSidebarViewProps["theme"];
  readonly onToggleCollapse: () => void;
  readonly onOpenMenu: (target: ActionMenuTarget) => void;
}

function ProjectSection({
  bucket,
  showHostTag,
  collapsed,
  isFirstInSection = false,
  activeAgentKey,
  nowTs,
  reduceMotion,
  navigation,
  theme,
  onToggleCollapse,
  onOpenMenu,
}: ProjectSectionProps) {
  const { hovered, onHoverIn, onHoverOut } = useRowHover();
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
    <View style={[styles.projectGroup, isFirstInSection && styles.projectGroupFirst]}>
      <View
        style={[
          styles.projectHeader,
          hovered && { backgroundColor: theme.colors.surface1 },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${collapsed ? "展开" : "折叠"}项目 ${bucket.displayName}`}
          onPress={onToggleCollapse}
          onLongPress={openProjectMenu}
          onHoverIn={onHoverIn}
          onHoverOut={onHoverOut}
          style={styles.rowMainPress}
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
            <Text
              numberOfLines={1}
              style={[styles.projectHostTag, { color: theme.colors.foregroundMuted }]}
            >
              {bucket.hostLabel}
            </Text>
          ) : null}
        </Pressable>

        <View style={styles.projectRight}>
          {hovered ? (
            <View style={styles.projectHoverActions}>
              {bucket.projectRef ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`在 ${bucket.displayName} 中新建工作区`}
                  onPress={() => navigation.openProject(bucket.projectRef!)}
                  onHoverIn={onHoverIn}
                  onHoverOut={onHoverOut}
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.rowMenuBtn,
                    pressed && { backgroundColor: theme.colors.surface2 },
                  ]}
                >
                  <Icon name="Plus" size={14} color={theme.colors.foregroundMuted} />
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`项目 ${bucket.displayName} 菜单`}
                onPress={openProjectMenu}
                onHoverIn={onHoverIn}
                onHoverOut={onHoverOut}
                hitSlop={6}
                style={({ pressed }) => [
                  styles.rowMenuBtn,
                  pressed && { backgroundColor: theme.colors.surface2 },
                ]}
              >
                <Icon name="MoreHorizontal" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            </View>
          ) : collapsed ? (
            <View style={styles.projectCollapseHint}>
              <Text style={[styles.collapsedCount, { color: theme.colors.foregroundMuted }]}>
                {bucket.mainlines.length}
              </Text>
              <Icon name="ChevronRight" size={12} color={theme.colors.foregroundMuted} />
            </View>
          ) : null}
        </View>
      </View>

      {!collapsed ? (
        <View style={styles.projectAgentsList}>
          {bucket.mainlines.map((item) => (
            <AgentRow
              key={item.ref.key}
              item={item}
              activeAgentKey={activeAgentKey}
              nowTs={nowTs}
              reduceMotion={reduceMotion}
              navigation={navigation}
              theme={theme}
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
  const toast = useToast();
  const prefs = useSettings(hubPreferences);
  const fetchProjectLabels = useRpc(getProjectLabels);
  const reduceMotion = useReduceMotion();

  const [searchQuery, setSearchQuery] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);
  const [olderExpanded, setOlderExpanded] = useState(false);
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false);
  const [actionMenu, setActionMenu] = useState<ActionMenuTarget | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [optimisticPrefs, setOptimisticPrefs] = useState<HubPreferencesValues | null>(null);

  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const savingInFlightRef = useRef(false);
  const queuedSaveValuesRef = useRef<HubPreferencesValues | null>(null);

  // 每分钟刷新相对时间显示
  useEffect(() => {
    const timer = setInterval(() => {
      setNowTs(Date.now());
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setConfirmArchive(false);
    setArchiving(false);
  }, [actionMenu]);

  const prefValues =
    optimisticPrefs ?? (prefs.status === "ready" ? prefs.values : DEFAULT_HUB_PREFERENCES);

  const flushPrefsSave = useCallback(async (valuesToSave: HubPreferencesValues) => {
    const currentPrefs = prefsRef.current;
    if (currentPrefs.status !== "ready") return;
    if (savingInFlightRef.current) {
      queuedSaveValuesRef.current = valuesToSave;
      return;
    }

    savingInFlightRef.current = true;
    try {
      const ok = await currentPrefs.save(valuesToSave, currentPrefs.revision);
      if (!ok) {
        setOptimisticPrefs(null);
        toast.error("偏好保存失败，已恢复原设置");
      }
    } catch {
      setOptimisticPrefs(null);
      toast.error("偏好保存失败，已恢复原设置");
    } finally {
      savingInFlightRef.current = false;
      const queued = queuedSaveValuesRef.current;
      queuedSaveValuesRef.current = null;
      if (queued) {
        void flushPrefsSave(queued);
      } else {
        setOptimisticPrefs(null);
      }
    }
  }, [toast]);

  const savePrefs = useCallback(
    (patch: Partial<HubPreferencesValues>) => {
      if (prefsRef.current.status !== "ready") return;
      const base = optimisticPrefs ?? prefsRef.current.values;
      const next = { ...base, ...patch };
      setOptimisticPrefs(next);
      void flushPrefsSave(next);
    },
    [flushPrefsSave, optimisticPrefs],
  );

  const { data: rpcProjectLabels } = useQuery({
    queryKey: ["session-hub", "project-labels"],
    queryFn: () => fetchProjectLabels({}),
    staleTime: 60_000,
    retry: false,
  });

  const getProjectSearchText = useCallback(
    (projectId: string, projectName: string): string => {
      const parts = [projectName];
      const override = prefValues.projectAliases[projectName]?.trim();
      if (override) parts.push(override);
      const fromId = rpcProjectLabels?.byId?.[projectId]?.trim();
      if (fromId) parts.push(fromId);
      const fromName = rpcProjectLabels?.byName?.[projectName]?.trim();
      if (fromName) parts.push(fromName);
      return parts.join(" ").toLowerCase();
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

  const sortMode: SidebarSortMode = prefValues.sidebarSortMode;
  const queryLower = searchQuery.trim().toLowerCase();
  const isSearching = queryLower.length > 0;

  // 工作区与项目元数据（全主机一次订阅）
  const projectRefs = useProjects();
  const workspaceGroups = useWorkspaces({
    where: (ws) => !ws.background,
    groupBy: (ws) =>
      `${ws.hostId}\0${ws.project.key}\0${ws.projectId}\0${ws.projectDisplayName}`,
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
          projectName: projectName || "未命名项目",
        });
      }
    }
    return map;
  }, [workspaceGroups]);

  // 单次 useAgents 订阅全部非 background 会话并保留 lastActivityAt 降序
  const groupedRawAgents = useAgents({
    where: (agent) => !agent.background,
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (agent) => {
      const isMain = isMainAgentSnapshot(agent) ? "1" : "0";
      const status = classifyAgentStatus(agent);
      const isUrgent = isUrgentAgentSnapshot(agent) ? "1" : "0";
      const isError =
        agent.status === "error" || agent.attentionReason === "error" ? "1" : "0";
      const parentId = getParentAgentId(agent) ?? "";
      return `${agent.hostId}\0${agent.id}\0${parentId}\0${isMain}\0${status}\0${isUrgent}\0${isError}\0${agent.workspace.key}`;
    },
  });

  // 搜索匹配集合：仅当用户输入搜索词时执行过滤
  const searchMatchedKeys = useAgents({
    where: (agent) => {
      if (!queryLower || agent.background) return false;
      const hostLabel = (hostLabelMap.get(agent.hostId) ?? "").toLowerCase();
      if (hostLabel.includes(queryLower)) return true;
      const meta = workspaceMetaByKey.get(agent.workspace.key);
      const projectText = meta ? getProjectSearchText(meta.projectId, meta.projectName) : "";
      const title = (agent.title ?? "").toLowerCase();
      const cwd = (agent.cwd ?? "").toLowerCase();
      return (
        title.includes(queryLower) ||
        projectText.includes(queryLower) ||
        cwd.includes(queryLower)
      );
    },
  });

  const searchKeySet = useMemo(() => {
    if (!isSearching) return null;
    const set = new Set<string>();
    for (const ref of searchMatchedKeys) {
      set.add(ref.key);
    }
    return set;
  }, [isSearching, searchMatchedKeys]);

  // 根据 data-loader.ts 完全一致的规则：解析主线 + 子会话 permission/error/running 冒泡
  const {
    hostStatsMap,
    scopedMainlines,
    attentionCount,
    runningCount,
  } = useMemo(() => {
    const nodes: AgentTopologyNode[] = [];
    const byKey = new Map<string, AgentTopologyNode>();

    for (const group of groupedRawAgents) {
      const ref = group.items[0];
      if (!ref) continue;
      const [
        hostId = "",
        id = "",
        parentIdRaw = "",
        isMainFlag = "0",
        statusRaw = "idle",
        isUrgentFlag = "0",
        isErrorFlag = "0",
        workspaceKey = "",
      ] = group.key.split("\0");
      const node: AgentTopologyNode = {
        ref,
        hostId,
        id,
        parentId: parentIdRaw || null,
        isMain: isMainFlag === "1",
        status: statusRaw as ClassifiedStatus,
        isUrgent: isUrgentFlag === "1",
        isError: isErrorFlag === "1",
        workspaceKey,
      };
      nodes.push(node);
      byKey.set(`${hostId}:${id}`, node);
    }

    const resolveRootKey = (node: AgentTopologyNode): string => {
      const selfKey = `${node.hostId}:${node.id}`;
      if (node.isMain || !node.parentId) return selfKey;

      const visited = new Set<string>([selfKey]);
      let current = node;
      for (let depth = 0; depth < MAX_PARENT_DEPTH; depth += 1) {
        if (!current.parentId) break;
        const parentKey = `${current.hostId}:${current.parentId}`;
        if (visited.has(parentKey)) break;
        const parent = byKey.get(parentKey);
        if (!parent) break;
        visited.add(parentKey);
        if (parent.isMain) return parentKey;
        current = parent;
      }
      return `${current.hostId}:${current.id}`;
    };

    const roots: AgentTopologyNode[] = [];
    const childrenByRoot = new Map<string, AgentTopologyNode[]>();

    for (const node of nodes) {
      const selfKey = `${node.hostId}:${node.id}`;
      const rootKey = resolveRootKey(node);
      if (rootKey === selfKey) {
        roots.push(node);
      } else {
        const list = childrenByRoot.get(rootKey) ?? [];
        list.push(node);
        childrenByRoot.set(rootKey, list);
      }
    }

    const statsByHost = new Map<string, { attention: number; running: number }>();
    const mainlines: ResolvedMainline[] = [];
    let scopedAttention = 0;
    let scopedRunning = 0;

    for (const root of roots) {
      const rootKey = `${root.hostId}:${root.id}`;
      const children = childrenByRoot.get(rootKey) ?? [];

      let childRunning = false;
      let urgentChild: AgentTopologyNode | null = null;
      for (const child of children) {
        if (child.status === "running") childRunning = true;
        if (child.isUrgent && !urgentChild) urgentChild = child;
      }

      let effectiveStatus: ClassifiedStatus = root.status;
      let effectiveError = root.isError;
      if (root.isUrgent) {
        effectiveStatus = "attention";
        effectiveError = root.isError;
      } else if (urgentChild) {
        effectiveStatus = "attention";
        effectiveError = urgentChild.isError;
      } else if (root.status === "attention") {
        effectiveStatus = "attention";
      } else if (root.status === "running" || childRunning) {
        effectiveStatus = "running";
        effectiveError = false;
      }

      // 统计每台主机的小红点/绿点
      const hostStat = statsByHost.get(root.hostId) ?? { attention: 0, running: 0 };
      if (effectiveStatus === "attention") hostStat.attention += 1;
      else if (effectiveStatus === "running") hostStat.running += 1;
      statsByHost.set(root.hostId, hostStat);

      // 当前选中主机过滤
      if (!isAllHosts && root.hostId !== selectedHostId) continue;

      if (effectiveStatus === "attention") scopedAttention += 1;
      else if (effectiveStatus === "running") scopedRunning += 1;

      if (onlyActive && effectiveStatus !== "attention" && effectiveStatus !== "running") {
        continue;
      }

      if (searchKeySet) {
        const selfMatch = searchKeySet.has(root.ref.key);
        const childMatch = children.some((c) => searchKeySet.has(c.ref.key));
        if (!selfMatch && !childMatch) continue;
      }

      mainlines.push({
        ref: root.ref,
        hostId: root.hostId,
        workspaceKey: root.workspaceKey,
        effectiveStatus,
        effectiveError,
      });
    }

    return {
      hostStatsMap: statsByHost,
      scopedMainlines: mainlines,
      attentionCount: scopedAttention,
      runningCount: scopedRunning,
    };
  }, [groupedRawAgents, isAllHosts, onlyActive, searchKeySet, selectedHostId]);

  const pinnedSet = useMemo(() => new Set(prefValues.pinnedProjects), [prefValues.pinnedProjects]);
  const collapsedProjects = useMemo(
    () => new Set(prefValues.sidebarCollapsedProjects),
    [prefValues.sidebarCollapsedProjects],
  );

  const activeAgentKey = active.agent?.key ?? null;

  const { pinnedBuckets, recentBuckets, olderBuckets } = useMemo(() => {
    if (sortMode !== "grouped") {
      return { pinnedBuckets: [], recentBuckets: [], olderBuckets: [] };
    }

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
        hasActive: boolean;
        hasCurrentAgent: boolean;
        readonly mainlines: ResolvedMainline[];
      }
    >();

    for (const item of scopedMainlines) {
      const meta = workspaceMetaByKey.get(item.workspaceKey);
      const hostId = meta?.hostId ?? item.hostId;
      const projectKey = meta?.projectKey ?? `orphan:${item.workspaceKey}`;
      const projectId = meta?.projectId ?? "";
      const projectName = meta?.projectName ?? "其他工作区";
      const bucketKey = meta ? `${hostId}::${projectName}` : `${hostId}::${projectKey}`;

      let bucket = map.get(projectKey);
      if (!bucket) {
        const pinned = pinnedSet.has(bucketKey) || (meta ? pinnedSet.has(projectName) : false);
        bucket = {
          bucketKey,
          hostId,
          hostLabel: hostLabelMap.get(hostId) ?? hostId,
          projectKey,
          projectId,
          projectName,
          displayName: projectName,
          projectRef: projectRefByKey.get(projectKey) ?? null,
          pinned,
          hasActive: false,
          hasCurrentAgent: false,
          mainlines: [],
        };
        map.set(projectKey, bucket);
      }

      bucket.mainlines.push(item);
      if (item.effectiveStatus === "attention" || item.effectiveStatus === "running") {
        bucket.hasActive = true;
      }
      if (activeAgentKey && item.ref.key === activeAgentKey) {
        bucket.hasCurrentAgent = true;
      }
    }

    const pinnedList: ProjectBucketData[] = [];
    const regularList: ProjectBucketData[] = [];
    for (const bucket of map.values()) {
      if (bucket.pinned) pinnedList.push(bucket);
      else regularList.push(bucket);
    }

    if (isSearching || onlyActive) {
      return { pinnedBuckets: pinnedList, recentBuckets: regularList, olderBuckets: [] };
    }

    const recent: ProjectBucketData[] = [];
    const older: ProjectBucketData[] = [];
    for (const bucket of regularList) {
      if (bucket.hasActive || bucket.hasCurrentAgent || recent.length < RECENT_PROJECT_LIMIT) {
        recent.push(bucket);
      } else {
        older.push(bucket);
      }
    }

    return { pinnedBuckets: pinnedList, recentBuckets: recent, olderBuckets: older };
  }, [
    activeAgentKey,
    hostLabelMap,
    isSearching,
    onlyActive,
    pinnedSet,
    projectRefByKey,
    scopedMainlines,
    sortMode,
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
      toast.error("归档会话失败，请重试");
    } finally {
      setArchiving(false);
    }
  }, [actionMenu, archiving, confirmArchive, paseo, toast]);

  const activeCount = attentionCount + runningCount;
  const hasAnyProjects =
    pinnedBuckets.length > 0 || recentBuckets.length > 0 || olderBuckets.length > 0;

  const emptyMessage = useMemo(() => {
    if (isSearching || onlyActive) return "没有匹配的会话";
    if (currentHost && currentHost.status !== "online") {
      return currentHost.status === "connecting"
        ? `正在连接主机「${currentHost.label}」...`
        : `主机「${currentHost.label}」当前离线`;
    }
    if (prefs.status === "loading") return "正在加载会话...";
    return "当前主机暂无活跃会话";
  }, [currentHost, isSearching, onlyActive, prefs.status]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surface0 }]}>
      {/* 1. 顶部区：平铺主机切换 + 搜索与视图选项 + 轻量活跃条 */}
      <View style={[styles.topArea, { borderBottomColor: theme.colors.border }]}>
        {sortedHosts.length > 1 ? (
          <View style={styles.hostChipsWrap}>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: isAllHosts }}
              accessibilityLabel="切换到全部主机"
              onPress={() => savePrefs({ sidebarSelectedHostId: ALL_HOSTS_ID })}
              style={({ pressed }) => [
                styles.hostChip,
                {
                  backgroundColor: isAllHosts
                    ? theme.colors.surface2
                    : pressed
                      ? theme.colors.surface1
                      : "transparent",
                },
              ]}
            >
              <Text
                style={[
                  styles.hostChipText,
                  {
                    color: isAllHosts ? theme.colors.foreground : theme.colors.foregroundMuted,
                    fontWeight: isAllHosts ? "600" : "400",
                  },
                ]}
              >
                全部
              </Text>
            </Pressable>

            {sortedHosts.map((host) => {
              const st = hostStatsMap.get(host.serverId);
              return (
                <HostChip
                  key={host.serverId}
                  host={host}
                  selected={selectedHostId === host.serverId}
                  attentionCount={st?.attention ?? 0}
                  runningCount={st?.running ?? 0}
                  reduceMotion={reduceMotion}
                  theme={theme}
                  onSelect={() => savePrefs({ sidebarSelectedHostId: host.serverId })}
                />
              );
            })}
          </View>
        ) : null}

        <View style={styles.searchRow}>
          <View style={[styles.searchBox, { backgroundColor: theme.colors.surface1 }]}>
            <Icon name="Search" size={13} color={theme.colors.foregroundMuted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="搜索会话或项目..."
              placeholderTextColor={theme.colors.foregroundMuted}
              style={[styles.searchInput, { color: theme.colors.foreground }]}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {isSearching ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空搜索"
                onPress={() => setSearchQuery("")}
                hitSlop={6}
              >
                <Icon name="X" size={13} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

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

        {activeCount > 0 || onlyActive ? (
          <View style={styles.activeStrip}>
            <View style={styles.activeStripCounts}>
              {attentionCount > 0 ? (
                <View style={styles.activeItem}>
                  <StatusDot
                    color={theme.colors.statusWarning}
                    size={6}
                    mode="breathe"
                    reduceMotion={reduceMotion}
                  />
                  <Text style={[styles.activeText, { color: theme.colors.foregroundMuted }]}>
                    {attentionCount} 需处理
                  </Text>
                </View>
              ) : null}
              {runningCount > 0 ? (
                <View style={styles.activeItem}>
                  <StatusDot
                    color={theme.colors.statusSuccess}
                    size={6}
                    mode="pulse"
                    reduceMotion={reduceMotion}
                  />
                  <Text style={[styles.activeText, { color: theme.colors.foregroundMuted }]}>
                    {runningCount} 运行中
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
      </View>

      {/* 2. 渐进分层主体：已置顶 → 最近活跃 → 更早的项目（折叠） */}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        {sortMode === "grouped" ? (
          !hasAnyProjects ? (
            <View style={styles.emptyWrap}>
              <Text style={[styles.emptyHint, { color: theme.colors.foregroundMuted }]}>
                {emptyMessage}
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
                <View style={[styles.tierBlock, styles.tierBlockFirst]}>
                  <Text style={[styles.tierLabel, { color: theme.colors.foregroundMuted }]}>
                    已置顶
                  </Text>
                  {pinnedBuckets.map((bucket, idx) => (
                    <ProjectSection
                      key={bucket.projectKey}
                      bucket={bucket}
                      showHostTag={isAllHosts}
                      collapsed={
                        !isSearching &&
                        !onlyActive &&
                        !bucket.hasCurrentAgent &&
                        collapsedProjects.has(`${bucket.hostId}::${bucket.projectKey}`)
                      }
                      isFirstInSection={idx === 0}
                      activeAgentKey={activeAgentKey}
                      nowTs={nowTs}
                      reduceMotion={reduceMotion}
                      navigation={navigation}
                      theme={theme}
                      onToggleCollapse={() =>
                        toggleProjectCollapsed(`${bucket.hostId}::${bucket.projectKey}`)
                      }
                      onOpenMenu={setActionMenu}
                    />
                  ))}
                </View>
              ) : null}

              {recentBuckets.length > 0 ? (
                <View
                  style={[
                    styles.tierBlock,
                    pinnedBuckets.length === 0 && styles.tierBlockFirst,
                  ]}
                >
                  {pinnedBuckets.length > 0 || olderBuckets.length > 0 ? (
                    <Text style={[styles.tierLabel, { color: theme.colors.foregroundMuted }]}>
                      最近活跃
                    </Text>
                  ) : null}
                  {recentBuckets.map((bucket, idx) => (
                    <ProjectSection
                      key={bucket.projectKey}
                      bucket={bucket}
                      showHostTag={isAllHosts}
                      collapsed={
                        !isSearching &&
                        !onlyActive &&
                        !bucket.hasCurrentAgent &&
                        collapsedProjects.has(`${bucket.hostId}::${bucket.projectKey}`)
                      }
                      isFirstInSection={
                        idx === 0 && (pinnedBuckets.length > 0 || olderBuckets.length > 0)
                      }
                      activeAgentKey={activeAgentKey}
                      nowTs={nowTs}
                      reduceMotion={reduceMotion}
                      navigation={navigation}
                      theme={theme}
                      onToggleCollapse={() =>
                        toggleProjectCollapsed(`${bucket.hostId}::${bucket.projectKey}`)
                      }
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
                          collapsed={
                            !bucket.hasCurrentAgent &&
                            collapsedProjects.has(`${bucket.hostId}::${bucket.projectKey}`)
                          }
                          activeAgentKey={activeAgentKey}
                          nowTs={nowTs}
                          reduceMotion={reduceMotion}
                          navigation={navigation}
                          theme={theme}
                          onToggleCollapse={() =>
                            toggleProjectCollapsed(`${bucket.hostId}::${bucket.projectKey}`)
                          }
                          onOpenMenu={setActionMenu}
                        />
                      ))
                    : null}
                </View>
              ) : null}
            </View>
          )
        ) : scopedMainlines.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyHint, { color: theme.colors.foregroundMuted }]}>
              {emptyMessage}
            </Text>
          </View>
        ) : (
          <View style={styles.flatList}>
            {scopedMainlines.map((item) => (
              <FlatAgentRow
                key={item.ref.key}
                item={item}
                showHost={isAllHosts}
                hostLabel={hostLabelMap.get(item.hostId) ?? item.hostId}
                activeAgentKey={activeAgentKey}
                nowTs={nowTs}
                reduceMotion={reduceMotion}
                navigation={navigation}
                theme={theme}
                onOpenMenu={setActionMenu}
              />
            ))}
          </View>
        )}
      </ScrollView>

      {/* 覆盖浮层 1：视图选项菜单 */}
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
          </Pressable>
        </Pressable>
      </Modal>

      {/* 覆盖浮层 2：行级操作菜单（会话/项目共用） */}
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
  topArea: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 8,
    gap: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  hostChipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 4,
  },
  hostChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    height: 24,
    borderRadius: 6,
  },
  hostChipText: {
    fontSize: 12,
    lineHeight: 16,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBox: {
    flex: 1,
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
    height: 24,
    paddingHorizontal: 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
    marginTop: 14,
  },
  tierBlockFirst: {
    marginTop: 4,
  },
  tierLabel: {
    fontSize: 11,
    fontWeight: "500",
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 0,
    opacity: 0.72,
  },
  projectGroup: {
    marginTop: 10,
  },
  projectGroupFirst: {
    marginTop: 6,
  },
  projectHeader: {
    flexDirection: "row",
    alignItems: "center",
    height: 30,
    paddingHorizontal: 10,
    marginHorizontal: 8,
    borderRadius: 8,
    gap: 8,
  },
  rowMainPress: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    alignSelf: "stretch",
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
    color: "rgba(255, 255, 255, 0.92)",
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
  projectCollapseHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    opacity: 0.65,
  },
  collapsedCount: {
    fontSize: 11,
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
    gap: 8,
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
  agentSubtitle: {
    fontSize: 11,
    lineHeight: 14,
  },
  agentRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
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
  olderToggleRow: {
    flexDirection: "row",
    alignItems: "center",
    height: 32,
    paddingHorizontal: 10,
    marginHorizontal: 8,
    borderRadius: 8,
    marginTop: 6,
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
    backgroundColor: "rgba(0, 0, 0, 0.08)",
    justifyContent: "flex-start",
    alignItems: "flex-start",
    paddingTop: 96,
    paddingLeft: 16,
    paddingRight: 16,
  },
  modalCard: {
    width: 248,
    maxWidth: "100%",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
    gap: 4,
    shadowColor: "#000000",
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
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
  popoverRowTitle: {
    flex: 1,
    fontSize: 13,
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
});
