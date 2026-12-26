import type { Column, Setting } from "@agent-tools/internal";
import {
  type ApiGroupSetting,
  OFF,
  type Permissions,
  validVersion,
} from "../access/permissions";

interface SavedSetting {
  readonly tool: string;
  readonly setting: Setting;
  readonly since: number | null;
}

/** Older builds discard the version on write. These rows then grant nothing. */
export function apiPermissionsOf(
  rows: readonly SavedSetting[],
): Pick<Permissions, "tools" | "toolVersions" | "groups"> {
  const groups = new Map<string, ApiGroupSetting>();
  const tools = new Map<string, Setting>();
  const toolVersions = new Map<string, number>();
  for (const { tool, setting, since } of rows) {
    if (tool.startsWith("api:")) {
      const [, group, column] =
        /^api:([a-z0-9/-]+):(reads|writes)$/.exec(tool) ?? [];
      if (!group || !column || !validVersion(since)) continue;
      const saved = groups.get(group) ?? { ...OFF, upTo: since };
      // Both rows are written together. An incomplete pair must grant at most its oldest version.
      groups.set(group, {
        ...saved,
        [column]: setting,
        upTo: Math.min(saved.upTo, since),
      });
    } else {
      tools.set(tool, setting);
      if (validVersion(since)) toolVersions.set(tool, since);
    }
  }
  return {
    tools,
    ...(groups.size > 0 && { groups }),
    ...(toolVersions.size > 0 && { toolVersions }),
  };
}

const COLUMNS: readonly Column[] = ["reads", "writes"];

export const savedApiGroups = ({ groups }: Permissions): SavedSetting[] =>
  [...(groups ?? [])].flatMap(([group, saved]) =>
    COLUMNS.map((column) => ({
      tool: `api:${group}:${column}`,
      setting: saved[column],
      since: saved.upTo,
    })),
  );
