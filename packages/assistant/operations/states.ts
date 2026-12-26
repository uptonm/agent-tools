import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";

export const isText = (entity: unknown): entity is string =>
  typeof entity === "string" && /^(input_)?text\./.test(entity);
export const HIDDEN = "[hidden]";

/** A text field can be made for a password. Home Assistant shows dots for it. */
export const isPassword = ({
  entity_id,
  attributes,
}: {
  entity_id: string;
  attributes: Record<string, unknown>;
}): boolean => isText(entity_id) && attributes.mode === "password";

export const stateSchema = z
  .looseObject({
    entity_id: z.string(),
    state: z.string(),
    attributes: z.record(z.string(), z.unknown()).default({}),
  })
  .transform((each) => (isPassword(each) ? { ...each, state: HIDDEN } : each));
export type State = z.output<typeof stateSchema>;

export function friendlyName({ attributes }: State): string | undefined {
  const name = attributes.friendly_name;
  return typeof name === "string" ? name : undefined;
}

/** "Garden gate (switch.gate)" */
export function nameOf(state: State): string {
  const name = friendlyName(state);
  return name ? `${name} (${state.entity_id})` : state.entity_id;
}

/** Whether it can do something. Home Assistant adds up a number for each thing. */
export const canDo = ({ attributes }: State, feature: number): boolean =>
  (Number(attributes.supported_features ?? 0) & feature) !== 0;

export async function listStates(
  client: Pick<AssistantClient, "get">,
  domain?: string,
): Promise<State[]> {
  const states = await client.get("/api/states", z.array(stateSchema));
  if (!domain) return states;
  return states.filter(({ entity_id }) => entity_id.startsWith(`${domain}.`));
}

/**
 * Says which of these are passwords, for answers that leave it out. One that's
 * gone from Home Assistant may have been a password, so it counts as one.
 */
export async function findPasswords(
  client: Pick<AssistantClient, "get">,
  entities: readonly unknown[],
): Promise<(entity: unknown) => boolean> {
  const texts = entities.filter(isText);
  if (texts.length === 0) return () => false;
  const states = await listStates(client);
  const others = states.filter((state) => !isPassword(state));
  const open = new Set<unknown>(others.map(({ entity_id }) => entity_id));
  const passwords = new Set<unknown>(
    texts.filter((entity) => !open.has(entity)),
  );
  return (entity) => passwords.has(entity);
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
