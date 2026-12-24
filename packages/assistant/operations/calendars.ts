import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";

const calendarsSchema = z.array(
  z.looseObject({ entity_id: z.string(), name: z.string().optional() }),
);

/** Home Assistant without a calendar integration doesn't know the address, which means there are none. */
export async function listCalendars(client: AssistantClient) {
  try {
    return await client.get("/api/calendars", calendarsSchema);
  } catch (error) {
    if (error instanceof ToolError && error.code === "not_found") return [];
    throw error;
  }
}

export function listCalendarEvents(
  client: AssistantClient,
  calendar: string,
  { start, end }: { start: Date; end: Date },
) {
  const query = new URLSearchParams({
    start: start.toISOString(),
    end: end.toISOString(),
  });
  return client.get(
    `/api/calendars/${pathPart(calendar)}?${query}`,
    z.array(z.looseObject({ summary: z.string().nullish() })),
    `Home Assistant has no calendar ${calendar}.`,
  );
}
