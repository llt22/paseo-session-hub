import { Icon } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useState } from "react";
import { Modal, Pressable, Text, useWindowDimensions, View } from "react-native";
import type { SidebarUi } from "../theme";
import type { MenuAnchor } from "./interaction";

const EDGE = 8;
const GAP = 4;

/** 自绘下拉菜单：透明遮罩 + 锚定卡片。SDK Modal 是对话框形态，这里不用。 */
export function MenuOverlay({
  anchor,
  width,
  ui,
  onClose,
  children,
}: {
  readonly anchor: MenuAnchor | null;
  readonly width: number;
  readonly ui: SidebarUi;
  readonly onClose: () => void;
  readonly children: ReactNode;
}) {
  const viewport = useWindowDimensions();
  const [cardHeight, setCardHeight] = useState(0);
  if (!anchor) return null;

  const cardWidth = Math.min(width, viewport.width - EDGE * 2);
  const left = Math.max(EDGE, Math.min(anchor.x + anchor.width - cardWidth, viewport.width - cardWidth - EDGE));
  const below = anchor.y + anchor.height + GAP;
  const fitsBelow = below + cardHeight <= viewport.height - EDGE;
  const top = fitsBelow ? below : Math.max(EDGE, anchor.y - cardHeight - GAP);

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose}>
      <Pressable accessibilityRole="none" style={ui.styles.menuBackdrop} onPress={onClose}>
        <View
          accessibilityRole="menu"
          onLayout={(event) => setCardHeight(event.nativeEvent.layout.height)}
          onStartShouldSetResponder={() => true}
          style={[ui.styles.menuCard, { left, top, width: cardWidth, opacity: cardHeight ? 1 : 0 }]}
        >
          {children}
        </View>
      </Pressable>
    </Modal>
  );
}

export function MenuItem({
  ui,
  label,
  icon,
  onPress,
  danger = false,
  disabled = false,
  checked,
  role = "menuitem",
}: {
  readonly ui: SidebarUi;
  readonly label: string;
  readonly icon?: string;
  readonly onPress: () => void;
  readonly danger?: boolean;
  readonly disabled?: boolean;
  /** 传入时在右侧显示勾选，并写进无障碍状态。 */
  readonly checked?: boolean;
  readonly role?: "menuitem" | "checkbox" | "radio";
}) {
  const { styles, palette } = ui;
  const color = danger ? palette.danger : palette.foreground;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ disabled, checked }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.menuItem,
        (pressed || hovered) && !disabled ? { backgroundColor: palette.hover } : null,
        disabled ? { opacity: 0.5 } : null,
      ]}
    >
      <View style={styles.menuIconSlot}>{icon ? <Icon name={icon} size={14} color={color} /> : null}</View>
      <Text numberOfLines={1} style={[styles.menuText, danger && styles.menuTextDanger]}>
        {label}
      </Text>
      {checked !== undefined ? (
        <View style={styles.menuIconSlot}>
          {checked ? <Icon name="Check" size={14} color={palette.foreground} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

export function MenuDivider({ ui }: { readonly ui: SidebarUi }) {
  return <View style={ui.styles.menuDivider} />;
}

export function MenuSectionTitle({ ui, title }: { readonly ui: SidebarUi; readonly title: string }) {
  return (
    <Text accessibilityRole="header" style={ui.styles.menuSectionTitle}>
      {title}
    </Text>
  );
}
