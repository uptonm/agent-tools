import { ToolError } from "@agent-tools/internal";
import type { AssistantClient } from "../client";
import { friendlyName, listStates, type State } from "./states";

interface Wanted {
  /** Only entities of this kind count, or of these: `light`. */
  domain: string | readonly string[];
  /** Its id, or its name as Home Assistant shows it. */
  ref: string;
  /**
   * `exact` takes nothing but the id or the full name. `part` also takes a
   * part of the name, if only one entity has it. Use it where a wrong guess
   * does no harm.
   */
  match: "exact" | "part";
}

const describe = (state: State) => {
  const name = friendlyName(state);
  return name ? `${state.entity_id} (${name})` : state.entity_id;
};
const listOf = (states: State[]) => states.map(describe).join(", ");

/** The one entity meant. Refuses to guess between several. */
export async function findEntity(client: AssistantClient, wanted: Wanted) {
  const state = await findState(client, wanted);
  return { entity_id: state.entity_id, friendly_name: friendlyName(state) };
}

/** The same, as it is now. */
export async function findState(
  client: AssistantClient,
  { domain, ref, match }: Wanted,
): Promise<State> {
  const domains = [domain].flat();
  const states = (await listStates(client)).filter(({ entity_id }) =>
    domains.some((each) => entity_id.startsWith(`${each}.`)),
  );
  const kind = domains.join(" or ");
  const wanted = ref.toLowerCase();
  const nameOf = (state: State) => (friendlyName(state) ?? "").toLowerCase();

  const byId = states.filter((each) => each.entity_id.toLowerCase() === wanted);
  const byName = states.filter((each) => nameOf(each) === wanted);
  const byPart = states.filter((each) => nameOf(each).includes(wanted));
  const exact = byId.length > 0 ? byId : byName;
  const found = exact.length > 0 || match === "exact" ? exact : byPart;

  const [entity, ...others] = found;
  if (!entity) {
    const hint =
      byPart.length > 0 ? ` Did you mean ${listOf(byPart.slice(0, 5))}?` : "";
    throw new ToolError("not_found", `No ${kind} entity "${ref}".${hint}`);
  }
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      `More than one ${kind} entity "${ref}": ${listOf(found)}. Use the entity id.`,
    );
  }
  return entity;
}
