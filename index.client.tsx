import type { PluginClientContext } from "@getpaseo/plugin/client";
import { messages } from "./client/i18n";
import { MainlineSidebarView } from "./client/mainline-sidebar-view";

export default function contribute(client: PluginClientContext) {
  return client.addSidebarView({
    id: "host-sessions",
    title: messages.message("view.title"),
    description: messages.message("view.description"),
    Component: MainlineSidebarView,
  });
}
