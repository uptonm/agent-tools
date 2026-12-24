import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planSystemDeletion } from "../operations/change-systems";
import { system } from "./inputs";

export const deleteSystemTool = definePreviewedTool({
  name: "beszel_delete_system",
  description:
    "Delete a machine from Beszel, with its history and alerts. To keep those, use beszel_pause_system. Needs confirm: true.",
  effect: "destructive",
  careful: "Can't be undone",
  input: z.strictObject({ system }),
  action: ({ system }) => `delete ${system} from Beszel, with its history`,
  ...planned(planSystemDeletion),
});
