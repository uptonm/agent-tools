import { z } from "zod";
import { emails, text } from "../inputs";
import { calendarId } from "./inputs";

/** Inputs that the tools for changing events share. */

const FORMATS = [z.iso.date(), z.iso.datetime({ offset: true, local: true })];

/** Unlike `moment`, this takes a time without an offset, because an event is where its owner is. */
const time = () =>
  text().refine(
    (value) => FORMATS.some((format) => format.safeParse(value).success),
    "Must be a date such as 2026-07-17, or a time such as 2026-07-17T09:00:00.",
  );

export const start = time().describe(
  "When it starts. A time without an offset is in my own time zone. A date makes it a whole day.",
);
export const end = time().describe(
  "When it ends. With dates, the last day, which counts.",
);

export const onCalendar = calendarId.default("primary");
export const eventId = text().describe("The event's ID.");

export const title = text().describe("The title.");
export const description = text().describe("More about it. Plain text.");
export const location = text().describe("Where it is.");

export const guests = emails().describe(
  "The guests' addresses, separated by commas.",
);

export const repeat = text()
  .regex(
    /^RRULE:[A-Z0-9=;,:+-]+$/i,
    "Must be a rule: RRULE:FREQ=WEEKLY;COUNT=4.",
  )
  .optional()
  .describe("How it repeats, as a rule: RRULE:FREQ=WEEKLY;COUNT=4.");

export const notify = z
  .boolean()
  .default(true)
  .describe(
    "Whether Google mails every guest. With false, only guests without Google Calendar get mail.",
  );
