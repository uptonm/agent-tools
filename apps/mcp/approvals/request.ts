import {
  readFields,
  ServiceAsks,
  type Tool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import {
  confirmedAccess,
  REQUEST_ACCESS,
  requestedChange,
} from "../access/requested";
import type { AgentCaller } from "../auth/caller";
import { notificationsContext } from "../calls/github-notifications";
import { type FoundTool, findTool, runTool } from "../calls/run-tool";
import { toolContext } from "../calls/tool-context";
import {
  type AskedCall,
  findRequestFor,
  HOURS_TO_DECIDE,
  saveRequest,
  tidyRequests,
} from "../db/approvals";
import { type AnyToolbox, isOwn } from "../toolboxes";
import { ANSWER_TOOL } from "./answer";
import { connectionVersion } from "./connection-version";
import { describeCall, isForOwnerFirst } from "./describe-call";
import { isFileInput } from "./file-input";
import { refuseUnreadable } from "./readable";
import { tellOwner } from "./tell-owner";

/** Files don't count: the page offers those as a download. */
function checkLength(
  { inputSchema, approvesLocalOutput, localChangePreview }: Tool,
  input: unknown,
): void {
  const text = Object.entries(Object(input))
    .filter(
      ([name]) =>
        !((approvesLocalOutput || localChangePreview) && name === "snapshot") &&
        !isFileInput(inputSchema, name),
    )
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
        : `You sent this same call before, and it has been decided. To get the answer, ${getAnswer}. Don't send this call again.`,
  };
}

/** The owner hears about it once it's saved, and the agent doesn't wait for that. */
async function save(
  call: AskedCall,
  toolbox: AnyToolbox,
  asks?: ServiceAsks,
): Promise<SavedAnswer> {
  const saved = await saveRequest(call, asks);
  if (!saved) {
    throw new ToolError(
      "rate_limited",
      "The owner still has too many of your requests to decide about, so this one wasn't saved and didn't run. Wait until they have decided.",
    );
  }
  if (saved.isNew) tellOwner(call.userId, saved.id, toolbox);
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
 * Only where that would tell the agent something before their yes, it's saved
 * all the same, and their page says why it can't be approved.
 */
export async function requestApproval(
  agent: AgentCaller,
  { toolbox, tool }: FoundTool,
  rawInput: unknown,
  workerRunId?: string,
): Promise<SavedAnswer> {
  const { userId, agentId } = agent;
  const input = cleanInput(tool, rawInput);
  checkLength(tool, input);
  await tidyRequests();
  const { service } = toolbox;
  const connection = await connectionVersion(
    userId,
    service,
    tool.fromApi?.since,
    tool.name,
  );
  if (service === "github")
    await notificationsContext(userId, tool, connection);
  const call: AskedCall = {
    userId,
    agentId,
    service,
    tool: tool.name,
    workerRunId,
    input,
    connection,
  };
  const same = await findRequestFor(call);
  if (same) return toAnswer(same);
  // A part of Agent Tools itself has no keys that could be missing.
  if (!isOwn(toolbox)) {
    const { service, fields } = toolbox;
    await readFields(service, fields, toolContext(userId, toolbox));
  }
  const found = { toolbox, tool };
  if (!isForOwnerFirst(found)) await describeCall(agent, found, input);
  if (tool.name === REQUEST_ACCESS) {
    const values = confirmedAccess.parse(input);
    const target = await findTool(userId, values.tool);
    const plan = target && requestedChange(agent.permissions, target, values);
    if (!plan)
      throw new ToolError(
        "invalid_input",
        "Choose a higher permitted access level.",
      );
    return save({ ...call, connection: plan.version }, toolbox);
  }
  return save(call, toolbox);
}

/**
 * Runs a confirmed write that the agent may make without asking. If the service
 * itself asks the owner about it, it's saved for them like any other. Until
 * the agent has the answer to a request, the same call isn't made again: the
 * owner's yes could let both through, also to one from before the agent was on
 * Allow. And their no still counts.
 */
export async function runUnlessAsked(
  agent: AgentCaller,
  found: FoundTool,
  rawInput: unknown,
  workerRunId?: string,
  execution?: ToolContext["execution"],
  dispatchedWith?: (mode: string) => void,
): Promise<{ output: unknown } | { request: SavedAnswer }> {
  const { userId, agentId } = agent;
  const { toolbox, tool } = found;
  const { service } = toolbox;
  const isAtHome = !isOwn(toolbox) && toolbox.runsOn === "home-box";
  const input = cleanInput(tool, rawInput);
  const [same, connection] = await Promise.all([
    findRequestFor({ userId, agentId, tool: tool.name, input, workerRunId }),
    // Before it runs, so that a question about one account is never answered for another.
    // None comes from a device at home, and a light shouldn't wait for this.
    isAtHome
      ? undefined
      : connectionVersion(userId, service, tool.fromApi?.since, tool.name),
  ]);
  if (same) return { request: toAnswer(same) };
  try {
    return {
      output: await runTool(agent, found, rawInput, {
        execution,
        ...(dispatchedWith && { dispatchedWith }),
      }),
    };
  } catch (error) {
    if (!(error instanceof ServiceAsks) || !connection) throw error;
    checkLength(tool, input);
    await tidyRequests();
    const call = {
      userId,
      agentId,
      service,
      tool: tool.name,
      workerRunId,
      input,
      connection,
    };
    return { request: await save(call, toolbox, error) };
  }
}
