import { z } from "zod";
import type { AssistantClient } from "../client";

const configSchema = z.looseObject({
  version: z.string(),
  location_name: z.string(),
  time_zone: z.string(),
});

export const getConfig = (client: AssistantClient) =>
  client.get("/api/config", configSchema);

/** Whether the address and token work, and what they lead to. */
export async function checkStatus(client: AssistantClient) {
  const { version, location_name, time_zone } = await getConfig(client);
  return { location: location_name, version, timeZone: time_zone };
}
