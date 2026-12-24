import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planQuietHours } from "../operations/quiet-hours";
import { system } from "./inputs";

const time = (which: string) =>
  z.iso
    .datetime({ offset: true })
    .describe(`The ${which}, with a time zone: 2026-12-24T22:00:00-05:00.`);

export const createQuietHoursTool = definePreviewedTool({
  name: "beszel_create_quiet_hours",
  description:
    "Keep Beszel from sending notifications for a while, once or every day. It still watches. Needs confirm: true.",
  effect: "write",
  careful: "Silences warnings",
  input: z
    .strictObject({
      system: system.optional(),
      allSystems: z
        .boolean()
        .default(false)
        .describe("For every system, instead of one."),
      start: time("start"),
      end: time("end"),
      daily: z
        .boolean()
        .default(false)
        .describe(
          "Every day. Then only the time of day counts, and Beszel keeps it in UTC.",
        ),
    })
    .refine(
      ({ system, allSystems }) => (system !== undefined) !== allSystems,
      "Send a system or allSystems: true, and not both.",
    ),
  action: ({ system, start, end, daily }) =>
    `turn off notifications about ${system ?? "every system"} ${daily ? "every day " : ""}from ${start} to ${end}`,
  ...planned(planQuietHours),
});
