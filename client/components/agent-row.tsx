import type { PluginAgentSnapshot, PluginWorkspaceSnapshot } from "@getpaseo/plugin";
import type { AgentRef, WorkspaceRef } from "@getpaseo/plugin/client";
import { useAgent, useTranslation, useWorkspace } from "@getpaseo/plugin/client";
import { memo, useCallback } from "react";
import { Pressable, Text, View } from "react-native";
import { type ClassifiedStatus, stripMainSuffix } from "../domain/agents";
import { messages } from "../i18n";
import type { SidebarUi } from "../theme";
import { useReveal } from "./interaction";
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
}: AgentRowProps) {
  const { t } = useTranslation(messages);
  const { styles, palette } = ui;
  const agent = useAgent(agentRef, selectAgent, sameAgent);
  // 只有会话没有标题时才需要工作区名做兜底。
  const workspace = useWorkspace(agent && !agent.title ? agent.workspace : "", selectWorkspace);
  const { hovered, handlers } = useReveal();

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

  if (!agent) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("agent.a11y", { title, status: statusLabel })}
      accessibilityState={{ selected }}
      onPress={open}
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
            {/* 标题完整显示、自动换行，不截断。 */}
            <Text numberOfLines={2} style={[styles.agentTitle, hovered && styles.agentTitleLit]}>
              {title}
            </Text>
            <View style={styles.rightSlot}>
              <RelativeTime ts={activityTs} style={styles.timeText} />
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
    a.onOpen === b.onOpen
  );
}

/** 主线会话行。只收原始值与稳定回调，父级重算列表时未变的行直接跳过。 */
export const AgentRow = memo(AgentRowImpl, sameProps);
