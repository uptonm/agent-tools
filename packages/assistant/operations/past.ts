import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";
import { findPasswords, HIDDEN, isPassword } from "./states";

/** Home Assistant stops a day after the start unless it's told where the end is. */
const untilNow = () => ({ end_time: new Date().toISOString() });

const historySchema = z.array(
  z.array(
    z.looseObject({
      state: z.string(),
      last_changed: z.string(),
      attributes: z.record(z.string(), z.unknown()).optional(),
    }),
  ),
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
  const isHidden = (await findPasswords(client, [entity]))(entity);
  return states.map((each) => {
    // It may have been a password only back then.
    const { attributes = {} } = each;
    return isHidden || isPassword({ entity_id: entity, attributes })
      ? { ...each, state: HIDDEN }
      : each;
  });
}

const logbookSchema = z.array(z.looseObject({ when: z.string() }));

export const hidePastFields = <T extends Record<string, unknown>>(
  entry: T,
  ...fields: string[]
): T => ({
  ...entry,
  ...Object.fromEntries(
    fields.filter((field) => field in entry).map((field) => [field, HIDDEN]),
  ),
});

/** What happened since then, in words. */
export async function listLogbook(
  client: AssistantClient,
  since: Date,
  entity?: string,
) {
  const query = new URLSearchParams({
    ...untilNow(),
    ...(entity && { entity }),
  });
  const entries = await client.get(
    `/api/logbook/${pathPart(since.toISOString())}?${query}`,
    logbookSchema,
  );
  const isPassword = await findPasswords(
    client,
    entries.flatMap((entry) => [entry.entity_id, entry.context_entity_id]),
  );
  return entries.map((entry) => {
    const own = isPassword(entry.entity_id)
      ? hidePastFields(entry, "state", "message")
      : entry;
    // What caused it comes with its state too.
    return isPassword(entry.context_entity_id)
      ? hidePastFields(own, "context_state", "context_message")
      : own;
  });
}
