import type { PaseoApi } from "@getpaseo/client";
import { usePaseo } from "@getpaseo/plugin/client";
import type { AgentTimelineItem } from "@getpaseo/protocol/agent-types";
import { useQuery } from "@tanstack/react-query";
import type { UnifiedSession } from "../shared/types";
import { resolveHostApi } from "./hosts";

const MAX_PREVIEW_CHARS = 120;
const MAX_TOOLTIP_CHARS = 1000;
const MAX_CONCURRENT_FETCHES = 4;
const PREVIEW_LIMIT = 20;
const PREVIEW_TIMEOUT_MS = 4_500;

export interface SessionPreview {
  readonly role: "user" | "ai";
  readonly text: string;
  readonly fullText: string;
}

export function stripMarkdownForTooltip(raw: string): string {
  const cleaned = raw
    .replace(/```[\w.+-]*\n?/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]\n]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(\*\*|__|\*|~~)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (cleaned.length <= MAX_TOOLTIP_CHARS) return cleaned;
  return `${cleaned.slice(0, MAX_TOOLTIP_CHARS - 1).trimEnd()}…`;
}

export function stripMarkdownForPreview(raw: string): string {
  const cleaned = raw
    .replace(/```[\w.+-]*\n?/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]\n]+)\]\([^)]+\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/(\*\*|__|\*|~~)/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= MAX_PREVIEW_CHARS) return cleaned;
  return `${cleaned.slice(0, MAX_PREVIEW_CHARS - 1).trimEnd()}…`;
}

export function extractLatestPreview(
  entries: readonly { readonly item: AgentTimelineItem }[],
): SessionPreview | null {
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const item = entries[i]?.item;
    if (!item) continue;

    if (item.type === "assistant_message") {
      const text = stripMarkdownForPreview(item.text);
      if (text.length > 0) {
        return { role: "ai", text, fullText: stripMarkdownForTooltip(item.text) };
      }
    } else if (item.type === "user_message") {
      const text = stripMarkdownForPreview(item.text);
      if (text.length > 0) {
        return { role: "user", text, fullText: stripMarkdownForTooltip(item.text) };
      }
    }
  }
  return null;
}

// Bounded FIFO concurrency pool so mounting a grid never floods daemon sockets
let activeCount = 0;
const waitQueue: Array<() => void> = [];

async function withPreviewPool<T>(task: () => Promise<T>): Promise<T> {
  if (activeCount >= MAX_CONCURRENT_FETCHES) {
    await new Promise<void>((resolve) => {
      waitQueue.push(resolve);
    });
  }
  activeCount += 1;
  try {
    return await task();
  } finally {
    activeCount -= 1;
    const next = waitQueue.shift();
    if (next) next();
  }
}

export function useSessionPreview(
  session: UnifiedSession,
  ownHost: { readonly id: string; readonly label: string },
): SessionPreview | null {
  const ownApi = usePaseo() as unknown as PaseoApi;

  const { data } = useQuery<SessionPreview | null>({
    queryKey: [
      "session-hub",
      "preview",
      ownHost.id,
      session.serverId,
      session.id,
      session.updatedAt,
    ],
    queryFn: () =>
      withPreviewPool(async () => {
        const api = resolveHostApi(session.serverId, {
          id: ownHost.id,
          api: ownApi,
        });
        if (!api) return null;

        try {
          const handle = api.agents.ref(session.id);
          const res = await handle.timeline.refetch({
            direction: "tail",
            limit: PREVIEW_LIMIT,
            projection: "projected",
            timeout: PREVIEW_TIMEOUT_MS,
          } as Parameters<typeof handle.timeline.refetch>[0]);
          const preview = extractLatestPreview(res.entries);
          if (!preview) return null;

          // Avoid echoing identical single-prompt text when title already equals the first message
          if (preview.role === "user") {
            const normTitle = session.displayTitle.replace(/\s+/g, " ").trim();
            const probe = preview.text.slice(0, 18);
            if (probe.length >= 6 && normTitle.startsWith(probe)) {
              return null;
            }
          }
          return preview;
        } catch {
          return null;
        }
      }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 30 * 60_000,
    retry: 0,
  });

  return data ?? null;
}
