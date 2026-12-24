import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { readBoard } from "../operations/board";
import { listIncidents } from "../operations/page";
import { text } from "./inputs";

export const listIncidentsTool = defineKumaTool({
  name: "uptime-kuma_list_incidents",
  description: "List the incidents that an Uptime Kuma status page shows now.",
  effect: "read",
  input: z.strictObject({
    page: text()
      .optional()
      .describe(
        "The status page's name in its address, from uptime-kuma_list_pages. Defaults to the one on the Connectors page.",
      ),
  }),
  run: async ({ page }, { pageSettings }) =>
    listIncidents(await readBoard(pageSettings(page))),
});
