import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { Icon, Modal, useToast } from "@getpaseo/plugin/client/react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import { ActionModal } from "./action-modal";
import { ChildrenModal } from "./children-modal";
import {
  buildDisplayRows,
  buildProjectBuckets,
  buildSingleProjectRows,
  isBucketPinned,
  projectBucketKey,
  type DisplayRow,
} from "./data-loader";
import { HubHeader } from "./hub-header";
import { MainlineCard, type PreviewHoverPayload } from "./mainline-card";
import { ProjectTabs, type ProjectTabItem } from "./project-tabs";
import { SessionDrawer } from "./session-drawer";
import type { SessionPreview } from "./session-preview";
import { isStateHovered, ThemePaletteProvider, useHubPalette } from "./theme";
import { useSessions } from "./use-sessions";
import { measureRelativeRect, subscribeEscapeKey, type RelativeRect } from "./web";
import type { MainlineEntry } from "../shared/types";

const GRID_GAP = 10;
const MIN_CARD_WIDTH = 300;
const MAX_COLUMNS = 4;
const MAX_CONTENT_WIDTH = 1360;

function SkeletonGrid({ columns, gutter }: { readonly columns: number; readonly gutter: number }) {
  const palette = useHubPalette();
  const rows = [0, 1];
  const cols = Array.from({ length: columns }, (_, i) => i);

  return (
    <View style={[styles.skeletonWrap, { paddingHorizontal: gutter }]}>
      {rows.map((r) => (
        <View key={r} style={styles.gridRow}>
          {cols.map((c) => (
            <View
              key={c}
              style={[
                styles.skeletonCard,
                {
                  backgroundColor: palette.card,
                  borderColor: palette.hairline,
                },
              ]}
            >
              <View style={[styles.skeletonLineShort, { backgroundColor: palette.subtleFill }]} />
              <View style={[styles.skeletonLineLong, { backgroundColor: palette.subtleFill }]} />
              <View style={[styles.skeletonLineMid, { backgroundColor: palette.subtleFill }]} />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

function SessionHubContent({ layout, host, navigation }: PluginSurfaceProps) {
  const palette = useHubPalette();
  const toast = useToast();

  const {
    allEntries,
    filteredEntries,
    projectBuckets,
    stats,
    hosts,
    selectedHostId,
    isAllHosts,
    setSelectedHostId,
    onlyMain,
    setOnlyMain,
    isLoading,
    isFetching,
    error,
    searchQuery,
    setSearchQuery,
    activeTab,
    setActiveTab,
    sortMode,
    setSortMode,
    refetch,
    archiveSessions,
    sweepStaleSubSessions,
    isArchiving,
    renameWorkspace,
    isRenaming,
    sendMessageToSession,
    getProjectZhName,
    formatProjectName,
    setProjectAlias,
    pinnedProjects,
    isProjectPinned,
    toggleProjectPin,
    selectedProject,
    setSelectedProject,
  } = useSessions(host);

  const [now, setNow] = useState(() => Date.now());
  const { width: windowWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(0);
  const [leftPaneWidth, setLeftPaneWidth] = useState(0);
  const [childrenEntryId, setChildrenEntryId] = useState<string | null>(null);
  const [actionEntryId, setActionEntryId] = useState<string | null>(null);
  const [drawerEntryId, setDrawerEntryId] = useState<string | null>(null);
  const [swipedEntryId, setSwipedEntryId] = useState<string | null>(null);
  const [hoveredTooltip, setHoveredTooltip] = useState<{
    readonly entryId: string;
    readonly title: string;
    readonly preview: SessionPreview;
    readonly rect: RelativeRect;
  } | null>(null);

  const containerRef = useRef<View>(null);
  const drawerPaneRef = useRef<View>(null);
  const openTooltipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTooltipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTooltipTimers = useCallback(() => {
    if (openTooltipTimerRef.current) {
      clearTimeout(openTooltipTimerRef.current);
      openTooltipTimerRef.current = null;
    }
    if (closeTooltipTimerRef.current) {
      clearTimeout(closeTooltipTimerRef.current);
      closeTooltipTimerRef.current = null;
    }
  }, []);

  const hideTooltipNow = useCallback(() => {
    clearTooltipTimers();
    setHoveredTooltip(null);
  }, [clearTooltipTimers]);

  const handlePreviewHoverStart = useCallback(
    (payload: PreviewHoverPayload) => {
      clearTooltipTimers();
      openTooltipTimerRef.current = setTimeout(() => {
        const rect = measureRelativeRect(payload.target, containerRef.current);
        if (!rect) return;
        setHoveredTooltip({
          entryId: payload.entryId,
          title: payload.title,
          preview: payload.preview,
          rect,
        });
      }, 220);
    },
    [clearTooltipTimers],
  );

  const handlePreviewHoverEnd = useCallback(
    (entryId: string) => {
      if (openTooltipTimerRef.current) {
        clearTimeout(openTooltipTimerRef.current);
        openTooltipTimerRef.current = null;
      }
      if (closeTooltipTimerRef.current) clearTimeout(closeTooltipTimerRef.current);
      closeTooltipTimerRef.current = setTimeout(() => {
        setHoveredTooltip((prev) => (prev && prev.entryId === entryId ? null : prev));
      }, 130);
    },
    [],
  );

  useEffect(() => () => clearTooltipTimers(), [clearTooltipTimers]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  const handleLayout = useCallback((e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    setContainerWidth((prev) => (Math.abs(prev - w) >= 4 ? w : prev));
  }, []);

  const handleLeftPaneLayout = useCallback((e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    setLeftPaneWidth((prev) => (Math.abs(prev - w) >= 4 ? w : prev));
  }, []);

  const handleOpenSession = useCallback(
    (agentId: string, serverId: string) => {
      try {
        if (navigation && typeof navigation.openAgent === "function") {
          navigation.openAgent({ agentId, serverId });
        }
      } catch (err) {
        console.error("Session Hub: failed to open agent", agentId, serverId, err);
      }
    },
    [navigation],
  );

  const resolvedContainerWidth =
    containerWidth > 0 ? containerWidth : leftPaneWidth > 0 ? leftPaneWidth : Math.max(0, windowWidth - 260);
  const isWideSplit = !layout.compact && resolvedContainerWidth >= 920;
  const effectiveListWidth = leftPaneWidth > 0 ? leftPaneWidth : resolvedContainerWidth;
  const gutter = layout.compact || (effectiveListWidth > 0 && effectiveListWidth < 640) ? 12 : 24;

  const columns = useMemo(() => {
    if (effectiveListWidth <= 0) return layout.compact ? 1 : 3;
    const capped = Math.min(effectiveListWidth, MAX_CONTENT_WIDTH);
    const usable = Math.max(240, capped - gutter * 2);
    return Math.max(
      1,
      Math.min(MAX_COLUMNS, Math.floor((usable + GRID_GAP) / (MIN_CARD_WIDTH + GRID_GAP))),
    );
  }, [effectiveListWidth, gutter, layout.compact]);

  // 项目标签按全部会话统计（不受状态筛选和搜索影响），保证标签位置稳定：置顶在前，其余按最近活动。
  const projectTabItems = useMemo((): readonly ProjectTabItem[] => {
    const pinnedSet = new Set(pinnedProjects);
    return buildProjectBuckets(allEntries, isAllHosts, pinnedProjects)
      .map((bucket) => ({
        bucket,
        isPinned: isBucketPinned(bucket, pinnedSet),
        label: formatProjectName(
          bucket.entries[0]?.session.projectId ?? bucket.projectId,
          bucket.projectName,
        ),
      }))
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return b.bucket.lastUpdatedAt - a.bucket.lastUpdatedAt;
      });
  }, [allEntries, formatProjectName, isAllHosts, pinnedProjects]);

  // 记住的项目已不存在（归档完了、切了主机）时回到「全部」
  const activeProjectKey =
    selectedProject && projectTabItems.some((t) => t.bucket.projectId === selectedProject)
      ? selectedProject
      : null;

  const displayRows = useMemo(
    () =>
      activeProjectKey
        ? buildSingleProjectRows(filteredEntries, activeProjectKey, isAllHosts, sortMode, columns)
        : buildDisplayRows(
        projectBuckets,
        filteredEntries,
        sortMode,
        columns,
        activeTab === "all" && searchQuery.trim().length === 0,
        pinnedProjects,
      ),
    [
      activeProjectKey,
      activeTab,
      columns,
      filteredEntries,
      isAllHosts,
      pinnedProjects,
      projectBuckets,
      searchQuery,
      sortMode,
    ],
  );

  const childrenModalEntry = useMemo(
    () => (childrenEntryId ? filteredEntries.find((e) => e.id === childrenEntryId) ?? null : null),
    [childrenEntryId, filteredEntries],
  );

  const actionModalEntry = useMemo(
    () => (actionEntryId ? filteredEntries.find((e) => e.id === actionEntryId) ?? null : null),
    [actionEntryId, filteredEntries],
  );

  const drawerEntry = useMemo(
    () => (drawerEntryId ? filteredEntries.find((e) => e.id === drawerEntryId) ?? null : null),
    [drawerEntryId, filteredEntries],
  );

  useEffect(() => {
    if (!isWideSplit || !drawerEntry || childrenEntryId || actionEntryId) {
      return;
    }
    return subscribeEscapeKey(
      () => drawerPaneRef.current,
      () => setDrawerEntryId(null),
    );
  }, [actionEntryId, childrenEntryId, drawerEntry, isWideSplit]);

  const handleSweep = async () => {
    try {
      const count = await sweepStaleSubSessions();
      if (count > 0) {
        toast.show(`已归档 ${count} 个已休眠子会话`, { variant: "success" });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "清理失败");
    }
  };

  const handleArchiveItems = useCallback(
    async (items: readonly { agentId: string; serverId: string }[], customLabel?: string) => {
      try {
        await archiveSessions(items);
        toast.show(
          customLabel ?? (items.length === 1 ? "已归档会话" : `已归档 ${items.length} 个会话`),
          { variant: "success" },
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "归档失败");
      }
    },
    [archiveSessions, toast],
  );

  const handleArchiveEntry = useCallback(
    (entry: MainlineEntry) => {
      const items = [
        { agentId: entry.session.id, serverId: entry.session.serverId },
        ...entry.children.map((child) => ({ agentId: child.id, serverId: child.serverId })),
      ];
      const msg =
        entry.children.length > 0
          ? `已归档会话及 ${entry.children.length} 个子会话`
          : "已归档会话";
      void handleArchiveItems(items, msg);
    },
    [handleArchiveItems],
  );

  const handleSwipeOpen = useCallback((entryId: string) => {
    setSwipedEntryId(entryId);
  }, []);

  const handleSwipeClose = useCallback(() => {
    setSwipedEntryId(null);
  }, []);

  const handleRenameWorkspace = async (workspaceId: string, title: string, serverId: string) => {
    try {
      await renameWorkspace(workspaceId, title, serverId);
      toast.show("工作区已重命名", { variant: "success" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "重命名失败");
    }
  };

  const handleSendMessage = useCallback(
    async (
      agentId: string,
      text: string,
      serverId: string,
      options?: {
        messageId?: string;
        images?: readonly { readonly data: string; readonly mimeType: string }[];
      },
    ) => {
      await sendMessageToSession(agentId, text, serverId, options);
    },
    [sendMessageToSession],
  );

  const bucketByProjectTitle = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of projectBuckets) {
      const realProjectId = b.entries[0]?.session.projectId ?? b.projectId;
      map.set(b.projectName, formatProjectName(realProjectId, b.projectName));
    }
    return map;
  }, [formatProjectName, projectBuckets]);

  const handleTogglePin = useCallback(
    (bucketKey: string, projectName: string) => {
      const pinnedNow = toggleProjectPin(bucketKey, projectName);
      toast.show(pinnedNow ? `已置顶 ${projectName}` : `已取消置顶 ${projectName}`, {
        variant: "success",
      });
    },
    [toast, toggleProjectPin],
  );

  const renderRow = useCallback(
    ({ item }: { item: DisplayRow }) => {
      if (item.type === "section") {
        const displayTitle =
          item.isSingleBucket ||
          item.key === "sec:__attention__" ||
          item.key === "sec:__running__"
            ? item.title
            : (bucketByProjectTitle.get(item.title) ?? item.title);
        const canPin = Boolean(item.projectBucketId && item.projectName);
        return (
          <View style={styles.sectionHeader}>
            <View style={styles.sectionLeft}>
              <Text
                style={[
                  styles.sectionTitle,
                  { color: palette.text },
                ]}
              >
                {displayTitle}
              </Text>
              <Text style={[styles.sectionCount, { color: palette.textFaint }]}>{item.count}</Text>
            </View>
            <View style={styles.sectionRight}>
              {item.runningCount > 0 ? (
                <View style={styles.sectionChip}>
                  <View style={[styles.miniDot, { backgroundColor: palette.success }]} />
                  <Text style={[styles.sectionChipText, { color: palette.textMuted }]}>
                    {item.runningCount} 运行
                  </Text>
                </View>
              ) : null}
              {item.attentionCount > 0 ? (
                <View style={styles.sectionChip}>
                  <View style={[styles.miniDot, { backgroundColor: palette.warning }]} />
                  <Text style={[styles.sectionChipText, { color: palette.textMuted }]}>
                    {item.attentionCount} 需处理
                  </Text>
                </View>
              ) : null}
              {canPin ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.isPinned ? `取消置顶 ${item.projectName}` : `置顶 ${item.projectName}`}
                  onPress={() => handleTogglePin(item.projectBucketId!, item.projectName!)}
                  style={(state) => [
                    styles.pinBtn,
                    {
                      backgroundColor: item.isPinned
                        ? palette.subtleFill
                        : isStateHovered(state)
                          ? palette.subtleFill
                          : "transparent",
                      borderColor:
                        item.isPinned || isStateHovered(state) ? palette.hairline : "transparent",
                    },
                  ]}
                >
                  <Icon
                    name="Pin"
                    size={12}
                    color={item.isPinned ? palette.text : palette.textFaint}
                  />
                  <Text
                    style={[
                      styles.pinText,
                      { color: item.isPinned ? palette.textMuted : palette.textFaint },
                    ]}
                  >
                    {item.isPinned ? "已置顶" : "置顶"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      }

      const emptySlots = Math.max(0, columns - item.items.length);

      return (
        <View style={styles.gridRow}>
          {item.items.map((entry) => (
            <MainlineCard
              key={entry.id}
              entry={entry}
              now={now}
              ownHost={host}
              projectLabel={formatProjectName(entry.session.projectId, entry.session.projectName)}
              showProjectName={item.showProjectOnCard}
              showHostBadge={isAllHosts}
              showMainBadge={!onlyMain}
              isSelected={drawerEntryId === entry.id}
              isSwiped={swipedEntryId === entry.id}
              isArchiving={isArchiving}
              onSwipeOpen={(id) => {
                hideTooltipNow();
                handleSwipeOpen(id);
              }}
              onSwipeClose={handleSwipeClose}
              onArchiveEntry={handleArchiveEntry}
              onOpenSession={() => {
                hideTooltipNow();
                setDrawerEntryId(entry.id);
              }}
              onOpenFullSession={(agentId, serverId) => {
                hideTooltipNow();
                handleOpenSession(agentId, serverId);
              }}
              onOpenChildren={(e) => {
                hideTooltipNow();
                setChildrenEntryId(e.id);
              }}
              onOpenActions={(e) => {
                hideTooltipNow();
                setActionEntryId(e.id);
              }}
              onPreviewHoverStart={handlePreviewHoverStart}
              onPreviewHoverEnd={handlePreviewHoverEnd}
            />
          ))}
          {Array.from({ length: emptySlots }, (_, idx) => (
            <View key={`empty-${idx}`} style={styles.gridSpacer} />
          ))}
        </View>
      );
    },
    [
      bucketByProjectTitle,
      columns,
      drawerEntryId,
      formatProjectName,
      handleArchiveEntry,
      handleOpenSession,
      handlePreviewHoverEnd,
      handlePreviewHoverStart,
      handleSwipeClose,
      handleSwipeOpen,
      handleTogglePin,
      hideTooltipNow,
      host,
      isAllHosts,
      isArchiving,
      now,
      onlyMain,
      palette.subtleFill,
      palette.success,
      palette.text,
      palette.textFaint,
      palette.textMuted,
      palette.warning,
      swipedEntryId,
    ],
  );

  const drawerWidth = Math.min(540, Math.max(400, Math.round(resolvedContainerWidth * 0.43)));

  return (
    <View
      ref={containerRef}
      onLayout={handleLayout}
      style={[styles.container, { backgroundColor: palette.canvas }]}
    >
      <View
        onLayout={handleLeftPaneLayout}
        style={styles.leftPane}
      >
        <HubHeader
          query={searchQuery}
          onChangeQuery={setSearchQuery}
          sortMode={sortMode}
          onChangeSortMode={setSortMode}
          onlyMain={onlyMain}
          onToggleOnlyMain={() => setOnlyMain(!onlyMain)}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          stats={stats}
          hosts={hosts}
          selectedHostId={selectedHostId}
          onChangeSelectedHostId={setSelectedHostId}
          onRefresh={refetch}
          isFetching={isFetching}
          onSweepStaleSubSessions={() => void handleSweep()}
          isArchiving={isArchiving}
          horizontalPadding={gutter}
        />

        {projectTabItems.length > 1 ? (
          <ProjectTabs
            items={projectTabItems}
            totalCount={allEntries.length}
            selectedKey={activeProjectKey}
            onSelect={(key) => {
              hideTooltipNow();
              setSelectedProject(key);
            }}
            showHostLabel={isAllHosts}
            horizontalPadding={gutter}
          />
        ) : null}

        {error ? (
          <View
            style={[
              styles.errorBanner,
              { marginHorizontal: gutter, backgroundColor: palette.dangerTint },
            ]}
          >
            <Text style={[styles.errorText, { color: palette.danger }]}>{error.message}</Text>
          </View>
        ) : null}

        <View style={styles.mainPane}>
          {isLoading ? (
            <SkeletonGrid columns={columns} gutter={gutter} />
          ) : displayRows.length === 0 ? (
            <View style={styles.emptyBox}>
              <Icon name="Search" size={24} color={palette.textFaint} />
              <Text style={[styles.emptyTitle, { color: palette.text }]}>没有匹配的会话</Text>
              <Text style={[styles.emptySub, { color: palette.textMuted }]}>
                {searchQuery
                  ? `未找到与 "${searchQuery}" 匹配的主线或子会话`
                  : "当前筛选条件下暂无内容"}
              </Text>
              {searchQuery || activeTab !== "all" || activeProjectKey ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSearchQuery("");
                    setActiveTab("all");
                    setSelectedProject(null);
                  }}
                  style={[styles.resetBtn, { borderColor: palette.hairline }]}
                >
                  <Text style={[styles.resetBtnText, { color: palette.text }]}>重置筛选</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <FlatList<DisplayRow>
              key="unified-grid"
              data={displayRows}
              keyExtractor={(item) => item.key}
              initialNumToRender={10}
              maxToRenderPerBatch={6}
              windowSize={7}
              onScrollBeginDrag={() => {
                hideTooltipNow();
                handleSwipeClose();
              }}
              onScroll={Platform.OS === "web" ? hideTooltipNow : undefined}
              contentContainerStyle={[
                styles.listContent,
                { paddingHorizontal: gutter, paddingBottom: 36 },
              ]}
              renderItem={renderRow}
            />
          )}
        </View>
      </View>

      {isWideSplit && drawerEntry ? (
        <View ref={drawerPaneRef} style={[styles.drawerPane, { width: drawerWidth }]}>
          <SessionDrawer
            entry={drawerEntry}
            ownHostId={host.id}
            projectLabel={formatProjectName(
              drawerEntry.session.projectId,
              drawerEntry.session.projectName,
            )}
            onClose={() => setDrawerEntryId(null)}
            onOpenFullSession={handleOpenSession}
            onSendMessage={handleSendMessage}
          />
        </View>
      ) : null}

      {!isWideSplit && drawerEntry ? (
        <Modal
          open={Boolean(drawerEntry)}
          onOpenChange={(open) => {
            if (!open) setDrawerEntryId(null);
          }}
          title={drawerEntry.session.displayTitle}
        >
          <Modal.Content
            scrollable={false}
            style={styles.modalDrawerBody}
            contentContainerStyle={styles.modalDrawerContent}
          >
            <SessionDrawer
              entry={drawerEntry}
              ownHostId={host.id}
              projectLabel={formatProjectName(
                drawerEntry.session.projectId,
                drawerEntry.session.projectName,
              )}
              isModal
              onClose={() => setDrawerEntryId(null)}
              onOpenFullSession={(agentId, serverId) => {
                setDrawerEntryId(null);
                handleOpenSession(agentId, serverId);
              }}
              onSendMessage={handleSendMessage}
            />
          </Modal.Content>
        </Modal>
      ) : null}

      <ChildrenModal
        entry={childrenModalEntry}
        now={now}
        isArchiving={isArchiving}
        onClose={() => setChildrenEntryId(null)}
        onOpenSession={handleOpenSession}
        onArchiveSessions={handleArchiveItems}
      />

      <ActionModal
        entry={actionModalEntry}
        currentProjectAlias={
          actionModalEntry
            ? (getProjectZhName(
                actionModalEntry.session.projectId,
                actionModalEntry.session.projectName,
              ) ?? "")
            : ""
        }
        isProjectPinned={
          actionModalEntry
            ? isProjectPinned(
                projectBucketKey(actionModalEntry.session, isAllHosts),
                actionModalEntry.session.projectName,
              )
            : false
        }
        isArchiving={isArchiving}
        isRenaming={isRenaming}
        onClose={() => setActionEntryId(null)}
        onOpenSession={handleOpenSession}
        onArchiveSession={(agentId, serverId) => handleArchiveItems([{ agentId, serverId }])}
        onRenameWorkspace={handleRenameWorkspace}
        onSetProjectAlias={(projectName, alias) => {
          setProjectAlias(projectName, alias);
          toast.show(alias.trim() ? "已更新项目中文名" : "已恢复自动识别项目名", {
            variant: "success",
          });
        }}
        onToggleProjectPin={() => {
          if (!actionModalEntry) return;
          handleTogglePin(
            projectBucketKey(actionModalEntry.session, isAllHosts),
            actionModalEntry.session.projectName,
          );
        }}
      />

      {Platform.OS === "web" && hoveredTooltip ? (
        (() => {
          const { rect, preview, title } = hoveredTooltip;
          const tooltipWidth = Math.min(390, Math.max(260, rect.containerWidth - 24));
          const left = Math.max(
            12,
            Math.min(rect.left, rect.containerWidth - tooltipWidth - 12),
          );
          const spaceBelow = rect.containerHeight - (rect.top + rect.height);
          const placeAbove = spaceBelow < 240 && rect.top > 180;
          const maxHeight = Math.min(
            260,
            Math.max(120, (placeAbove ? rect.top : spaceBelow) - 16),
          );
          const posStyle = placeAbove
            ? { bottom: rect.containerHeight - rect.top + 6, left, width: tooltipWidth, maxHeight }
            : { top: rect.top + rect.height + 6, left, width: tooltipWidth, maxHeight };

          return (
            <View pointerEvents="box-none" style={styles.tooltipLayer}>
              <View
                // @ts-expect-error react-native-web pointer hover handlers
                onMouseEnter={() => {
                  if (closeTooltipTimerRef.current) {
                    clearTimeout(closeTooltipTimerRef.current);
                    closeTooltipTimerRef.current = null;
                  }
                }}
                onMouseLeave={hideTooltipNow}
                style={[
                  styles.tooltipBox,
                  posStyle,
                  {
                    backgroundColor: palette.isDark ? palette.cardHover : palette.canvas,
                    borderColor: palette.hairlineHover,
                  },
                  Platform.OS === "web"
                    ? ({
                        boxShadow: palette.isDark
                          ? "0 10px 28px rgba(0,0,0,0.45)"
                          : "0 10px 28px rgba(0,0,0,0.12)",
                      } as object)
                    : null,
                ]}
              >
                <View style={[styles.tooltipHeader, { borderBottomColor: palette.hairline }]}>
                  <Text style={[styles.tooltipRole, { color: palette.textMuted }]}>
                    {preview.role === "user" ? "用户消息" : "AI 回复"}
                  </Text>
                  <Text numberOfLines={1} style={[styles.tooltipTitle, { color: palette.textFaint }]}>
                    · {title}
                  </Text>
                </View>
                <ScrollView
                  style={styles.tooltipScroll}
                  contentContainerStyle={styles.tooltipScrollContent}
                >
                  <Text selectable style={[styles.tooltipBody, { color: palette.text }]}>
                    {preview.fullText}
                  </Text>
                </ScrollView>
              </View>
            </View>
          );
        })()
      ) : null}
    </View>
  );
}

export function SessionHubView(props: PluginSurfaceProps) {
  return (
    <ThemePaletteProvider theme={props.theme}>
      <SessionHubContent {...props} />
    </ThemePaletteProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: "row",
  },
  leftPane: {
    flex: 1,
    minWidth: 0,
  },
  drawerPane: {
    flexShrink: 0,
  },
  modalDrawerBody: {
    flex: 1,
  },
  modalDrawerContent: {
    flex: 1,
    padding: 0,
    gap: 0,
  },
  mainPane: {
    flex: 1,
  },
  listContent: {
    paddingTop: 18,
    maxWidth: MAX_CONTENT_WIDTH,
    width: "100%",
    alignSelf: "center",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 22,
    paddingBottom: 9,
  },
  sectionLeft: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 7,
  },
  sectionTitle: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "600",
    letterSpacing: -0.1,
  },
  sectionCount: {
    fontSize: 11.5,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  sectionRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  sectionChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  miniDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  sectionChipText: {
    fontSize: 11.5,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  pinBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 4,
    borderWidth: 1,
  },
  pinText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "500",
  },
  gridRow: {
    flexDirection: "row",
    gap: GRID_GAP,
    marginBottom: GRID_GAP,
  },
  gridSpacer: {
    flex: 1,
  },
  errorBanner: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 16,
  },
  emptyBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
  },
  emptyTitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
  },
  emptySub: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  resetBtn: {
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  resetBtnText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
  },
  skeletonWrap: {
    paddingTop: 18,
    maxWidth: MAX_CONTENT_WIDTH,
    width: "100%",
    alignSelf: "center",
    gap: GRID_GAP,
  },
  skeletonCard: {
    flex: 1,
    height: 82,
    borderRadius: 6,
    borderWidth: 1,
    padding: 14,
    justifyContent: "space-between",
  },
  skeletonLineShort: {
    width: "36%",
    height: 9,
    borderRadius: 4,
  },
  skeletonLineLong: {
    width: "82%",
    height: 13,
    borderRadius: 4,
  },
  skeletonLineMid: {
    width: "48%",
    height: 9,
    borderRadius: 4,
  },
  tooltipLayer: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 40,
  },
  tooltipBox: {
    position: "absolute",
    borderRadius: 8,
    borderWidth: 1,
    overflow: "hidden",
  },
  tooltipHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  tooltipRole: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "600",
  },
  tooltipTitle: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
  },
  tooltipScroll: {
    flexGrow: 0,
  },
  tooltipScrollContent: {
    padding: 12,
  },
  tooltipBody: {
    fontSize: 12.5,
    lineHeight: 19,
  },
});
