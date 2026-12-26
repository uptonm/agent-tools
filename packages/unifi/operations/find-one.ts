import { ToolError } from "@agent-tools/internal";

/** Whether an item is the one that was asked for. */
export type Match<Item> = (item: Item, ref: string) => boolean;

/** Twelve lowercase digits, or null when it isn't a MAC address. */
export function normalizeMac(text: string): string | null {
  const digits = text.toLowerCase().replace(/[:.\s-]/g, "");
  return /^[0-9a-f]{12}$/.test(digits) ? digits : null;
}

export function isSameMac(one: string, other: string): boolean {
  const mac = normalizeMac(one);
  return mac !== null && mac === normalizeMac(other);
}

export const isSameText = (one: string, other: string) =>
  one.toLowerCase() === other.toLowerCase();

export const isPartOf = (part: string, whole: string) =>
  whole.toLowerCase().includes(part.toLowerCase());

interface Search<Item> {
  what: string;
  items: readonly Item[];
  /** Tried in order. The first that finds anything decides. */
  matches: readonly Match<Item>[];
  describe(item: Item): string;
}

/** The one item that `ref` means. Refuses to guess between several. */
export function findOne<Item>(
  { what, items, matches, describe }: Search<Item>,
  ref: string,
): Item {
  for (const match of matches) {
    const [found, ...others] = items.filter((item) => match(item, ref));
    if (!found) continue;
    if (others.length === 0) return found;
    const names = [found, ...others].map(describe).join(", ");
    throw new ToolError(
      "ambiguous",
      `More than one ${what} "${ref}": ${names}.`,
    );
  }
  throw new ToolError("not_found", `No ${what} "${ref}".`);
}
