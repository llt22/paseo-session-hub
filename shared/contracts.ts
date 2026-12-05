import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const getProjectLabels = defineRpc({
  name: "projects.labels",
  input: z.object({}),
  output: z.object({
    byId: z.record(z.string(), z.string()),
    byName: z.record(z.string(), z.string()),
  }),
});
