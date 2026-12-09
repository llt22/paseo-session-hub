import type { AgentRef, WorkspaceRef } from "@getpaseo/plugin/client";
import { useTranslation } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { Fragment, memo, type RefObject, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import {
  PROJECT_ROW_LIMIT,
  type ProjectBucket,
  groupByWorkspace,
  limitProjectRows,
  type Mainline,
  projectBadgeColor,
  projectInitial,
} from "../domain/buckets";
import { messages } from "../i18n";
import type { SidebarUi } from "../theme";
import { AgentRow } from "./agent-row";
import { type MenuAnchor, measureAnchor, useReveal } from "./interaction";
import { ListLink } from "./section";
import { statusColor } from "./status-icon";

export interface ProjectSectionProps {
  readonly bucket: ProjectBucket;
  readonly collapsed: boolean;
  /** 搜索、只看活跃或含当前会话时强制展开，折叠控件不可用、不写偏好。 */
  readonly forceExpanded: boolean;
  readonly rowsExpanded: boolean;
  /** 多主机且在「全部」视图时显示主机标签。 */
  readonly hostTag: string | null;
  readonly activeRootRefKey: string | null;
  readonly ui: SidebarUi;
  readonly onToggleCollapse: (prefKey: string) => void;
  readonly onToggleRows: (prefKey: string) => void;
  readonly onOpenProjectMenu: (bucket: ProjectBucket, anchor: MenuAnchor) => void;
  readonly onOpenAgent: (ref: AgentRef) => void;
  /** 关闭时不分工作区，主线直接列在项目下。 */
  readonly showWorkspaces: boolean;
  readonly onOpenWorkspace: (ref: WorkspaceRef) => void;
}

function HeaderButton({
  ui,
  icon,
  label,
  visible,
  onPress,
  reveal,
  buttonRef,
}: {
  readonly ui: SidebarUi;
  readonly icon: string;
  readonly label: string;
  readonly visible: boolean;
  readonly onPress: () => void;
  readonly reveal: ReturnType<typeof useReveal>["handlers"];
  readonly buttonRef?: RefObject<View | null>;
}) {
  const { styles, palette, metrics } = ui;
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      {...reveal}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.headerButton,
        !visible && styles.hidden,
        (pressed || hovered) && { backgroundColor: palette.hover },
      ]}
    >
      {({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => (
        <Icon
          name={icon}
          size={metrics.compact ? 18 : 15}
          color={pressed || hovered ? palette.foreground : palette.muted}
        />
      )}
    </Pressable>
  );
}

