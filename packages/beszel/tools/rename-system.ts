import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planRename } from "../operations/change-systems";
import { system, systemName } from "./inputs";

export const renameSystemTool = definePreviewedTool({
  name: "beszel_rename_system",
  description: "Give a machine another name in Beszel. Needs confirm: true.",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ system, name: systemName }),
  action: ({ system, name }) => `call ${system} ${name} in Beszel`,
  ...planned(planRename),
});
