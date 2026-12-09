import type { PluginClientContext, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { HostSessionsSidebarView } from "./client/host-sidebar-view";
import { SessionHubView } from "./client/session-hub-view";

export default function contribute(client: PluginClientContext) {
  function HubSurface(props: PluginSurfaceProps) {
    return <SessionHubView {...props} />;
  }

  // 1. 全局会话中心主面板与侧边栏入口
  const removeSurface = client.addSurface("session-hub", HubSurface);
  const removeSidebarItem = client.addSidebarItem({
    id: "session-hub",
    title: "会话中心",
    icon: "Layers",
    surface: "session-hub",
  });

  // 2. 自定义侧边栏视图（按主机与项目分组展示主线会话，可在 Settings > Sidebar 切换）
  const removeSidebarView =
    typeof client.addSidebarView === "function"
      ? client.addSidebarView({
          id: "host-sessions",
          title: "会话中心（按主机分组）",
          description: "按主机与项目分组展示主线会话，置顶需处理与运行中会话",
          Component: HostSessionsSidebarView,
        })
      : () => {};

  // 3. 全局/会话 Command Center 快捷指令 (Cmd + K)
  const removeCommandItem = client.addCommandCenterItem({
    id: "open-session-hub",
    title: "打开会话中心",
    icon: "Layers",
    keywords: ["hub", "session", "agents", "spotlight", "会话中心", "全部会话", "会话"],
    context: "global",
    onSelect({ openSurface }) {
      openSurface("session-hub");
    },
  });

  return () => {
    removeCommandItem();
    removeSidebarView();
    removeSidebarItem();
    removeSurface();
  };
}
