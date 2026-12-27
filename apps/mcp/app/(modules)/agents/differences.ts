import type { Setting } from "@agent-tools/internal";
import { OFF, type Permissions, settingOf } from "../../../access/permissions";
import type { PermissionItem, ToolItem } from "./permission-rows";
import { columnsWith } from "./permission-words";

export interface Differences {
  readonly columns: readonly {
    readonly label: string;
    readonly before: Setting;
    readonly after: Setting;
  }[];
  /** How many tools are custom in another way, or no longer. */
  readonly tools: number;
}

/** What's different for one connector. */
export const differencesIn = (
  { id, tools }: PermissionItem,
  before: Permissions,
  after: Permissions,
): Differences => ({
  columns: columnsWith(tools)
    .map(({ column, label }) => ({
      label,
      before: (before.columns.get(id) ?? OFF)[column],
      after: (after.columns.get(id) ?? OFF)[column],
    }))
    .filter((each) => each.before !== each.after),
  tools: tools.filter(
    ({ name }) => before.tools.get(name) !== after.tools.get(name),
  ).length,
});

/** The names of the tools that don't follow their column, and of those among them that are on while it's off. */
export function customIn(
  { id, tools }: PermissionItem,
  permissions: Permissions,
): { custom: readonly string[]; stillOn: readonly string[] } {
  const columns = permissions.columns.get(id) ?? OFF;
  const custom = tools.filter(({ name }) => permissions.tools.has(name));
  const stillOn = custom.filter(
    ({ name, column }) =>
      columns[column] === "off" && permissions.tools.get(name) !== "off",
  );
  const names = (some: typeof tools) => some.map(({ name }) => name);
  return { custom: names(custom), stillOn: names(stillOn) };
}

/** An old API grant no longer overrides its group. Off still does. */
export function isCustomTool(
  { name, fromApi }: ToolItem,
  { tools, toolVersions }: Permissions,
) {
  const setting = tools.get(name);
  return (
    setting !== undefined &&
    (!fromApi || setting === "off" || toolVersions?.get(name) === fromApi.since)
  );
}

/** A version the owner has yet to accept for an enabled API group. */
export function isPendingApiTool(tool: ToolItem, permissions: Permissions) {
  if (!tool.fromApi) return false;
  const group = permissions.groups?.get(tool.fromApi.group);
  return Boolean(
    group &&
      (group.reads !== "off" || group.writes !== "off") &&
      tool.fromApi.since > group.upTo &&
      !isCustomTool(tool, permissions),
  );
}

/** Whether there's nothing of it that the agent gets. */
export const isOff = (
  { id, tools }: PermissionItem,
  permissions: Permissions,
): boolean =>
  tools.every(
    (tool) => settingOf(permissions, id, tool.column, tool) === "off",
  );
