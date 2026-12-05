import { Icon } from "@getpaseo/plugin/client/react-native";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from "react-native";
import type { MainlineEntry } from "../shared/types";
import { formatModelName } from "./model-formatter";
import { useSessionPreview, type SessionPreview } from "./session-preview";
import { isStateHovered, useHubPalette } from "./theme";
import { formatRelativeTime } from "./time-ago";
import { subscribeMiddleClick } from "./web";

const ARCHIVE_ACTION_WIDTH = 76;
const SWIPE_SNAP_THRESHOLD = 28;
const WHEEL_OPEN_THRESHOLD = 24;
const WHEEL_CLOSE_THRESHOLD = -18;

export interface PreviewHoverPayload {
  readonly entryId: string;
  readonly title: string;
  readonly preview: SessionPreview;
  readonly target: unknown;
}

interface MainlineCardProps {
  readonly entry: MainlineEntry;
  readonly now: number;
  readonly ownHost: { readonly id: string; readonly label: string };
  readonly projectLabel: string;
  readonly showProjectName: boolean;
  readonly showHostBadge: boolean;
  readonly showMainBadge: boolean;
  readonly isSelected?: boolean;
  readonly isSwiped: boolean;
  readonly isArchiving: boolean;
  readonly onSwipeOpen: (entryId: string) => void;
  readonly onSwipeClose: () => void;
  readonly onArchiveEntry: (entry: MainlineEntry) => void;
  readonly onOpenSession: (agentId: string, serverId: string) => void;
  readonly onOpenFullSession: (agentId: string, serverId: string) => void;
  readonly onOpenChildren: (entry: MainlineEntry) => void;
  readonly onOpenActions: (entry: MainlineEntry) => void;
  readonly onPreviewHoverStart?: (payload: PreviewHoverPayload) => void;
  readonly onPreviewHoverEnd?: (entryId: string) => void;
}

