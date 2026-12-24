import {
  readFields,
  ServiceAsks,
  type Tool,
  ToolError,
} from "@agent-tools/internal";
import type { AgentCaller } from "../auth/caller";
import {
  type AskedCall,
  findRequestFor,
  HOURS_TO_DECIDE,
  saveRequest,
  tidyRequests,
} from "../db/approvals";
import type { ApprovalStatus } from "../db/schema";
import { type FoundTool, runTool } from "../run-tool";
import { toolContext } from "../tool-context";
import { ANSWER_TOOL } from "./answer";
import { connectionVersion } from "./connection-version";
import { describeCall } from "./describe-call";
import { isFileInput } from "./file-input";

/** What somebody can still read on a phone before they decide. Files don't count: the page offers those as a download. */
const MOST_CHARACTERS = 20_000;

/** Refuses what the owner couldn't read, because nobody should approve that. */
function checkLength({ inputSchema }: Tool, input: unknown): void {
  const text = Object.entries(Object(input))
    .filter(([name]) => !isFileInput(inputSchema, name))
    .map(([, value]) => String(value));
  const length = text.join("").length;
  if (length <= MOST_CHARACTERS) return;
  throw new ToolError(
    "invalid_input",
    `The owner has to read this before they approve it, and ${length} characters are too many. The limit is ${MOST_CHARACTERS}. It didn't run.`,
  );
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

const orTooMany = (saved: SavedCall | undefined): SavedCall => {
  if (saved) return saved;
  throw new ToolError(
    "rate_limited",
    "The owner still has too many of your requests to decide about, so this one wasn't saved and didn't run. Wait until they have decided.",
  );
};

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
  return toAnswer(orTooMany(await saveRequest(call)));
}

const MAY_HAVE_RUN: ApprovalStatus[] = ["running", "done", "unknown"];

/**
 * Runs a confirmed call that the agent may make without asking. If the service
 * itself asks the owner about it, it's saved for them like any other. Until
 * the agent has the answer to that one, the same call isn't made again: their
 * yes could let both through.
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
  if (same && (same.isAsked || MAY_HAVE_RUN.includes(same.status))) {
    return { request: toAnswer(same) };
  }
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
    return { request: toAnswer(orTooMany(await saveRequest(call, error))) };
  }
}
