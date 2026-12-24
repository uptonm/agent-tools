import { connectors } from "@agent-tools/catalog";
import {
  type Connector,
  type Level,
  type Part,
  type PartId,
  partsOf,
} from "@agent-tools/internal";
import { z } from "zod";
import type { listAgents } from "../../../db/agents";
import type { Option } from "../../../design/choice";
import { MANY_TOOLS, type ToolList } from "../../../tool-list";

export type Agent = Awaited<ReturnType<typeof listAgents>>[number];

/** From the least to the most. */
export const LEVELS: (Option & { value: Level })[] = [
  { value: "off", label: "Off", about: "Can't use it" },
  { value: "read", label: "Read", about: "Looks only" },
  { value: "ask", label: "Ask me", about: "Asks before any change" },
  { value: "allow", label: "Allow", about: "Looks and changes" },
];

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

/** The tools that Allow doesn't cover. */
export const alwaysAskIn = ({ tools }: Pick<Part, "tools">) =>
  tools.filter(({ alwaysAsks }) => alwaysAsks);

/** The levels to choose from, and what each means for these tools. */
export function levelsFor(part: Part): (Option & { value: Level })[] {
  const asking = alwaysAskIn(part);
  const isPrivate = asking.some(({ effect }) => effect === "read");
  const abouts: Partial<Record<Level, string>> = {
    ...(isPrivate && {
      read: "Looks, and asks before some of it",
      ask: "Asks before any change, and some looks",
    }),
    ...(asking.length > 0 && { allow: "Asks before some of it" }),
  };
  return LEVELS.map((level) => ({
    ...level,
    about: abouts[level.value] ?? level.about,
  }));
}

export const levelOf = ({ levels }: Agent, { id }: Part): Level =>
  levels.get(id) ?? "off";

/** The levels that the form names. Throws for anything it doesn't offer. */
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

/** What a new agent gets at each level, the most first. */
export function defaultsOf(connectors: readonly Connector[]) {
  return LEVELS.toReversed().flatMap(({ value, about }) => {
    const names = connectors
      .flatMap(partsOf)
      .filter(({ startsWith }) => startsWith === value)
      .map(({ label }) => label);
    return names.length > 0 ? [{ about, names }] : [];
  });
}
