import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import {
  type AgentRef,
  type PluginSidebarViewProps,
  type ProjectRef,
  useAgents,
  useHosts,
  usePaseo,
  useProjects,
  useTranslation,
  useWorkspaces,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ALL_HOSTS_ID } from "../shared/settings";
import { AgentRow } from "./components/agent-row";
import { EmptyState, type EmptyAction, PrefsBanner } from "./components/empty-state";
import { HostSwitcher } from "./components/host-switcher";
import { type MenuAnchor, measureAnchor } from "./components/interaction";
import { MenuDivider, MenuItem, MenuOverlay, MenuSectionTitle } from "./components/menu";
import { ProjectSection } from "./components/project-section";
import { ListLink, SectionHeader } from "./components/section";
import { StatusDot } from "./components/status-icon";
import {
  bucketizeMainlines,
  decodeWorkspaceGroupKey,
  FLAT_PAGE_SIZE,
  type ProjectBucket,
  type WorkspaceProjectMeta,
  workspaceGroupKey,
} from "./domain/buckets";
import { togglePinnedList } from "./domain/keys";
import {
  buildTopology,
  decodeStates,
  resolveActiveRootRefKey,
  resolveMainlines,
  stateGroupKey,
  topologyGroupKey,
} from "./domain/topology";
import { messages } from "./i18n";
import { usePreferences } from "./prefs";
import { useSidebarUi } from "./theme";

type MenuState =
  | { readonly type: "options"; readonly anchor: MenuAnchor }
  | { readonly type: "agent"; readonly anchor: MenuAnchor; readonly ref: AgentRef; readonly title: string }
  | { readonly type: "project"; readonly anchor: MenuAnchor; readonly bucket: ProjectBucket };

const EMPTY_SET: ReadonlySet<string> = new Set();

