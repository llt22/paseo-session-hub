import type { PluginAgentSnapshot, PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import type { AgentRef, WorkspaceRef } from "@getpaseo/plugin/client";
import { useAgent, useTranslation, useWorkspace } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { memo, useCallback, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import { type ClassifiedStatus, stripMainSuffix } from "../domain/agents";
import { messages } from "../i18n";
import type { SidebarUi } from "../theme";
import { type MenuAnchor, measureAnchor, useReveal } from "./interaction";
import { RelativeTime } from "./relative-time";
import { RowStatusIcon } from "./status-icon";

export interface AgentRowProps {
  readonly agentRef: AgentRef;
  readonly status: ClassifiedStatus;
  readonly isError: boolean;
  /** 子树最近活动（毫秒）。 */
  readonly activityTs: number;
  readonly selected: boolean;
  /** 按时间排列时的副信息（项目，多主机时带主机名）。 */
  readonly subtitle: string | null;
  readonly ui: SidebarUi;
  readonly onOpen: (ref: AgentRef) => void;
  readonly onOpenMenu: (ref: AgentRef, title: string, anchor: MenuAnchor) => void;
}

interface AgentFields {
  readonly title: string;
  readonly workspaceKey: string;
  readonly workspace: WorkspaceRef;
  readonly attentionReason: string | null;
}

const selectAgent = (agent: PluginAgentSnapshot): AgentFields => ({
  title: agent.title?.trim() ?? "",
  workspaceKey: agent.workspace.key,
  workspace: agent.workspace,
  attentionReason: agent.attentionReason ?? null,
});

const sameAgent = (a: AgentFields | null, b: AgentFields | null) =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.title === b.title &&
    a.workspaceKey === b.workspaceKey &&
    a.attentionReason === b.attentionReason);

const selectWorkspace = (ws: PluginWorkspaceSnapshot) => ({
  title: ws.title?.trim() ?? "",
  name: ws.name ?? "",
});

function AgentRowImpl({
  agentRef,
  status,
  isError,
  activityTs,
  selected,
  subtitle,
  ui,
  onOpen,
  onOpenMenu,
}: AgentRowProps) {
  const { t } = useTranslation(messages);
  const { styles, palette, metrics } = ui;
  const agent = useAgent(agentRef, selectAgent, sameAgent);
  // 只有会话没有标题时才需要工作区名做兜底。
  const workspace = useWorkspace(agent && !agent.title ? agent.workspace : "", selectWorkspace);
  const { hovered, revealed, handlers } = useReveal();
  const rowRef = useRef<View>(null);
  const kebabRef = useRef<View>(null);

  const title = stripMainSuffix(agent?.title || workspace?.title || workspace?.name || t("agent.untitled"));
  const statusLabel =
    status === "attention"
      ? isError
        ? t("status.error")
        : agent?.attentionReason === "permission"
          ? t("status.permission")
          : t("status.attention")
      : t(`status.${status}`);

  const open = useCallback(() => onOpen(agentRef), [agentRef, onOpen]);
  const openMenuFrom = useCallback(
    (view: View | null) => measureAnchor(view, (anchor) => onOpenMenu(agentRef, title, anchor)),
    [agentRef, onOpenMenu, title],
  );

  if (!agent) return null;
  const showActions = metrics.compact || revealed;

  return (
    <View ref={rowRef} collapsable={false}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("agent.a11y", { title, status: statusLabel })}
        accessibilityState={{ selected }}
        onPress={open}
        onLongPress={() => openMenuFrom(rowRef.current)}
        {...handlers}
        style={({ pressed }) => [
          styles.agentRow,
          {
            backgroundColor:
              pressed || selected ? palette.selected : hovered ? palette.hover : "transparent",
          },
        ]}
      >
        <View style={styles.agentMain}>
          <View style={styles.iconSlot}>
            <RowStatusIcon status={status} isError={isError} palette={palette} />
          </View>
          <View style={styles.agentContent}>
            <View style={styles.titleLine}>
              <Text numberOfLines={1} style={[styles.agentTitle, hovered && styles.agentTitleLit]}>
                {title}
              </Text>
              <View style={[styles.rightSlot, showActions && styles.hidden]}>
                {metrics.compact ? null : <RelativeTime ts={activityTs} style={styles.timeText} />}
              </View>
            </View>
            {subtitle ? (
              <Text numberOfLines={1} style={styles.agentSubtitle}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
      <View style={styles.rowActions} pointerEvents="box-none">
        <Pressable
          ref={kebabRef}
          accessibilityRole="button"
          accessibilityLabel={t("agent.menu", { title })}
          onPress={() => openMenuFrom(kebabRef.current)}
          {...handlers}
          hitSlop={metrics.compact ? 0 : 4}
          style={({ pressed, hovered: selfHovered }: { pressed: boolean; hovered?: boolean }) => [
            styles.rowButton,
            !showActions && styles.hidden,
            (pressed || selfHovered) && { backgroundColor: palette.interaction },
          ]}
        >
          {({ pressed, hovered: selfHovered }: { pressed: boolean; hovered?: boolean }) => (
            <Icon
              name="EllipsisVertical"
              size={14}
              color={pressed || selfHovered ? palette.foreground : palette.muted}
            />
          )}
        </Pressable>
      </View>
    </View>
  );
}

function sameProps(a: AgentRowProps, b: AgentRowProps): boolean {
  return (
    a.agentRef.key === b.agentRef.key &&
    a.status === b.status &&
    a.isError === b.isError &&
    a.activityTs === b.activityTs &&
    a.selected === b.selected &&
    a.subtitle === b.subtitle &&
    a.ui === b.ui &&
    a.onOpen === b.onOpen &&
    a.onOpenMenu === b.onOpenMenu
  );
}

/** 主线会话行。只收原始值与稳定回调，父级重算列表时未变的行直接跳过。 */
export const AgentRow = memo(AgentRowImpl, sameProps);
