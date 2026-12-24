import type { Setting } from "@agent-tools/internal";
import { OFF, type Permissions, settingOf } from "../../../access/permissions";
import type { PermissionItem } from "./permission-rows";
import { COLUMNS } from "./permission-words";

export interface Differences {
  readonly columns: readonly {
    readonly label: string;
    readonly before: Setting;
    readonly after: Setting;
  }[];
  /** How many tools are set by themselves in another way, or no longer. */
  readonly tools: number;
}

/** What's different for one connector. */
export const differencesIn = (
  { id, tools }: PermissionItem,
  before: Permissions,
  after: Permissions,
): Differences => ({
  columns: COLUMNS.map(({ column, label }) => ({
    label,
    before: (before.columns.get(id) ?? OFF)[column],
    after: (after.columns.get(id) ?? OFF)[column],
  })).filter((each) => each.before !== each.after),
  tools: tools.filter(
    ({ name }) => before.tools.get(name) !== after.tools.get(name),
  ).length,
});

/** Whether there's nothing of it that the agent gets. */
export const isOff = (
  { id, tools }: PermissionItem,
  permissions: Permissions,
): boolean =>
  tools.every(
    ({ name, column }) => settingOf(permissions, id, column, name) === "off",
  );
