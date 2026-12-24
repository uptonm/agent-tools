import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { listAlerts } from "../operations/alerts";
import { system } from "./inputs";

export const listAlertsTool = defineBeszelTool({
  name: "beszel_list_alerts",
  description:
    "List the alerts set up in Beszel and whether each is firing now, most recently changed first.",
  effect: "read",
  input: z.strictObject({
    system: system.optional(),
    active: z
      .boolean()
      .default(false)
      .describe("Only alerts that are firing now."),
    limit: z
      .int()
      .min(1)
      .max(200)
      .default(100)
      .describe("How many to return at most."),
  }),
  run: async (filter, client) => ({ alerts: await listAlerts(client, filter) }),
});
