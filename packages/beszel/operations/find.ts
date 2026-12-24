import { ToolError } from "@agent-tools/internal";

interface Named {
  readonly id: string;
  readonly name: string;
}

/**
 * Finds one item by its exact id, or by name in any case. Never guesses from
 * part of a name, and refuses a name that several items share.
 */
export function findExact<Item extends Named>(
  kind: string,
  items: readonly Item[],
  ref: string,
): Item {
  const wanted = ref.trim();
  const byId = items.find(({ id }) => id === wanted);
  if (byId) return byId;

  const matches = items.filter(
    ({ name }) => name.toLowerCase() === wanted.toLowerCase(),
  );
  const [match] = matches;
  if (!match) {
    throw new ToolError(
      "not_found",
      `No ${kind} has the id or exact name "${wanted}".`,
    );
  }
  if (matches.length > 1) {
    const candidates = matches.map(({ name, id }) => `${name} (${id})`);
    throw new ToolError(
      "ambiguous",
      `Several ${kind}s are called "${wanted}": ${candidates.join(", ")}. Use the id.`,
    );
  }
  return match;
}
