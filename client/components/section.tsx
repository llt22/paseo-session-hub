import { Icon } from "@getpaseo/plugin/client/ui";
import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import type { SidebarUi } from "../theme";

/** 分层标题（已置顶 / 最近活跃 / 更早的项目）。传 onToggle 时整行可点，右侧带折叠箭头。 */
export const SectionHeader = memo(function SectionHeader({
  ui,
  title,
  count,
  ruled,
  expanded,
  onToggle,
}: {
  readonly ui: SidebarUi;
  readonly title: string;
  readonly count?: number;
  /** 非首个分层上方画一条贯穿全宽的分隔线。 */
  readonly ruled: boolean;
  readonly expanded?: boolean;
  readonly onToggle?: () => void;
}) {
  const { styles, palette, metrics } = ui;
  const content = (
    <>
      <Text numberOfLines={1} style={[styles.sectionTitle, { flexShrink: 1 }]}>
        {title}
      </Text>
      {count !== undefined ? <Text style={styles.sectionCount}>{count}</Text> : null}
      {onToggle ? (
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <View style={styles.chevronBox}>
            <Icon
              name={expanded ? "ChevronDown" : "ChevronRight"}
              size={metrics.chevronSize}
              color={palette.muted}
            />
          </View>
        </View>
      ) : null}
    </>
  );
  if (!onToggle) {
    return (
      <View accessibilityRole="header" style={[styles.sectionHeader, ruled && styles.sectionHeaderRuled]}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count !== undefined ? `${title}, ${count}` : title}
      accessibilityState={{ expanded }}
      onPress={onToggle}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.sectionHeader,
        ruled && styles.sectionHeaderRuled,
        pressed ? { backgroundColor: palette.selected } : hovered ? { backgroundColor: palette.hover } : null,
      ]}
    >
      {content}
    </Pressable>
  );
});

/** 「显示更多 / 收起」这类次级链接行。 */
export const ListLink = memo(function ListLink({
  ui,
  label,
  icon,
  onPress,
}: {
  readonly ui: SidebarUi;
  readonly label: string;
  readonly icon: string;
  readonly onPress: () => void;
}) {
  const { styles, palette } = ui;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}>
      {({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => {
        const lit = pressed || hovered === true;
        return (
          <View
            style={[
              styles.link,
              pressed ? { backgroundColor: palette.selected } : hovered ? { backgroundColor: palette.hover } : null,
            ]}
          >
            <View style={styles.iconSlot}>
              <Icon name={icon} size={12} color={lit ? palette.foreground : palette.muted} />
            </View>
            <Text style={[styles.linkText, lit && styles.textLit]}>{label}</Text>
          </View>
        );
      }}
    </Pressable>
  );
});
