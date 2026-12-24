import { z } from "zod";
import { parseTime } from "../operations/time";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const entityId = z
  .string()
  .regex(/^[a-z0-9_]+\.[a-z0-9_]+$/, "Must be an entity id: light.kitchen.");

export const domain = z
  .string()
  .regex(/^[a-z0-9_]+$/, "Must be a domain, such as light.")
  .optional()
  .describe("Only this kind, such as light or sensor.");

/** For a device where a wrong guess does no harm. */
export const looseRef = (kind: string) =>
  text().describe(
    `The ${kind}'s name, a part of it, or its entity id. Refused when several match.`,
  );

export const exactRef = (kind: string) =>
  text().describe(
    `The ${kind}'s full name or its entity id. Refused when several match.`,
  );

/** Text that turns into a date. */
export const time = (direction: "past" | "future") =>
  z.string().transform((value, context) => {
    const date = parseTime(value, direction);
    if (date) return date;
    context.addIssue(
      "Must be a date and time, or a length of time: 30m, 12h, 7d.",
    );
    return z.NEVER;
  });

export const since = time("past")
  .prefault("1h")
  .describe(
    "Where to start: a length of time ago, such as 12h or 7d, or a date.",
  );

const jsonObject = z.record(z.string(), z.unknown());

/** Inputs are flat, so an object comes as JSON. */
export const json = z.string().transform((value, context) => {
  try {
    return jsonObject.parse(JSON.parse(value));
  } catch {
    context.addIssue("Must be a JSON object.");
    return z.NEVER;
  }
});

const DAY_OR_TIME =
  /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:\d{2})?)?$/;

/** A day, or a day and a time. It stays text, because Home Assistant knows its own time zone. */
export const dayOrTime = () =>
  z
    .string()
    .regex(DAY_OR_TIME, "Must be like 2026-12-31 or 2026-12-31T18:30.")
    .refine(
      (value) => !Number.isNaN(Date.parse(value.replace(" ", "T"))),
      "There is no such date or time.",
    );

export const toDoList = exactRef("to-do list").describe(
  "The to-do list's full name or its entity id, from assistant_list_todo_items.",
);

export const toDoItem = text().describe(
  "The item's ID or its whole text, from assistant_list_todo_items. Refused when several match.",
);

export const due = dayOrTime()
  .optional()
  .describe(
    "When it's due: 2026-12-31, or 2026-12-31T18:30 in Home Assistant's time zone. Not every list keeps it.",
  );
