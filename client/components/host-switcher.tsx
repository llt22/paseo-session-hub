import type { PluginHostSummary } from "@getpaseo/plugin/client";
import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import type { HostActivity } from "../domain/topology";
import type { SidebarUi } from "../theme";
import { type DotMode, StatusDot } from "./status-icon";

const HostChip = memo(function HostChip({
  id,
  label,
  a11yLabel,
  selected,
  online,
  dotColor,
  dotMode,
  ui,
  onSelect,
}: {
  readonly id: string;
  readonly label: string;
  readonly a11yLabel: string;
  readonly selected: boolean;
  readonly online: boolean;
  readonly dotColor: string | null;
  readonly dotMode: DotMode;
  readonly ui: SidebarUi;
  readonly onSelect: (id: string) => void;
}) {
  const { styles, palette } = ui;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected }}
      onPress={() => onSelect(id)}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.hostChip,
        {
          backgroundColor: selected
            ? palette.selected
            : pressed
              ? palette.selected
              : hovered
                ? palette.hover
                : "transparent",
        },
      ]}
    >
      {dotColor ? <StatusDot color={dotColor} size={6} opacity={online ? 1 : 0.45} mode={dotMode} /> : null}
      <Text
        numberOfLines={1}
        style={[styles.hostChipText, selected && styles.hostChipTextSelected, !online && { opacity: 0.6 }]}
      >
        {label}
      </Text>
    </Pressable>
  );
});

/** 多主机时的切换条：「全部」与每台主机共用同一个芯片组件。 */
export function HostSwitcher({
  hosts,
  selectedHostId,
  allHostsId,
  activity,
  labels,
  ui,
  onSelect,
}: {
  readonly hosts: readonly PluginHostSummary[];
  /** 全部主机时为 allHostsId。 */
  readonly selectedHostId: string;
  readonly allHostsId: string;
  readonly activity: ReadonlyMap<string, HostActivity>;
  readonly labels: { readonly all: string; readonly switchToAll: string; readonly switchTo: (host: string) => string };
  readonly ui: SidebarUi;
  readonly onSelect: (id: string) => void;
}) {
  const { palette, styles } = ui;
  return (
    <View accessibilityRole="tablist" style={styles.hostChips}>
      <HostChip
        id={allHostsId}
        label={labels.all}
        a11yLabel={labels.switchToAll}
        selected={selectedHostId === allHostsId}
        online
        dotColor={null}
        dotMode="static"
        ui={ui}
        onSelect={onSelect}
      />
      {hosts.map((host) => {
        const stats = activity.get(host.serverId);
        const online = host.status === "online";
        const attention = (stats?.attention ?? 0) > 0;
        const running = (stats?.running ?? 0) > 0;
        const dotColor = attention
          ? palette.warning
          : running
            ? palette.success
            : host.status === "error"
              ? palette.danger
              : online
                ? null
                : palette.muted;
        return (
          <HostChip
            key={host.serverId}
            id={host.serverId}
            label={host.label}
            a11yLabel={labels.switchTo(host.label)}
            selected={selectedHostId === host.serverId}
            online={online}
            dotColor={dotColor}
            dotMode={attention ? "breathe" : running ? "pulse" : "static"}
            ui={ui}
            onSelect={onSelect}
          />
        );
      })}
    </View>
  );
}
