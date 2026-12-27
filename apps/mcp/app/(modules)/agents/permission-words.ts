import type { Column, Setting } from "@agent-tools/internal";
import type { Place } from "../../../access/permissions";
import type { Option } from "../../../design/choice";
import type { PermissionItem, ToolItem } from "./permission-rows";

/** What each setting means for a tool, from the least to the most. */
export const SETTINGS: (Option & { value: Setting })[] = [
  { value: "off", label: "Off", about: "Doesn't see it" },
  { value: "ask", label: "Ask", about: "Each call waits for you" },
  { value: "allow", label: "Allow", about: "Runs at once" },
];

export const ASK_MOST = SETTINGS.filter(({ value }) => value !== "allow");

export const NO_ALLOW = "No Allow here.";

export const apiGroupsPath = (id: string, service: string) =>
  `/agents/${id}/api/${service}`;

export const COLUMNS: { column: Column; label: string }[] = [
  { column: "reads", label: "Reads" },
  { column: "writes", label: "Writes" },
];

/**
 * The columns that have a tool. The others have nothing to set, so no page
 * shows them and no form sends them. With its first tool, one starts off.
 */
export const columnsWith = (tools: readonly { readonly column: Column }[]) =>
  COLUMNS.filter(({ column }) => tools.some((tool) => tool.column === column));

export const toolMatches = (
  { label, service }: PermissionItem,
  { name, title, fromApi, groupLabel, careful }: ToolItem,
  words: readonly string[],
) => {
  const text =
    `${label} ${service} ${name} ${title} ${fromApi?.group ?? ""} ${groupLabel ?? ""} ${careful ?? ""}`.toLowerCase();
  return words.every((word) => text.includes(word));
};

/** What a form calls it: "reads:github", or "tool:github_merge_pr". */
export const fieldOf = (place: Place) =>
  "tool" in place ? `tool:${place.tool}` : `${place.column}:${place.part}`;

export const labelOf = (setting: Setting) =>
  SETTINGS.find(({ value }) => value === setting)?.label;

/** "2 connectors change". A part of Agent Tools itself is no connector, so with one among them it's rows. */
export function changedTitle(
  changes: readonly { readonly group: string }[],
): string {
  const [one, more] = changes.some(({ group }) => group === "own")
    ? ["row changes", "rows change"]
    : ["connector changes", "connectors change"];
  return `${changes.length} ${changes.length === 1 ? one : more}`;
}

/** For tools that are still on though their column is off. */
export function turnOff(many: number): string {
  if (many === 1) return "Turn it off";
  return many === 2 ? "Turn both off" : `Turn all ${many} off`;
}
