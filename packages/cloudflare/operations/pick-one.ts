import { ToolError } from "@agent-tools/internal";

interface Named {
  readonly id: string;
  readonly name: string;
}

/** The one with this ID, or else with this name. Refuses to guess between several. */
export function pickOne<Item extends Named>(
  what: string,
  ref: string,
  items: readonly Item[],
): Item {
  const wanted = ref.toLowerCase();
  const matches = items.filter(({ id }) => id.toLowerCase() === wanted);
  if (matches.length === 0) {
    matches.push(...items.filter(({ name }) => name.toLowerCase() === wanted));
  }
  const [match, ...others] = matches;
  if (!match) {
    throw new ToolError("not_found", `No Cloudflare ${what} "${ref}".`);
  }
  if (others.length > 0) {
    const ids = matches.map(({ id }) => id).join(", ");
    throw new ToolError(
      "ambiguous",
      `More than one Cloudflare ${what} "${ref}". Use an ID: ${ids}.`,
    );
  }
  return match;
}
