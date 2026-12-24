import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { readBoard } from "../operations/board";
import { listChecks } from "../operations/checks";
import { monitor } from "./inputs";

export const listChecksTool = defineKumaTool({
  name: "uptime-kuma_list_checks",
  description:
    "List the latest checks of one Uptime Kuma monitor, oldest first, with why each failed one failed. Needs a sign-in.",
  effect: "read",
  input: z.strictObject({
    monitor,
    since: z.iso
      .datetime({ offset: true })
      .optional()
      .describe("Only checks from this ISO 8601 time on, with its time zone."),
    limit: z
      .int()
      .min(1)
      .max(100)
      .default(20)
      .describe("How many to return at most. The newest win."),
  }),
  run: async ({ monitor, ...range }, { settings }) =>
    listChecks(await readBoard(settings), monitor, range),
});
