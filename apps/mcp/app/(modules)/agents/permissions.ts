import { columnOf, partsOf, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { loadApi } from "../../../access/api-catalog";
import {
  type Change,
  type Place,
  withinMost,
} from "../../../access/permissions";
import { MANY_TOOLS, type ToolList } from "../../../access/tool-list";
import type { listAgents } from "../../../db/agents";
import type { Option } from "../../../design/choice";
import { GROUPS } from "../../../services/groups";
import { titleOf } from "../../../services/words";
import { machineToolboxes, ownToolboxes, toolboxes } from "../../../toolboxes";
import type { Entry } from "../connectors/entries";
import type { PermissionItem } from "./permission-rows";
import { COLUMNS, columnsWith, fieldOf } from "./permission-words";

export type Agent = Awaited<ReturnType<typeof listAgents>>[number];

export const TOOL_LISTS: (Option & { value: ToolList })[] = [
  {
    value: "auto",
    label: "Automatic",
    about: `A search above ${MANY_TOOLS} tools`,
  },
  { value: "all", label: "Every tool", about: "However many there are" },
  {
    value: "search",
    label: "A search",
    about: "And a way to call what it finds",
  },
];

/** An agent that waits may do nothing yet, and what a disconnected one had doesn't count. */
export const isIn = ({
  allowedAt,
  disconnectedAt,
}: Pick<Agent, "allowedAt" | "disconnectedAt">) =>
  allowedAt !== null && disconnectedAt === null;

export const isWaiting = ({
  allowedAt,
  disconnectedAt,
}: Pick<Agent, "allowedAt" | "disconnectedAt">) =>
  allowedAt === null && disconnectedAt === null;

const settingSchema = z.enum(["off", "ask", "allow"]);

/**
 * What the form sets, of all that can be set. A tool with an empty value goes
 * back to its column. Throws for a setting that there isn't, and for a column
 * without a tool: that would count for the first one that comes, and nobody has
 * decided about it.
 */
export function readChanges(form: FormData): Change[] {
  const parts = toolboxes.flatMap(partsOf);
  const columns = parts.flatMap(({ id, tools }) => {
    const own = columnsWith(tools.map((tool) => ({ column: columnOf(tool) })));
    return COLUMNS.map((each) => ({
      place: { part: id, column: each.column },
      isThere: own.includes(each),
    }));
  });
  const tools = parts.flatMap(({ tools }) =>
    tools.map(({ name, mostIs }) => ({ place: { tool: name }, mostIs })),
  );
  const isSet = (place: Place) => form.has(fieldOf(place));
  return [
    ...columns
      .filter(({ place }) => isSet(place))
      .map(({ place, isThere }) => {
        const field = fieldOf(place);
        if (!isThere) throw new Error(`There's nothing to set for ${field}.`);
        return { ...place, setting: settingSchema.parse(form.get(field)) };
      }),
    ...tools
      .filter(({ place }) => isSet(place))
      .map(({ place, mostIs }) => {
        const setting = settingSchema
          .optional()
          .parse(form.get(fieldOf(place)) || undefined);
        return { ...place, setting: setting && withinMost(setting, mostIs) };
      }),
  ];
}

/** Undefined when the form isn't about it. */
export const readToolList = (form: FormData) =>
  form.has("toolList")
    ? z.enum(["auto", "all", "search"]).parse(form.get("toolList"))
    : undefined;

const toolItems = (
  service: PermissionItem["service"],
  tools: readonly Tool[],
): PermissionItem["tools"] =>
  tools.map((tool) => ({
    name: tool.name,
    startsOff: tool.startsOff,
    fromApi: tool.fromApi,
    mostIs: tool.fromApi?.mostIs ?? tool.mostIs,
    title: tool.title ?? titleOf(service, tool.name),
    column: columnOf(tool),
    careful: tool.careful,
  }));

/** One connector, or each of Google's three. */
export const itemsFor = ({
  connector,
  isConnected,
}: Pick<Entry, "connector" | "isConnected">): PermissionItem[] => {
  const { service, group, readsShow, permissionNote } = connector;
  const notes = [
    ...(isConnected ? [] : ["Not connected yet"]),
    ...(readsShow ? [`Reads show ${readsShow}`] : []),
    ...(permissionNote ? [permissionNote] : []),
  ];
  return partsOf(connector).map((part) => ({
    ...{
      id: part.id,
      label: part.label,
      service,
      group,
      notes,
      isAvailable: isConnected,
    },
    tools: toolItems(service, part.tools),
  }));
};

/** The parts of Agent Tools itself. They're always there, so none has to be connected. */
const ownItems = (): PermissionItem[] =>
  [...ownToolboxes, ...machineToolboxes].flatMap((toolbox) => {
    const { service, icon, readsShow, writesChange } = toolbox;
    return partsOf(toolbox).map((part) => ({
      ...{
        id: part.id,
        label: part.label,
        service,
        icon,
        machineOnly: machineToolboxes.includes(toolbox),
      },
      group: "own" as const,
      notes: [
        ...(readsShow ? [`Reads show ${readsShow}`] : []),
        ...(writesChange ? [`Writes change ${writesChange}`] : []),
      ],
      tools: toolItems(service, part.tools),
    }));
  });

/** Everything with two columns of its own, in the order of the pages. */
export const itemsOf = (entries: readonly Entry[]): PermissionItem[] => [
  ...ownItems(),
  ...Object.keys(GROUPS).flatMap((group) =>
    entries
      .filter(({ connector }) => connector.group === group)
      .filter(({ connector }) => connector.tools.length > 0 || connector.api)
      .flatMap(itemsFor),
  ),
];

/** The saved permissions page shows both catalogs in the same tool rows. */
export async function agentPermissionItems(entries: readonly Entry[]) {
  const catalogs = new Map<string, Awaited<ReturnType<typeof loadApi>> | null>(
    await Promise.all(
      entries.map(
        async ({ connector }) =>
          [
            connector.service,
            await loadApi(connector)?.catch(() => null),
          ] as const,
      ),
    ),
  );
  return itemsOf(entries).map((item): PermissionItem => {
    if (item.group === "own") return item;
    const loaded = catalogs.get(item.service);
    if (loaded === null) return { ...item, apiUnavailable: true };
    if (!loaded) return item;
    const generated = loaded.tools.filter((tool) =>
      tool.fromApi?.group.startsWith(`${item.id}/`),
    );
    return {
      ...item,
      apiVersion: loaded.api.update,
      tools: [...item.tools, ...toolItems(item.service, generated)],
    };
  });
}
