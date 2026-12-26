import type {
  ApiToolAccess,
  Column,
  Part,
  PartId,
  Setting,
  Tool,
} from "@agent-tools/internal";

import { apiServiceOf } from "./machine-tools";

export const validVersion = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;

export type Columns = Readonly<Record<Column, Setting>>;

export interface ApiGroupSetting extends Columns {
  readonly upTo: number;
}

/** What an agent may do. Whatever isn't in it is off, such as a connector that was added later. */
export interface Permissions {
  readonly columns: ReadonlyMap<PartId, Columns>;
  readonly tools: ReadonlyMap<string, Setting>;
  /** Which version of a generated tool the owner set. */
  readonly toolVersions?: ReadonlyMap<string, number> | undefined;
  readonly groups?: ReadonlyMap<string, ApiGroupSetting> | undefined;
}

export const NOTHING: Permissions = { columns: new Map(), tools: new Map() };

export const OFF: Columns = { reads: "off", writes: "off" };

type ToolPlace = Pick<Tool, "name" | "startsOff"> & {
  readonly fromApi?: ApiToolAccess | undefined;
};

/** Allow on a group without Allow counts as Ask, whatever is saved. */
export const withinMost = (
  setting: Setting,
  mostIs: ApiToolAccess["mostIs"],
): Setting => (mostIs === "ask" && setting === "allow" ? "ask" : setting);

export const mayAlwaysAllow = (tool: Pick<Tool, "fromApi">) =>
  tool.fromApi?.mostIs !== "ask";

export const offersAlwaysAllow = (
  setting: Setting | undefined,
  tool: Pick<Tool, "fromApi">,
) => setting === "ask" && mayAlwaysAllow(tool);

/** The tool's own setting, otherwise its group or column, otherwise Off. */
export function settingOf(
  { columns, tools, toolVersions, groups }: Permissions,
  part: PartId | undefined,
  column: Column,
  tool: ToolPlace,
): Setting {
  const own = tools.get(tool.name);
  if (tool.fromApi) {
    const { group, since } = tool.fromApi;
    const service = apiServiceOf(tool.name);
    if (!validVersion(since) || !service || !group.startsWith(`${service}/`))
      return "off";
    if (own === "off") return "off";
    if (own && toolVersions?.get(tool.name) === since)
      return withinMost(own, tool.fromApi.mostIs);
    const saved = groups?.get(group);
    return saved && validVersion(saved.upTo) && since <= saved.upTo
      ? withinMost(saved[column], tool.fromApi.mostIs)
      : "off";
  }
  return (
    own ??
    (tool.startsOff || !part ? "off" : (columns.get(part)?.[column] ?? "off"))
  );
}

/** What has a setting: a column of a connector, or a tool by itself. */
export type Place =
  | { readonly part: PartId; readonly column: Column }
  | { readonly tool: string; readonly since?: number };

/** Without a setting, a tool goes back to its default. */
export type Change =
  | (Place & { readonly setting: Setting | undefined })
  | { readonly group: string; readonly setting: ApiGroupSetting };

export function change(
  permissions: Permissions,
  ...changes: readonly Change[]
): Permissions {
  const columns = new Map(permissions.columns);
  const tools = new Map(permissions.tools);
  const toolVersions = new Map(permissions.toolVersions);
  const groups = new Map(permissions.groups);
  for (const each of changes) {
    if ("group" in each) {
      groups.set(each.group, each.setting);
    } else if ("part" in each) {
      columns.set(each.part, {
        ...(columns.get(each.part) ?? OFF),
        [each.column]: each.setting ?? "off",
      });
    } else {
      toolVersions.delete(each.tool);
      if (each.setting) {
        tools.set(each.tool, each.setting);
        if (each.since !== undefined) toolVersions.set(each.tool, each.since);
      } else {
        tools.delete(each.tool);
      }
    }
  }
  return {
    columns,
    tools,
    ...(toolVersions.size > 0 && { toolVersions }),
    ...(groups.size > 0 && { groups }),
  };
}

/** What these permissions say about the parts and API groups shown to the owner. */
export function onlyFor(
  parts: readonly Part[],
  { columns, tools, toolVersions, groups }: Permissions,
  apiServices: readonly string[] = [],
): Permissions {
  const ids = new Set(parts.map(({ id }) => id));
  const names = new Set(
    parts.flatMap(({ tools }) => tools.map(({ name }) => name)),
  );
  const offered = (name: string) =>
    apiServices.includes(apiServiceOf(name) ?? "");
  const apiTools = [...(toolVersions ?? [])].filter(([name]) => offered(name));
  const apiGroups = [...(groups ?? [])].filter(([group]) =>
    apiServices.some((service) => group.startsWith(`${service}/`)),
  );
  for (const name of tools.keys()) if (offered(name)) names.add(name);
  return {
    columns: new Map([...columns].filter(([id]) => ids.has(id))),
    tools: new Map([...tools].filter(([name]) => names.has(name))),
    ...(apiTools.length > 0 && { toolVersions: new Map(apiTools) }),
    ...(apiGroups.length > 0 && { groups: new Map(apiGroups) }),
  };
}
