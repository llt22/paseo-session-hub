import { Pressable, StyleSheet, Text, View } from "react-native";
import { ALL_HOSTS_ID } from "../shared/constants";
import type { HostInfo } from "./hosts";
import { isStateHovered, useHubPalette } from "./theme";

interface HostSwitcherProps {
  readonly hosts: readonly HostInfo[];
  readonly selectedHostId: string;
  readonly onChangeSelectedHostId: (hostId: string) => void;
}

export function HostSwitcher({
  hosts,
  selectedHostId,
  onChangeSelectedHostId,
}: HostSwitcherProps) {
  const palette = useHubPalette();
  if (hosts.length <= 1) return null;

  const renderItem = (
    id: string,
    label: string,
    dotColor: string | null,
    isSelected: boolean,
  ) => (
    <Pressable
      key={id}
      accessibilityRole="tab"
      accessibilityState={{ selected: isSelected }}
      onPress={() => onChangeSelectedHostId(id)}
      style={(state) => [
        styles.item,
        {
          backgroundColor: isSelected
            ? palette.segmentActive
            : isStateHovered(state)
              ? palette.subtleFillHover
              : "transparent",
          borderColor: isSelected ? palette.hairlineHover : "transparent",
        },
      ]}
    >
      {dotColor ? <View style={[styles.dot, { backgroundColor: dotColor }]} /> : null}
      <Text
        numberOfLines={1}
        style={[
          styles.text,
          {
            color: isSelected ? palette.text : palette.textMuted,
            fontWeight: isSelected ? "600" : "400",
          },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.segmentTrack,
          borderColor: palette.hairline,
        },
      ]}
    >
      {renderItem(ALL_HOSTS_ID, "全部主机", null, selectedHostId === ALL_HOSTS_ID)}
      {hosts.map((h) => {
        const reachable = h.isOnline || h.isCurrent;
        return renderItem(
          h.serverId,
          h.label,
          reachable ? palette.success : palette.textFaint,
          selectedHostId === h.serverId,
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
    maxWidth: 168,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  text: {
    fontSize: 12,
    lineHeight: 16,
  },
});
