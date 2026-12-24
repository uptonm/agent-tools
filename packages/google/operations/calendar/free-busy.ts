import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GoogleClient } from "../../client";

const MAX_DAYS = 90;
/** The clocks may change within the range, which makes 90 days a bit longer. */
const MAX_MS = (MAX_DAYS * 24 + 2) * 3_600_000;

const freeBusySchema = z.object({
  timeMin: z.string(),
  timeMax: z.string(),
  calendars: z
    .record(
      z.string(),
      z.object({
        busy: z
          .array(z.object({ start: z.string(), end: z.string() }))
          .default([]),
        errors: z.array(z.looseObject({ reason: z.string() })).default([]),
      }),
    )
    .default({}),
});

export function checkLength(from: string, to: string): void {
  const length = Date.parse(to) - Date.parse(from);
  if (length <= 0) {
    throw new ToolError("invalid_input", "`to` must be after `from`.");
  }
  if (length > MAX_MS) {
    throw new ToolError(
      "invalid_input",
      `The range can be ${MAX_DAYS} days at most.`,
    );
  }
}

/** When calendars are busy. One that can't be read has `errors` instead. */
export async function getFreeBusy(
  client: GoogleClient,
  { from, to }: { from: string; to: string },
  calendarIds: string[],
) {
  checkLength(from, to);
  const { timeMin, timeMax, calendars } = await client.json(
    {
      method: "POST",
      isRead: true,
      path: ["freeBusy"],
      body: {
        timeMin: from,
        timeMax: to,
        items: calendarIds.map((id) => ({ id })),
      },
    },
    freeBusySchema,
  );
  return {
    from: timeMin,
    to: timeMax,
    calendars: Object.entries(calendars).map(([calendarId, times]) => ({
      calendarId,
      ...times,
    })),
  };
}