export function MainlineSidebarView({ active, navigation, theme, layout }: PluginSidebarViewProps) {
  const ui = useSidebarUi(theme, layout);
  const { styles, palette, metrics } = ui;
  const { t } = useTranslation(messages);
  const toast = useToast();
  const paseo = usePaseo();
  const prefs = usePreferences();
  const hosts = useHosts();

  const [searchQuery, setSearchQuery] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);
  const [olderExpanded, setOlderExpanded] = useState(false);
  const [expandedRows, setExpandedRows] = useState<ReadonlySet<string>>(EMPTY_SET);
  const [flatLimit, setFlatLimit] = useState(FLAT_PAGE_SIZE);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const optionsButtonRef = useRef<View>(null);

  // 宿主每次渲染可能传新的 navigation 对象，回调经 ref 读取以保持引用稳定。
  const navigationRef = useRef(navigation);
  navigationRef.current = navigation;

  // ---- 主机 ----
  const sortedHosts = useMemo(
    () =>
      [...hosts].sort((a, b) => (a.status === "online" ? 0 : 1) - (b.status === "online" ? 0 : 1)),
    [hosts],
  );
  const multiHost = hosts.length > 1;
  const hostLabels = useMemo(() => new Map(hosts.map((h) => [h.serverId, h.label])), [hosts]);
  const savedHostId = prefs.values.sidebarSelectedHostId;
  const selectedHostId =
    multiHost && savedHostId && savedHostId !== ALL_HOSTS_ID && hosts.some((h) => h.serverId === savedHostId)
      ? savedHostId
      : ALL_HOSTS_ID;
  const filterHostId = selectedHostId === ALL_HOSTS_ID ? null : selectedHostId;
  const sortMode = prefs.values.sidebarSortMode;

  // ---- 数据订阅 ----
  // 后台工作区里的会话不进主线，也不能落进「其他工作区」孤儿桶。
  const backgroundWorkspaceRefs = useWorkspaces({ where: (ws) => ws.background });
  const backgroundWorkspaceKeys = useMemo(
    () => new Set(backgroundWorkspaceRefs.map((ref) => ref.key)),
    [backgroundWorkspaceRefs],
  );
  const isVisibleAgent = useCallback(
    (agent: PluginAgentSnapshot) => !agent.background && !backgroundWorkspaceKeys.has(agent.workspace.key),
    [backgroundWorkspaceKeys],
  );

  const projectRefs = useProjects();
  const projectRefByKey = useMemo(() => new Map(projectRefs.map((ref) => [ref.key, ref])), [projectRefs]);
  const workspaceGroups = useWorkspaces({ where: (ws) => !ws.background, groupBy: workspaceGroupKey });
  const workspaceMeta = useMemo(() => {
    const map = new Map<string, WorkspaceProjectMeta>();
    for (const group of workspaceGroups) {
      const meta = decodeWorkspaceGroupKey(group.key);
      for (const ref of group.items) map.set(ref.key, meta);
    }
    return map;
  }, [workspaceGroups]);

  // 拓扑（父链、主线标记）与易变状态分两次订阅，且都不 orderBy：流式输出只影响状态分组。
  const topologyGroups = useAgents({ where: isVisibleAgent, groupBy: topologyGroupKey });
  const stateGroups = useAgents({ where: isVisibleAgent, groupBy: stateGroupKey });
  const topology = useMemo(() => buildTopology(topologyGroups), [topologyGroups]);
  const states = useMemo(() => decodeStates(stateGroups), [stateGroups]);

  const query = searchQuery.trim().toLowerCase();
  const isSearching = query.length > 0;
  const searchRefs = useAgents({
    where: (agent) => {
      if (!query || !isVisibleAgent(agent)) return false;
      const meta = workspaceMeta.get(agent.workspace.key);
      return (
        (agent.title ?? "").toLowerCase().includes(query) ||
        (meta?.projectName ?? "").toLowerCase().includes(query) ||
        (agent.cwd ?? "").toLowerCase().includes(query) ||
        (hostLabels.get(agent.hostId) ?? "").toLowerCase().includes(query)
      );
    },
  });
  const matchKeys = useMemo(
    () => (isSearching ? new Set(searchRefs.map((ref) => ref.key)) : null),
    [isSearching, searchRefs],
  );

  const activeRootRefKey = resolveActiveRootRefKey(topology, active.agent?.key ?? null);

  const { mainlines, hostActivity, attentionCount, runningCount } = useMemo(
    () => resolveMainlines(topology, states, { hostId: filterHostId, onlyActive, matchKeys }),
    [topology, states, filterHostId, onlyActive, matchKeys],
  );

  const pinnedSet = useMemo(() => new Set(prefs.values.pinnedProjects), [prefs.values.pinnedProjects]);
  const collapsedSet = useMemo(
    () => new Set(prefs.values.sidebarCollapsedProjects),
    [prefs.values.sidebarCollapsedProjects],
  );
  const tiers = useMemo(
    () =>
      bucketizeMainlines({
        mainlines,
        workspaceMeta,
        projectRefs: projectRefByKey,
        pinned: pinnedSet,
        activeRootRefKey,
        flatten: isSearching || onlyActive,
      }),
    [mainlines, workspaceMeta, projectRefByKey, pinnedSet, activeRootRefKey, isSearching, onlyActive],
  );

  // ---- 稳定回调 ----
  const { update } = prefs;
  const openAgent = useCallback((ref: AgentRef) => navigationRef.current.openAgent(ref), []);
  const newWorkspace = useCallback((ref: ProjectRef) => navigationRef.current.openProject(ref), []);
  const selectHost = useCallback(
    (id: string) => update(() => ({ sidebarSelectedHostId: id })),
    [update],
  );
  const toggleCollapse = useCallback(
    (prefKey: string) =>
      update((current) => ({
        sidebarCollapsedProjects: current.sidebarCollapsedProjects.includes(prefKey)
          ? current.sidebarCollapsedProjects.filter((k) => k !== prefKey)
          : [...current.sidebarCollapsedProjects, prefKey],
      })),
    [update],
  );
  const toggleRows = useCallback((prefKey: string) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(prefKey)) next.delete(prefKey);
      else next.add(prefKey);
      return next;
    });
  }, []);
  const openAgentMenu = useCallback((ref: AgentRef, title: string, anchor: MenuAnchor) => {
    setConfirmArchive(false);
    setMenu({ type: "agent", ref, title, anchor });
  }, []);
  const openProjectMenu = useCallback((bucket: ProjectBucket, anchor: MenuAnchor) => {
    setMenu({ type: "project", bucket, anchor });
  }, []);
  const closeMenu = useCallback(() => {
    setMenu(null);
    setConfirmArchive(false);
  }, []);

  const handleArchive = async (ref: AgentRef) => {
    if (archiving) return;
    if (!confirmArchive) {
      setConfirmArchive(true);
      return;
    }
    setArchiving(true);
    try {
      await paseo.agents.ref(ref).archive();
      closeMenu();
    } catch (error) {
      setConfirmArchive(false);
      toast.error(`${t("agent.archiveFailed")} (${String(error)})`);
    } finally {
      setArchiving(false);
    }
  };

  // ---- 渲染片段 ----
  const forceAll = isSearching || onlyActive;
  const renderProject = (bucket: ProjectBucket) => (
    <ProjectSection
      key={bucket.prefKey}
      bucket={bucket}
      collapsed={collapsedSet.has(bucket.prefKey)}
      forceExpanded={forceAll || bucket.hasCurrent}
      rowsExpanded={forceAll || expandedRows.has(bucket.prefKey)}
      hostTag={multiHost && filterHostId === null ? (hostLabels.get(bucket.hostId) ?? bucket.hostId) : null}
      activeRootRefKey={activeRootRefKey}
      ui={ui}
      onToggleCollapse={toggleCollapse}
      onToggleRows={toggleRows}
      onNewWorkspace={newWorkspace}
      onOpenProjectMenu={openProjectMenu}
      onOpenAgent={openAgent}
      onOpenAgentMenu={openAgentMenu}
    />
  );

  const emptyState = (() => {
    const actions: EmptyAction[] = [];
    if (isSearching || onlyActive) {
      if (isSearching && filterHostId !== null) {
        actions.push({ label: t("empty.searchAllHosts"), onPress: () => selectHost(ALL_HOSTS_ID) });
      }
      if (onlyActive) actions.push({ label: t("empty.clearFilters"), onPress: () => setOnlyActive(false) });
      return <EmptyState ui={ui} title={t("empty.noMatches")} hint={t("empty.noMatchesHint")} actions={actions} />;
    }
    if (hosts.length === 0) return <EmptyState ui={ui} title={t("empty.noHosts")} hint={t("empty.noHostsHint")} />;
    // 单主机，或选中了某台主机：说明这台主机的连接状态。全部主机时只有全部不在线才说明。
    const scopedHosts = filterHostId ? hosts.filter((h) => h.serverId === filterHostId) : hosts;
    const offlineHost = scopedHosts.every((h) => h.status !== "online") ? scopedHosts[0] : undefined;
    if (offlineHost) {
      const host = offlineHost.label;
      if (offlineHost.status === "connecting" || offlineHost.status === "idle") {
        return <EmptyState ui={ui} title={t("empty.connecting", { host })} hint={t("empty.connectingHint")} />;
      }
      if (offlineHost.status === "error") {
        return <EmptyState ui={ui} title={t("empty.hostError", { host })} hint={t("empty.offlineHint")} />;
      }
      return <EmptyState ui={ui} title={t("empty.offline", { host })} hint={t("empty.offlineHint")} />;
    }
    if (prefs.status === "loading") return <EmptyState ui={ui} title={t("empty.loading")} />;
    return <EmptyState ui={ui} title={t("empty.noSessions")} hint={t("empty.noSessionsHint")} />;
  })();

  const renderGrouped = () => {
    const { pinned, recent, older } = tiers;
    if (pinned.length + recent.length + older.length === 0) return emptyState;
    const labelled = pinned.length > 0 || older.length > 0;
    let ruled = false;
    const nextRuled = () => {
      const value = ruled;
      ruled = true;
      return value;
    };
    return (
      <>
        {pinned.length > 0 ? (
          <View>
            <SectionHeader ui={ui} title={t("tiers.pinned")} ruled={nextRuled()} />
            <View style={styles.sectionBody}>{pinned.map(renderProject)}</View>
          </View>
        ) : null}
        {recent.length > 0 ? (
          <View>
            {labelled ? <SectionHeader ui={ui} title={t("tiers.recent")} ruled={nextRuled()} /> : null}
            <View style={styles.sectionBody}>{recent.map(renderProject)}</View>
          </View>
        ) : null}
        {older.length > 0 ? (
          <View>
            <SectionHeader
              ui={ui}
              title={t("tiers.older")}
              count={older.length}
              ruled={nextRuled()}
              expanded={olderExpanded}
              onToggle={() => setOlderExpanded((v) => !v)}
            />
            {olderExpanded ? <View style={styles.sectionBody}>{older.map(renderProject)}</View> : null}
          </View>
        ) : null}
      </>
    );
  };

  const renderFlat = () => {
    if (mainlines.length === 0) return emptyState;
    const visible = mainlines.slice(0, flatLimit);
    const hidden = mainlines.length - visible.length;
    return (
      <View style={styles.sectionBody}>
        {visible.map((item) => {
          const meta = workspaceMeta.get(item.workspaceKey);
          const project = meta ? meta.projectName || t("project.unnamed") : t("project.orphan");
          const hostLabel = hostLabels.get(item.hostId) ?? item.hostId;
          return (
            <AgentRow
              key={item.ref.key}
              agentRef={item.ref}
              status={item.status}
              isError={item.isError}
              activityTs={item.activityTs}
              selected={item.ref.key === activeRootRefKey}
              subtitle={multiHost && filterHostId === null ? `${hostLabel} · ${project}` : project}
              ui={ui}
              onOpen={openAgent}
              onOpenMenu={openAgentMenu}
            />
          );
        })}
        {hidden > 0 ? (
          <ListLink
            ui={ui}
            icon="ChevronDown"
            label={t("list.showMore", { count: Math.min(hidden, FLAT_PAGE_SIZE) })}
            onPress={() => setFlatLimit((n) => n + FLAT_PAGE_SIZE)}
          />
        ) : flatLimit > FLAT_PAGE_SIZE ? (
          <ListLink
            ui={ui}
            icon="ChevronUp"
            label={t("list.showLess")}
            onPress={() => setFlatLimit(FLAT_PAGE_SIZE)}
          />
        ) : null}
      </View>
    );
  };

  const prefsProblem =
    prefs.status === "invalid"
      ? t("prefs.invalid")
      : prefs.status === "error"
        ? t("prefs.error", { error: prefs.error ?? "" })
        : null;
  const filtersActive = sortMode !== "grouped" || onlyActive;
  const activeCount = attentionCount + runningCount;

  const renderMenu = () => {
    if (!menu) return null;
    if (menu.type === "options") {
      return (
        <MenuOverlay anchor={menu.anchor} width={232} ui={ui} onClose={closeMenu}>
          <MenuSectionTitle ui={ui} title={t("options.sortSection")} />
          <MenuItem
            ui={ui}
            role="radio"
            label={t("options.byProject")}
            icon="FolderTree"
            checked={sortMode === "grouped"}
            onPress={() => {
              update(() => ({ sidebarSortMode: "grouped" }));
              closeMenu();
            }}
          />
          <MenuItem
            ui={ui}
            role="radio"
            label={t("options.byTime")}
            icon="Clock"
            checked={sortMode === "activity"}
            onPress={() => {
              update(() => ({ sidebarSortMode: "activity" }));
              closeMenu();
            }}
          />
          <MenuDivider ui={ui} />
          <MenuItem
            ui={ui}
            role="checkbox"
            label={t("options.onlyActive")}
            icon="Activity"
            checked={onlyActive}
            onPress={() => {
              setOnlyActive((v) => !v);
              closeMenu();
            }}
          />
        </MenuOverlay>
      );
    }
    if (menu.type === "agent") {
      const { ref } = menu;
      return (
        <MenuOverlay anchor={menu.anchor} width={260} ui={ui} onClose={closeMenu}>
          <MenuItem
            ui={ui}
            label={t("agent.open")}
            icon="ArrowUpRight"
            onPress={() => {
              openAgent(ref);
              closeMenu();
            }}
          />
          <MenuItem
            ui={ui}
            danger
            disabled={archiving}
            label={archiving ? t("agent.archiving") : confirmArchive ? t("agent.archiveConfirm") : t("agent.archive")}
            icon={confirmArchive ? "TriangleAlert" : "Archive"}
            onPress={() => void handleArchive(ref)}
          />
        </MenuOverlay>
      );
    }
    const { bucket } = menu;
    const projectRef = bucket.projectRef;
    return (
      <MenuOverlay anchor={menu.anchor} width={260} ui={ui} onClose={closeMenu}>
        {projectRef ? (
          <MenuItem
            ui={ui}
            label={t("project.newWorkspace")}
            icon="Plus"
            onPress={() => {
              newWorkspace(projectRef);
              closeMenu();
            }}
          />
        ) : null}
        <MenuItem
          ui={ui}
          label={bucket.pinned ? t("project.unpin") : t("project.pin")}
          icon={bucket.pinned ? "PinOff" : "Pin"}
          onPress={() => {
            update((current) => ({
              pinnedProjects: togglePinnedList(
                current.pinnedProjects,
                bucket.hostId,
                bucket.projectKey,
                bucket.projectName,
              ),
            }));
            closeMenu();
          }}
        />
      </MenuOverlay>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.topArea}>
        {multiHost ? (
          <HostSwitcher
            hosts={sortedHosts}
            selectedHostId={selectedHostId}
            allHostsId={ALL_HOSTS_ID}
            activity={hostActivity}
            labels={{
              all: t("hosts.all"),
              switchToAll: t("hosts.switchToAll"),
              switchTo: (host) => t("hosts.switchTo", { host }),
            }}
            ui={ui}
            onSelect={selectHost}
          />
        ) : null}

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Icon name="Search" size={metrics.compact ? 16 : 13} color={palette.muted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t("search.placeholder")}
              placeholderTextColor={palette.muted}
              accessibilityLabel={t("search.placeholder")}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.searchInput}
            />
            {isSearching ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("search.clear")}
                onPress={() => setSearchQuery("")}
                hitSlop={6}
              >
                <Icon name="X" size={metrics.compact ? 16 : 13} color={palette.muted} />
              </Pressable>
            ) : null}
          </View>
          <View ref={optionsButtonRef} collapsable={false}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("options.button")}
              accessibilityState={{ expanded: menu?.type === "options" }}
              onPress={() =>
                measureAnchor(optionsButtonRef.current, (anchor) => setMenu({ type: "options", anchor }))
              }
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.iconButton,
                pressed ? { backgroundColor: palette.selected } : hovered ? { backgroundColor: palette.hover } : null,
              ]}
            >
              <Icon
                name="Settings2"
                size={metrics.compact ? 18 : 14}
                color={filtersActive ? palette.foreground : palette.muted}
              />
              {filtersActive ? <View style={styles.filterDot} /> : null}
            </Pressable>
          </View>
        </View>

        {activeCount > 0 || onlyActive ? (
          <View style={styles.activeStrip}>
            <View style={styles.activeCounts}>
              {attentionCount > 0 ? (
                <View style={styles.activeItem}>
                  <StatusDot color={palette.warning} size={6} mode="breathe" />
                  <Text style={styles.activeText}>{t("activity.attention", { count: attentionCount })}</Text>
                </View>
              ) : null}
              {runningCount > 0 ? (
                <View style={styles.activeItem}>
                  <StatusDot color={palette.success} size={6} mode="pulse" />
                  <Text style={styles.activeText}>{t("activity.running", { count: runningCount })}</Text>
                </View>
              ) : null}
              {activeCount === 0 ? <Text style={styles.activeText}>{t("activity.none")}</Text> : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: onlyActive }}
              onPress={() => setOnlyActive((v) => !v)}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                styles.activeToggle,
                onlyActive || pressed
                  ? { backgroundColor: palette.selected }
                  : hovered
                    ? { backgroundColor: palette.hover }
                    : null,
              ]}
            >
              <Text style={[styles.activeText, onlyActive && styles.textLit]}>
                {onlyActive ? t("activity.showAll") : t("activity.onlyActive")}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {prefsProblem ? (
          <PrefsBanner
            ui={ui}
            message={prefsProblem}
            actions={[
              { label: t("prefs.retry"), onPress: prefs.reload },
              { label: t("prefs.reset"), onPress: prefs.reset },
            ]}
          />
        ) : null}
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {sortMode === "grouped" ? renderGrouped() : renderFlat()}
      </ScrollView>

      {renderMenu()}
    </View>
  );
}
