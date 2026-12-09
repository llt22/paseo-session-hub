import { useEffect, useMemo, useRef, useState } from "react";
import type { View } from "react-native";

const LEAVE_DELAY_MS = 80;

export interface MenuAnchor {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * 行的悬停与键盘焦点状态。悬停离开延迟 80ms，鼠标从行移到行内按钮时不闪；
 * 焦点落在行或行内按钮上时同样视为「显出操作」，键盘用户也能用到悬停操作。
 */
export function useReveal() {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    },
    [],
  );

  const handlers = useMemo(
    () => ({
      onHoverIn: () => {
        if (leaveTimer.current) clearTimeout(leaveTimer.current);
        leaveTimer.current = null;
        setHovered(true);
      },
      onHoverOut: () => {
        if (leaveTimer.current) clearTimeout(leaveTimer.current);
        leaveTimer.current = setTimeout(() => {
          leaveTimer.current = null;
          setHovered(false);
        }, LEAVE_DELAY_MS);
      },
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
    }),
    [],
  );

  return { hovered, revealed: hovered || focused, handlers };
}

/** 量出触发元素在窗口中的位置，作为菜单锚点。 */
export function measureAnchor(view: View | null, callback: (anchor: MenuAnchor) => void): void {
  if (!view) return;
  view.measureInWindow((x, y, width, height) => callback({ x, y, width, height }));
}
