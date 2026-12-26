import { type ToolContext, ToolError } from "@agent-tools/internal";
import { mayCall } from "../access/may-call";
import { findToolIn } from "../calls/run-tool";
import { listCalls, type Outcome, placeOf } from "../db/activity";
import { findAgent, findAgentsBy } from "../db/agents";
import { toolboxes } from "../toolboxes";
import { LIST_ACTIVITY } from "./name";
import { shownInput } from "./shown-input";

const NO_WORDS =
  "The names and the inputs are left out, because the owner approves this call by call and hasn't read them. On Allow, they're there.";

/**
 * Whether the caller gets words that other agents wrote. Only the owner can
 * give those away, on Allow. A yes to a single call doesn't: its page can't
 * show what will be in the answer.
 */
async function getsWords({ userId, calledBy }: ToolContext): Promise<boolean> {
  if (!calledBy) return false;
  if (!("agentId" in calledBy)) return true;
  const agent = await findAgent(userId, calledBy.agentId);
  const found = findToolIn(toolboxes, LIST_ACTIVITY);
  return (
    agent !== undefined &&
    found !== undefined &&
    mayCall(agent, found.toolbox, found.tool) === "run"
  );
}

export interface Asked {
  readonly agent?: string | undefined;
  readonly service?: string | undefined;
  readonly outcome?: Outcome | undefined;
  readonly since?: string | undefined;
  readonly before?: string | undefined;
  readonly limit: number;
}

/** The one agent with this name or ID, also when it's disconnected by now. Its name is its own pick, so several can have the same. */
async function agentIdOf(
  userId: string,
  agent: string,
  withWords: boolean,
): Promise<string> {
  const [match, ...others] = await findAgentsBy(userId, agent);
  if (!match) throw new ToolError("not_found", `No agent "${agent}".`);
  if (others.length > 0) {
    const all = [match, ...others].map(({ id, returnsTo }) =>
      withWords ? `${id} (${returnsTo})` : id,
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
 * something that somebody without any permission wrote. Without `withWords`,
 * all that's left is what Agent Tools itself wrote.
 */
function entryOf(call: Call, withWords: boolean) {
  const { toolbox, tool } = findToolIn(toolboxes, call.tool) ?? {};
  const input =
    withWords && call.errorCode !== "not_allowed"
      ? shownInput(tool, call.input)
      : {};
  return {
    id: call.id,
    at: call.createdAt.toISOString(),
    ...(call.agentId
      ? {
          agentId: call.agentId,
          ...(withWords && {
            agent: call.agent,
            agentAddress: call.agentReturnsTo,
          }),
        }
      : {
          machineId: call.machineId,
          ...(withWords && { machine: call.machine }),
        }),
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

async function placeAfter(userId: string, id: string) {
  const place = await placeOf(userId, id);
  if (place) return place;
  throw new ToolError(
    "not_found",
    `No entry ${id}. If it was there before, it's older than 30 days by now, and so is everything before it.`,
  );
}

/** What agents and machines did for this user, the newest first. It changes nothing, not even a request whose time is over. */
export async function listActivity(context: ToolContext, asked: Asked) {
  const { userId } = context;
  const { agent, service, outcome, since, before, limit } = asked;
  const withWords = await getsWords(context);
  const of = service === undefined ? undefined : toolsOf(service);
  const agentId =
    agent === undefined ? undefined : await agentIdOf(userId, agent, withWords);
  const calls = await listCalls(userId, {
    ...{ of, agentId, outcome },
    since: since === undefined ? undefined : new Date(since),
    after: before === undefined ? undefined : await placeAfter(userId, before),
    // One more, to know whether there are more.
    most: limit + 1,
  });
  return {
    activity: calls.slice(0, limit).map((call) => entryOf(call, withWords)),
    hasMore: calls.length > limit,
    ...(!withWords && { note: NO_WORDS }),
  };
}
