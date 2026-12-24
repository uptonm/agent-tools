import { z } from "zod";
import type { AssistantClient } from "../client";
import { stateSchema } from "./states";

/** Calls a service, and returns the entities that it changed. */
export function callService(
  client: AssistantClient,
  { domain, service }: { domain: string; service: string },
  data: Record<string, unknown>,
) {
  return client.post(
    `/api/services/${encodeURIComponent(domain)}/${encodeURIComponent(service)}`,
    data,
    z.array(stateSchema),
    `Home Assistant has no service ${domain}.${service}.`,
  );
}
