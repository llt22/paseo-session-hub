import { Pressable, Text, View } from "react-native";
import type { SidebarUi } from "../theme";

export interface EmptyAction {
  readonly label: string;
  readonly onPress: () => void;
}

function PillButton({ ui, action }: { readonly ui: SidebarUi; readonly action: EmptyAction }) {
  const { styles, palette } = ui;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={action.label}
      onPress={action.onPress}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.pillButton,
        pressed ? { backgroundColor: palette.selected } : hovered ? { backgroundColor: palette.surface1 } : null,
      ]}
    >
      <Text style={styles.pillButtonText}>{action.label}</Text>
    </Pressable>
  );
}

/** 列表为空时的说明卡：标题 + 原因 + 可选操作。 */
export function EmptyState({
  ui,
  title,
  hint,
  actions = [],
}: {
  readonly ui: SidebarUi;
  readonly title: string;
  readonly hint?: string;
  readonly actions?: readonly EmptyAction[];
}) {
  const { styles } = ui;
  return (
    <View accessibilityRole="summary" style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Text style={styles.emptyText}>{hint}</Text> : null}
      {actions.length > 0 ? (
        <View style={styles.emptyActions}>
          {actions.map((action) => (
            <PillButton key={action.label} ui={ui} action={action} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** 偏好读不出来时的提示条：可重试（重新读取）或重置为默认值。 */
export function PrefsBanner({
  ui,
  message,
  actions,
}: {
  readonly ui: SidebarUi;
  readonly message: string;
  readonly actions: readonly EmptyAction[];
}) {
  const { styles } = ui;
  return (
    <View accessibilityRole="alert" style={styles.banner}>
      <Text style={styles.bannerText}>{message}</Text>
      <View style={styles.buttonRow}>
        {actions.map((action) => (
          <PillButton key={action.label} ui={ui} action={action} />
        ))}
      </View>
    </View>
  );
}
