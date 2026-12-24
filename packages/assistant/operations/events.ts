import { z } from "zod";
import type { AssistantClient } from "../client";

const eventsSchema = z.array(
  z.object({ event: z.string(), listener_count: z.number() }),
);

export const listEvents = (client: AssistantClient) =>
  client.get("/api/events", eventsSchema);
