import type { Plan } from "@agent-tools/internal";
import type { AssistantClient } from "../client";
import { findState } from "./find-entity";
import { callService } from "./services";
import { nameOf } from "./states";

export async function planAutomationSwitch(
  client: AssistantClient,
  { automation: ref, action }: { automation: string; action: "on" | "off" },
): Promise<Plan> {
  const automation = await findState(client, {
    domain: "automation",
    ref,
    match: "exact",
  });
  const { entity_id, state, attributes } = automation;
  const last = attributes.last_triggered;
  const ran = typeof last === "string" ? ` It last ran at ${last}.` : "";
  const then = {
    on: "Then it runs by itself again.",
    off: "Then it no longer runs by itself, and stops what it's doing now. If it warns about something, nobody hears about that.",
  }[action];
  return {
    description: `${nameOf(automation)} is ${state} now.${ran} ${state === action ? "Nothing would change." : then}`,
    async apply() {
      await callService(client, `automation.turn_${action}`, { entity_id });
      return { entity_id, state: action };
    },
  };
}
