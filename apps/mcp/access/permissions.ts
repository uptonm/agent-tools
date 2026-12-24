import type { Column, Part, PartId, Setting } from "@agent-tools/internal";

export type Columns = Readonly<Record<Column, Setting>>;

/** What an agent may do. Whatever isn't in it is off, such as a connector that was added later. */
export interface Permissions {
  /** Two for each connector, and for Google, two for each of its three. */
  readonly columns: ReadonlyMap<PartId, Columns>;
  /** Tools by name that were set by themselves. They stay as they are when their column changes. */
  readonly tools: ReadonlyMap<string, Setting>;
}

export const NOTHING: Permissions = { columns: new Map(), tools: new Map() };

export const OFF: Columns = { reads: "off", writes: "off" };

/** The tool's own setting, otherwise its column's, otherwise Off. */
export const settingOf = (
  { columns, tools }: Permissions,
  part: PartId,
  column: Column,
  tool: string,
): Setting => tools.get(tool) ?? columns.get(part)?.[column] ?? "off";

/** What has a setting: a column of a connector, or a tool by itself. */
export type Place =
  | { readonly part: PartId; readonly column: Column }
  | { readonly tool: string };

/** Without a setting, it's as if nobody had set it: a tool goes back to its column. */
export type Change = Place & { readonly setting: Setting | undefined };

export function change(
  { columns, tools }: Permissions,
  ...changes: readonly Change[]
): Permissions {
  const next = { columns: new Map(columns), tools: new Map(tools) };
  for (const each of changes) {
    const { setting } = each;
    if ("part" in each) {
      const before = next.columns.get(each.part) ?? OFF;
      const after = { ...before, [each.column]: setting ?? "off" };
      next.columns.set(each.part, after);
    } else if (setting) {
      next.tools.set(each.tool, setting);
    } else {
      next.tools.delete(each.tool);
    }
  }
  return next;
}

/** What these permissions say about these connectors, and nothing else. */
export function onlyFor(
  parts: readonly Part[],
  { columns, tools }: Permissions,
): Permissions {
  const ids = new Set(parts.map(({ id }) => id));
  const names = new Set(
    parts.flatMap(({ tools }) => tools.map(({ name }) => name)),
  );
  return {
    columns: new Map([...columns].filter(([id]) => ids.has(id))),
    tools: new Map([...tools].filter(([name]) => names.has(name))),
  };
}
