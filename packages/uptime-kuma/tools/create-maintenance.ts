import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { planMaintenance } from "../operations/change-maintenance";
import { page, text, time } from "./inputs";

export const createMaintenanceTool = defineKumaChange({
  name: "uptime-kuma_create_maintenance",
  description:
    "Plan maintenance in Uptime Kuma, once. It tells nobody when the monitors go down in that time, and can show it on a public status page. Needs confirm: true.",
  effect: "write",
  careful: "Silences warnings",
  input: z.strictObject({
    title: text()
      .max(200)
      .describe("The title. Everyone sees it if it's on a page."),
    description: text()
      .max(5000)
      .optional()
      .describe("More about it, in Markdown."),
    monitors: text()
      .transform((refs) =>
        refs
          .split(",")
          .map((ref) => ref.trim())
          .filter(Boolean),
      )
      .pipe(z.array(z.string()).min(1))
      .describe("The monitors' ids or exact names, with commas in between."),
    start: time("start"),
    end: time("end"),
    page: page
      .optional()
      .describe(
        "Show it on this status page too, by the name in its address. On none when missing.",
      ),
  }),
  action: ({ title, monitors, start, end }) =>
    `plan the maintenance "${title}" for ${monitors.join(", ")}, from ${start} to ${end}`,
  plan: planMaintenance,
});
