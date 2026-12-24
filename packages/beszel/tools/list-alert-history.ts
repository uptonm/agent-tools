import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { listAlertHistory } from "../operations/alerts";
import { system } from "./inputs";

export const listAlertHistoryTool = defineBeszelTool({
  name: "beszel_list_alert_history",
  description:
    "List when Beszel alerts fired and when it was over, newest first.",
  effect: "read",

  input: z.strictObject({
    system: system.optional(),
    limit: z
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe("How many to return at most."),
  }),

  run: async (input, client) => ({
    history: await listAlertHistory(client, input),
  }),
});
