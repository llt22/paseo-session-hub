import { Icon, Modal } from "@getpaseo/plugin/client/react-native";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { MainlineEntry, UnifiedSession } from "../shared/types";
import { formatModelName } from "./model-formatter";
import { isStateHovered, useHubPalette } from "./theme";
import { formatRelativeTime } from "./time-ago";

interface ChildrenModalProps {
  readonly entry: MainlineEntry | null;
  readonly now: number;
  readonly isArchiving: boolean;
  readonly onClose: () => void;
  readonly onOpenSession: (agentId: string, serverId: string) => void;
  readonly onArchiveSessions: (items: readonly { agentId: string; serverId: string }[]) => Promise<void>;
}

export function ChildrenModal({
  entry,
  now,
  isArchiving,
  onClose,
  onOpenSession,
  onArchiveSessions,
}: ChildrenModalProps) {
  const palette = useHubPalette();
  if (!entry) return null;

  const closedChildren = entry.children.filter(
    (c) => c.status === "closed" && c.pendingPermissionsCount === 0,
  );

  const renderChild = (child: UnifiedSession) => {
    const isUrgent = child.attentionKind === "permission" || child.attentionKind === "error";
    const isRunning = child.status === "running";
    const dotColor = isUrgent
      ? child.attentionKind === "error"
        ? palette.danger
        : palette.warning
      : isRunning
        ? palette.success
        : palette.textFaint;

    const modelLabel = formatModelName(child.model, child.provider);

    return (
      <View
        key={child.id}
        style={[
          styles.childRow,
          {
            backgroundColor: palette.card,
            borderColor: palette.hairline,
          },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            onClose();
            onOpenSession(child.id, child.serverId);
          }}
          style={styles.childMain}
        >
          <View style={[styles.dot, { backgroundColor: dotColor }]} />
          <View style={styles.childText}>
            <Text numberOfLines={2} style={[styles.childTitle, { color: palette.text }]}>
              {child.title}
            </Text>
            <Text numberOfLines={1} style={[styles.childMeta, { color: palette.textFaint }]}>
              {[
                isUrgent || isRunning ? child.stateText : null,
                modelLabel,
                formatRelativeTime(child.updatedAt, now),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
        </Pressable>

        {!isRunning ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`归档子会话 ${child.title}`}
            disabled={isArchiving}
            onPress={() => void onArchiveSessions([{ agentId: child.id, serverId: child.serverId }])}
            style={(state) => [
              styles.archiveBtn,
              { backgroundColor: isStateHovered(state) ? palette.subtleFillHover : "transparent" },
            ]}
          >
            <Icon name="Archive" size={13} color={palette.textMuted} />
          </Pressable>
        ) : null}
      </View>
    );
  };

  return (
    <Modal
      open={Boolean(entry)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`${entry.session.displayTitle} · 子会话 (${entry.children.length})`}
    >
      <Modal.Content>
        <View style={styles.actionsBar}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              onClose();
              onOpenSession(entry.session.id, entry.session.serverId);
            }}
            style={[styles.primaryBtn, { backgroundColor: palette.ink }]}
          >
            <Icon name="ArrowUpRight" size={13} color={palette.onInk} />
            <Text style={[styles.primaryBtnText, { color: palette.onInk }]}>打开主会话</Text>
          </Pressable>

          {closedChildren.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              disabled={isArchiving}
              onPress={() =>
                void onArchiveSessions(
                  closedChildren.map((c) => ({ agentId: c.id, serverId: c.serverId })),
                )
              }
              style={[styles.secondaryBtn, { borderColor: palette.hairline }]}
            >
              <Icon name="Archive" size={13} color={palette.textMuted} />
              <Text style={[styles.secondaryBtnText, { color: palette.textMuted }]}>
                归档 {closedChildren.length} 个已休眠子会话
              </Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {entry.children.map(renderChild)}
        </ScrollView>
      </Modal.Content>
    </Modal>
  );
}

const styles = StyleSheet.create({
  actionsBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
  },
  primaryBtnText: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "500",
  },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "500",
  },
  list: {
    maxHeight: 380,
  },
  listContent: {
    gap: 6,
  },
  childRow: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  childMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  childText: {
    flex: 1,
    gap: 2,
  },
  childTitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  childMeta: {
    fontSize: 11.5,
    lineHeight: 15,
    fontVariant: ["tabular-nums"],
  },
  archiveBtn: {
    width: 26,
    height: 26,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
});
