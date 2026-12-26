import { ToolError } from "@agent-tools/internal";

/** The one item with this name, in any case. Refuses to guess when there are more. */
export function pickOne<Item>(
  what: string,
  name: string,
  items: readonly Item[],
  nameOf: (item: Item) => string,
  showNames = true,
): Item {
  const wanted = name.trim().toLowerCase();
  const [match, ...others] = items.filter(
    (item) => nameOf(item).toLowerCase() === wanted,
  );
  if (!match) {
    const names = showNames ? [...new Set(items.map(nameOf))].sort() : [];
    const hint = names.length > 0 ? ` Use: ${names.join(", ")}.` : "";
    throw new ToolError("not_found", `No ${what} "${name}".${hint}`);
  }
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      `${others.length + 1} ${what}s are called "${name}". Rename one in the Sonos app.`,
    );
  }
  return match;
}
