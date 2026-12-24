import { ToolError } from "@agent-tools/internal";

const UUID =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const isUuid = (text: string) => UUID.test(text);

export const isSame = (one: string, other: string) =>
  one.toLowerCase() === other.toLowerCase();

/** The one match for a name. Refuses to guess between several, or to go on with none. */
export function pickOne<Item>(
  what: string,
  name: string,
  matches: readonly Item[],
  describe: (item: Item) => string,
  available: readonly string[] = [],
): Item {
  const [match, ...others] = matches;
  if (!match) {
    const hint = available.length > 0 ? ` Use: ${available.join(", ")}.` : "";
    throw new ToolError("not_found", `No ${what} "${name}".${hint}`);
  }
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      `More than one ${what} "${name}": ${matches.map(describe).join(", ")}.`,
    );
  }
  return match;
}
