import type { PluginAgentSnapshot } from "@getpaseo/plugin";
import type { AgentRef, Group } from "@getpaseo/plugin/client";
import {
  type ClassifiedStatus,
  classifyAgentStatus,
  getParentAgentId,
  isErrorAgent,
  isMainAgent,
  isUrgentAgent,
} from "./agents";
import { agentNodeKey } from "./keys";

const MAX_PARENT_DEPTH = 12;
const SEP = "\0";
const MINUTE_MS = 60_000;

/** 会话在父链里的位置。只含很少变化的字段，作为拓扑查询的分组 key。 */
export interface TopologyNode {
  readonly ref: AgentRef;
  readonly hostId: string;
  readonly nodeKey: string;
  readonly parentNodeKey: string | null;
  readonly isMain: boolean;
  readonly workspaceKey: string;
  /** 所属主线（根）的 nodeKey；自身是根时等于 nodeKey。 */
  rootNodeKey: string;
}

export interface Topology {
  readonly nodes: readonly TopologyNode[];
  readonly byNodeKey: ReadonlyMap<string, TopologyNode>;
  readonly byRefKey: ReadonlyMap<string, TopologyNode>;
}

/** 会话的易变状态。活动时间按分钟取整，避免流式输出时每秒产生新数组。 */
export interface AgentState {
  readonly status: ClassifiedStatus;
  readonly urgent: boolean;
  readonly error: boolean;
  readonly activityTs: number;
}

export function topologyGroupKey(agent: PluginAgentSnapshot): string {
  return [
    agent.hostId,
    agent.id,
    getParentAgentId(agent) ?? "",
    isMainAgent(agent) ? "1" : "0",
    agent.workspace.key,
  ].join(SEP);
}

export function stateGroupKey(agent: PluginAgentSnapshot): string {
  const ts = Date.parse(agent.lastActivityAt);
  const minute = Number.isFinite(ts) ? Math.floor(ts / MINUTE_MS) : 0;
  return [
    agent.ref.key,
    classifyAgentStatus(agent),
    isUrgentAgent(agent) ? "1" : "0",
    isErrorAgent(agent) ? "1" : "0",
    String(minute),
  ].join(SEP);
}

export function buildTopology(groups: readonly Group<AgentRef>[]): Topology {
  const nodes: TopologyNode[] = [];
  const byNodeKey = new Map<string, TopologyNode>();
  const byRefKey = new Map<string, TopologyNode>();

  for (const group of groups) {
    const ref = group.items[0];
    if (!ref) continue;
    const [hostId = "", id = "", parentId = "", mainFlag = "0", workspaceKey = ""] =
      group.key.split(SEP);
    const nodeKey = agentNodeKey(hostId, id);
    const node: TopologyNode = {
      ref,
      hostId,
      nodeKey,
      parentNodeKey: parentId ? agentNodeKey(hostId, parentId) : null,
      isMain: mainFlag === "1",
      workspaceKey,
      rootNodeKey: nodeKey,
    };
    nodes.push(node);
    byNodeKey.set(nodeKey, node);
    byRefKey.set(ref.key, node);
  }

  for (const node of nodes) {
    node.rootNodeKey = resolveRoot(node, byNodeKey);
  }
  return { nodes, byNodeKey, byRefKey };
}

/** 沿父链向上找主线：遇到主线即停；否则取能找到的最顶层祖先。 */
function resolveRoot(node: TopologyNode, byNodeKey: ReadonlyMap<string, TopologyNode>): string {
  if (node.isMain || !node.parentNodeKey) return node.nodeKey;
  const visited = new Set<string>([node.nodeKey]);
  let current = node;
  for (let depth = 0; depth < MAX_PARENT_DEPTH; depth += 1) {
    const parentKey = current.parentNodeKey;
    if (!parentKey || visited.has(parentKey)) break;
    const parent = byNodeKey.get(parentKey);
    if (!parent) break;
    visited.add(parentKey);
    if (parent.isMain) return parent.nodeKey;
    current = parent;
  }
  return current.nodeKey;
}

export function decodeStates(groups: readonly Group<AgentRef>[]): ReadonlyMap<string, AgentState> {
  const map = new Map<string, AgentState>();
  for (const group of groups) {
    const [refKey = "", status = "idle", urgent = "0", error = "0", minute = "0"] =
      group.key.split(SEP);
    map.set(refKey, {
      status: status as ClassifiedStatus,
      urgent: urgent === "1",
      error: error === "1",
      activityTs: Number(minute) * MINUTE_MS,
    });
  }
  return map;
}

