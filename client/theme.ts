import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { useMemo } from "react";
import { StyleSheet } from "react-native";

type ThemeColors = PluginSidebarViewProps["theme"]["colors"];
type Layout = PluginSidebarViewProps["layout"];

interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

const HEX_RE = /^#([0-9a-f]{3,8})$/i;
const RGB_RE = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i;

function parseColor(color: string): Rgb | null {
  const value = color.trim();
  const hex = HEX_RE.exec(value)?.[1];
  if (hex) {
    const full =
      hex.length === 3 || hex.length === 4
        ? hex
            .slice(0, 3)
            .split("")
            .map((c) => c + c)
            .join("")
        : hex.slice(0, 6);
    if (full.length !== 6) return null;
    return {
      r: Number.parseInt(full.slice(0, 2), 16),
      g: Number.parseInt(full.slice(2, 4), 16),
      b: Number.parseInt(full.slice(4, 6), 16),
    };
  }
  const rgb = RGB_RE.exec(value);
  if (rgb) return { r: Number(rgb[1]), g: Number(rgb[2]), b: Number(rgb[3]) };
  return null;
}

/** 主题色叠透明度；解析不了时退回给定的主题色。 */
function withAlpha(color: string, alpha: number, fallback: string): string {
  const rgb = parseColor(color);
  if (!rgb) return fallback;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function isDarkSurface(color: string): boolean {
  const rgb = parseColor(color);
  if (!rgb) return true;
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255 < 0.5;
}

/** 小状态图标与文字的间距。 */
const ICON_TEXT_GAP = 2;

export interface SidebarPalette {
  readonly isDark: boolean;
  readonly foreground: string;
  readonly muted: string;
  readonly border: string;
  readonly surface0: string;
  readonly surface1: string;
  readonly surface2: string;
  readonly accent: string;
  /** 侧边栏悬停底：foreground 叠 4.8%（深）/ 6.9%（浅）。 */
  readonly hover: string;
  /** 侧边栏选中/按下底：foreground 叠 8.7%（深）/ 14.7%（浅）。 */
  readonly selected: string;
  /** 小图标按钮自身悬停底：foreground 叠 8%（深）/ 6%（浅）。 */
  readonly success: string;
  readonly warning: string;
  readonly danger: string;
}

export interface SidebarMetrics {
  readonly compact: boolean;
  readonly rowMinHeight: number;
  readonly headerMinHeight: number;
  readonly statusSlotWidth: number;
  readonly badgeSize: number;
  readonly smallIcon: number;
  readonly headerButton: number;
  readonly chevronSize: number;
}

function buildPalette(colors: ThemeColors): SidebarPalette {
  const isDark = isDarkSurface(colors.surface0);
  const fg = colors.foreground;
  return {
    isDark,
    foreground: fg,
    muted: colors.foregroundMuted,
    border: colors.border,
    surface0: colors.surface0,
    surface1: colors.surface1,
    surface2: colors.surface2,
    accent: colors.accent,
    hover: withAlpha(fg, isDark ? 0.048 : 0.069, colors.surface1),
    selected: withAlpha(fg, isDark ? 0.087 : 0.147, colors.surface2),
    success: colors.statusSuccess,
    warning: colors.statusWarning,
    danger: colors.statusDanger,
  };
}

function buildMetrics(compact: boolean): SidebarMetrics {
  return compact
    ? {
        compact,
        rowMinHeight: 44,
        headerMinHeight: 44,
        statusSlotWidth: 20,
        badgeSize: 20,
        smallIcon: 18,
        headerButton: 32,
        chevronSize: 18,
      }
    : {
        compact,
        rowMinHeight: 36,
        headerMinHeight: 30,
        statusSlotWidth: 16,
        badgeSize: 16,
        smallIcon: 14,
        headerButton: 24,
        chevronSize: 14,
      };
}

function buildStyles(p: SidebarPalette, m: SidebarMetrics) {
  const rowPadV = (m.rowMinHeight - 20) / 2;
  return StyleSheet.create({
    container: { flex: 1, minHeight: 0 },
    topArea: {
      paddingHorizontal: 8,
      paddingTop: 8,
      paddingBottom: 8,
      gap: 6,
      borderBottomWidth: 1,
      borderBottomColor: p.border,
    },
    hostChips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 },
    hostChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 8,
      height: m.compact ? 32 : 24,
      borderRadius: 6,
    },
    hostChipText: { fontSize: 12, lineHeight: 16, color: p.muted },
    hostChipTextSelected: { color: p.foreground, fontWeight: "500" },
    searchRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    searchBox: {
      flex: 1,
      minHeight: m.compact ? 36 : 28,
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 8,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 6,
      backgroundColor: p.surface2,
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontSize: m.compact ? 14 : 12,
      lineHeight: 18,
      paddingVertical: 0,
      color: p.foreground,
    },
    iconButton: {
      width: m.compact ? 36 : 28,
      height: m.compact ? 36 : 28,
      borderRadius: 6,
      alignItems: "center",
      justifyContent: "center",
    },
    filterDot: {
      position: "absolute",
      top: 5,
      right: 5,
      width: 4,
      height: 4,
      borderRadius: 2,
      backgroundColor: p.accent,
    },
    activeStrip: {
      minHeight: 20,
      paddingHorizontal: 2,
      flexDirection: "row",
      alignItems: "center",
    },
    activeCounts: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 8,
      minHeight: m.compact ? 30 : 24,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 6,
    },
    activeCountsOn: { borderColor: p.muted },
    activeItem: { flexDirection: "row", alignItems: "center", gap: 5 },
    activeItemZero: { opacity: 0.5 },
    activeText: { fontSize: 12, lineHeight: 16, color: p.muted },
    banner: {
      borderWidth: 1,
      borderColor: p.warning,
      borderRadius: 8,
      padding: 8,
      gap: 8,
    },
    bannerText: { fontSize: 12, lineHeight: 16, color: p.foreground },
    buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    pillButton: {
      height: m.compact ? 36 : 28,
      paddingHorizontal: 12,
      borderRadius: 9999,
      borderWidth: 1,
      borderColor: p.border,
      backgroundColor: p.surface2,
      alignItems: "center",
      justifyContent: "center",
    },
    pillButtonText: { fontSize: 12, fontWeight: "500", color: p.foreground },
    scroll: { flex: 1 },
    scrollContent: { paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8, flexGrow: 1 },
    sectionHeader: {
      minHeight: m.compact ? 44 : 32,
      marginHorizontal: -8,
      paddingLeft: 16,
      paddingRight: 20,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    sectionHeaderRuled: { borderTopWidth: 1, borderTopColor: p.border },
    sectionTitle: { fontSize: 12, lineHeight: 16, color: p.muted },
    sectionCount: { fontSize: 12, lineHeight: 16, color: p.muted, opacity: 0.65 },
    sectionBody: { paddingTop: 6 },
    group: { paddingBottom: 14 },
    projectHeader: {
      minHeight: m.headerMinHeight,
      paddingLeft: 8,
      paddingRight: 12,
      marginBottom: 2,
      borderRadius: 8,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    projectLeft: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 },
    iconSlot: {
      width: m.statusSlotWidth,
      height: 20,
      alignItems: "center",
      justifyContent: "center",
    },
    badge: {
      width: m.badgeSize,
      height: m.badgeSize,
      borderRadius: m.badgeSize / 4,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeText: {
      color: "#ffffff",
      fontSize: m.compact ? 11 : 9,
      lineHeight: m.compact ? 13 : 11,
      fontWeight: "400",
    },
    cornerBadge: {
      position: "absolute",
      right: -4,
      bottom: -4,
      width: 12,
      height: 12,
      borderRadius: 6,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: p.isDark ? p.surface0 : p.surface2,
    },
    projectName: {
      flexShrink: 1,
      fontSize: 13,
      lineHeight: 16,
      fontWeight: "500",
      color: p.muted,
    },
    hostTag: { flexShrink: 0, maxWidth: 72, fontSize: 11, lineHeight: 16, color: p.muted, opacity: 0.7 },
    noGitTag: {
      flexShrink: 0,
      fontSize: 10,
      lineHeight: 14,
      color: p.warning,
      borderWidth: 1,
      borderColor: p.warning,
      borderRadius: 4,
      paddingHorizontal: 4,
      opacity: 0.85,
    },
    projectRight: { flexDirection: "row", alignItems: "center", gap: 2 },
    headerButton: {
      width: m.headerButton,
      height: m.headerButton,
      borderRadius: 6,
      alignItems: "center",
      justifyContent: "center",
    },
    chevronBox: {
      width: m.chevronSize,
      marginRight: m.compact ? -7 : -5,
      alignItems: "center",
      justifyContent: "center",
    },
    workspaceLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: ICON_TEXT_GAP,
      minHeight: m.compact ? 36 : 26,
      paddingLeft: 8,
      paddingRight: 12,
      marginTop: 2,
      borderRadius: 8,
    },
    /** 工作区下的会话行缩进到工作区名文字的起点，形成「项目 › 工作区 › 会话」三层。 */
    workspaceRows: { paddingLeft: m.statusSlotWidth + ICON_TEXT_GAP },
    workspaceLabel: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: "500", color: p.muted },
    agentRow: {
      minHeight: m.rowMinHeight,
      paddingVertical: rowPadV,
      paddingLeft: 8,
      paddingRight: 12,
      marginBottom: 2,
      borderRadius: 8,
      gap: 4,
    },
    // 状态图标（12–13px）比槽位（16px）窄，自带留白，所以图标到文字的间距比项目色块那行小。
    agentMain: { flexDirection: "row", alignItems: "flex-start", gap: ICON_TEXT_GAP },
    agentContent: { flex: 1, minWidth: 0, gap: 4 },
    titleLine: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
    agentTitle: {
      flex: 1,
      minWidth: 0,
      fontSize: 14,
      lineHeight: 20,
      fontWeight: "400",
      color: p.foreground,
      opacity: 0.76,
    },
    agentTitleLit: { opacity: 1 },
    agentSubtitle: { fontSize: 12, lineHeight: 16, color: p.muted },
    rightSlot: {
      minHeight: 20,
      minWidth: 18,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-end",
    },
    timeText: {
      fontSize: 12,
      lineHeight: 20,
      height: 20,
      color: p.muted,
      opacity: 0.65,
      marginRight: -2,
    },
    // 与标题首行顶部对齐：行上内边距之下、行右内边距之内。
    hidden: { opacity: 0 },
    link: {
      height: m.compact ? 36 : 24,
      paddingLeft: 8,
      paddingRight: 12,
      marginBottom: 2,
      borderRadius: 8,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    linkText: { fontSize: 12, lineHeight: 16, color: p.muted },
    textLit: { color: p.foreground },
    emptyCard: {
      marginTop: 12,
      padding: 16,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 8,
      gap: 4,
    },
    emptyTitle: { fontSize: 12, lineHeight: 16, color: p.foreground },
    emptyText: { fontSize: 12, lineHeight: 16, color: p.muted },
    emptyActions: { marginTop: 12, flexDirection: "row", flexWrap: "wrap", gap: 8 },
    menuBackdrop: { flex: 1 },
    menuCard: {
      position: "absolute",
      backgroundColor: p.surface1,
      borderWidth: 1,
      borderColor: p.border,
      borderRadius: 8,
      paddingVertical: 4,
      overflow: "hidden",
      // 阴影色取主题：深色用最深的 surface0，浅色用 foreground。
      shadowColor: p.isDark ? p.surface0 : p.foreground,
      shadowOpacity: p.isDark ? 0.4 : 0.12,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    menuItem: {
      minHeight: m.compact ? 40 : 28,
      marginHorizontal: 4,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    menuIconSlot: { width: 16, alignItems: "center", justifyContent: "center" },
    menuText: { flex: 1, fontSize: 14, lineHeight: 18, color: p.foreground },
    menuTextDanger: { color: p.danger },
    menuDivider: { height: 1, backgroundColor: p.border, marginVertical: 4 },
    menuSectionTitle: {
      fontSize: 12,
      lineHeight: 16,
      color: p.muted,
      paddingHorizontal: 12,
      paddingTop: 8,
      paddingBottom: 4,
    },
  });
}

export type SidebarStyles = ReturnType<typeof buildStyles>;

export interface SidebarUi {
  readonly palette: SidebarPalette;
  readonly metrics: SidebarMetrics;
  readonly styles: SidebarStyles;
}

/** 触屏布局：layout.compact 或 iOS/Android。 */
export function isTouchLayout(layout: Layout): boolean {
  return layout.compact || layout.platform !== "web";
}

/** 从宿主主题派生颜色与样式；只在颜色或布局变化时重建，行组件靠它的引用稳定跳过渲染。 */
export function useSidebarUi(theme: PluginSidebarViewProps["theme"], layout: Layout): SidebarUi {
  const c = theme.colors;
  const compact = isTouchLayout(layout);
  const colorKey = [
    c.surface0,
    c.surface1,
    c.surface2,
    c.border,
    c.foreground,
    c.foregroundMuted,
    c.accent,
    c.accentForeground,
    c.statusSuccess,
    c.statusWarning,
    c.statusDanger,
  ].join("|");
  return useMemo(() => {
    const palette = buildPalette(c);
    const metrics = buildMetrics(compact);
    return { palette, metrics, styles: buildStyles(palette, metrics) };
    // colorKey 覆盖了 c 的全部字段；宿主每次传新对象时不必重建。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorKey, compact]);
}
