import { ToolError } from "@agent-tools/internal";

interface Named {
  readonly id: string;
  readonly name: string;
}

/** Finds one by its exact id, or by name in any case. Never guesses. */
export function pickOne<Item extends Named>(
  kind: string,
  items: readonly Item[],
  ref: string,
  /** Tells two with one name apart, for the error. */
  show: (item: Item) => string = ({ id }) => id,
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
    throw new ToolError(
      "ambiguous",
      `Several ${kind}s are called "${wanted}": ${matches.map(show).join(", ")}. Use the id.`,
    );
  }
  return match;
}
