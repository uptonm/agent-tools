import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";

/** Home Assistant stops a day after the start unless it's told where the end is. */
const untilNow = () => ({ end_time: new Date().toISOString() });

const historySchema = z.array(
  z.array(z.looseObject({ state: z.string(), last_changed: z.string() })),
);

/** One entity's states since then, oldest first. */
export async function getHistory(
  client: AssistantClient,
  entity: string,
  since: Date,
) {
  const query = new URLSearchParams({
    filter_entity_id: entity,
    ...untilNow(),
  });
  const [states = []] = await client.get(
    `/api/history/period/${pathPart(since.toISOString())}?${query}`,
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
  const query = new URLSearchParams({
    ...untilNow(),
    ...(entity && { entity }),
  });
  return client.get(
    `/api/logbook/${pathPart(since.toISOString())}?${query}`,
    logbookSchema,
  );
}
