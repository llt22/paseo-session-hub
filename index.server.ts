import type { PluginServerContext } from "@getpaseo/plugin/server";
import { getProjectLabels } from "./shared/contracts";
import { ProjectLabelsScanner } from "./server/project-labels";

export default function contribute(server: PluginServerContext) {
  const labelScanner = new ProjectLabelsScanner();

  server.handle(getProjectLabels, async (_input, { paseo }) => {
    return { labels: await labelScanner.getLabels(paseo) };
  });

  return () => {
    labelScanner.clear();
  };
}
