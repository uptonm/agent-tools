import {
  type Connector,
  readFields,
  ServiceAsks,
  type Tool,
  ToolError,
} from "@agent-tools/internal";
import type { AgentCaller } from "../auth/caller";
import { type FoundTool, runTool } from "../calls/run-tool";
import { toolContext } from "../calls/tool-context";
import {
  type AskedCall,
  findRequestFor,
  HOURS_TO_DECIDE,
  saveRequest,
  tidyRequests,
} from "../db/approvals";
import { ANSWER_TOOL } from "./answer";
import { connectionVersion } from "./connection-version";
import { describeCall } from "./describe-call";
import { isFileInput } from "./file-input";
import { refuseUnreadable } from "./readable";
import { tellOwner } from "./tell-owner";

/** Files don't count: the page offers those as a download. */
function checkLength({ inputSchema }: Tool, input: unknown): void {
  const text = Object.entries(Object(input))
    .filter(([name]) => !isFileInput(inputSchema, name))
    .map(([, value]) => String(value));
  refuseUnreadable(text.join(""));
}

type SavedCall = NonNullable<Awaited<ReturnType<typeof saveRequest>>>;

/** The request, and what to tell the agent about it. */
interface SavedAnswer {
  readonly id: string;
  readonly message: string;
}

function toAnswer({ id, status }: SavedCall): SavedAnswer {
  const getAnswer = `call ${ANSWER_TOOL.name} with request "${id}"`;
  return {
    id,
    message:
      status === "waiting"
        ? `The owner has to approve this first, so it didn't run yet. To get the answer, ${getAnswer}. They have ${HOURS_TO_DECIDE} hours and may take a while, so tell them it's waiting, and check again later. Don't send this call again.`
        : `You sent this same call before, and the owner has decided. To get the answer, ${getAnswer}. Don't send this call again.`,
  };
}

/** The owner hears about it once it's saved, and the agent doesn't wait for that. */
async function save(
  call: AskedCall,
  connector: Connector,
  asks?: ServiceAsks,
): Promise<SavedAnswer> {
  const saved = await saveRequest(call, asks);
  if (!saved) {
    throw new ToolError(
      "rate_limited",
      "The owner still has too many of your requests to decide about, so this one wasn't saved and didn't run. Wait until they have decided.",
    );
  }
  if (saved.isNew) tellOwner(call.userId, saved.id, connector);
  return toAnswer(saved);
}

/** From here on, there's only what the tool makes of the input: that's saved, shown, compared and run. */
function cleanInput(tool: Tool, rawInput: unknown) {
  tool.check(rawInput);
  return tool.clean(rawInput);
}

/**
 * Saves a call for the owner to decide about. Nothing runs. Throws
 * when the call can't work anyway, so the owner only sees what they can approve.
 */
export async function requestApproval(
  { userId, agentId }: AgentCaller,
  { connector, tool }: FoundTool,
  rawInput: unknown,
): Promise<SavedAnswer> {
  const input = cleanInput(tool, rawInput);
  checkLength(tool, input);
  await tidyRequests();
  const { service, fields } = connector;
  const connection = await connectionVersion(userId, service);
  const call: AskedCall = {
    userId,
    agentId,
    service,
    tool: tool.name,
    input,
    connection,
  };
  const same = await findRequestFor(call);
  if (same) return toAnswer(same);
  await readFields(service, fields, toolContext(userId, connector));
  await describeCall(userId, { connector, tool }, input);
  return save(call, connector);
}

/**
 * Runs a confirmed call that the agent may make without asking. If the service
 * itself asks the owner about it, it's saved for them like any other. Until
 * the agent has the answer to a request, the same call isn't made again: the
 * owner's yes could let both through, also to one from before the agent was on
 * Allow. And their no still counts.
 */
export async function runUnlessAsked(
  { userId, agentId }: AgentCaller,
  found: FoundTool,
  rawInput: unknown,
): Promise<{ output: unknown } | { request: SavedAnswer }> {
  const { connector, tool } = found;
  const { service, runsOn } = connector;
  // No question comes from there, and a light shouldn't wait for these lookups.
  if (runsOn === "home-box") {
    return {
      output: await runTool(userId, found, rawInput, { isApproved: false }),
    };
  }
  const input = cleanInput(tool, rawInput);
  const [same, connection] = await Promise.all([
    findRequestFor({ agentId, tool: tool.name, input }),
    // Before it runs, so that a question about one account is never answered for another.
    connectionVersion(userId, service),
  ]);
  if (same) return { request: toAnswer(same) };
  try {
    return {
      output: await runTool(userId, found, rawInput, { isApproved: false }),
    };
  } catch (error) {
    if (!(error instanceof ServiceAsks)) throw error;
    checkLength(tool, input);
    await tidyRequests();
    const call = {
      userId,
      agentId,
      service,
      tool: tool.name,
      input,
      connection,
    };
    return { request: await save(call, connector, error) };
  }
}
