import type { SettingsDefinition } from "@getpaseo/plugin";
import { z } from "zod";

const hubPreferencesSchema = z.object({
  pinnedProjects: z.array(z.string()).default([]),
  /** 侧边栏视图中折叠的项目 key 列表（hostId::projectKey）。 */
  sidebarCollapsedProjects: z.array(z.string()).default([]),
  /** 侧边栏视图当前选中的主机 Tab，null 或 __all_hosts__ 表示全部主机。 */
  sidebarSelectedHostId: z.string().nullable().default(null),
  /** 侧边栏视图排序模式：grouped=按项目，activity=按时间。 */
  sidebarSortMode: z.enum(["grouped", "activity"]).default("grouped"),
  /** 项目内是否按工作区分组显示。 */
  sidebarShowWorkspaces: z.boolean().default(false),
});

export type HubPreferencesValues = z.infer<typeof hubPreferencesSchema>;

export const DEFAULT_HUB_PREFERENCES: HubPreferencesValues = {
  pinnedProjects: [],
  sidebarCollapsedProjects: [],
  sidebarSelectedHostId: null,
  sidebarSortMode: "grouped",
  sidebarShowWorkspaces: false,
};

/**
 * Per-device preferences. `scope: "device"` keeps the document on the device running
 * the app, so each computer remembers its own host and layout choices.
 */
export const hubPreferences: SettingsDefinition<typeof hubPreferencesSchema> = {
  id: "hub-prefs",
  scope: "device",
  version: 1,
  schema: hubPreferencesSchema,
};

/** 主机切换里「全部主机」的取值。 */
export const ALL_HOSTS_ID = "__all_hosts__";
