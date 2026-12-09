import type { PluginClientContext } from "@getpaseo/plugin/client";
import { HostSessionsSidebarView } from "./client/host-sidebar-view";

export default function contribute(client: PluginClientContext) {
  const removeSidebarView =
    typeof client.addSidebarView === "function"
      ? client.addSidebarView({
          id: "host-sessions",
          title: "主线边栏（Mainline Sidebar）",
          description: "聚焦主线会话，按最近活跃项目渐进分层，直达原生会话页",
          Component: HostSessionsSidebarView,
        })
      : () => {};

  return () => {
    removeSidebarView();
  };
}
