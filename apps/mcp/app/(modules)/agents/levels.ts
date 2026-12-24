import { connectors } from "@agent-tools/catalog";
import {
  type Level,
  type Part,
  type PartId,
  partsOf,
} from "@agent-tools/internal";
import { z } from "zod";
import type { listAgents } from "../../../db/agents";
import type { Option } from "../../../design/choice";
import { GROUPS } from "../../../services/groups";
import { MANY_TOOLS, type ToolList } from "../../../tool-list";
import type { Entry } from "../connectors/entries";
import type { LevelItem } from "./level-rows";
import { LEVELS } from "./level-words";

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

/** An agent that waits has no level yet, and a disconnected one none that counts. */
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

/** The levels to choose from, and what each means for these tools. */
export function levelsFor(part: Part): (Option & { value: Level })[] {
  const asking = part.tools.filter(({ alwaysAsks }) => alwaysAsks);
  const isPrivate = asking.some(({ effect }) => effect === "read");
  const abouts: Partial<Record<Level, string>> = {
    ...(isPrivate && {
      read: "Only reads, and asks before some of it",
      ask: "You approve changes, and some looks",
    }),
    ...(asking.length > 0 && {
      allow: "Changes by itself, and asks before some of it",
    }),
  };
  return LEVELS.map((level) => ({
    ...level,
    about: abouts[level.value] ?? level.about,
  }));
}

export const levelOf = ({ levels }: Agent, { id }: Part): Level =>
  levels.get(id) ?? "off";

/** The levels that the form names, for the connectors there are. Throws for a level that there isn't. */
export function readLevels(form: FormData): [PartId, Level][] {
  return connectors
    .flatMap(partsOf)
    .filter(({ id }) => form.has(id))
    .map(({ id }) => {
      const level = LEVELS.find(({ value }) => value === form.get(id));
      if (!level) throw new Error("There is no such level.");
      return [id, level.value];
    });
}

/** Undefined when the form isn't about it. */
export const readToolList = (form: FormData) =>
  form.has("toolList")
    ? z.enum(["auto", "all", "search"]).parse(form.get("toolList"))
    : undefined;

const inGroups = (entries: readonly Entry[]) =>
  Object.keys(GROUPS).flatMap((group) =>
    entries.filter(({ connector }) => connector.group === group),
  );

/** Everything with a level of its own, in the order of the pages. */
export const itemsOf = (entries: readonly Entry[]): LevelItem[] =>
  inGroups(entries).flatMap(({ connector, isConnected }) => {
    const { service, group, evenOnLook } = connector;
    const notes = [
      ...(isConnected ? [] : ["Not connected yet"]),
      ...(evenOnLook ? [`Even on Look, ${evenOnLook}`] : []),
    ];
    return partsOf(connector).map(({ id, label }) => ({
      id,
      label,
      service,
      group,
      notes,
    }));
  });
