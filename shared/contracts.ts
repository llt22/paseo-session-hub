import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const projectLabelSchema = z.object({
  projectId: z.string(),
  /** Project root on the answering host; with projectId it identifies the project across hosts. */
  rootPath: z.string(),
  label: z.string(),
});

export type ProjectLabel = z.infer<typeof projectLabelSchema>;

/** Short Chinese project names read from each project's README-like files on the answering host. */
export const getProjectLabels = defineRpc({
  name: "projects.labels",
  input: z.object({}),
  output: z.object({ labels: z.array(projectLabelSchema) }),
});
