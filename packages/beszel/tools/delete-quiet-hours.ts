import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planQuietHoursDeletion } from "../operations/quiet-hours";
import { text } from "./inputs";

export const deleteQuietHoursTool = definePreviewedTool({
  name: "beszel_delete_quiet_hours",
  description:
    "Delete quiet hours, so Beszel sends notifications again. Needs confirm: true.",
  effect: "destructive",
  careful: "Deletes",
  input: z.strictObject({
    id: text().describe("Their id, from beszel_list_quiet_hours."),
  }),
  action: ({ id }) => `delete the quiet hours ${id}`,
  ...planned(planQuietHoursDeletion),
});
