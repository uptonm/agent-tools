import { type Tool, type ToolContext, ToolError } from "@agent-tools/internal";
import { apiNamed } from "../access/api-catalog";
import {
  DELEGATED_ANSWER_TOOL,
  UPDATE,
  WITHDRAW,
  WITHDRAW_FOR_OWNER,
} from "../approvals/delegation";
import { SHARE_ARTIFACT } from "../artifacts/tool-names";
import type { AgentCaller } from "../auth/caller";
import { claimRun, START_PENDING, workerRunFor } from "../db/queue";
import { callOnHomeBox } from "../home-box/call";
import { GET_SKILL, TASK_EDITS } from "../queue/tool-names";
import { titleOf } from "../services/words";
import {
  type AnyToolbox,
  isOwn,
  machineToolboxes,
  ownToolboxes,
  toolboxes,
} from "../toolboxes";
import { connectedConnectors } from "./connected";
import { notificationsContext } from "./github-notifications";
import { offeredConnectors } from "./offered";
import { markOutside } from "./outside-text";
import { type CalledBy, ownContext, toolContext } from "./tool-context";

export interface FoundTool {
  readonly toolbox: AnyToolbox & { readonly apiTools?: readonly Tool[] };
  readonly tool: Tool;
}

export function findToolIn(
  toolboxes: readonly AnyToolbox[],
  name: string,
): FoundTool | undefined {
  for (const toolbox of toolboxes) {
    const extra =
      "apiTools" in toolbox
        ? (toolbox as { apiTools?: readonly Tool[] }).apiTools
        : undefined;
    const tool =
      toolbox.tools.find((each) => each.name === name) ??
      extra?.find((each) => each.name === name);
    if (tool) return { toolbox, tool };
  }
}

/** A handmade tool, or an API tool loaded from its connector. */
export async function findShownTool(
  name: string,
): Promise<FoundTool | undefined> {
  const handmade = findToolIn(toolboxes, name);
  if (handmade) return handmade;
  const api = await apiNamed(toolboxes, name);
  const tool = api?.byName.get(name);
  return tool && api ? { toolbox: api.toolbox, tool } : undefined;
}

/** An API tool's own title; a handmade tool keeps the words from its name. */
export async function titleShown(service: string, name: string) {
  const found = await findShownTool(name);
  if (found?.tool.fromApi) return found.tool.title;
  return titleOf(service as Parameters<typeof titleOf>[0], name);
}

/** What this user can have tools of: the connectors that this server offers them, and every part of Agent Tools itself. */
export const offeredToolboxes = async (
  userId: string,
): Promise<readonly AnyToolbox[]> => [
  ...(await offeredConnectors(userId)),
  ...ownToolboxes,
  ...machineToolboxes,
];

/** Finds a tool of what this user can have. */
export async function findTool(
  userId: string,
  name: string,
): Promise<FoundTool | undefined> {
  const boxes = await offeredToolboxes(userId);
  const api = await apiNamed(boxes, name);
  if (!api) return findToolIn(boxes, name);
  const tool = api.byName.get(name);
  return tool && { tool, toolbox: api.toolbox };
}

/**
 * Runs a tool and marks its answer. Only for callTool, and for what the owner
 * approved. `answer` is their yes to the service's own question about this
 * exact call.
 */
export async function runTool(
  caller: CalledBy,
  { toolbox, tool }: FoundTool,
  input: unknown,
  options?: {
    answer?: ToolContext["answer"];
    approvedConnection?: string;
    dispatchedWith?: (mode: string) => void;
    execution?: ToolContext["execution"];
  },
): Promise<unknown> {
  const { userId } = caller;
  if (tool.mostIs === "ask" && options?.approvedConnection === undefined) {
    tool.check(input);
    throw new ToolError(
      "not_allowed",
      "The owner has to approve this call in Approvals.",
    );
  }
  if (isOwn(toolbox)) {
    const answered = await tool.run(input, {
      ...ownContext(caller),
      ...((tool.name === DELEGATED_ANSWER_TOOL ||
        tool.name === UPDATE ||
        tool.name === WITHDRAW ||
        tool.name === WITHDRAW_FOR_OWNER ||
        tool.name === SHARE_ARTIFACT ||
        TASK_EDITS.includes(tool.name)) &&
        options?.execution && {
          execution: options.execution,
        }),
      ...(tool.mostIs === "ask" &&
        options?.approvedConnection !== undefined && {
          approvedConnection: options.approvedConnection,
        }),
    });
    // A skill is what the owner tells agents to do, in words that they
    // accepted. Nobody else's are in it, and marked as data it wouldn't count.
    return tool.name === GET_SKILL ? answered : markOutside(answered);
  }
  if (tool.readsOnHomeConnection) {
    tool.check(input);
    const connected = await connectedConnectors(userId);
    if (!connected.some(({ service }) => service === toolbox.service)) {
      throw new ToolError(
        "missing_key",
        `${toolbox.label} isn't connected. Connect it on the Connectors page.`,
      );
    }
  }
  const output =
    !tool.fromApi &&
    (toolbox.runsOn === "home-box" || tool.readsOnHomeConnection)
      ? await callOnHomeBox(userId, toolbox, tool, input)
      : await tool.run(input, {
          ...toolContext(userId, toolbox),
          ...(toolbox.service === "github" && {
            ...(await notificationsContext(
              userId,
              tool,
              options?.approvedConnection,
            )),
            ...(options?.dispatchedWith && {
              dispatchedWith: options.dispatchedWith,
            }),
          }),
          ...(options?.answer && { answer: options.answer }),
        });
  return markOutside(output);
}

/** Only a successful spec read can claim a run. Recheck before its answer leaves the server. */
export async function runWorkerSpec(
  agent: AgentCaller,
  found: FoundTool,
  input: unknown,
  runId: string,
): Promise<unknown> {
  const { userId, agentId } = agent;
  const run = await workerRunFor(userId, agentId, runId);
  const unavailable = "This sign-in no longer has that active queue run.";
  if (!run) throw new ToolError("not_allowed", unavailable);
  if (run.state === "waits") throw new ToolError("upstream", START_PENDING);
  const output = await runTool(agent, found, input);
  if (!(await claimRun(userId, runId, agentId, true))) {
    throw new ToolError("not_allowed", unavailable);
  }
  return output;
}
