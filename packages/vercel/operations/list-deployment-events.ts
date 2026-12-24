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
  { fromStart, limit }: { fromStart: boolean; limit: number },
) {
  const path = `${deploymentPath("v3", idOrUrl)}/events`;
  const query = {
    direction: fromStart ? "forward" : "backward",
    // One more, to learn whether there are more.
    limit: String(limit + 1),
  };
  const events = await client.get(path, query, eventsSchema);
  const shown = events.slice(0, limit);
  return {
    // Vercel sends the newest first when it starts at the end.
    events: (fromStart ? shown : shown.toReversed()).map((event) => ({
      type: event.type,
      created: event.created ?? event.date,
      text: event.text ?? event.payload?.text ?? null,
    })),
    hasMore: events.length > limit,
  };
}
