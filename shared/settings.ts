import type { SettingsDefinition } from "@getpaseo/plugin";
import { z } from "zod";

const hubPreferencesSchema = z.object({
  selectedHostId: z.string().nullable().default(null),
  onlyMain: z.boolean().default(true),
  sortMode: z.enum(["grouped", "activity"]).default("grouped"),
  projectAliases: z.record(z.string(), z.string()).default({}),
  pinnedProjects: z.array(z.string()).default([]),
  /** 当前选中的项目标签（projectBucketKey），null 表示「全部」。 */
  selectedProject: z.string().nullable().default(null),
  /** 侧边栏视图中折叠的 Host ID 列表。 */
  sidebarCollapsedHosts: z.array(z.string()).default([]),
  /** 侧边栏视图中折叠的项目 key 列表（hostId::projectKey）。 */
  sidebarCollapsedProjects: z.array(z.string()).default([]),
  /** 侧边栏视图顶部「需处理与运行中」焦点区是否折叠。 */
  sidebarFocusCollapsed: z.boolean().default(false),
  /** 侧边栏视图当前选中的主机 Tab，null 或 __all__ 表示全部主机。 */
  sidebarSelectedHostId: z.string().nullable().default(null),
  /** 侧边栏视图排序模式：grouped=按项目，activity=按时间。 */
  sidebarSortMode: z.enum(["grouped", "activity"]).default("grouped"),
  /** 侧边栏视图范围：true=仅主线，false=全部会话。 */
  sidebarOnlyMain: z.boolean().default(true),
});

export type HubPreferencesValues = z.infer<typeof hubPreferencesSchema>;

/**
 * Per-device hub preferences. `scope: "device"` keeps the document on the device running
 * the app, so each computer remembers its own host, layout choices, and project aliases.
 */
export const hubPreferences: SettingsDefinition<typeof hubPreferencesSchema> = {
  id: "hub-prefs",
  scope: "device",
  version: 1,
  schema: hubPreferencesSchema,
};
