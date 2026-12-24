import { z } from "zod";
import type { AssistantClient } from "../client";

/** Home Assistant stops a day after the start unless it's told where the end is. */
const untilNow = () =>
  `end_time=${encodeURIComponent(new Date().toISOString())}`;

const historySchema = z.array(
  z.array(z.looseObject({ state: z.string(), last_changed: z.string() })),
);

/** One entity's states since then, oldest first. */
export async function getHistory(
  client: AssistantClient,
  entity: string,
  since: Date,
) {
  const [states = []] = await client.get(
    `/api/history/period/${encodeURIComponent(since.toISOString())}?filter_entity_id=${encodeURIComponent(entity)}&${untilNow()}`,
    historySchema,
  );
  return states;
}

const logbookSchema = z.array(z.looseObject({ when: z.string() }));

/** What happened since then, in words. */
export function listLogbook(
  client: AssistantClient,
  since: Date,
  entity?: string,
) {
  const filter = entity ? `&entity=${encodeURIComponent(entity)}` : "";
  return client.get(
    `/api/logbook/${encodeURIComponent(since.toISOString())}?${untilNow()}${filter}`,
    logbookSchema,
  );
}
