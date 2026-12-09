/** 同一主机内的会话节点 key（父链按 hostId + agentId 查找）。 */
export function agentNodeKey(hostId: string, agentId: string): string {
  return `${hostId}:${agentId}`;
}

/** 项目在偏好里的 key：置顶与折叠共用。 */
export function projectPrefKey(hostId: string, projectKey: string): string {
  return `${hostId}::${projectKey}`;
}

/** 旧版置顶曾用显示名作 key（`hostId::名称` 或纯名称），读取时兼容。 */
export function legacyPinKeys(hostId: string, projectName: string): readonly string[] {
  return [`${hostId}::${projectName}`, projectName];
}

export function isProjectPinned(
  pinned: ReadonlySet<string>,
  hostId: string,
  projectKey: string,
  projectName: string | null,
): boolean {
  if (pinned.has(projectPrefKey(hostId, projectKey))) return true;
  return projectName !== null && legacyPinKeys(hostId, projectName).some((k) => pinned.has(k));
}

/** 切换置顶：取消时一并清掉旧格式 key，置顶时只写新格式。 */
export function togglePinnedList(
  list: readonly string[],
  hostId: string,
  projectKey: string,
  projectName: string | null,
): string[] {
  const key = projectPrefKey(hostId, projectKey);
  const related = new Set([key, ...(projectName ? legacyPinKeys(hostId, projectName) : [])]);
  const wasPinned = list.some((k) => related.has(k));
  const rest = list.filter((k) => !related.has(k));
  return wasPinned ? rest : [key, ...rest];
}