function ProjectSectionImpl({
  bucket,
  collapsed,
  forceExpanded,
  rowsExpanded,
  hostTag,
  activeRootRefKey,
  ui,
  onToggleCollapse,
  onToggleRows,
  onOpenProjectMenu,
  onOpenAgent,
  showWorkspaces,
  onOpenWorkspace,
}: ProjectSectionProps) {
  const { t } = useTranslation(messages);
  const { styles, palette, metrics } = ui;
  const { hovered, revealed, handlers } = useReveal();
  const headerRef = useRef<View>(null);
  const kebabRef = useRef<View>(null);

  const name = bucket.projectName === null ? t("project.orphan") : bucket.projectName || t("project.unnamed");
  const isCollapsed = collapsed && !forceExpanded;
  const showActions = metrics.compact || revealed;
  const count = bucket.mainlines.length;
  const statusText = bucket.hasActive
    ? bucket.topStatus === "attention"
      ? t(bucket.topIsError ? "status.error" : "status.attention")
      : t("status.running")
    : null;
  const a11yLabel = statusText
    ? t("project.a11yStatus", { project: name, count, status: statusText })
    : t("project.a11y", { project: name, count });

  const openMenu = (view: View | null) => measureAnchor(view, (anchor) => onOpenProjectMenu(bucket, anchor));
  const toggle = forceExpanded ? undefined : () => onToggleCollapse(bucket.prefKey);
  const { visible, hiddenCount } = isCollapsed
    ? { visible: [], hiddenCount: 0 }
    : limitProjectRows(bucket.mainlines, activeRootRefKey, rowsExpanded);

  const renderRow = (item: Mainline) => (
    <AgentRow
      key={item.ref.key}
      agentRef={item.ref}
      status={item.status}
      isError={item.isError}
      activityTs={item.activityTs}
      selected={item.ref.key === activeRootRefKey}
      subtitle={null}
      ui={ui}
      onOpen={onOpenAgent}
    />
  );

  return (
    <View style={styles.group}>
      <View ref={headerRef} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={a11yLabel}
          accessibilityState={{ expanded: !isCollapsed, disabled: forceExpanded }}
          onPress={toggle}
          onLongPress={() => openMenu(headerRef.current)}
          {...handlers}
          style={({ pressed }) => [
            styles.projectHeader,
            {
              backgroundColor:
                pressed && !forceExpanded ? palette.selected : hovered ? palette.hover : "transparent",
            },
          ]}
        >
          <View style={styles.projectLeft}>
            <View style={styles.iconSlot}>
              <View
                style={[styles.badge, { backgroundColor: projectBadgeColor(bucket.projectName ?? bucket.projectKey) }]}
              >
                <Text style={styles.badgeText}>{projectInitial(name)}</Text>
              </View>
              {isCollapsed ? (
                <View style={[styles.cornerBadge, hovered && { backgroundColor: palette.hover }]}>
                  <View
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 3,
                      backgroundColor: statusColor(bucket.topStatus, bucket.topIsError, palette),
                      opacity: bucket.hasActive ? 1 : 0.5,
                    }}
                  />
                </View>
              ) : null}
            </View>
            <Text numberOfLines={1} style={styles.projectName}>
              {name}
            </Text>
            {bucket.notGit ? (
              <Text numberOfLines={1} style={styles.noGitTag}>
                {t("project.noGit")}
              </Text>
            ) : null}
            {hostTag ? (
              <Text numberOfLines={1} style={styles.hostTag}>
                {hostTag}
              </Text>
            ) : null}
          </View>
          {/* 占位：右侧按钮绝对定位在上面，这里保证名称不被遮住。 */}
          <View
            style={{ width: metrics.headerButton + metrics.chevronSize + (metrics.compact ? -3 : -1) }}
          />
        </Pressable>
        <View
          pointerEvents="box-none"
          style={[styles.projectRight, { position: "absolute", top: 0, bottom: 2, right: 12 }]}
        >
          <HeaderButton
            ui={ui}
            icon="EllipsisVertical"
            label={t("project.menu", { project: name })}
            visible={showActions}
            onPress={() => openMenu(kebabRef.current)}
            reveal={handlers}
            buttonRef={kebabRef}
          />
          <Pressable
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            disabled={forceExpanded}
            onPress={toggle}
            {...handlers}
            style={[styles.chevronBox, forceExpanded && { opacity: 0.4 }]}
          >
            <Icon
              name={isCollapsed ? "ChevronRight" : "ChevronDown"}
              size={metrics.chevronSize}
              color={palette.muted}
            />
          </Pressable>
        </View>
      </View>

      {showWorkspaces
        ? groupByWorkspace(visible, bucket.workspaces).map((group) => {
            const label = group.label ?? t("workspace.default");
            const ref = group.ref;
            return (
              <Fragment key={group.workspaceKey}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t("workspace.a11y", { name: label })}
                  disabled={!ref}
                  onPress={ref ? () => onOpenWorkspace(ref) : undefined}
                  style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                    styles.workspaceLabelRow,
                    (pressed || hovered) && ref ? { backgroundColor: palette.hover } : null,
                  ]}
                >
                  <View style={styles.iconSlot}>
                    <Icon name={group.icon} size={13} color={palette.muted} />
                  </View>
                  <Text numberOfLines={1} style={styles.workspaceLabel}>
                    {label}
                  </Text>
                </Pressable>
                <View style={styles.workspaceRows}>{group.mainlines.map(renderRow)}</View>
              </Fragment>
            );
          })
        : visible.map(renderRow)}
      {hiddenCount > 0 ? (
        <ListLink
          ui={ui}
          icon="ChevronDown"
          label={t("list.showMore", { count: hiddenCount })}
          onPress={() => onToggleRows(bucket.prefKey)}
        />
      ) : rowsExpanded && !isCollapsed && count > PROJECT_ROW_LIMIT ? (
        <ListLink ui={ui} icon="ChevronUp" label={t("list.showLess")} onPress={() => onToggleRows(bucket.prefKey)} />
      ) : null}
    </View>
  );
}

/** 项目分组：标题行（身份色块、名称、菜单、常驻折叠箭头）+ 主线行，行数超过上限时折叠成「显示更多」。 */
export const ProjectSection = memo(ProjectSectionImpl);