/** 当前打开会话所属主线的 ref.key；打开的是子会话时沿父链找到主线。 */
export function resolveActiveRootRefKey(topology: Topology, activeRefKey: string | null): string | null {
  if (!activeRefKey) return null;
  const node = topology.byRefKey.get(activeRefKey);
  if (!node) return null;
  return topology.byNodeKey.get(node.rootNodeKey)?.ref.key ?? null;
}

export interface Mainline {
  readonly ref: AgentRef;
  readonly hostId: string;
  readonly workspaceKey: string;
  /** 主线自身与子会话冒泡合并后的状态。 */
  readonly status: ClassifiedStatus;
  readonly isError: boolean;
  /** 整棵子树最近一次活动（毫秒，按分钟取整）。 */
  readonly activityTs: number;
}

export interface MainlineFilter {
  /** null 表示全部主机。 */
  readonly hostId: string | null;
  /** 只保留该状态的主线；null 表示不按状态筛。 */
  readonly status: "attention" | "running" | null;
  /** 搜索命中的 ref.key；null 表示没有搜索。主线或任一子会话命中即保留。 */
  readonly matchKeys: ReadonlySet<string> | null;
}

export interface HostActivity {
  attention: number;
  running: number;
}

export interface MainlineResult {
  readonly mainlines: readonly Mainline[];
  readonly hostActivity: ReadonlyMap<string, HostActivity>;
  readonly attentionCount: number;
  readonly runningCount: number;
}

interface SubtreeSummary {
  activityTs: number;
  childRunning: boolean;
  urgentChild: AgentState | null;
  urgentChildTs: number;
  matched: boolean;
}

const IDLE_STATE: AgentState = { status: "idle", urgent: false, error: false, activityTs: 0 };

export function resolveMainlines(
  topology: Topology,
  states: ReadonlyMap<string, AgentState>,
  filter: MainlineFilter,
): MainlineResult {
  const summaries = new Map<string, SubtreeSummary>();
  for (const node of topology.nodes) {
    const state = states.get(node.ref.key) ?? IDLE_STATE;
    let summary = summaries.get(node.rootNodeKey);
    if (!summary) {
      summary = {
        activityTs: 0,
        childRunning: false,
        urgentChild: null,
        urgentChildTs: -1,
        matched: false,
      };
      summaries.set(node.rootNodeKey, summary);
    }
    summary.activityTs = Math.max(summary.activityTs, state.activityTs);
    if (filter.matchKeys?.has(node.ref.key)) summary.matched = true;
    if (node.rootNodeKey === node.nodeKey) continue;
    if (state.status === "running") summary.childRunning = true;
    if (state.urgent && state.activityTs > summary.urgentChildTs) {
      summary.urgentChild = state;
      summary.urgentChildTs = state.activityTs;
    }
  }

  const hostActivity = new Map<string, HostActivity>();
  const mainlines: Mainline[] = [];
  let attentionCount = 0;
  let runningCount = 0;

  for (const node of topology.nodes) {
    if (node.rootNodeKey !== node.nodeKey) continue;
    const own = states.get(node.ref.key) ?? IDLE_STATE;
    const summary = summaries.get(node.nodeKey);

    let status = own.status;
    let isError = own.error;
    if (own.urgent) {
      status = "attention";
    } else if (summary?.urgentChild) {
      status = "attention";
      isError = summary.urgentChild.error;
    } else if (own.status !== "attention" && (own.status === "running" || summary?.childRunning)) {
      status = "running";
      isError = false;
    }

    const stats = hostActivity.get(node.hostId) ?? { attention: 0, running: 0 };
    if (status === "attention") stats.attention += 1;
    else if (status === "running") stats.running += 1;
    hostActivity.set(node.hostId, stats);

    if (filter.hostId !== null && node.hostId !== filter.hostId) continue;
    if (status === "attention") attentionCount += 1;
    else if (status === "running") runningCount += 1;
    if (filter.status !== null && status !== filter.status) continue;
    if (filter.matchKeys && !summary?.matched) continue;

    mainlines.push({
      ref: node.ref,
      hostId: node.hostId,
      workspaceKey: node.workspaceKey,
      status,
      isError,
      activityTs: summary?.activityTs ?? own.activityTs,
    });
  }

  mainlines.sort((a, b) => b.activityTs - a.activityTs);
  return { mainlines, hostActivity, attentionCount, runningCount };
}
