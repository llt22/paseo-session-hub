import { Icon } from "@getpaseo/plugin/client/react-native";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import type { ProjectBucket } from "../shared/types";
import { isStateHovered, useHubPalette } from "./theme";

export interface ProjectTabItem {
  readonly bucket: ProjectBucket;
  readonly label: string;
  readonly isPinned: boolean;
}

interface ProjectTabsProps {
  readonly items: readonly ProjectTabItem[];
  readonly totalCount: number;
  /** projectBucketKey；null 表示「全部」 */
  readonly selectedKey: string | null;
  readonly onSelect: (key: string | null) => void;
  readonly showHostLabel: boolean;
  readonly horizontalPadding: number;
}

const TAB_GAP = 8;
/** 标签最小宽度：按容器宽度算出列数，每列等宽 */
const MIN_TAB_WIDTH = 210;
const MIN_COLUMNS = 2;
const MAX_COLUMNS = 6;
/** 收起时显示的行数：「全部」+ 若干项目 +「展开更多」正好铺满两行 */
const COLLAPSED_ROWS = 2;
/** 展开后标签区最多占窗口高度的比例，超出部分在标签区内滚动（手机上不至于把卡片挤出屏幕） */
const EXPANDED_MAX_HEIGHT_RATIO = 0.45;

/**
 * 一个项目一个标签，等宽网格排列，名称完整显示（过长就换行，不省略）。
 * 收起时只显示两行（5 列时 8 个项目、6 列时 10 个），其余点「展开更多」。
 */
export function ProjectTabs({
  items,
  totalCount,
  selectedKey,
  onSelect,
  showHostLabel,
  horizontalPadding,
}: ProjectTabsProps) {
  const palette = useHubPalette();
  const [expanded, setExpanded] = useState(false);
  const [gridWidth, setGridWidth] = useState(0);
  const { height: windowHeight } = useWindowDimensions();

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    setGridWidth((prev) => (Math.abs(prev - w) >= 2 ? w : prev));
  };

  const columns =
    gridWidth > 0
      ? Math.max(
          MIN_COLUMNS,
          Math.min(MAX_COLUMNS, Math.floor((gridWidth + TAB_GAP) / (MIN_TAB_WIDTH + TAB_GAP))),
        )
      : 4;
  const tabWidth =
    gridWidth > 0 ? Math.floor((gridWidth - TAB_GAP * (columns - 1)) / columns) : undefined;

  // 两行减去「全部」和「展开更多」各占的一格；项目刚好放得下时不需要「展开更多」
  const fitsWithoutMore = items.length <= columns * COLLAPSED_ROWS - 1;
  const collapsedLimit = fitsWithoutMore ? items.length : columns * COLLAPSED_ROWS - 2;
  const hiddenCount = Math.max(0, items.length - collapsedLimit);
  let visibleItems = expanded ? items : items.slice(0, collapsedLimit);
  // 收起状态下，当前选中的项目排在 10 个之后也要露出来，否则看不出选的是谁
  if (!expanded && selectedKey && !visibleItems.some((i) => i.bucket.projectId === selectedKey)) {
    const selected = items.find((i) => i.bucket.projectId === selectedKey);
    if (selected) visibleItems = [...visibleItems, selected];
  }

  const renderTab = (
    key: string | null,
    label: string,
    count: number,
    opts: {
      readonly running?: number;
      readonly attention?: number;
      readonly pinned?: boolean;
      readonly hostLabel?: string;
    } = {},
  ) => {
    const active = selectedKey === key;
    const dotColor =
      (opts.attention ?? 0) > 0
        ? palette.warning
        : (opts.running ?? 0) > 0
          ? palette.success
          : null;
    return (
      <Pressable
        key={key ?? "__all__"}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={`${label} ${count} 个会话`}
        onPress={() => {
          setExpanded(false);
          onSelect(key);
        }}
        style={(state) => [
          styles.tab,
          { width: tabWidth },
          {
            backgroundColor: active
              ? palette.segmentActive
              : isStateHovered(state)
                ? palette.subtleFill
                : "transparent",
            borderColor: active ? palette.hairlineHover : palette.hairline,
          },
        ]}
      >
        {opts.pinned ? <Icon name="Pin" size={12} color={palette.textFaint} /> : null}
        {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
        <View style={styles.labelBox}>
          <Text
            style={[
              styles.label,
              {
                color: active ? palette.text : palette.textMuted,
                fontWeight: active ? "600" : "400",
              },
            ]}
          >
            {label}
          </Text>
          {opts.hostLabel ? (
            <Text style={[styles.host, { color: palette.textFaint }]}>{opts.hostLabel}</Text>
          ) : null}
        </View>
        <Text style={[styles.count, { color: palette.textFaint }]}>{count}</Text>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.outer,
        {
          paddingHorizontal: horizontalPadding,
          borderBottomColor: palette.hairline,
        },
      ]}
    >
      <ScrollView
        style={
          expanded
            ? {
                maxHeight: Math.round(windowHeight * EXPANDED_MAX_HEIGHT_RATIO),
              }
            : undefined
        }
        scrollEnabled={expanded}
        nestedScrollEnabled
        showsVerticalScrollIndicator={expanded}
      >
        <View style={styles.inner} onLayout={handleLayout}>
          {renderTab(null, "全部", totalCount)}
          {visibleItems.map((item) =>
            renderTab(item.bucket.projectId, item.label, item.bucket.entries.length, {
              running: item.bucket.runningCount,
              attention: item.bucket.attentionCount,
              pinned: item.isPinned,
              hostLabel: showHostLabel ? item.bucket.serverLabel : undefined,
            }),
          )}
          {hiddenCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={expanded ? "收起项目标签" : `展开更多 ${hiddenCount} 个项目`}
              onPress={() => setExpanded((v) => !v)}
              style={(state) => [
                styles.tab,
                styles.moreTab,
                { width: tabWidth },
                {
                  backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent",
                  borderColor: palette.hairline,
                },
              ]}
            >
              <Text style={[styles.label, styles.moreLabel, { color: palette.textMuted }]}>
                {expanded ? "收起" : `展开更多 ${hiddenCount}`}
              </Text>
              <Icon
                name={expanded ? "ChevronUp" : "ChevronDown"}
                size={14}
                color={palette.textMuted}
              />
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  inner: {
    maxWidth: 1360,
    width: "100%",
    alignSelf: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: TAB_GAP,
  },
  tab: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 7,
    borderWidth: 1,
  },
  moreTab: {
    borderStyle: "dashed",
    justifyContent: "center",
  },
  moreLabel: {
    flexShrink: 0,
  },
  labelBox: {
    flex: 1,
    minWidth: 0,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
  },
  host: {
    fontSize: 12,
    lineHeight: 16,
  },
  count: {
    fontSize: 13,
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
  },
});
