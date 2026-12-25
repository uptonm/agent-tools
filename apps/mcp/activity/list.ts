import { ToolError } from "@agent-tools/internal";
import { findToolIn } from "../calls/run-tool";
import { listCalls, type Outcome } from "../db/activity";
import { findAgentsBy } from "../db/agents";
import { tidyRequests } from "../db/approvals";
import { toolboxes } from "../toolboxes";
import { shownInput } from "./shown-input";

export interface Asked {
  readonly agent?: string | undefined;
  readonly service?: string | undefined;
  readonly outcome?: Outcome | undefined;
  readonly since?: string | undefined;
  readonly until?: string | undefined;
  readonly limit: number;
}

/** The one agent with this name or ID, also when it's disconnected by now. Its name is its own pick, so several can have the same. */
async function agentIdOf(userId: string, agent: string): Promise<string> {
  const [match, ...others] = await findAgentsBy(userId, agent);
  if (!match) throw new ToolError("not_found", `No agent "${agent}".`);
  if (others.length > 0) {
    const all = [match, ...others].map(
      ({ id, returnsTo }) => `${id} (${returnsTo})`,
    );
    throw new ToolError(
      "ambiguous",
      `More than one agent "${agent}". Use an ID: ${all.join(", ")}.`,
    );
  }
  return match.id;
}

function toolsOf(service: string): string[] {
  const toolbox = toolboxes.find((each) => each.service === service);
  if (toolbox) return toolbox.tools.map(({ name }) => name);
  const all = toolboxes.map((each) => each.service).join(", ");
  throw new ToolError("not_found", `No service "${service}". Use: ${all}.`);
}

type Call = Awaited<ReturnType<typeof listCalls>>[number];

/**
 * One call, as an agent gets it. Of an error only its code: the text can quote
 * a service that this agent may not read, and the owner has it on the page. A
 * name that isn't a tool's, and what a refused call was made with, is only
 * something that somebody without any permission wrote.
 */
function entryOf(call: Call) {
  const { toolbox, tool } = findToolIn(toolboxes, call.tool) ?? {};
  const input =
    call.errorCode === "not_allowed" ? {} : shownInput(tool, call.input);
  return {
    id: call.id,
    at: call.createdAt.toISOString(),
    ...(call.agentId
      ? {
          agent: call.agent,
          agentId: call.agentId,
          agentAddress: call.agentReturnsTo,
        }
      : { machine: call.machine }),
    ...(call.via && { via: call.via }),
    ...(toolbox && { service: toolbox.service }),
    tool: tool?.name ?? "an unknown tool",
    ...(Object.keys(input).length > 0 && { input }),
    outcome: call.outcome,
    ...(call.outcome === "failed" && { error: call.errorCode }),
    ...(call.approvalId && {
      request: call.approvalId,
      requestStatus: call.approval,
    }),
  };
}

/** What agents and machines did for this user, the newest first. */
export async function listActivity(userId: string, asked: Asked) {
  const { agent, service, outcome, since, until, limit } = asked;
  const of = service === undefined ? undefined : toolsOf(service);
  const agentId =
    agent === undefined ? undefined : await agentIdOf(userId, agent);
  // One whose time has run out doesn't wait any more.
  await tidyRequests();
  const calls = await listCalls(userId, {
    ...{ of, agentId, outcome },
    since: since === undefined ? undefined : new Date(since),
    until: until === undefined ? undefined : new Date(until),
    // One more, to know whether there are more.
    most: limit + 1,
  });
  return {
    activity: calls.slice(0, limit).map(entryOf),
    hasMore: calls.length > limit,
  };
}
