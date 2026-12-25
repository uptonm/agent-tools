import type { Tool } from "@agent-tools/internal";

export const AGENTS_ONLY =
  "This tool is only for agents that sign in through MCP, until the CLI can tell an agent from the owner.";

/** Reserve these names so a machine can be refused without looking up a connector. */
export const apiServiceOf = (name: string): string | undefined =>
  /^([a-z][a-z0-9-]*)_api_/.exec(name)?.[1];

export const mayMachineCall = ({
  name,
  effect,
  fromApi,
  startsOff,
}: Pick<Tool, "name"> &
  Partial<Pick<Tool, "effect" | "fromApi" | "startsOff">>) =>
  !apiServiceOf(name) && !fromApi && !(startsOff && effect !== "read");
