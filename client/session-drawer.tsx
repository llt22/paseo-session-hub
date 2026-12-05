import type { PaseoApi } from "@getpaseo/client";
import { usePaseo } from "@getpaseo/plugin/client";
import * as pluginRN from "@getpaseo/plugin/client/react-native";
import { Icon, useToast } from "@getpaseo/plugin/client/react-native";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentTimelineItem,
  ToolCallTimelineItem,
} from "@getpaseo/protocol/agent-types";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeSyntheticEvent,
  type ScrollViewProps,
  type TextInputKeyPressEventData,
  type TextInputProps,
} from "react-native";
import type { MainlineEntry, SessionStatus } from "../shared/types";
import { resolveHostApi } from "./hosts";
import { LiteMarkdown } from "./lite-markdown";
import { formatModelName } from "./model-formatter";
import type { PaseoApiLike } from "./observation";
import { isStateHovered, useHubPalette } from "./theme";
import { pickWebImages, subscribePasteImages, type PastedImageItem } from "./web";

const DEFAULT_RECENT_TURNS = 2;
const FETCH_LIMIT = 120;

const SheetScrollView: ComponentType<ScrollViewProps & { ref?: unknown }> =
  (pluginRN.ScrollView as ComponentType<ScrollViewProps & { ref?: unknown }> | undefined) ??
  (ScrollView as unknown as ComponentType<ScrollViewProps & { ref?: unknown }>);
const SheetTextInput: ComponentType<TextInputProps> =
  pluginRN.TextInput ?? (TextInput as ComponentType<TextInputProps>);

interface SessionDrawerProps {
  readonly entry: MainlineEntry;
  readonly ownHostId: string;
  readonly projectLabel: string;
  readonly isModal?: boolean;
  readonly onClose: () => void;
  readonly onOpenFullSession: (agentId: string, serverId: string) => void;
  readonly onSendMessage: (
    agentId: string,
    text: string,
    serverId: string,
    options?: {
      messageId?: string;
      images?: readonly { readonly data: string; readonly mimeType: string }[];
    },
  ) => Promise<void>;
}

function mergeStreamTimelineItem(
  prev: readonly AgentTimelineItem[],
  incoming: AgentTimelineItem,
): AgentTimelineItem[] {
  if (incoming.type === "user_message") {
    const incomingId = incoming.clientMessageId ?? incoming.messageId;
    const incomingTrim = incoming.text.trim();
    for (let idx = prev.length - 1; idx >= Math.max(0, prev.length - 6); idx -= 1) {
      const existing = prev[idx];
      if (!existing || existing.type !== "user_message") continue;
      const existingId = existing.clientMessageId ?? existing.messageId;
      const idMatched = Boolean(incomingId && existingId && incomingId === existingId);
      const isOptimisticTail = Boolean(existing.clientMessageId?.startsWith("hub-"));
      const textMatched =
        isOptimisticTail &&
        (existing.text.trim() === incomingTrim ||
          (incomingTrim.length > 0 && existing.text.trim().startsWith(incomingTrim)));
      if (idMatched || textMatched) {
        const next = prev.slice();
        next[idx] = {
          ...incoming,
          text:
            existing.text.includes("[附带 ") || existing.text.includes("[发送了 ")
              ? existing.text
              : incoming.text,
        };
        return next;
      }
    }
    return [...prev, incoming];
  }

  if (incoming.type === "tool_call") {
    const idx = prev.findIndex(
      (item) => item.type === "tool_call" && item.callId === incoming.callId,
    );
    if (idx >= 0) {
      const next = prev.slice();
      next[idx] = incoming;
      return next;
    }
    return [...prev, incoming];
  }

  if (incoming.type === "assistant_message" || incoming.type === "reasoning") {
    const last = prev[prev.length - 1];
    if (last && last.type === incoming.type) {
      const sameMessageId =
        incoming.type === "assistant_message" && last.type === "assistant_message"
          ? !incoming.messageId || !last.messageId || incoming.messageId === last.messageId
          : true;

      if (sameMessageId) {
        const mergedText =
          incoming.text.startsWith(last.text)
            ? incoming.text
            : last.text.endsWith(incoming.text)
              ? last.text
              : `${last.text}${incoming.text}`;
        const next = prev.slice();
        next[next.length - 1] = { ...incoming, text: mergedText };
        return next;
      }
    }
  }

  return [...prev, incoming];
}

