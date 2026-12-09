import type { PaseoApi } from "@getpaseo/client";
import * as pluginClient from "@getpaseo/plugin/client";
import { usePaseo } from "@getpaseo/plugin/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ALL_HOSTS_ID } from "../shared/constants";
import { getProjectLabels } from "../shared/contracts";
import { hubPreferences, type HubPreferencesValues } from "../shared/settings";
import type {
  FilterTab,
  MainlineEntry,
  ProjectBucket,
  SortMode,
  UnifiedSession,
} from "../shared/types";
import {
  buildFlatEntries,
  buildMainlines,
  buildProjectBuckets,
  computeHubStats,
  fetchSingleHostSessions,
  filterEntries,
  getStaleSubSessions,
} from "./data-loader";
import { type HostInfo, resolveHostApi, useConnectedHosts } from "./hosts";
import {
  createDebouncedInvalidator,
  observeMultiHostInvalidation,
  type PaseoApiLike,
} from "./observation";

const REFETCH_INTERVAL_MS = 60_000;
const INVALIDATE_DEBOUNCE_MS = 600;
const REMOTE_REQUEST_TIMEOUT_MS = 10_000;
const STALE_TIME_MS = 15_000;
const GC_TIME_MS = 30 * 60_000;

interface HubPrefsState {
  readonly ready: boolean;
  readonly values: HubPreferencesValues;
  readonly savePatch: (patch: Partial<HubPreferencesValues>) => void;
}

const DEFAULT_PREF_VALUES: HubPreferencesValues = {
  selectedHostId: null,
  onlyMain: true,
  sortMode: "grouped",
  projectAliases: {},
  pinnedProjects: [],
  selectedProject: null,
  sidebarCollapsedHosts: [],
  sidebarCollapsedProjects: [],
  sidebarFocusCollapsed: false,
  sidebarSelectedHostId: null,
  sidebarSortMode: "grouped",
  sidebarOnlyMain: true,
};

const UNPERSISTED_PREFS: HubPrefsState = {
  ready: true,
  values: DEFAULT_PREF_VALUES,
  savePatch: () => {},
};

const useHubPrefs: () => HubPrefsState =
  typeof (pluginClient as { useSettings?: unknown }).useSettings === "function"
    ? () => {
        const prefs = (pluginClient as unknown as { useSettings: typeof pluginClient.useSettings })
          .useSettings(hubPreferences);
        const values = prefs.status === "ready" ? prefs.values : DEFAULT_PREF_VALUES;
        return {
          ready: prefs.status !== "loading",
          values,
          savePatch: (patch: Partial<HubPreferencesValues>) => {
            if (prefs.status !== "ready") return;
            void prefs.save({ ...prefs.values, ...patch }, prefs.revision).then((ok) => {
              if (!ok) console.warn("Session Hub: failed to save preferences", prefs.saveError);
            });
          },
        };
      }
    : () => UNPERSISTED_PREFS;

const EMPTY_SESSIONS: readonly UnifiedSession[] = [];

function hostQueryKey(ownHostId: string, selectedHostId: string) {
  return ["session-hub", "sessions", ownHostId, selectedHostId] as const;
}

interface AgentImagePayload {
  readonly data: string;
  readonly mimeType: string;
}

interface AgentApiLike {
  agents?: {
    ref?(id: string): {
      archive?(): Promise<unknown>;
      send?(
        text: string,
        options?: {
          messageId?: string;
          images?: Array<{ data: string; mimeType: string }>;
        },
      ): Promise<void>;
    };
    archive?(options: { ids: readonly string[] }): Promise<void>;
  };
  workspaces?: {
    ref?(id: string): {
      setTitle?(title: string | null): Promise<unknown>;
    };
  };
}

async function archiveSingleOrBatch(
  api: AgentApiLike,
  agentIds: readonly string[],
): Promise<void> {
  if (typeof api.agents?.ref === "function") {
    const results = await Promise.allSettled(
      agentIds.map(async (id) => {
        const handle = api.agents?.ref?.(id);
        if (typeof handle?.archive === "function") {
          await handle.archive();
        }
      }),
    );
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    if (rejected.length === agentIds.length && rejected.length > 0) {
      throw rejected[0]?.reason instanceof Error
        ? rejected[0].reason
        : new Error("归档请求失败");
    }
    return;
  }
  if (typeof api.agents?.archive === "function") {
    await api.agents.archive({ ids: agentIds });
  }
}

