import type { FilterTab } from "./types";

export const ALL_HOSTS_ID = "__all_hosts__";

export const FILTER_TABS: readonly {
  readonly id: FilterTab;
  readonly label: string;
}[] = [
  { id: "all", label: "全部" },
  { id: "running", label: "运行中" },
  { id: "attention", label: "需处理" },
];
