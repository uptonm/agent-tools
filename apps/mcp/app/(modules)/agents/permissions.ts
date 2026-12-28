import {
  columnOf,
  type OwnPart,
  partsOf,
  type Tool,
} from "@agent-tools/internal";
import { z } from "zod";
import { loadApi } from "../../../access/api-catalog";
import {
  type Change,
  type Place,
  withinMost,
} from "../../../access/permissions";
import { MANY_TOOLS, type ToolList } from "../../../access/tool-list";
import {
  appCredential,
  credentialFor,
} from "../../../calls/github-credentials";
import type { Entry } from "../../../connectors/entries";
import type { listAgents } from "../../../db/agents";
import type { Option } from "../../../design/choice";
import { AGENTS, MODULES, NOTIFICATIONS } from "../../../frame/modules";
import { GROUPS } from "../../../services/groups";
import { titleOf } from "../../../services/words";
import { machineToolboxes, ownToolboxes, toolboxes } from "../../../toolboxes";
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

export const toolItems = (
  service: PermissionItem["service"],
  tools: readonly Tool[],
): PermissionItem["tools"] =>
  tools.map((tool) => ({
    name: tool.name,
    startsOff: tool.startsOff,
    fromApi: tool.fromApi,
    groupLabel: tool.apiDetails?.groupLabel,
    githubCredential: tool.githubCredential,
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

/** Match the sidebar without changing service IDs, tool names or where tools run. */
const navigation = [...MODULES, NOTIFICATIONS];
function destination(service: OwnPart) {
  if (service === "self") return AGENTS;
  if (service === "messages") return NOTIFICATIONS;
  const destinationPath =
    service === "home" ? "/home-connection" : `/${service}`;
  return navigation.find(({ path }) => path === destinationPath);
}

const placement: Partial<
  Record<
    OwnPart,
    {
      group: PermissionItem["group"];
      icon?: string;
      label?: string;
    }
  >
> = {
  graphite: { group: "work" },
  artifacts: {
    group: "infrastructure",
    label: "Artifact storage",
    icon: "database",
  },
  messages: { group: "own", label: "Messages" },
  self: { group: "own", label: "Agent profile and access" },
  tts: { group: "home", icon: "mic" },
};

/** The parts of Agent Tools itself. They're always there, so none has to be connected. */
const ownItems = (): PermissionItem[] =>
  [...ownToolboxes, ...machineToolboxes]
    .map((toolbox) => {
      const page = destination(toolbox.service);
      return {
        toolbox,
        page,
        order: page ? navigation.indexOf(page) : navigation.length,
      };
    })
    .sort((a, b) => a.order - b.order)
    .flatMap(({ toolbox, page }) => {
      const { service, readsShow, writesChange } = toolbox;
      const override = placement[service];
      return partsOf(toolbox).map((part) => ({
        ...{
          id: part.id,
          label: override?.label ?? page?.label ?? part.label,
          service,
          icon: override?.icon ?? page?.icon ?? toolbox.icon,
          machineOnly: machineToolboxes.includes(toolbox),
        },
        group: override?.group ?? "own",
        notes: [
          ...(readsShow ? [`Reads show ${readsShow}`] : []),
          ...(writesChange ? [`Writes change ${writesChange}`] : []),
        ],
        tools: toolItems(service, part.tools),
      }));
    });

const connectorsInOrder = (entries: readonly Entry[]) =>
  Object.keys(GROUPS).flatMap((group) =>
    entries
      .filter(({ connector }) => connector.group === group)
      .filter(({ connector }) => connector.tools.length > 0 || connector.api),
  );

/** Presets only set the standard tool columns. */
export const itemsOf = (entries: readonly Entry[]): PermissionItem[] => [
  ...ownItems(),
  ...connectorsInOrder(entries).flatMap(itemsFor),
];

/** Both sides of a saved agent–connector pair show the same catalog. */
export async function connectorPermissionItems(
  entry: Pick<Entry, "connector" | "isConnected" | "notifications">,
): Promise<PermissionItem[]> {
  const loaded = await loadApi(entry.connector)?.catch(() => null);
  const { notifications } = entry;
  const app = appCredential(entry.isConnected);
  return itemsFor(entry).map((item) => {
    const standard = notifications
      ? item.tools.map((tool) => ({ ...tool, githubCredential: app }))
      : item.tools;
    if (loaded === null)
      return { ...item, tools: standard, apiUnavailable: true };
    if (!loaded) return { ...item, tools: standard };
    const generated = loaded.tools.filter((tool) =>
      tool.fromApi?.group.startsWith(`${item.id}/`),
    );
    return {
      ...item,
      apiVersion: loaded.api.update,
      tools: [
        ...standard,
        ...toolItems(
          item.service,
          notifications
            ? generated.map((tool) => ({
                ...tool,
                githubCredential: credentialFor(tool, app, notifications),
              }))
            : generated,
        ),
      ],
    };
  });
}

export async function agentPermissionItems(entries: readonly Entry[]) {
  const rows = await Promise.all(
    connectorsInOrder(entries).map(connectorPermissionItems),
  );
  return [...ownItems(), ...rows.flat()];
}
