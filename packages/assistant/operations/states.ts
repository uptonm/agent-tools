import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";

export const stateSchema = z.looseObject({
  entity_id: z.string(),
  state: z.string(),
  attributes: z.record(z.string(), z.unknown()).default({}),
});
export type State = z.output<typeof stateSchema>;

export function friendlyName({ attributes }: State): string | undefined {
  const name = attributes.friendly_name;
  return typeof name === "string" ? name : undefined;
}

export async function listStates(
  client: AssistantClient,
  domain?: string,
): Promise<State[]> {
  const states = await client.get("/api/states", z.array(stateSchema));
  if (!domain) return states;
  return states.filter(({ entity_id }) => entity_id.startsWith(`${domain}.`));
}

export function getState(client: AssistantClient, entity: string) {
  return client.get(
    `/api/states/${pathPart(entity)}`,
    stateSchema,
    `Home Assistant has no entity ${entity}.`,
  );
}

/** Matches part of an entity's id or name, whatever the case. */
export async function searchStates(
  client: AssistantClient,
  query: string,
  domain?: string,
) {
  const part = query.toLowerCase();
  const states = await listStates(client, domain);
  return states
    .map((state) => ({
      entity_id: state.entity_id,
      state: state.state,
      friendly_name: friendlyName(state),
    }))
    .filter(({ entity_id, friendly_name = "" }) =>
      [entity_id, friendly_name].some((text) =>
        text.toLowerCase().includes(part),
      ),
    );
}

/** Changes what Home Assistant believes. The device isn't told, but automations may react. */
export function setState(
  client: AssistantClient,
  entity: string,
  change: { state: string; attributes?: Record<string, unknown> },
) {
  return client.post(`/api/states/${pathPart(entity)}`, change, stateSchema);
}
