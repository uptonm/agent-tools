import { connectors } from "@agent-tools/catalog";
import type { Connector, Service } from "@agent-tools/internal";
import { z } from "zod";
import type { Level, Levels } from "../../../may-call";
import { MANY_TOOLS, type ToolList } from "../../../tool-list";

const LEVELS: Record<Level, string> = {
  off: "Off: can't use it",
  read: "Read: looks only",
  ask: "Ask me: asks before any change",
  allow: "Allow: looks and changes",
};

const TOOL_LISTS: Record<ToolList, string> = {
  auto: `Automatic: a search once there are more than ${MANY_TOOLS}`,
  all: "Every tool",
  search: "A search, and a way to call what it finds",
};

/** What the form says about each service. Throws for anything it doesn't offer. */
export function readLevels(form: FormData): [Service, Level][] {
  return connectors
    .filter(({ service }) => form.has(service))
    .map(({ service }) => {
      const level = String(form.get(service));
      if (!Object.hasOwn(LEVELS, level)) {
        throw new Error(`${level} is not a level.`);
      }
      return [service, level as Level];
    });
}

export const readToolList = (form: FormData) =>
  z.enum(["auto", "all", "search"]).parse(form.get("toolList"));

interface Props {
  agentId: string;
  levels: Levels;
  toolList: ToolList;
  offered: readonly Connector[];
  connected: readonly Connector[];
  save(form: FormData): Promise<void>;
}

/** What one agent may do with each service, and how it gets to its tools. */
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
      {offered.map(({ service, label }) => (
        <p key={service}>
          <label>
            {label}{" "}
            <select name={service} defaultValue={levels.get(service) ?? "off"}>
              {Object.entries(LEVELS).map(([level, text]) => (
                <option key={level} value={level}>
                  {text}
                </option>
              ))}
            </select>
          </label>{" "}
          {!connected.some((each) => each.service === service) && (
            <small>Not connected</small>
          )}
        </p>
      ))}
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
