import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../assistant-tool";
import { isDay, planEvent } from "../operations/calendars";
import { dayOrTime, exactRef, text } from "./inputs";

const asTime = (when: string) => Date.parse(when.replace(" ", "T"));

export const createCalendarEventTool = definePreviewedTool({
  name: "assistant_create_calendar_event",
  description:
    "Add an event to a calendar in Home Assistant. Needs confirm: true.",
  effect: "write",
  careful: "Others may see it",
  input: z
    .strictObject({
      calendar: exactRef("calendar"),
      title: text().describe("What it's called."),
      start: dayOrTime().describe(
        "2026-12-31 for a whole day, or 2026-12-31T18:30 in Home Assistant's time zone.",
      ),
      end: dayOrTime().describe(
        "The same way. For whole days, the day after the last one.",
      ),
      description: text().optional().describe("More about it."),
      location: text().optional().describe("Where it is."),
    })
    .refine(
      ({ start, end }) =>
        isDay(start) === isDay(end) && asTime(end) > asTime(start),
      "The end must be after the start, and both a day or both a time.",
    ),
  privateInputs: ["title", "description"],
  action: ({ calendar, start }) =>
    `add an event on ${start.slice(0, 10)} to the calendar "${calendar}"`,
  ...planned(planEvent),
});
