import { Icon } from "@getpaseo/plugin/client/react-native";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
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

/** 收起时最多显示的项目标签数（不含「全部」） */
const COLLAPSED_LIMIT = 10;

/** 一个项目一个标签，默认只显示前 10 个，其余点「展开更多」。名称完整显示不省略。 */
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

  const hiddenCount = Math.max(0, items.length - COLLAPSED_LIMIT);
  let visibleItems = expanded ? items : items.slice(0, COLLAPSED_LIMIT);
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
        onPress={() => onSelect(key)}
        style={(state) => [
          styles.tab,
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
          <Text style={[styles.host, { color: palette.textFaint }]}>
            {opts.hostLabel}
          </Text>
        ) : null}
        <Text style={[styles.count, { color: palette.textFaint }]}>{count}</Text>
      </Pressable>
    );
  };

  return (
    <View
      style={[
        styles.outer,
        { paddingHorizontal: horizontalPadding, borderBottomColor: palette.hairline },
      ]}
    >
      <View style={styles.inner}>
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
              {
                backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent",
                borderColor: palette.hairline,
              },
            ]}
          >
            <Text style={[styles.label, { color: palette.textMuted }]}>
              {expanded ? "收起" : `展开更多 ${hiddenCount}`}
            </Text>
            <Icon name={expanded ? "ChevronUp" : "ChevronDown"} size={14} color={palette.textMuted} />
          </Pressable>
        ) : null}
      </View>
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
    gap: 8,
  },
  tab: {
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
