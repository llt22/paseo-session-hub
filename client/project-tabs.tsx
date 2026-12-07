import { Icon } from "@getpaseo/plugin/client/react-native";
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

/** 一个项目一个标签，换行平铺，所有项目一眼可见，不用上下翻找。 */
export function ProjectTabs({
  items,
  totalCount,
  selectedKey,
  onSelect,
  showHostLabel,
  horizontalPadding,
}: ProjectTabsProps) {
  const palette = useHubPalette();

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
        {opts.pinned ? <Icon name="Pin" size={10} color={palette.textFaint} /> : null}
        {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
        <Text
          numberOfLines={1}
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
          <Text numberOfLines={1} style={[styles.host, { color: palette.textFaint }]}>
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
        {items.map((item) =>
          renderTab(item.bucket.projectId, item.label, item.bucket.entries.length, {
            running: item.bucket.runningCount,
            attention: item.bucket.attentionCount,
            pinned: item.isPinned,
            hostLabel: showHostLabel ? item.bucket.serverLabel : undefined,
          }),
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  inner: {
    maxWidth: 1360,
    width: "100%",
    alignSelf: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  tab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    maxWidth: 260,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  label: {
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  host: {
    fontSize: 10.5,
    lineHeight: 14,
  },
  count: {
    fontSize: 11,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
});
