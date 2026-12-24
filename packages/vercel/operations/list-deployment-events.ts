import { z } from "zod";
import type { VercelClient } from "../client";
import { deploymentPath } from "./deployment-path";
import { timestampSchema } from "./timestamp";

const eventsSchema = z.array(
  z.object({
    type: z.string(),
    created: timestampSchema,
    date: timestampSchema,
    text: z.string().optional(),
    payload: z.object({ text: z.string().optional() }).optional(),
  }),
);

export async function listDeploymentEvents(
  client: VercelClient,
  idOrUrl: string,
  limit: number,
) {
  const path = `${deploymentPath("v3", idOrUrl)}/events`;
  const query = { limit: String(limit) };
  const events = await client.get(path, query, eventsSchema);
  return {
    events: events.slice(0, limit).map((event) => ({
      type: event.type,
      created: event.created ?? event.date,
      text: event.text ?? event.payload?.text ?? null,
    })),
  };
}