function formatToolSummary(item: ToolCallTimelineItem): { title: string; output: string } {
  const d = item.detail;
  switch (d.type) {
    case "shell":
      return {
        title: `$ ${d.command}`,
        output: d.output?.trim() ?? "",
      };
    case "read":
      return {
        title: `读取 ${d.filePath}`,
        output: d.content?.slice(0, 800) ?? "",
      };
    case "edit":
      return {
        title: `编辑 ${d.filePath}`,
        output: d.unifiedDiff?.slice(0, 800) ?? "",
      };
    case "write":
      return {
        title: `写入 ${d.filePath}`,
        output: d.content?.slice(0, 500) ?? "",
      };
    case "search":
      return {
        title: `搜索 ${d.query}`,
        output: d.content?.slice(0, 600) ?? (d.filePaths?.slice(0, 10).join("\n") ?? ""),
      };
    case "fetch":
      return {
        title: `请求 ${d.url}`,
        output: d.result?.slice(0, 600) ?? "",
      };
    case "sub_agent":
      return {
        title: `子代理: ${d.description || d.subAgentType || item.name}`,
        output: d.log?.slice(0, 600) ?? "",
      };
    case "plain_text":
      return {
        title: d.label || item.name,
        output: d.text?.slice(0, 600) ?? "",
      };
    case "plan":
      return {
        title: `计划 (${item.name})`,
        output: d.text?.slice(0, 600) ?? "",
      };
    default:
      return {
        title: item.name,
        output: "",
      };
  }
}

