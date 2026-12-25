import type { Permissions } from "../../../access/permissions";

/** Identifies the saved API permissions that were shown with this preset. */
export function apiPresetSnapshot(permissions: Permissions): string {
  const { groups, tools, toolVersions } = permissions;
  return JSON.stringify([
    [...(groups ?? [])].sort(),
    [...tools].filter(([name]) => name.includes("_api_")).sort(),
    [...(toolVersions ?? [])].sort(),
  ]);
}