type UseRpcFn = typeof pluginClient.useRpc;
const callRpcHook: UseRpcFn | null =
  typeof (pluginClient as { useRpc?: unknown }).useRpc === "function"
    ? (pluginClient as unknown as { useRpc: UseRpcFn }).useRpc
    : null;

const HAS_CHINESE_RE = /[\u4e00-\u9fff]/;

export interface UseSessionsState {
  readonly sessions: readonly UnifiedSession[];
  readonly allEntries: readonly MainlineEntry[];
  readonly filteredEntries: readonly MainlineEntry[];
  readonly attentionEntries: readonly MainlineEntry[];
  readonly projectBuckets: readonly ProjectBucket[];
  readonly stats: ReturnType<typeof computeHubStats>;
  readonly hosts: readonly HostInfo[];
  readonly selectedHostId: string;
  readonly isAllHosts: boolean;
  readonly setSelectedHostId: (hostId: string) => void;
  readonly onlyMain: boolean;
  readonly setOnlyMain: (onlyMain: boolean) => void;
  readonly isLoading: boolean;
  readonly isFetching: boolean;
  readonly error: Error | null;
  readonly searchQuery: string;
  readonly setSearchQuery: (q: string) => void;
  readonly activeTab: FilterTab;
  readonly setActiveTab: (tab: FilterTab) => void;
  readonly sortMode: SortMode;
  readonly setSortMode: (mode: SortMode) => void;
  readonly refetch: () => void;
  readonly archiveSessions: (items: readonly { agentId: string; serverId: string }[]) => Promise<void>;
  readonly sweepStaleSubSessions: () => Promise<number>;
  readonly isArchiving: boolean;
  readonly renameWorkspace: (workspaceId: string, newTitle: string, serverId: string) => Promise<void>;
  readonly isRenaming: boolean;
  readonly sendMessageToSession: (
    agentId: string,
    text: string,
    serverId: string,
    options?: {
      messageId?: string;
      images?: readonly AgentImagePayload[];
    },
  ) => Promise<void>;
  readonly isSending: boolean;
  readonly getProjectZhName: (projectId: string, projectName: string) => string | null;
  readonly formatProjectName: (projectId: string, projectName: string) => string;
  readonly setProjectAlias: (projectName: string, alias: string) => void;
  readonly pinnedProjects: readonly string[];
  readonly isProjectPinned: (bucketKey: string, projectName: string) => boolean;
  readonly toggleProjectPin: (bucketKey: string, projectName: string) => boolean;
  readonly selectedProject: string | null;
  readonly setSelectedProject: (key: string | null) => void;
}

