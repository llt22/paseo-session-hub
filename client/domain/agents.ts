import type { PluginAgentSnapshot } from "@getpaseo/plugin";

/** 行状态分类，沿用插件既有的颜色与动效语义。 */
export type ClassifiedStatus = "attention" | "running" | "idle" | "closed";

const MAIN_LABEL = "paseo.main";
const PARENT_AGENT_ID_LABEL = "paseo.parent-agent-id";
const MAIN_SUFFIX_RE = /(?:^|\s|[·•])主$/;
const STRIP_MAIN_SUFFIX_RE = /\s*[·•]\s*主\s*$/;

/** 带 `paseo.main` 标签或标题以「· 主」结尾的会话是交接主线。 */
export function isMainAgent(agent: PluginAgentSnapshot): boolean {
  const flag = agent.labels?.[MAIN_LABEL];
  if (flag === "1" || flag === "true") return true;
  return MAIN_SUFFIX_RE.test(agent.title?.trim() ?? "");
}

export function getParentAgentId(agent: PluginAgentSnapshot): string | null {
  return agent.parentAgentId || agent.labels?.[PARENT_AGENT_ID_LABEL] || null;
}

export function stripMainSuffix(title: string): string {
  const stripped = title.replace(STRIP_MAIN_SUFFIX_RE, "").trim();
  return stripped.length > 0 ? stripped : title;
}

export function isErrorAgent(agent: PluginAgentSnapshot): boolean {
  return agent.status === "error" || agent.attentionReason === "error";
}

/** 卡在权限请求或报错的会话，状态会冒泡到所属主线。 */
export function isUrgentAgent(agent: PluginAgentSnapshot): boolean {
  if (agent.status === "closed") return false;
  return isErrorAgent(agent) || agent.attentionReason === "permission";
}

export function classifyAgentStatus(agent: PluginAgentSnapshot): ClassifiedStatus {
  if (agent.status === "closed") return "closed";
  if (agent.requiresAttention || isErrorAgent(agent) || agent.attentionReason === "permission") {
    return "attention";
  }
  if (agent.status === "running" || agent.status === "initializing") return "running";
  return "idle";
}

export function isActiveStatus(status: ClassifiedStatus): boolean {
  return status === "attention" || status === "running";
}
