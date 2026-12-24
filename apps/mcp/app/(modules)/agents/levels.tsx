import { connectors } from "@agent-tools/catalog";
import {
  type Connector,
  type Level,
  type Part,
  type PartId,
  partsOf,
} from "@agent-tools/internal";
import { z } from "zod";
import type { Levels } from "../../../may-call";
import { MANY_TOOLS, type ToolList } from "../../../tool-list";

const LEVELS: Record<Level, { name: string; means: string }> = {
  off: { name: "Off", means: "can't use it" },
  read: { name: "Read", means: "looks only" },
  ask: { name: "Ask me", means: "looks, and asks before any change" },
  allow: { name: "Allow", means: "looks and changes" },
};

const TOOL_LISTS: Record<ToolList, string> = {
  auto: `Automatic: a search once there are more than ${MANY_TOOLS}`,
  all: "Every tool",
  search: "A search, and a way to call what it finds",
};

/** What the form says about each part. Throws for anything it doesn't offer. */
export function readLevels(form: FormData): [PartId, Level][] {
  return connectors
    .flatMap(partsOf)
    .filter(({ id }) => form.has(id))
    .map(({ id }) => {
      const level = String(form.get(id));
      if (!Object.hasOwn(LEVELS, level)) {
        throw new Error(`${level} is not a level.`);
      }
      return [id, level as Level];
    });
}

export const readToolList = (form: FormData) =>
  z.enum(["auto", "all", "search"]).parse(form.get("toolList"));

const nameOf = ({ service, label }: Connector, part: Part) =>
  part.id === service ? label : `${label}, ${part.label}`;

/** The tools that Allow doesn't cover. */
function AlwaysAsks({ parts }: { parts: readonly Part[] }) {
  const names = parts
    .flatMap(({ tools }) => tools)
    .filter(({ alwaysAsks }) => alwaysAsks)
    .map(({ name }) => name);
  if (names.length === 0) return null;
  return (
    <details>
      <summary>
        {names.length} always {names.length === 1 ? "asks" : "ask"} you first,
        also on Allow
      </summary>
      <code>{names.join(", ")}</code>
    </details>
  );
}

/** Which parts of these connectors a new agent gets at each level, the most first. */
function defaultsOf(connectors: readonly Connector[]) {
  const all = connectors.flatMap((connector) =>
    partsOf(connector).map((part) => ({ part, name: nameOf(connector, part) })),
  );
  return (["allow", "ask", "read", "off"] as const)
    .map((level) => ({
      ...LEVELS[level],
      parts: all
        .filter(({ part }) => part.startsWith === level)
        .map(({ name }) => name)
        .join("; "),
    }))
    .filter(({ parts }) => parts !== "");
}

/** What an agent gets when the owner allows it, or goes back to the defaults. */
export function Defaults({
  offered,
  connected,
}: {
  offered: readonly Connector[];
  connected: readonly Connector[];
}) {
  const later = defaultsOf(
    offered.filter(
      ({ service }) => !connected.some((each) => each.service === service),
    ),
  );
  return (
    <>
      <ul>
        {defaultsOf(connected).map(({ name, means, parts }) => (
          <li key={name}>
            <strong>
              {name}: {means}
            </strong>
            <br />
            {parts}
          </li>
        ))}
      </ul>
      <AlwaysAsks parts={connected.flatMap(partsOf)} />
      {later.length > 0 && (
        <p>
          <small>
            Once you connect them:{" "}
            {later.map(({ name, parts }) => `${name} for ${parts}`).join(". ")}.
          </small>
        </p>
      )}
    </>
  );
}

interface Props {
  agentId: string;
  levels: Levels;
  toolList: ToolList;
  offered: readonly Connector[];
  connected: readonly Connector[];
  save(form: FormData): Promise<void>;
}

/** What one agent may do with each part of each service, and how it gets to its tools. */
export function LevelsForm({
  agentId,
  levels,
  toolList,
  offered,
  connected,
  save,
}: Props) {
  return (
    <form action={save}>
      <input type="hidden" name="id" value={agentId} />
      {offered.map((connector) =>
        partsOf(connector).map((part) => (
          <div key={part.id}>
            <label>
              {nameOf(connector, part)}{" "}
              <select
                name={part.id}
                defaultValue={levels.get(part.id) ?? "off"}
              >
                {Object.entries(LEVELS).map(([level, { name, means }]) => (
                  <option key={level} value={level}>
                    {`${name}: ${means}`}
                  </option>
                ))}
              </select>
            </label>{" "}
            {!connected.some(
              ({ service }) => service === connector.service,
            ) && <small>Not connected</small>}
            <AlwaysAsks parts={[part]} />
          </div>
        )),
      )}
      <p>
        <label>
          What its list of tools has{" "}
          <select name="toolList" defaultValue={toolList}>
            {Object.entries(TOOL_LISTS).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>{" "}
        <small>
          Doesn't change what it may do. With many tools, an agent gets slower
          and picks the wrong one more often.
        </small>
      </p>
      <button type="submit">Save</button>
    </form>
  );
}
