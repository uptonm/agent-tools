import { ToolError } from "@agent-tools/internal";

interface Named {
  readonly id: string;
  readonly name?: string | null | undefined;
}

/**
 * The one item with this ID, this exact name, or the only one with this in its
 * name. Refuses to guess between several. With `exactly`, a part of the name
 * isn't enough: that's for changing something.
 */
export function findOne<Item extends Named>(
  what: string,
  items: readonly Item[],
  ref: string,
  { exactly }: { exactly: boolean },
): Item {
  const wanted = ref.toLowerCase();
  const nameOf = ({ name }: Item) => (name ?? "").toLowerCase();
  const attempts = [
    (item: Item) => item.id === ref,
    (item: Item) => nameOf(item) === wanted,
    (item: Item) => !exactly && nameOf(item).includes(wanted),
  ];
  for (const isMatch of attempts) {
    const [found, ...others] = items.filter(isMatch);
    if (!found) continue;
    if (others.length === 0) return found;
    const names = [found, ...others].map(({ id, name }) => `${name} (${id})`);
    throw new ToolError(
      "ambiguous",
      `More than one ${what} "${ref}": ${names.join(", ")}.`,
    );
  }
  throw new ToolError("not_found", `No ${what} "${ref}".`);
}