export const MainlineCard = memo(function MainlineCard({
  entry,
  now,
  ownHost,
  projectLabel,
  showProjectName,
  showHostBadge,
  showMainBadge,
  isSelected = false,
  isSwiped,
  isArchiving,
  onSwipeOpen,
  onSwipeClose,
  onArchiveEntry,
  onOpenSession,
  onOpenFullSession,
  onOpenChildren,
  onOpenActions,
  onPreviewHoverStart,
  onPreviewHoverEnd,
}: MainlineCardProps) {
  const palette = useHubPalette();
  const [isHovered, setIsHovered] = useState(false);
  const preview = useSessionPreview(entry.session, ownHost);

  const cardSlotRef = useRef<View>(null);
  const previewRef = useRef<View>(null);
  const translateX = useRef(new Animated.Value(isSwiped ? -ARCHIVE_ACTION_WIDTH : 0)).current;
  const isSwipedRef = useRef(isSwiped);
  isSwipedRef.current = isSwiped;
  const entryIdRef = useRef(entry.id);
  entryIdRef.current = entry.id;
  const onSwipeOpenRef = useRef(onSwipeOpen);
  onSwipeOpenRef.current = onSwipeOpen;
  const onSwipeCloseRef = useRef(onSwipeClose);
  onSwipeCloseRef.current = onSwipeClose;
  const justSwipedRef = useRef(false);
  const wheelAccumRef = useRef(0);
  const wheelResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelCooldownUntilRef = useRef(0);

  const animateTo = useMemo(
    () => (toValue: number) => {
      Animated.timing(translateX, {
        toValue,
        duration: 165,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    },
    [translateX],
  );

  useEffect(() => {
    animateTo(isSwiped ? -ARCHIVE_ACTION_WIDTH : 0);
  }, [animateTo, isSwiped]);

  // Web/Electron trackpad two-finger horizontal swipe
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = cardSlotRef.current as unknown as {
      addEventListener?: (
        type: string,
        listener: (evt: WheelEvent) => void,
        options?: { passive?: boolean },
      ) => void;
      removeEventListener?: (type: string, listener: (evt: WheelEvent) => void) => void;
    } | null;
    if (!node || typeof node.addEventListener !== "function") return;

    const clearWheelAccum = () => {
      wheelAccumRef.current = 0;
      if (wheelResetTimerRef.current) {
        clearTimeout(wheelResetTimerRef.current);
        wheelResetTimerRef.current = null;
      }
    };

    const handleWheel = (e: WheelEvent) => {
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX <= 2 || absX <= absY * 1.15) return;

      e.preventDefault();

      const nowMs = Date.now();
      if (nowMs < wheelCooldownUntilRef.current) return;

      if (wheelResetTimerRef.current) clearTimeout(wheelResetTimerRef.current);
      wheelResetTimerRef.current = setTimeout(() => {
        wheelAccumRef.current = 0;
      }, 160);

      wheelAccumRef.current += e.deltaX;

      if (!isSwipedRef.current && wheelAccumRef.current >= WHEEL_OPEN_THRESHOLD) {
        wheelCooldownUntilRef.current = nowMs + 260;
        clearWheelAccum();
        onSwipeOpenRef.current(entryIdRef.current);
      } else if (isSwipedRef.current && wheelAccumRef.current <= WHEEL_CLOSE_THRESHOLD) {
        wheelCooldownUntilRef.current = nowMs + 260;
        clearWheelAccum();
        onSwipeCloseRef.current();
      }
    };

    node.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      clearWheelAccum();
      node.removeEventListener?.("wheel", handleWheel);
    };
  }, []);

  // Mouse click-drag & touch horizontal swipe
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gs) => {
          const horizontal = Math.abs(gs.dx) > Math.abs(gs.dy) * 1.35;
          if (!horizontal) return false;
          return isSwipedRef.current ? Math.abs(gs.dx) > 8 : gs.dx < -8;
        },
        onPanResponderGrant: () => {
          translateX.stopAnimation();
        },
        onPanResponderMove: (_evt, gs) => {
          const base = isSwipedRef.current ? -ARCHIVE_ACTION_WIDTH : 0;
          const next = Math.max(-ARCHIVE_ACTION_WIDTH - 14, Math.min(0, base + gs.dx));
          translateX.setValue(next);
        },
        onPanResponderRelease: (_evt, gs) => {
          justSwipedRef.current = true;
          setTimeout(() => {
            justSwipedRef.current = false;
          }, 120);

          if (isSwipedRef.current) {
            if (gs.dx > 22 || gs.vx > 0.35) {
              onSwipeCloseRef.current();
            } else {
              animateTo(-ARCHIVE_ACTION_WIDTH);
            }
          } else {
            if (gs.dx < -SWIPE_SNAP_THRESHOLD || gs.vx < -0.35) {
              onSwipeOpenRef.current(entryIdRef.current);
            } else {
              animateTo(0);
            }
          }
        },
        onPanResponderTerminate: () => {
          animateTo(isSwipedRef.current ? -ARCHIVE_ACTION_WIDTH : 0);
        },
      }),
    [animateTo, translateX],
  );

  const actionOpacity = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [-ARCHIVE_ACTION_WIDTH, -10, 0],
        outputRange: [1, 0.9, 0],
        extrapolate: "clamp",
      }),
    [translateX],
  );

  const { session, children, matchedChildren, effectiveStatus, effectiveAttentionKind } = entry;
  const onOpenFullSessionRef = useRef(onOpenFullSession);
  onOpenFullSessionRef.current = onOpenFullSession;
  const onPreviewHoverEndRef = useRef(onPreviewHoverEnd);
  onPreviewHoverEndRef.current = onPreviewHoverEnd;
  const sessionTargetRef = useRef({ id: session.id, serverId: session.serverId });
  sessionTargetRef.current = { id: session.id, serverId: session.serverId };

  useEffect(() => {
    return subscribeMiddleClick(cardSlotRef.current, () => {
      if (justSwipedRef.current || isSwipedRef.current) return;
      onPreviewHoverEndRef.current?.(entryIdRef.current);
      const target = sessionTargetRef.current;
      onOpenFullSessionRef.current(target.id, target.serverId);
    });
  }, []);
  const isRunning = effectiveStatus === "running";
  const isAttention = effectiveStatus === "attention";
  const isError = effectiveAttentionKind === "error";

  const eyebrowParts: string[] = [];
  if (showHostBadge && session.serverLabel) eyebrowParts.push(session.serverLabel);
  if (showProjectName) eyebrowParts.push(projectLabel);
  const eyebrow = eyebrowParts.join(" / ");

  const modelLabel = formatModelName(session.model, session.provider);
  const relativeTime = formatRelativeTime(entry.latestActivityAt, now);

  const childUrgent = entry.childAttentionCount > 0;
  const childRunning = entry.childRunningCount > 0;
  const childLabel = childUrgent
    ? `${entry.childAttentionCount} 子待处理`
    : childRunning
      ? `${entry.childRunningCount}/${children.length} 子运行`
      : `${children.length} 个子会话`;

  const statusDotColor = isAttention
    ? isError
      ? palette.danger
      : palette.warning
    : isRunning
      ? palette.success
      : null;

  const statusText = isAttention
    ? (entry.attentionTarget?.stateText ?? session.stateText)
    : isRunning
      ? "运行中"
      : null;

  const statusTextColor = isAttention
    ? isError
      ? palette.danger
      : palette.warning
    : isRunning
      ? palette.success
      : palette.textMuted;

  const cardSurfaceColor = isHovered
    ? palette.cardHover
    : isAttention
      ? isError
        ? palette.dangerCardTint
        : palette.attentionCardTint
      : isRunning
        ? palette.runningTint
        : palette.card;

  const cardBorderColor =
    isSelected
      ? palette.ink
      : isSwiped || isHovered
        ? palette.hairlineHover
        : isAttention
          ? isError
            ? palette.dangerBorder
            : palette.attentionBorder
          : isRunning
            ? palette.runningBorder
            : palette.hairline;

  const handleBodyPress = (evt?: GestureResponderEvent) => {
    if (justSwipedRef.current) return;
    onPreviewHoverEnd?.(entry.id);
    if (isSwiped) {
      onSwipeClose();
      return;
    }
    const native = evt?.nativeEvent as
      | { metaKey?: boolean; ctrlKey?: boolean }
      | undefined;
    if (native?.metaKey || native?.ctrlKey) {
      onOpenFullSession(session.id, session.serverId);
      return;
    }
    onOpenSession(session.id, session.serverId);
  };

  const handleFullSessionPress = () => {
    if (justSwipedRef.current) return;
    onPreviewHoverEnd?.(entry.id);
    if (isSwiped) {
      onSwipeClose();
      return;
    }
    onOpenFullSession(session.id, session.serverId);
  };

  const showPreviewTooltip = Boolean(
    preview && (preview.fullText !== preview.text || preview.text.length > 36),
  );

  return (
    <View
      ref={cardSlotRef}
      // @ts-expect-error react-native-web pointer hover handlers
      onMouseEnter={Platform.OS === "web" ? () => setIsHovered(true) : undefined}
      onMouseLeave={Platform.OS === "web" ? () => setIsHovered(false) : undefined}
      style={[
        styles.swipeSlot,
        Platform.OS === "web" ? ({ touchAction: "pan-y", userSelect: "none" } as object) : null,
      ]}
    >
      {/* Revealed right-edge archive action behind the card */}
      <Animated.View
        pointerEvents={isSwiped ? "auto" : "none"}
        style={[
          styles.swipeActionBackdrop,
          {
            backgroundColor: palette.danger,
            opacity: actionOpacity,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`归档 ${session.displayTitle}`}
          disabled={isArchiving}
          onPress={() => {
            onSwipeClose();
            onArchiveEntry(entry);
          }}
          style={(state) => [
            styles.swipeArchiveBtn,
            {
              opacity: isArchiving ? 0.6 : isStateHovered(state) ? 0.88 : 1,
            },
          ]}
        >
          <Icon name="Archive" size={15} color="#FFFFFF" />
          <Text style={styles.swipeArchiveText}>{isArchiving ? "归档中" : "归档"}</Text>
        </Pressable>
      </Animated.View>

      {/* Foreground sliding card */}
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.cardOuter,
          {
            backgroundColor: palette.canvas,
            borderColor: cardBorderColor,
            borderWidth: isSelected ? 1.5 : 1,
            transform: [{ translateX }],
          },
        ]}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: cardSurfaceColor,
            },
          ]}
        >
          {/* Top: Eyebrow + Primary Title + Direct Full-Page & Menu Triggers */}
          <View style={styles.topRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`快速查看对话: ${session.title}`}
              onPress={handleBodyPress}
              style={styles.titleArea}
            >
              {eyebrow.length > 0 ? (
                <View style={styles.eyebrowRow}>
                  <Text
                    selectable={false}
                    numberOfLines={1}
                    style={[styles.eyebrowText, { color: palette.textFaint }]}
                  >
                    {eyebrow}
                  </Text>
                </View>
              ) : null}

              <Text
                selectable={false}
                numberOfLines={2}
                style={[styles.titleText, { color: palette.text }]}
              >
                {showMainBadge ? session.title : session.displayTitle}
              </Text>
            </Pressable>

            <View style={styles.topActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`在完整页打开: ${session.displayTitle}`}
                onPress={handleFullSessionPress}
                style={(state) => [
                  styles.openFullBtn,
                  {
                    backgroundColor: isStateHovered(state)
                      ? palette.subtleFillHover
                      : palette.subtleFill,
                    borderColor: isStateHovered(state)
                      ? palette.hairlineHover
                      : palette.hairline,
                  },
                ]}
              >
                <Text
                  selectable={false}
                  style={[
                    styles.openFullText,
                    { color: isHovered ? palette.text : palette.textMuted },
                  ]}
                >
                  完整页
                </Text>
                <Icon
                  name="ArrowUpRight"
                  size={11}
                  color={isHovered ? palette.text : palette.textMuted}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="会话操作"
                onPress={() => {
                  if (justSwipedRef.current) return;
                  if (isSwiped) {
                    onSwipeClose();
                    return;
                  }
                  onOpenActions(entry);
                }}
                style={(state) => [
                  styles.moreBtn,
                  {
                    opacity: Platform.OS === "web" ? (isHovered || isStateHovered(state) ? 0.85 : 0.32) : 0.65,
                    backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent",
                  },
                ]}
              >
                <Icon name="MoreHorizontal" size={14} color={palette.textMuted} />
              </Pressable>
            </View>
          </View>

          {preview || matchedChildren.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`快速查看对话: ${session.title}`}
              onPress={handleBodyPress}
              style={styles.bodyMid}
            >
              {preview ? (
                <View
                  ref={previewRef}
                  // @ts-expect-error react-native-web pointer hover handlers
                  onMouseEnter={
                    Platform.OS === "web" && showPreviewTooltip
                      ? () =>
                          onPreviewHoverStart?.({
                            entryId: entry.id,
                            title: showMainBadge ? session.title : session.displayTitle,
                            preview,
                            target: previewRef.current,
                          })
                      : undefined
                  }
                  onMouseLeave={
                    Platform.OS === "web" && showPreviewTooltip
                      ? () => onPreviewHoverEnd?.(entry.id)
                      : undefined
                  }
                >
                  <Text
                    selectable={false}
                    numberOfLines={2}
                    style={[styles.previewText, { color: palette.textMuted }]}
                  >
                    <Text style={[styles.previewRole, { color: palette.textFaint }]}>
                      {preview.role === "user" ? "我：" : "AI："}
                    </Text>
                    {preview.text}
                  </Text>
                </View>
              ) : null}

              {matchedChildren.length > 0 ? (
                <Text
                  selectable={false}
                  numberOfLines={1}
                  style={[styles.matchHint, { color: palette.textMuted }]}
                >
                  ↳ 命中: {matchedChildren[0]?.title}
                  {matchedChildren.length > 1 ? ` 等 ${matchedChildren.length} 项` : ""}
                </Text>
              ) : null}
            </Pressable>
          ) : null}

          <Pressable onPress={handleBodyPress} style={styles.cardSpacer} />

          {/* Bottom: Typographic Footer */}
          <View style={styles.footerRow}>
            <Pressable
              accessibilityRole="button"
              onPress={handleBodyPress}
              style={styles.footerLeft}
            >
              {statusDotColor && statusText ? (
                <View style={styles.statusInline}>
                  <View style={[styles.statusDot, { backgroundColor: statusDotColor }]} />
                  <Text
                    selectable={false}
                    style={[styles.statusLabel, { color: statusTextColor }]}
                  >
                    {statusText}
                  </Text>
                </View>
              ) : null}

              {modelLabel ? (
                <Text
                  selectable={false}
                  numberOfLines={1}
                  style={[styles.footerMeta, { color: palette.textFaint }]}
                >
                  {modelLabel}
                </Text>
              ) : null}
            </Pressable>

            <View style={styles.footerRight}>
              {children.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`查看 ${children.length} 个子会话`}
                  onPress={() => {
                    if (justSwipedRef.current) return;
                    if (isSwiped) {
                      onSwipeClose();
                      return;
                    }
                    onOpenChildren(entry);
                  }}
                  style={(state) => [
                    styles.childLink,
                    {
                      backgroundColor: isStateHovered(state) ? palette.subtleFillHover : palette.subtleFill,
                      borderColor: isStateHovered(state) ? palette.hairlineHover : palette.hairline,
                    },
                  ]}
                >
                  {childUrgent || childRunning ? (
                    <View
                      style={[
                        styles.childDot,
                        { backgroundColor: childUrgent ? palette.warning : palette.success },
                      ]}
                    />
                  ) : null}
                  <Text
                    selectable={false}
                    style={[
                      styles.childText,
                      { color: childUrgent ? palette.warning : palette.textMuted },
                    ]}
                  >
                    {childLabel}
                  </Text>
                  <Icon
                    name="ChevronRight"
                    size={11}
                    color={childUrgent ? palette.warning : palette.textFaint}
                  />
                </Pressable>
              ) : null}

              <Pressable onPress={handleBodyPress}>
                <Text selectable={false} style={[styles.timeText, { color: palette.textFaint }]}>
                  {relativeTime}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  swipeSlot: {
    flex: 1,
    minHeight: 82,
    borderRadius: 6,
    overflow: "hidden",
    position: "relative",
  },
  swipeActionBackdrop: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    width: ARCHIVE_ACTION_WIDTH + 6,
    paddingLeft: 6,
  },
  swipeArchiveBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  swipeArchiveText: {
    color: "#FFFFFF",
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: "600",
  },
  cardOuter: {
    flex: 1,
    borderRadius: 6,
    borderWidth: 1,
    overflow: "hidden",
  },
  card: {
    flex: 1,
    minHeight: 80,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  titleArea: {
    flex: 1,
    gap: 3,
  },
  bodyMid: {
    marginTop: 5,
    gap: 3,
  },
  cardSpacer: {
    flex: 1,
    minHeight: 8,
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  openFullBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    borderWidth: 1,
  },
  openFullText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "500",
  },
  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  eyebrowText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "400",
  },
  titleText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    letterSpacing: -0.15,
  },
  previewText: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "400",
    marginTop: 1,
  },
  previewRole: {
    fontWeight: "500",
  },
  matchHint: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: "400",
  },
  moreBtn: {
    width: 24,
    height: 24,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  footerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    overflow: "hidden",
  },
  statusInline: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusLabel: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "600",
  },
  footerMeta: {
    fontSize: 11.5,
    lineHeight: 16,
    flexShrink: 1,
  },
  footerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 0,
  },
  childLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    borderWidth: 1,
  },
  childDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  childText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  timeText: {
    fontSize: 11.5,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
  },
});
