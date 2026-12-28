import type { Tool } from "@agent-tools/internal";
import { REVOKE_ARTIFACT_SHARE } from "../artifacts/tool-names";
import { QUEUE_CONTROLS, TASK_COMMENT_TOOLS } from "../queue/tool-names";

export const AGENTS_ONLY =
  "This tool is only for agents, and this sign-in counts as the owner. An agent with a sign-in of its own can use it, once the owner turns it on: agent-tools agent add <name>";
export const API_SEARCH_AGENTS_ONLY =
  "This sign-in counts as the owner, and API tools require an agent whose access the owner can set.";

/** Reserve these names so a machine can be refused without looking up a connector. */
export const apiServiceOf = (name: string): string | undefined =>
  /^([a-z][a-z0-9-]*)_api_/.exec(name)?.[1];

export const mayMachineCall = ({
  name,
  effect,
  fromApi,
  startsOff,
  mostIs,
  onCallingMachine,
}: Pick<Tool, "name"> &
  Partial<
    Pick<
      Tool,
      "effect" | "fromApi" | "startsOff" | "mostIs" | "onCallingMachine"
    >
  >) =>
  !onCallingMachine &&
  !name.startsWith("self_") &&
  !QUEUE_CONTROLS.includes(name) &&
  !TASK_COMMENT_TOOLS.includes(name) &&
  name !== "specs_get_proposal" &&
  !apiServiceOf(name) &&
  !fromApi &&
  !mostIs &&
  !(startsOff && effect !== "read" && name !== REVOKE_ARTIFACT_SHARE);
