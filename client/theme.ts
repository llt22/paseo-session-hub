import type { PluginTheme } from "@getpaseo/plugin";
import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import type { PressableStateCallbackType } from "react-native";

export function isStateHovered(state: PressableStateCallbackType): boolean {
  return Boolean((state as { hovered?: boolean }).hovered);
}

interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

function parseColor(raw: string): RgbColor | null {
  const s = raw.trim();
  if (s.startsWith("#")) {
    const hex = s.slice(1);
    if (hex.length === 3 || hex.length === 4) {
      const r = Number.parseInt(hex[0] + hex[0], 16);
      const g = Number.parseInt(hex[1] + hex[1], 16);
      const b = Number.parseInt(hex[2] + hex[2], 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return { r, g, b };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) return { r, g, b };
    }
    return null;
  }

  const rgbMatch = s.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)/i);
  if (rgbMatch) {
    return {
      r: Math.min(255, Math.max(0, Number(rgbMatch[1]))),
      g: Math.min(255, Math.max(0, Number(rgbMatch[2]))),
      b: Math.min(255, Math.max(0, Number(rgbMatch[3]))),
    };
  }
  return null;
}

export function withAlpha(color: string, alpha: number): string {
  const rgb = parseColor(color);
  if (!rgb) return color;
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)}, ${clamped})`;
}

function relativeLuminance(color: string): number {
  const rgb = parseColor(color);
  if (!rgb) return 0.5;
  const toLinear = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

/**
 * Monochrome-first editorial palette inspired by Vercel / Cursor / Linear:
 * - Translucent ink hairlines (8–10% foreground) instead of opaque gray wireframes
 * - Tonal paper-on-paper surface shifts instead of heavy shadows or colored pills
 * - Semantic color reserved strictly for tiny status dots & genuine blockers
 */
export interface HubPalette {
  readonly isDark: boolean;
  readonly canvas: string;
  readonly card: string;
  readonly cardHover: string;
  readonly segmentTrack: string;
  readonly segmentActive: string;
  readonly subtleFill: string;
  readonly subtleFillHover: string;
  readonly text: string;
  readonly textMuted: string;
  readonly textFaint: string;
  readonly hairline: string;
  readonly hairlineHover: string;
  readonly ink: string;
  readonly onInk: string;
  readonly accent: string;
  readonly onAccent: string;
  readonly success: string;
  readonly runningBorder: string;
  readonly runningTint: string;
  readonly warning: string;
  readonly attentionBorder: string;
  readonly attentionCardTint: string;
  readonly danger: string;
  readonly dangerBorder: string;
  readonly dangerTint: string;
  readonly dangerCardTint: string;
  readonly warningTint: string;
}

export function derivePalette(colors: PluginTheme["colors"]): HubPalette {
  const isDark = relativeLuminance(colors.surface0) < 0.45;

  return {
    isDark,
    canvas: colors.surface0,
    card: isDark ? colors.surface1 : colors.surface0,
    cardHover: isDark ? colors.surface2 : withAlpha(colors.foreground, 0.025),
    segmentTrack: withAlpha(colors.foreground, isDark ? 0.06 : 0.045),
    segmentActive: isDark ? colors.surface2 : colors.surface0,
    subtleFill: withAlpha(colors.foreground, isDark ? 0.06 : 0.04),
    subtleFillHover: withAlpha(colors.foreground, isDark ? 0.1 : 0.07),
    text: colors.foreground,
    textMuted: colors.foregroundMuted,
    textFaint: withAlpha(colors.foregroundMuted, 0.78),
    hairline: withAlpha(colors.foreground, isDark ? 0.1 : 0.09),
    hairlineHover: withAlpha(colors.foreground, isDark ? 0.24 : 0.22),
    ink: colors.foreground,
    onInk: colors.surface0,
    accent: colors.accent,
    onAccent: colors.accentForeground,
    success: colors.statusSuccess,
    runningBorder: withAlpha(colors.statusSuccess, isDark ? 0.42 : 0.34),
    runningTint: withAlpha(colors.statusSuccess, isDark ? 0.07 : 0.032),
    warning: colors.statusWarning,
    attentionBorder: withAlpha(colors.statusWarning, isDark ? 0.48 : 0.42),
    attentionCardTint: withAlpha(colors.statusWarning, isDark ? 0.08 : 0.042),
    danger: colors.statusDanger,
    dangerBorder: withAlpha(colors.statusDanger, isDark ? 0.48 : 0.42),
    dangerTint: withAlpha(colors.statusDanger, isDark ? 0.14 : 0.09),
    dangerCardTint: withAlpha(colors.statusDanger, isDark ? 0.08 : 0.042),
    warningTint: withAlpha(colors.statusWarning, isDark ? 0.14 : 0.09),
  };
}

const DEFAULT_PALETTE = derivePalette({
  surface0: "#FFFFFF",
  surface1: "#FAFAFA",
  surface2: "#F4F4F5",
  border: "#E5E7EB",
  foreground: "#171717",
  foregroundMuted: "#666666",
  accent: "#171717",
  accentForeground: "#FFFFFF",
  statusSuccess: "#10B981",
  statusWarning: "#F59E0B",
  statusDanger: "#EF4444",
});

const PaletteContext = createContext<HubPalette>(DEFAULT_PALETTE);

export function ThemePaletteProvider({
  theme,
  children,
}: {
  readonly theme: PluginTheme;
  readonly children: ReactNode;
}) {
  const palette = useMemo(() => derivePalette(theme.colors), [theme.colors]);
  return createElement(PaletteContext.Provider, { value: palette }, children);
}

export function useHubPalette(): HubPalette {
  return useContext(PaletteContext);
}
