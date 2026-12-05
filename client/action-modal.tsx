import * as pluginRN from "@getpaseo/plugin/client/react-native";
import { Icon, Modal } from "@getpaseo/plugin/client/react-native";
import { useEffect, useState, type ComponentType } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import type { MainlineEntry } from "../shared/types";
import { useHubPalette } from "./theme";

const SheetTextInput: ComponentType<TextInputProps> =
  pluginRN.TextInput ?? (TextInput as ComponentType<TextInputProps>);

interface ActionModalProps {
  readonly entry: MainlineEntry | null;
  readonly currentProjectAlias: string;
  readonly isProjectPinned: boolean;
  readonly isArchiving: boolean;
  readonly isRenaming: boolean;
  readonly onClose: () => void;
  readonly onOpenSession: (agentId: string, serverId: string) => void;
  readonly onArchiveSession: (agentId: string, serverId: string) => Promise<void>;
  readonly onRenameWorkspace: (workspaceId: string, title: string, serverId: string) => Promise<void>;
  readonly onSetProjectAlias: (projectName: string, alias: string) => void;
  readonly onToggleProjectPin: () => void;
}

export function ActionModal({
  entry,
  currentProjectAlias,
  isProjectPinned,
  isArchiving,
  isRenaming,
  onClose,
  onOpenSession,
  onArchiveSession,
  onRenameWorkspace,
  onSetProjectAlias,
  onToggleProjectPin,
}: ActionModalProps) {
  const palette = useHubPalette();
  const [workspaceTitle, setWorkspaceTitle] = useState("");
  const [projectAlias, setProjectAlias] = useState("");
  const [confirmArchiveMain, setConfirmArchiveMain] = useState(false);

  useEffect(() => {
    if (entry) {
      setWorkspaceTitle(entry.session.workspaceName);
      setProjectAlias(currentProjectAlias);
      setConfirmArchiveMain(false);
    }
  }, [currentProjectAlias, entry]);

  if (!entry) return null;
  const { session } = entry;

  const handleRename = async () => {
    const trimmed = workspaceTitle.trim();
    if (!session.workspaceId || trimmed === session.workspaceName) return;
    await onRenameWorkspace(session.workspaceId, trimmed, session.serverId);
    onClose();
  };

  const handleSaveAlias = () => {
    onSetProjectAlias(session.projectName, projectAlias);
    onClose();
  };

  const handleArchive = async () => {
    if (session.isMain && !confirmArchiveMain) {
      setConfirmArchiveMain(true);
      return;
    }
    await onArchiveSession(session.id, session.serverId);
    onClose();
  };

  return (
    <Modal
      open={Boolean(entry)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={session.displayTitle}
    >
      <Modal.Content>
        <View style={styles.container}>
          {session.workspaceId ? (
            <View style={styles.section}>
              <Text style={[styles.label, { color: palette.textMuted }]}>重命名所属工作区</Text>
              <View style={styles.inputRow}>
                <SheetTextInput
                  value={workspaceTitle}
                  onChangeText={setWorkspaceTitle}
                  onSubmitEditing={() => void handleRename()}
                  placeholder="工作区名称"
                  placeholderTextColor={palette.textFaint}
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      backgroundColor: palette.subtleFill,
                      borderColor: palette.hairline,
                    },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={isRenaming || workspaceTitle.trim() === session.workspaceName}
                  onPress={() => void handleRename()}
                  style={[
                    styles.actionBtn,
                    {
                      borderWidth: 1,
                      borderColor: palette.hairline,
                      opacity: workspaceTitle.trim() === session.workspaceName || isRenaming ? 0.45 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.actionBtnText, { color: palette.text }]}>保存</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {!/[\u4e00-\u9fff]/.test(session.projectName) ? (
            <View style={styles.section}>
              <Text style={[styles.label, { color: palette.textMuted }]}>
                项目中文名（{session.projectName}）
              </Text>
              <View style={styles.inputRow}>
                <SheetTextInput
                  value={projectAlias}
                  onChangeText={setProjectAlias}
                  onSubmitEditing={handleSaveAlias}
                  placeholder="留空则使用自动提取"
                  placeholderTextColor={palette.textFaint}
                  style={[
                    styles.input,
                    {
                      color: palette.text,
                      backgroundColor: palette.subtleFill,
                      borderColor: palette.hairline,
                    },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={projectAlias.trim() === currentProjectAlias}
                  onPress={handleSaveAlias}
                  style={[
                    styles.actionBtn,
                    {
                      borderWidth: 1,
                      borderColor: palette.hairline,
                      opacity: projectAlias.trim() === currentProjectAlias ? 0.45 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.actionBtnText, { color: palette.text }]}>保存</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          <View style={[styles.bottomActions, { borderTopColor: palette.hairline }]}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onOpenSession(session.id, session.serverId);
              }}
              style={[styles.bottomBtn, { borderWidth: 1, borderColor: palette.hairline }]}
            >
              <Icon name="ArrowUpRight" size={13} color={palette.text} />
              <Text style={[styles.bottomBtnText, { color: palette.text }]}>完整页打开</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onToggleProjectPin();
                onClose();
              }}
              style={[
                styles.bottomBtn,
                {
                  backgroundColor: isProjectPinned ? palette.ink : "transparent",
                  borderWidth: 1,
                  borderColor: isProjectPinned ? palette.ink : palette.hairline,
                },
              ]}
            >
              <Icon
                name="Pin"
                size={13}
                color={isProjectPinned ? palette.onInk : palette.text}
              />
              <Text
                style={[
                  styles.bottomBtnText,
                  { color: isProjectPinned ? palette.onInk : palette.text },
                ]}
              >
                {isProjectPinned ? "取消置顶" : "置顶项目"}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={isArchiving}
              onPress={() => void handleArchive()}
              style={[
                styles.bottomBtn,
                {
                  backgroundColor: confirmArchiveMain ? palette.danger : palette.dangerTint,
                },
              ]}
            >
              <Icon
                name="Archive"
                size={13}
                color={confirmArchiveMain ? palette.onInk : palette.danger}
              />
              <Text
                style={[
                  styles.bottomBtnText,
                  { color: confirmArchiveMain ? palette.onInk : palette.danger },
                ]}
              >
                {isArchiving
                  ? "归档中..."
                  : confirmArchiveMain
                    ? "确认归档"
                    : "归档"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal.Content>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  section: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  input: {
    flex: 1,
    height: 34,
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
    lineHeight: 18,
  },
  actionBtn: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  actionBtnText: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "500",
  },
  bottomActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  bottomBtn: {
    flex: 1,
    height: 34,
    borderRadius: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  bottomBtnText: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: "500",
  },
});
