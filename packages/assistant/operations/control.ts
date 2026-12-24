import { ToolError } from "@agent-tools/internal";
import type { AssistantClient } from "../client";
import { findEntity, findState } from "./find-entity";
import { callService } from "./services";
import { friendlyName } from "./states";

export const ACTIONS = ["on", "off", "toggle"] as const;
export type Action = (typeof ACTIONS)[number];

const SERVICES = { on: "turn_on", off: "turn_off", toggle: "toggle" } as const;

export async function controlLight(
  client: AssistantClient,
  { light, action, ...look }: { light: string; action: Action } & Look,
) {
  const entity = await findEntity(client, {
    domain: "light",
    ref: light,
    match: "part",
  });
  const applied = { entity_id: entity.entity_id, ...look };
  const changed = await callService(
    client,
    `light.${SERVICES[action]}`,
    applied,
  );
  return { ...entity, action, applied, changed };
}

interface Look {
  brightness_pct?: number;
  rgb_color?: [number, number, number];
  color_name?: string;
}

const switchFor = (ref: string) =>
  ({ domain: "switch", ref, match: "exact" }) as const;

/** "Garden gate (switch.gate) is off now. Then it's on." */
export async function describeSwitch(
  client: AssistantClient,
  { ref, action }: { ref: string; action: Action },
): Promise<string> {
  const entity = await findState(client, switchFor(ref));
  const { entity_id, state } = entity;
  const name = friendlyName(entity);
  const next = action === "toggle" ? { on: "off", off: "on" }[state] : action;
  return [
    `${name ? `${name} (${entity_id})` : entity_id} is ${state} now.`,
    next === state ? "Nothing would change." : next && `Then it's ${next}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

export async function controlSwitch(
  client: AssistantClient,
  { ref, action }: { ref: string; action: Action },
) {
  const entity = await findEntity(client, switchFor(ref));
  const { entity_id } = entity;
  const service = `switch.${SERVICES[action]}`;
  const changed = await callService(client, service, { entity_id });
  return { ...entity, action, changed };
}

export const HVAC_MODES = [
  "off",
  "heat",
  "cool",
  "heat_cool",
  "auto",
  "dry",
  "fan_only",
] as const;

/** Sets the mode first, because some thermostats take no temperature while they're off. */
export async function controlClimate(
  client: AssistantClient,
  {
    climate,
    mode,
    temperature,
  }: {
    climate: string;
    mode?: (typeof HVAC_MODES)[number];
    temperature?: number;
  },
) {
  const entity = await findEntity(client, {
    domain: "climate",
    ref: climate,
    match: "part",
  });
  const { entity_id } = entity;
  if (mode !== undefined) {
    const data = { entity_id, hvac_mode: mode };
    await callService(client, "climate.set_hvac_mode", data);
  }
  if (temperature !== undefined) {
    const data = { entity_id, temperature };
    await callService(client, "climate.set_temperature", data).catch(
      (cause) => {
        if (mode === undefined || !(cause instanceof ToolError)) throw cause;
        throw new ToolError(
          cause.code,
          `The mode is set to ${mode}, but the temperature isn't. ${cause.message}`,
          { cause },
        );
      },
    );
  }
  return { ...entity, applied: { hvac_mode: mode, temperature } };
}

/** Turns on a scene or a script, which then does whatever it was made to. */
export async function turnOn(
  client: AssistantClient,
  domain: "scene" | "script",
  ref: string,
) {
  const entity = await findEntity(client, { domain, ref, match: "exact" });
  const { entity_id } = entity;
  const changed = await callService(client, `${domain}.turn_on`, { entity_id });
  return { ...entity, changed };
}