const ToolCallRow = memo(function ToolCallRow({ item }: { readonly item: ToolCallTimelineItem }) {
  const palette = useHubPalette();
  const [expanded, setExpanded] = useState(false);
  const { title, output } = useMemo(() => formatToolSummary(item), [item]);

  const dotColor =
    item.status === "failed"
      ? palette.danger
      : item.status === "running"
        ? palette.success
        : palette.textFaint;

  const hasDetail = output.length > 0 || item.status === "failed";

  return (
    <View
      style={[
        styles.toolBox,
        {
          backgroundColor: palette.subtleFill,
          borderColor: palette.hairline,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        disabled={!hasDetail}
        onPress={() => {
          if (hasDetail) setExpanded((v) => !v);
        }}
        style={styles.toolHeader}
      >
        <View style={[styles.toolDot, { backgroundColor: dotColor }]} />
        <Text numberOfLines={1} style={[styles.toolTitle, { color: palette.textMuted }]}>
          {title}
        </Text>
        {hasDetail ? (
          <Icon
            name={expanded ? "ChevronDown" : "ChevronRight"}
            size={12}
            color={palette.textFaint}
          />
        ) : null}
      </Pressable>
      {expanded && hasDetail ? (
        <Text selectable style={[styles.toolOutput, { color: palette.textMuted }]}>
          {output || (item.error ? String(item.error) : "无输出")}
        </Text>
      ) : null}
    </View>
  );
});

const ReasoningRow = memo(function ReasoningRow({ text }: { readonly text: string }) {
  const palette = useHubPalette();
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={[styles.reasoningBox, { borderLeftColor: palette.hairline }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setExpanded((v) => !v)}
        style={styles.reasoningToggle}
      >
        <Icon
          name={expanded ? "ChevronDown" : "ChevronRight"}
          size={12}
          color={palette.textFaint}
        />
        <Text style={[styles.reasoningLabel, { color: palette.textFaint }]}>
          思考过程{expanded ? "" : ` (${text.length} 字)`}
        </Text>
      </Pressable>
      {expanded ? (
        <Text selectable style={[styles.reasoningText, { color: palette.textMuted }]}>
          {text}
        </Text>
      ) : null}
    </View>
  );
});

type DisplayBlock =
  | { readonly kind: "item"; readonly item: AgentTimelineItem; readonly key: string }
  | {
      readonly kind: "process_group";
      readonly key: string;
      readonly items: readonly AgentTimelineItem[];
    };

function buildDisplayBlocks(items: readonly AgentTimelineItem[]): DisplayBlock[] {
  const blocks: DisplayBlock[] = [];
  let buffer: AgentTimelineItem[] = [];

  const flushBuffer = () => {
    if (buffer.length === 0) return;
    blocks.push({
      kind: "process_group",
      key: `pg-${blocks.length}`,
      items: buffer,
    });
    buffer = [];
  };

  items.forEach((item, idx) => {
    const isFoldableProcess =
      item.type === "reasoning" ||
      (item.type === "tool_call" && item.status !== "running" && item.status !== "failed");

    if (isFoldableProcess) {
      buffer.push(item);
      return;
    }

    flushBuffer();
    blocks.push({
      kind: "item",
      item,
      key: item.type === "tool_call" ? `t-${item.callId || idx}` : `it-${item.type}-${idx}`,
    });
  });

  flushBuffer();
  return blocks;
}

const ProcessGroupRow = memo(function ProcessGroupRow({
  items,
}: {
  readonly items: readonly AgentTimelineItem[];
}) {
  const palette = useHubPalette();
  const [expanded, setExpanded] = useState(false);

  const toolCount = items.filter((i) => i.type === "tool_call").length;
  const thoughtCount = items.length - toolCount;

  const summaryParts: string[] = [];
  if (toolCount > 0) summaryParts.push(`${toolCount} 次工具`);
  if (thoughtCount > 0) summaryParts.push(`${thoughtCount} 次思考`);
  const summaryLabel =
    summaryParts.length > 0 ? `执行过程 · ${summaryParts.join(" · ")}` : `执行过程 · ${items.length} 步`;

  return (
    <View style={styles.processGroup}>
      <Pressable
        accessibilityRole="button"
        onPress={() => setExpanded((v) => !v)}
        style={styles.processToggle}
      >
        <Icon
          name={expanded ? "ChevronDown" : "ChevronRight"}
          size={12}
          color={palette.textFaint}
        />
        <Text style={[styles.processLabel, { color: palette.textFaint }]}>{summaryLabel}</Text>
      </Pressable>

      {expanded ? (
        <View style={styles.processChildren}>
          {items.map((item, idx) =>
            item.type === "reasoning" ? (
              <ReasoningRow key={`r-${idx}`} text={item.text} />
            ) : item.type === "tool_call" ? (
              <ToolCallRow key={`t-${item.callId || idx}`} item={item} />
            ) : null,
          )}
        </View>
      ) : null}
    </View>
  );
});

export function SessionDrawer({
  entry,
  ownHostId,
  projectLabel,
  isModal = false,
  onClose,
  onOpenFullSession,
  onSendMessage,
}: SessionDrawerProps) {
  const palette = useHubPalette();
  const toast = useToast();
  const ownApi = usePaseo() as unknown as PaseoApi;

  const { session } = entry;
  const targetKey = `${session.serverId}:${session.id}`;

  const [items, setItems] = useState<readonly AgentTimelineItem[]>([]);
  const [liveStatus, setLiveStatus] = useState<SessionStatus>(session.status);
  const [pendingPermissions, setPendingPermissions] = useState<readonly AgentPermissionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [turnLimit, setTurnLimit] = useState(DEFAULT_RECENT_TURNS);
  const [draft, setDraft] = useState("");
  const [pastedImages, setPastedImages] = useState<readonly PastedImageItem[]>([]);
  const [sending, setSending] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  const rootRef = useRef<View>(null);
  const scrollRef = useRef<{ scrollToEnd?: (opts?: { animated?: boolean }) => void } | null>(null);
  const refetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const targetApi = useMemo(
    () =>
      resolveHostApi(session.serverId, {
        id: ownHostId,
        api: ownApi,
      }),
    [ownApi, ownHostId, session.serverId],
  );

  const fetchLatestTimeline = useCallback(
    async (silent = false) => {
      if (!targetApi) {
        setLoadError("当前主机离线或未连接");
        setLoading(false);
        return;
      }
      if (!silent) {
        setLoading(true);
        setLoadError(null);
      }
      try {
        const handle = targetApi.agents.ref(session.id);
        const [timelineRes, agentRes] = await Promise.all([
          handle.timeline.refetch({
            direction: "tail",
            limit: FETCH_LIMIT,
            projection: "projected",
          }),
          handle.refresh().catch(() => null),
        ]);
        setItems(timelineRes.entries.map((e) => e.item));
        const latestAgent = agentRes?.agent ?? timelineRes.agent;
        if (latestAgent) {
          const perms = "pendingPermissions" in latestAgent ? (latestAgent.pendingPermissions ?? []) : [];
          setPendingPermissions(perms);
          const agentStatus = "status" in latestAgent ? latestAgent.status : null;
          setLiveStatus(
            perms.length > 0 || agentStatus === "error"
              ? "attention"
              : agentStatus === "running"
                ? "running"
                : "closed",
          );
        }
        setLoadError(null);
      } catch (err) {
        if (!silent) {
          setLoadError(err instanceof Error ? err.message : "加载对话失败");
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [session.id, targetApi],
  );

  useEffect(() => {
    setItems([]);
    setLiveStatus(session.status);
    setPendingPermissions([]);
    setTurnLimit(DEFAULT_RECENT_TURNS);
    setDraft("");
    setPastedImages([]);
    void fetchLatestTimeline(false);

    if (!targetApi) return;
    const handle = targetApi.agents.ref(session.id);

    const scheduleCanonicalSync = (delayMs: number) => {
      if (refetchTimerRef.current) clearTimeout(refetchTimerRef.current);
      refetchTimerRef.current = setTimeout(() => {
        void fetchLatestTimeline(true);
      }, delayMs);
    };

    const unsubTimeline = handle.timeline.subscribe((ev) => {
      if ("event" in ev && ev.event) {
        const eventType = ev.event.type;
        if (eventType === "timeline" && "item" in ev.event) {
          const item = ev.event.item;
          setItems((prev) => mergeStreamTimelineItem(prev, item));
          if (item.type === "assistant_message" || item.type === "reasoning") {
            scheduleCanonicalSync(700);
          }
        } else if (eventType === "permission_requested" && "request" in ev.event) {
          const req = ev.event.request;
          setPendingPermissions((prev) =>
            prev.some((p) => p.id === req.id) ? prev : [...prev, req],
          );
        } else if (eventType === "permission_resolved" && "requestId" in ev.event) {
          const reqId = ev.event.requestId;
          setPendingPermissions((prev) => prev.filter((p) => p.id !== reqId));
        } else if (
          eventType === "turn_started"
        ) {
          setLiveStatus("running");
        } else if (
          eventType === "turn_completed" ||
          eventType === "turn_failed" ||
          eventType === "turn_canceled" ||
          eventType === "subscription_restored" ||
          eventType === "replacement"
        ) {
          scheduleCanonicalSync(120);
        }
      }
    });

    const unsubAgent = handle.subscribe((update) => {
      if (update.kind === "upsert" && update.agent) {
        const perms = update.agent.pendingPermissions ?? [];
        setPendingPermissions(perms);
        setLiveStatus(
          perms.length > 0 || update.agent.status === "error"
            ? "attention"
            : update.agent.status === "running"
              ? "running"
              : "closed",
        );
      }
    });

    return () => {
      if (refetchTimerRef.current) {
        clearTimeout(refetchTimerRef.current);
        refetchTimerRef.current = null;
      }
      if (typeof unsubTimeline === "function") unsubTimeline();
      if (typeof unsubAgent === "function") unsubAgent();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetKey, targetApi]);

  const { visibleItems, totalTurns, omittedTurns } = useMemo(() => {
    const userIndices: number[] = [];
    items.forEach((it, idx) => {
      if (it.type === "user_message") userIndices.push(idx);
    });

    if (userIndices.length <= turnLimit) {
      return {
        visibleItems: items,
        totalTurns: userIndices.length,
        omittedTurns: 0,
      };
    }

    const startIdx = userIndices[userIndices.length - turnLimit] ?? 0;
    return {
      visibleItems: items.slice(startIdx),
      totalTurns: userIndices.length,
      omittedTurns: userIndices.length - turnLimit,
    };
  }, [items, turnLimit]);

  const displayBlocks = useMemo(() => buildDisplayBlocks(visibleItems), [visibleItems]);

  useEffect(() => {
    return subscribePasteImages(
      () => rootRef.current,
      (imgs) => {
        setPastedImages((prev) => [...prev, ...imgs]);
      },
    );
  }, []);

  useEffect(() => {
    if (!loading && visibleItems.length > 0) {
      const t = setTimeout(() => {
        scrollRef.current?.scrollToEnd?.({ animated: false });
      }, 60);
      return () => clearTimeout(t);
    }
  }, [loading, visibleItems.length, targetKey]);

  const handleSend = async () => {
    const text = draft.trim();
    if ((!text && pastedImages.length === 0) || sending) return;
    const imagesToSend = pastedImages;
    const clientMsgId = `hub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setSending(true);
    try {
      const displayMsg =
        imagesToSend.length > 0
          ? text
            ? `${text}\n\n[附带 ${imagesToSend.length} 张图片]`
            : `[发送了 ${imagesToSend.length} 张图片]`
          : text;
      setItems((prev) => [
        ...prev,
        { type: "user_message", text: displayMsg, clientMessageId: clientMsgId },
      ]);
      setDraft("");
      setPastedImages([]);
      await onSendMessage(session.id, text, session.serverId, {
        messageId: clientMsgId,
        ...(imagesToSend.length > 0
          ? { images: imagesToSend.map((img) => ({ data: img.base64, mimeType: img.mimeType })) }
          : {}),
      });
      setLiveStatus("running");
      setTimeout(() => scrollRef.current?.scrollToEnd?.({ animated: true }), 80);
    } catch (err) {
      setItems((prev) =>
        prev.filter((it) => !(it.type === "user_message" && it.clientMessageId === clientMsgId)),
      );
      setDraft(text);
      setPastedImages(imagesToSend);
      toast.error(err instanceof Error ? err.message : "发送失败");
    } finally {
      setSending(false);
    }
  };

  const handlePermission = async (req: AgentPermissionRequest, response: AgentPermissionResponse) => {
    if (!targetApi || respondingId) return;
    setRespondingId(req.id);
    try {
      await targetApi.agents.ref(session.id).respondToPermission({
        requestId: req.id,
        response,
      });
      setPendingPermissions((prev) => prev.filter((p) => p.id !== req.id));
      toast.show("已提交审批结果", { variant: "success" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "审批提交失败");
    } finally {
      setRespondingId(null);
    }
  };

  const handleKeyPress = (e: NativeSyntheticEvent<TextInputKeyPressEventData>) => {
    if (Platform.OS !== "web") return;
    const ne = e.nativeEvent as { key?: string; shiftKey?: boolean; isComposing?: boolean };
    if (ne.isComposing) return;
    if (ne.key === "Enter" && !ne.shiftKey) {
      (e as unknown as { preventDefault?: () => void }).preventDefault?.();
      void handleSend();
    }
  };

  const modelLabel = formatModelName(session.model, session.provider);
  const isRunning = liveStatus === "running";
  const hasPermission = pendingPermissions.length > 0;
  const statusDotColor = hasPermission
    ? palette.warning
    : liveStatus === "attention"
      ? palette.danger
      : isRunning
        ? palette.success
        : palette.textFaint;

  const statusText = hasPermission
    ? "待审批"
    : liveStatus === "attention"
      ? "需处理"
      : isRunning
        ? "运行中"
        : "已结束";

  return (
    <View
      ref={rootRef}
      style={[
        styles.root,
        {
          backgroundColor: palette.canvas,
          borderLeftColor: palette.hairline,
          borderLeftWidth: isModal ? 0 : 1,
        },
      ]}
    >
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: palette.hairline }]}>
        <View style={styles.headerMeta}>
          <View style={styles.eyebrowRow}>
            <View style={[styles.statusDot, { backgroundColor: statusDotColor }]} />
            <Text style={[styles.statusMeta, { color: palette.textMuted }]}>{statusText}</Text>
            <Text numberOfLines={1} style={[styles.metaSep, { color: palette.textFaint }]}>
              · {projectLabel}
              {modelLabel ? ` · ${modelLabel}` : ""}
            </Text>
          </View>
          {!isModal ? (
            <Text numberOfLines={2} style={[styles.title, { color: palette.text }]}>
              {session.displayTitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.headerActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="在完整会话页面打开"
            onPress={() => onOpenFullSession(session.id, session.serverId)}
            style={(state) => [
              styles.openFullBtn,
              {
                borderColor: palette.hairline,
                backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent",
              },
            ]}
          >
            <Text style={[styles.openFullText, { color: palette.text }]}>完整页</Text>
            <Icon name="ArrowUpRight" size={12} color={palette.textMuted} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="刷新对话"
            onPress={() => void fetchLatestTimeline(false)}
            style={(state) => [
              styles.iconBtn,
              { backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent" },
            ]}
          >
            <Icon name="RefreshCw" size={13} color={palette.textMuted} />
          </Pressable>

          {!isModal ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="关闭对话抽屉"
              onPress={onClose}
              style={(state) => [
                styles.iconBtn,
                { backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent" },
              ]}
            >
              <Icon name="X" size={14} color={palette.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Timeline Body */}
      <SheetScrollView
        ref={scrollRef as never}
        style={styles.timeline}
        contentContainerStyle={styles.timelineContent}
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="small" color={palette.textMuted} />
            <Text style={[styles.centerText, { color: palette.textMuted }]}>正在加载最近对话...</Text>
          </View>
        ) : loadError ? (
          <View style={styles.centerState}>
            <Text style={[styles.centerText, { color: palette.danger }]}>{loadError}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => void fetchLatestTimeline(false)}
              style={[styles.retryBtn, { borderColor: palette.hairline }]}
            >
              <Text style={[styles.retryText, { color: palette.text }]}>重试</Text>
            </Pressable>
          </View>
        ) : visibleItems.length === 0 ? (
          <View style={styles.centerState}>
            <Text style={[styles.centerText, { color: palette.textFaint }]}>
              暂无消息记录，可在下方直接发送指令
            </Text>
          </View>
        ) : (
          <>
            {omittedTurns > 0 ? (
              <View style={styles.omittedBar}>
                <Text style={[styles.omittedText, { color: palette.textFaint }]}>
                  当前仅展示最近 {totalTurns - omittedTurns} 轮（前有 {omittedTurns} 轮）
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setTurnLimit((n) => n + 3)}
                >
                  <Text style={[styles.omittedLink, { color: palette.textMuted }]}>多看 3 轮</Text>
                </Pressable>
              </View>
            ) : null}

            {displayBlocks.map((block) => {
              if (block.kind === "process_group") {
                return <ProcessGroupRow key={block.key} items={block.items} />;
              }

              const item = block.item;
              if (item.type === "user_message") {
                return (
                  <View key={block.key} style={styles.userRow}>
                    <View
                      style={[
                        styles.userBubble,
                        {
                          backgroundColor: palette.subtleFill,
                          borderColor: palette.hairline,
                        },
                      ]}
                    >
                      <Text selectable style={[styles.userText, { color: palette.text }]}>
                        {item.text}
                      </Text>
                    </View>
                  </View>
                );
              }

              if (item.type === "assistant_message") {
                return (
                  <View key={block.key} style={styles.assistantBlock}>
                    <LiteMarkdown text={item.text} />
                  </View>
                );
              }

              if (item.type === "tool_call") {
                return <ToolCallRow key={block.key} item={item} />;
              }

              if (item.type === "error") {
                return (
                  <View
                    key={block.key}
                    style={[
                      styles.noticeBox,
                      { backgroundColor: palette.dangerTint, borderColor: palette.dangerBorder },
                    ]}
                  >
                    <Text selectable style={[styles.noticeText, { color: palette.danger }]}>
                      {item.message}
                    </Text>
                  </View>
                );
              }

              if (item.type === "notification") {
                return (
                  <View
                    key={block.key}
                    style={[
                      styles.noticeBox,
                      { backgroundColor: palette.subtleFill, borderColor: palette.hairline },
                    ]}
                  >
                    <Text selectable style={[styles.noticeText, { color: palette.textMuted }]}>
                      {item.message}
                    </Text>
                  </View>
                );
              }

              if (item.type === "compaction") {
                return (
                  <Text key={block.key} style={[styles.compactionText, { color: palette.textFaint }]}>
                    {item.status === "loading" ? "正在压缩上下文..." : "上下文已压缩"}
                  </Text>
                );
              }

              return null;
            })}

            {isRunning ? (
              <View style={styles.runningHint}>
                <ActivityIndicator size="small" color={palette.success} />
                <Text style={[styles.runningHintText, { color: palette.success }]}>
                  正在生成回复...
                </Text>
              </View>
            ) : null}
          </>
        )}
      </SheetScrollView>

      {/* Pending Permissions */}
      {pendingPermissions.length > 0 ? (
        <View
          style={[
            styles.permissionBar,
            {
              backgroundColor: palette.warningTint,
              borderTopColor: palette.attentionBorder,
            },
          ]}
        >
          {pendingPermissions.map((req) => (
            <View key={req.id} style={styles.permCard}>
              <Text style={[styles.permTitle, { color: palette.text }]}>
                权限请求：{req.title || req.name}
              </Text>
              {req.description ? (
                <Text numberOfLines={3} style={[styles.permDesc, { color: palette.textMuted }]}>
                  {req.description}
                </Text>
              ) : null}
              <View style={styles.permActions}>
                {req.actions && req.actions.length > 0 ? (
                  req.actions.map((act) => {
                    const isPrimary = act.behavior === "allow";
                    return (
                      <Pressable
                        key={act.id}
                        accessibilityRole="button"
                        disabled={respondingId === req.id}
                        onPress={() =>
                          void handlePermission(
                            req,
                            act.behavior === "allow"
                              ? { behavior: "allow", selectedActionId: act.id }
                              : { behavior: "deny", selectedActionId: act.id },
                          )
                        }
                        style={[
                          styles.permBtn,
                          {
                            backgroundColor: isPrimary ? palette.ink : palette.card,
                            borderColor: isPrimary ? palette.ink : palette.hairline,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.permBtnText,
                            { color: isPrimary ? palette.onInk : palette.text },
                          ]}
                        >
                          {act.label}
                        </Text>
                      </Pressable>
                    );
                  })
                ) : (
                  <>
                    <Pressable
                      accessibilityRole="button"
                      disabled={respondingId === req.id}
                      onPress={() => void handlePermission(req, { behavior: "allow" })}
                      style={[styles.permBtn, { backgroundColor: palette.ink, borderColor: palette.ink }]}
                    >
                      <Text style={[styles.permBtnText, { color: palette.onInk }]}>允许</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={respondingId === req.id}
                      onPress={() =>
                        void handlePermission(req, { behavior: "deny", message: "用户在会话中心拒绝" })
                      }
                      style={[styles.permBtn, { backgroundColor: palette.card, borderColor: palette.hairline }]}
                    >
                      <Text style={[styles.permBtnText, { color: palette.text }]}>拒绝</Text>
                    </Pressable>
                  </>
                )}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {/* Composer */}
      <View style={[styles.composerWrap, { borderTopColor: palette.hairline }]}>
        {pastedImages.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.previewStrip}
            contentContainerStyle={styles.previewContent}
          >
            {pastedImages.map((img) => (
              <View
                key={img.id}
                style={[styles.previewItem, { borderColor: palette.hairline }]}
              >
                <Image source={{ uri: img.previewUri }} style={styles.previewImg} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`移除图片 ${img.name}`}
                  onPress={() =>
                    setPastedImages((prev) => prev.filter((item) => item.id !== img.id))
                  }
                  style={[styles.removeImgBtn, { backgroundColor: palette.ink }]}
                >
                  <Icon name="X" size={10} color={palette.onInk} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}

        <View style={styles.composer}>
          {Platform.OS === "web" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="选择图片附件"
              onPress={() =>
                pickWebImages((imgs) => setPastedImages((prev) => [...prev, ...imgs]))
              }
              style={(state) => [
                styles.attachBtn,
                {
                  borderColor: palette.hairline,
                  backgroundColor: isStateHovered(state) ? palette.subtleFill : "transparent",
                },
              ]}
            >
              <Icon name="ImagePlus" size={15} color={palette.textMuted} />
            </Pressable>
          ) : null}

          <SheetTextInput
            value={draft}
            onChangeText={setDraft}
            onKeyPress={handleKeyPress}
            multiline
            placeholder={
              Platform.OS === "web"
                ? "继续指令，可直接 Cmd+V 粘贴图片...（Enter 发送）"
                : "看完上方回复后继续指令..."
            }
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
            accessibilityLabel="发送消息"
            disabled={sending || (draft.trim().length === 0 && pastedImages.length === 0)}
            onPress={() => void handleSend()}
            style={[
              styles.sendBtn,
              {
                backgroundColor: palette.ink,
                opacity:
                  sending || (draft.trim().length === 0 && pastedImages.length === 0) ? 0.35 : 1,
              },
            ]}
          >
            <Icon name="Send" size={13} color={palette.onInk} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerMeta: {
    flex: 1,
    gap: 3,
  },
  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusMeta: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "600",
  },
  metaSep: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },
  title: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    flexShrink: 0,
  },
  openFullBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
  },
  openFullText: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: "500",
  },
  iconBtn: {
    width: 26,
    height: 26,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  timeline: {
    flex: 1,
  },
  timelineContent: {
    padding: 16,
    gap: 12,
  },
  centerState: {
    paddingVertical: 40,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  centerText: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: "center",
  },
  retryBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 5,
    borderWidth: 1,
  },
  retryText: {
    fontSize: 12,
    fontWeight: "500",
  },
  omittedBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 4,
  },
  omittedText: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  omittedLink: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: "500",
    textDecorationLine: "underline",
  },
  userRow: {
    alignItems: "flex-end",
  },
  userBubble: {
    maxWidth: "88%",
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  userText: {
    fontSize: 13,
    lineHeight: 19,
  },
  assistantBlock: {
    paddingVertical: 2,
  },
  processGroup: {
    gap: 6,
  },
  processToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 2,
  },
  processLabel: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  processChildren: {
    gap: 6,
    paddingLeft: 4,
  },
  reasoningBox: {
    borderLeftWidth: 2,
    paddingLeft: 10,
    gap: 4,
  },
  reasoningToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  reasoningLabel: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  reasoningText: {
    fontSize: 12,
    lineHeight: 18,
  },
  toolBox: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
  },
  toolHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  toolDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    flexShrink: 0,
  },
  toolTitle: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
  },
  toolOutput: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  noticeBox: {
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  noticeText: {
    fontSize: 12,
    lineHeight: 17,
  },
  compactionText: {
    fontSize: 11,
    textAlign: "center",
    paddingVertical: 2,
  },
  runningHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 4,
  },
  runningHintText: {
    fontSize: 12,
    fontWeight: "500",
  },
  permissionBar: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  permCard: {
    gap: 6,
  },
  permTitle: {
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "600",
  },
  permDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  permActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 2,
  },
  permBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
  },
  permBtnText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "500",
  },
  composerWrap: {
    borderTopWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  previewStrip: {
    maxHeight: 62,
  },
  previewContent: {
    flexDirection: "row",
    gap: 8,
    paddingTop: 4,
  },
  previewItem: {
    position: "relative",
    width: 52,
    height: 52,
    borderRadius: 6,
    borderWidth: 1,
  },
  previewImg: {
    width: "100%",
    height: "100%",
    borderRadius: 5,
  },
  removeImgBtn: {
    position: "absolute",
    top: -5,
    right: -5,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  attachBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 110,
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 13,
    lineHeight: 18,
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
});