export function useSessions(ownHost: { id: string; label: string }): UseSessionsState {
  const ownApi = usePaseo() as unknown as PaseoApiLike;
  const hosts = useConnectedHosts(ownHost);
  const queryClient = useQueryClient();
  const ownHostId = ownHost.id;

  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<FilterTab>("all");
  const [pickedHostId, setPickedHostId] = useState<string | null>(null);
  const [pickedOnlyMain, setPickedOnlyMain] = useState<boolean | null>(null);
  const [pickedSortMode, setPickedSortMode] = useState<SortMode | null>(null);
  const [pickedAliases, setPickedAliases] = useState<Record<string, string> | null>(null);
  const [pickedPinnedProjects, setPickedPinnedProjects] = useState<readonly string[] | null>(null);
  const [pickedProject, setPickedProject] = useState<{ readonly key: string | null } | null>(null);

  const prefs = useHubPrefs();
  const prefsSettled = prefs.ready;

  const onlyMain = pickedOnlyMain ?? prefs.values.onlyMain;
  const sortMode = pickedSortMode ?? prefs.values.sortMode;
  const projectAliases = pickedAliases ?? prefs.values.projectAliases;
  const pinnedProjects = pickedPinnedProjects ?? prefs.values.pinnedProjects;
  const selectedProject = pickedProject ? pickedProject.key : prefs.values.selectedProject;
  const wantedHostId = pickedHostId ?? prefs.values.selectedHostId ?? ownHostId;

  const isAllHosts = hosts.length > 1 && wantedHostId === ALL_HOSTS_ID;
  const selectedHost = isAllHosts
    ? undefined
    : (hosts.find((h) => h.serverId === wantedHostId) ?? hosts[0]);
  const selectedHostId = isAllHosts ? ALL_HOSTS_ID : (selectedHost?.serverId ?? ownHostId);
  const isOwnSelected = !isAllHosts && selectedHostId === ownHostId;
  const selectedHostLabel = isAllHosts ? "全部主机" : (selectedHost?.label ?? ownHost.label);
  const isSelectedReachable = isAllHosts || isOwnSelected || Boolean(selectedHost?.isOnline);
  const selectedQueryKey = hostQueryKey(ownHostId, selectedHostId);

  const {
    data: sessions = EMPTY_SESSIONS,
    error: queryError,
    isPending,
    isFetching,
  } = useQuery({
    queryKey: selectedQueryKey,
    queryFn: async ({ signal }) => {
      if (isAllHosts) {
        const reachableHosts = hosts.filter((h) => h.isCurrent || h.isOnline);
        const results = await Promise.allSettled(
          reachableHosts.map(async (host) => {
            const api = resolveHostApi(host.serverId, {
              id: ownHostId,
              api: ownApi as unknown as PaseoApi,
            }) as unknown as PaseoApiLike | null;
            if (!api) return [];
            return fetchSingleHostSessions(api, host.serverId, host.label, {
              signal,
              timeoutMs: host.isCurrent ? undefined : REMOTE_REQUEST_TIMEOUT_MS,
            });
          }),
        );
        const merged: UnifiedSession[] = [];
        for (const r of results) {
          if (r.status === "fulfilled") merged.push(...r.value);
        }
        return merged;
      }

      const api = resolveHostApi(selectedHostId, {
        id: ownHostId,
        api: ownApi as unknown as PaseoApi,
      }) as unknown as PaseoApiLike | null;
      if (!api) throw new Error("无法获取主机连接");

      const isFirstLoad = queryClient.getQueryData(selectedQueryKey) === undefined;
      return fetchSingleHostSessions(api, selectedHostId, selectedHostLabel, {
        signal,
        timeoutMs: isOwnSelected ? undefined : REMOTE_REQUEST_TIMEOUT_MS,
        onProgress: isFirstLoad
          ? (partial) => queryClient.setQueryData(selectedQueryKey, partial)
          : undefined,
      });
    },
    enabled: prefsSettled && isSelectedReachable,
    staleTime: STALE_TIME_MS,
    gcTime: GC_TIME_MS,
    refetchInterval: REFETCH_INTERVAL_MS,
    retry: isOwnSelected ? 2 : 1,
  });

  const fetchProjectLabels = callRpcHook ? callRpcHook(getProjectLabels) : null;
  const { data: rpcProjectLabels } = useQuery({
    queryKey: ["session-hub", "project-labels", ownHostId],
    queryFn: async () => {
      if (!fetchProjectLabels) return { byId: {}, byName: {} };
      try {
        return await fetchProjectLabels({});
      } catch {
        return { byId: {}, byName: {} };
      }
    },
    staleTime: 60_000,
    gcTime: GC_TIME_MS,
    enabled: Boolean(fetchProjectLabels),
  });

  const error = !isSelectedReachable
    ? new Error(`主机 ${selectedHostLabel} 当前不在线`)
    : queryError
      ? new Error(`${selectedHostLabel}: ${queryError.message}`)
      : null;

  const isLoading = (!prefsSettled || (isSelectedReachable && isPending)) && sessions.length === 0;

  const { savePatch } = prefs;

  const selectHost = useCallback(
    (hostId: string) => {
      setPickedHostId(hostId);
      savePatch({ selectedHostId: hostId });
    },
    [savePatch],
  );

  const setOnlyMain = useCallback(
    (value: boolean) => {
      setPickedOnlyMain(value);
      savePatch({ onlyMain: value });
    },
    [savePatch],
  );

  const setSelectedProject = useCallback(
    (key: string | null) => {
      setPickedProject({ key });
      savePatch({ selectedProject: key });
    },
    [savePatch],
  );

  const setSortMode = useCallback(
    (mode: SortMode) => {
      setPickedSortMode(mode);
      savePatch({ sortMode: mode });
    },
    [savePatch],
  );

  const setProjectAlias = useCallback(
    (projectName: string, alias: string) => {
      const trimmed = alias.trim();
      const next = { ...projectAliases };
      if (trimmed.length > 0) {
        next[projectName] = trimmed;
      } else {
        delete next[projectName];
      }
      setPickedAliases(next);
      savePatch({ projectAliases: next });
    },
    [projectAliases, savePatch],
  );

  const getProjectZhName = useCallback(
    (projectId: string, projectName: string): string | null => {
      if (HAS_CHINESE_RE.test(projectName)) return null;
      const override = projectAliases[projectName]?.trim();
      if (override) return override;
      const fromId = rpcProjectLabels?.byId?.[projectId]?.trim();
      if (fromId) return fromId;
      const fromName = rpcProjectLabels?.byName?.[projectName]?.trim();
      if (fromName) return fromName;
      return null;
    },
    [projectAliases, rpcProjectLabels],
  );

  const formatProjectName = useCallback(
    (projectId: string, projectName: string): string => {
      const zh = getProjectZhName(projectId, projectName);
      return zh ? `${projectName}（${zh}）` : projectName;
    },
    [getProjectZhName],
  );

  const isProjectPinned = useCallback(
    (bucketKey: string, projectName: string): boolean => {
      return pinnedProjects.includes(bucketKey) || pinnedProjects.includes(projectName);
    },
    [pinnedProjects],
  );

  const toggleProjectPin = useCallback(
    (bucketKey: string, projectName: string): boolean => {
      const currentlyPinned =
        pinnedProjects.includes(bucketKey) || pinnedProjects.includes(projectName);
      const next = currentlyPinned
        ? pinnedProjects.filter((k) => k !== bucketKey && k !== projectName)
        : [bucketKey, ...pinnedProjects];
      setPickedPinnedProjects(next);
      savePatch({ pinnedProjects: next });
      return !currentlyPinned;
    },
    [pinnedProjects, savePatch],
  );

  const refetch = useCallback(() => {
    void queryClient.refetchQueries({ queryKey: selectedQueryKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient, ownHostId, selectedHostId]);

  useEffect(() => {
    if (!isSelectedReachable) return;
    const observedHosts = isAllHosts
      ? hosts.filter((h) => h.isCurrent || h.isOnline)
      : selectedHost
        ? [selectedHost]
        : [];
    if (observedHosts.length === 0) return;

    const invalidator = createDebouncedInvalidator(() => {
      void queryClient.invalidateQueries({ queryKey: hostQueryKey(ownHostId, selectedHostId) });
    }, INVALIDATE_DEBOUNCE_MS);

    const unsubscribe = observeMultiHostInvalidation(
      observedHosts,
      { id: ownHostId, api: ownApi },
      () => invalidator.invalidate(),
    );

    return () => {
      invalidator.cancel();
      unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHostId, isAllHosts, isSelectedReachable, ownApi, ownHostId, queryClient]);

  const archiveMutation = useMutation({
    mutationFn: async (items: readonly { agentId: string; serverId: string }[]) => {
      const byHost = new Map<string, string[]>();
      for (const item of items) {
        const list = byHost.get(item.serverId) ?? [];
        list.push(item.agentId);
        byHost.set(item.serverId, list);
      }

      const settled = await Promise.allSettled(
        Array.from(byHost.entries()).map(async ([serverId, ids]) => {
          const targetApi = resolveHostApi(serverId, {
            id: ownHostId,
            api: ownApi as unknown as PaseoApi,
          }) as unknown as AgentApiLike | null;
          if (!targetApi) throw new Error(`无法连接主机 ${serverId}`);
          await archiveSingleOrBatch(targetApi, ids);
        }),
      );
      const firstError = settled.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (firstError && settled.every((r) => r.status === "rejected")) {
        throw firstError.reason instanceof Error ? firstError.reason : new Error("归档失败");
      }
    },
    onMutate: async (items) => {
      const queryFilter = { queryKey: ["session-hub", "sessions", ownHostId] as const };
      await queryClient.cancelQueries(queryFilter);
      const previous = queryClient.getQueriesData<readonly UnifiedSession[]>(queryFilter);
      const removed = new Set(items.map((item) => `${item.serverId}:${item.agentId}`));
      queryClient.setQueriesData<readonly UnifiedSession[]>(queryFilter, (old) =>
        old ? old.filter((s) => !removed.has(`${s.serverId}:${s.id}`)) : old,
      );
      return { previous };
    },
    onError: (_err, _items, context) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          queryClient.setQueryData(key, data);
        }
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["session-hub", "sessions", ownHostId] });
    },
  });

  const renameMutation = useMutation({
    mutationFn: async ({
      workspaceId,
      newTitle,
      serverId,
    }: {
      workspaceId: string;
      newTitle: string;
      serverId: string;
    }) => {
      const targetApi = resolveHostApi(serverId, {
        id: ownHostId,
        api: ownApi as unknown as PaseoApi,
      }) as unknown as AgentApiLike | null;

      if (targetApi && typeof targetApi.workspaces?.ref === "function" && workspaceId) {
        const handle = targetApi.workspaces.ref(workspaceId);
        if (typeof handle?.setTitle === "function") {
          await handle.setTitle(newTitle.trim() || null);
        }
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["session-hub", "sessions", ownHostId] });
    },
  });

  const sendMessageMutation = useMutation({
    mutationFn: async ({
      agentId,
      text,
      serverId,
      messageId,
      images,
    }: {
      agentId: string;
      text: string;
      serverId: string;
      messageId?: string;
      images?: readonly AgentImagePayload[];
    }) => {
      const targetApi = resolveHostApi(serverId, {
        id: ownHostId,
        api: ownApi as unknown as PaseoApi,
      }) as unknown as AgentApiLike | null;

      if (!targetApi || typeof targetApi.agents?.ref !== "function") {
        throw new Error("无法连接目标主机");
      }
      const handle = targetApi.agents.ref(agentId);
      if (typeof handle?.send !== "function") {
        throw new Error("当前宿主版本不支持直接发消息");
      }
      const sendOptions =
        messageId || (images && images.length > 0)
          ? {
              ...(messageId ? { messageId } : {}),
              ...(images && images.length > 0
                ? { images: images.map((img) => ({ data: img.data, mimeType: img.mimeType })) }
                : {}),
            }
          : undefined;
      await handle.send(text, sendOptions);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["session-hub", "sessions", ownHostId] });
    },
  });

  const archiveSessions = useCallback(
    async (items: readonly { agentId: string; serverId: string }[]) => {
      if (items.length === 0) return;
      await archiveMutation.mutateAsync(items);
    },
    [archiveMutation],
  );

  const sweepStaleSubSessions = useCallback(async () => {
    const stale = getStaleSubSessions(sessions);
    if (stale.length === 0) return 0;
    await archiveMutation.mutateAsync(
      stale.map((s) => ({ agentId: s.id, serverId: s.serverId })),
    );
    return stale.length;
  }, [archiveMutation, sessions]);

  const renameWorkspace = useCallback(
    async (workspaceId: string, newTitle: string, serverId: string) => {
      await renameMutation.mutateAsync({ workspaceId, newTitle, serverId });
    },
    [renameMutation],
  );

  const sendMessageToSession = useCallback(
    async (
      agentId: string,
      text: string,
      serverId: string,
      options?: {
        messageId?: string;
        images?: readonly AgentImagePayload[];
      },
    ) => {
      await sendMessageMutation.mutateAsync({
        agentId,
        text,
        serverId,
        messageId: options?.messageId,
        images: options?.images,
      });
    },
    [sendMessageMutation],
  );

  const allEntries = useMemo(
    () => (onlyMain ? buildMainlines(sessions) : buildFlatEntries(sessions)),
    [onlyMain, sessions],
  );

  const stats = useMemo(() => computeHubStats(allEntries, sessions), [allEntries, sessions]);

  const filteredEntries = useMemo(
    () => filterEntries(allEntries, searchQuery, activeTab),
    [allEntries, searchQuery, activeTab],
  );

  const projectBuckets = useMemo(
    () => buildProjectBuckets(filteredEntries, isAllHosts, pinnedProjects),
    [filteredEntries, isAllHosts, pinnedProjects],
  );

  const attentionEntries = useMemo(
    () => allEntries.filter((e) => e.effectiveStatus === "attention"),
    [allEntries],
  );

  return {
    sessions,
    allEntries,
    filteredEntries,
    attentionEntries,
    projectBuckets,
    stats,
    hosts,
    selectedHostId,
    isAllHosts,
    setSelectedHostId: selectHost,
    onlyMain,
    setOnlyMain,
    isLoading,
    isFetching,
    error,
    searchQuery,
    setSearchQuery,
    activeTab,
    setActiveTab,
    sortMode,
    setSortMode,
    refetch,
    archiveSessions,
    sweepStaleSubSessions,
    isArchiving: archiveMutation.isPending,
    renameWorkspace,
    isRenaming: renameMutation.isPending,
    sendMessageToSession,
    isSending: sendMessageMutation.isPending,
    getProjectZhName,
    formatProjectName,
    setProjectAlias,
    pinnedProjects,
    isProjectPinned,
    toggleProjectPin,
    selectedProject,
    setSelectedProject,
  };
}
