import { Icon } from "@getpaseo/plugin/client/react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { FILTER_TABS } from "../shared/constants";
import type { FilterTab, HubStats, SortMode } from "../shared/types";
import { HostSwitcher } from "./host-switcher";
import type { HostInfo } from "./hosts";
import { isStateHovered, useHubPalette } from "./theme";

interface HubHeaderProps {
  readonly query: string;
  readonly onChangeQuery: (text: string) => void;
  readonly sortMode: SortMode;
  readonly onChangeSortMode: (mode: SortMode) => void;
  readonly onlyMain: boolean;
  readonly onToggleOnlyMain: () => void;
  readonly activeTab: FilterTab;
  readonly onChangeTab: (tab: FilterTab) => void;
  readonly stats: HubStats;
  readonly hosts: readonly HostInfo[];
  readonly selectedHostId: string;
  readonly onChangeSelectedHostId: (hostId: string) => void;
  readonly onRefresh: () => void;
  readonly isFetching: boolean;
  readonly onSweepStaleSubSessions: () => void;
  readonly isArchiving: boolean;
  readonly horizontalPadding: number;
}

export function HubHeader({
  query,
  onChangeQuery,
  sortMode,
  onChangeSortMode,
  onlyMain,
  onToggleOnlyMain,
  activeTab,
  onChangeTab,
  stats,
  hosts,
  selectedHostId,
  onChangeSelectedHostId,
  onRefresh,
  isFetching,
  onSweepStaleSubSessions,
  isArchiving,
  horizontalPadding,
}: HubHeaderProps) {
  const palette = useHubPalette();
  const [isSearchFocused, setIsSearchFocused] = useState(false);

  const getTabCount = (tab: FilterTab): number => {
    if (tab === "all") return stats.total;
    if (tab === "running") return stats.running;
    return stats.attention;
  };

  return (
    <View
      style={[
        styles.outer,
        {
          backgroundColor: palette.canvas,
          borderBottomColor: palette.hairline,
          paddingHorizontal: horizontalPadding,
        },
      ]}
    >
      <View style={styles.inner}>
        {/* Top Row: Search + Controls */}
        <View style={styles.topRow}>
          <View
            style={[
              styles.searchBox,
              {
                backgroundColor: palette.card,
                borderColor: isSearchFocused ? palette.hairlineHover : palette.hairline,
              },
            ]}
          >
            <Icon name="Search" size={13} color={palette.textFaint} />
            <TextInput
              value={query}
              onChangeText={onChangeQuery}
              onFocus={() => setIsSearchFocused(true)}
              onBlur={() => setIsSearchFocused(false)}
              placeholder="搜索项目、主线、子会话或模型..."
              placeholderTextColor={palette.textFaint}
              style={[styles.searchInput, { color: palette.text }]}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {query.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空搜索"
                onPress={() => onChangeQuery("")}
                style={styles.clearBtn}
              >
                <Icon name="X" size={12} color={palette.textMuted} />
              </Pressable>
            ) : null}
          </View>

          <View style={styles.controls}>
            {/* View Mode Segmented Control */}
            <View
              style={[
                styles.segmentBox,
                {
                  backgroundColor: palette.segmentTrack,
                  borderColor: palette.hairline,
                },
              ]}
            >
              {(
                [
                  { id: "grouped", label: "按项目" },
                  { id: "activity", label: "按时间" },
                ] as const
              ).map((opt) => {
                const active = sortMode === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => onChangeSortMode(opt.id)}
                    style={[
                      styles.segmentItem,
                      {
                        backgroundColor: active ? palette.segmentActive : "transparent",
                        borderColor: active ? palette.hairlineHover : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.controlText,
                        {
                          color: active ? palette.text : palette.textMuted,
                          fontWeight: active ? "600" : "400",
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Scope Toggle: explicit segmented switch so state vs choice is obvious */}
            <View
              style={[
                styles.segmentBox,
                {
                  backgroundColor: palette.segmentTrack,
                  borderColor: palette.hairline,
                },
              ]}
            >
              {(
                [
                  { value: true, label: "仅主线" },
                  { value: false, label: "全部" },
                ] as const
              ).map((opt) => {
                const active = onlyMain === opt.value;
                return (
                  <Pressable
                    key={opt.label}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      if (!active) onToggleOnlyMain();
                    }}
                    style={[
                      styles.segmentItem,
                      {
                        backgroundColor: active ? palette.segmentActive : "transparent",
                        borderColor: active ? palette.hairlineHover : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.controlText,
                        {
                          color: active ? palette.text : palette.textMuted,
                          fontWeight: active ? "600" : "400",
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="刷新会话列表"
              onPress={onRefresh}
              style={(state) => [
                styles.iconBtn,
                {
                  borderColor: palette.hairline,
                  backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent",
                },
              ]}
            >
              <View style={isFetching ? styles.spinning : undefined}>
                <Icon name="RefreshCw" size={13} color={palette.textMuted} />
              </View>
            </Pressable>
          </View>
        </View>

        {/* Bottom Row: Vercel-style Underline Tabs + Host Switcher + Sweep Link */}
        <View style={styles.bottomRow}>
          <View style={styles.tabsRow}>
            {FILTER_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              const count = getTabCount(tab.id);
              const dotColor =
                tab.id === "running" && count > 0
                  ? palette.success
                  : tab.id === "attention" && count > 0
                    ? palette.warning
                    : null;

              return (
                <Pressable
                  key={tab.id}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => onChangeTab(tab.id)}
                  style={[
                    styles.underlineTab,
                    {
                      borderBottomColor: isActive ? palette.ink : "transparent",
                    },
                  ]}
                >
                  {dotColor ? <View style={[styles.tabDot, { backgroundColor: dotColor }]} /> : null}
                  <Text
                    style={[
                      styles.tabLabel,
                      {
                        color: isActive ? palette.text : palette.textMuted,
                        fontWeight: isActive ? "500" : "400",
                      },
                    ]}
                  >
                    {tab.label}
                  </Text>
                  <Text style={[styles.tabCount, { color: palette.textFaint }]}>{count}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.rightMeta}>
            <HostSwitcher
              hosts={hosts}
              selectedHostId={selectedHostId}
              onChangeSelectedHostId={onChangeSelectedHostId}
            />

            {stats.staleSubCount > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`归档 ${stats.staleSubCount} 个已结束子会话`}
                disabled={isArchiving}
                onPress={onSweepStaleSubSessions}
                style={(state) => [
                  styles.sweepLink,
                  {
                    backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent",
                  },
                ]}
              >
                <Icon name="Archive" size={12} color={palette.textFaint} />
                <Text style={[styles.sweepText, { color: palette.textMuted }]}>
                  {isArchiving ? "归档中..." : `归档 ${stats.staleSubCount} 个已结束子会话`}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    paddingTop: 14,
    borderBottomWidth: 1,
  },
  inner: {
    maxWidth: 1360,
    width: "100%",
    alignSelf: "center",
    gap: 10,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    flexWrap: "wrap",
  },
  searchBox: {
    flex: 1,
    minWidth: 220,
    height: 32,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    padding: 0,
    margin: 0,
  },
  clearBtn: {
    padding: 2,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  segmentBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  segmentItem: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
  },
  controlText: {
    fontSize: 12,
    lineHeight: 16,
  },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  spinning: {
    opacity: 0.45,
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    flexWrap: "wrap",
  },
  tabsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
  },
  underlineTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 8,
    borderBottomWidth: 1.5,
  },
  tabDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  tabLabel: {
    fontSize: 12.5,
    lineHeight: 16,
  },
  tabCount: {
    fontSize: 11.5,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
  rightMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 4,
  },
  sweepLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 5,
  },
  sweepText: {
    fontSize: 11.5,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
});
