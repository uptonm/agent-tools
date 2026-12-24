import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";
import { stateSchema } from "./states";

const domainsSchema = z.array(
  z.object({
    domain: z.string(),
    services: z.record(z.string(), z.unknown()),
  }),
);

export async function listServices(client: AssistantClient, domain?: string) {
  const domains = await client.get("/api/services", domainsSchema);
  return domain ? domains.filter((each) => each.domain === domain) : domains;
}

/** Calls a service, and returns the entities that it changed. */
export function callService(
  client: AssistantClient,
  /** `light.turn_on` */
  service: string,
  data: Record<string, unknown>,
) {
  const path = service.split(".").map(pathPart).join("/");
  return client.post(`/api/services/${path}`, data, z.array(stateSchema));
}

/** Like `callService`, but fails when an entity ended up broken. */
export async function callServiceStrictly(
  client: AssistantClient,
  service: string,
  data: Record<string, unknown>,
) {
  const changed = await callService(client, service, data);
  const broken = changed.filter(({ state }) =>
    ["error", "unavailable"].includes(state),
  );
  if (broken.length > 0) {
    const list = broken.map(({ entity_id, state }) => `${entity_id}: ${state}`);
    throw new ToolError(
      "upstream",
      `Home Assistant ran ${service}, but some entities have a problem now: ${list.join(", ")}.`,
    );
  }
  return changed;
}
