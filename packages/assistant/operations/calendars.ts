import { type Plan, pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";
import { findState } from "./find-entity";
import { callService } from "./services";
import { canDo, nameOf } from "./states";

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

const CAN_CREATE = 1;

interface NewEvent {
  calendar: string;
  title: string;
  /** Both a day, or both a day and a time. */
  start: string;
  end: string;
  description?: string | undefined;
  location?: string | undefined;
}

export const isDay = (when: string) => /^\d{4}-\d{2}-\d{2}$/.test(when);

export async function planEvent(
  client: AssistantClient,
  { calendar: ref, title, start, end, description, location }: NewEvent,
): Promise<Plan> {
  const calendar = await findState(client, {
    domain: "calendar",
    ref,
    match: "exact",
  });
  if (!canDo(calendar, CAN_CREATE)) {
    throw new ToolError(
      "invalid_input",
      `${nameOf(calendar)} doesn't take new events from Home Assistant.`,
    );
  }
  const when = isDay(start)
    ? `All day, from ${start} until the start of ${end}`
    : `From ${start} to ${end}`;
  return {
    description: [
      `A new event in ${nameOf(calendar)}, for everyone who sees that calendar:`,
      title,
      when,
      ...(location ? [`At ${location}`] : []),
      ...(description ? [description] : []),
    ].join("\n"),
    async apply() {
      const field = isDay(start) ? "date" : "date_time";
      await callService(client, "calendar.create_event", {
        entity_id: calendar.entity_id,
        summary: title,
        [`start_${field}`]: start,
        [`end_${field}`]: end,
        ...(description && { description }),
        ...(location && { location }),
      });
      return { calendar: calendar.entity_id, created: title, start, end };
    },
  };
}
