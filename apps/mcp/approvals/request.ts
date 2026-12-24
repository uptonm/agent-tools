import { readFields, type Tool, ToolError } from "@agent-tools/internal";
import type { AgentCaller } from "../auth/caller";
import {
  type AskedCall,
  findRequestFor,
  HOURS_TO_DECIDE,
  saveRequest,
  tidyRequests,
} from "../db/approvals";
import type { FoundTool } from "../run-tool";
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
    `The owner has to read this before they approve it, and ${length} characters are too many. The limit is ${MOST_CHARACTERS}. Nothing was changed.`,
  );
}

/**
 * Saves a confirmed call for the owner to decide about. Nothing runs. Throws
 * when the call can't work anyway, so the owner only sees what they can approve.
 */
export async function requestApproval(
  { userId, agentId }: AgentCaller,
  { connector, tool }: FoundTool,
  rawInput: unknown,
): Promise<{ id: string; message: string }> {
  tool.check(rawInput);
  // From here on, there's only what the tool makes of it: that's saved, shown, compared and run.
  const input = tool.clean(rawInput);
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
  let request = await findRequestFor(call);
  if (!request) {
    await readFields(service, fields, toolContext(userId, connector));
    await describeCall(userId, { connector, tool }, input);
    request = await saveRequest(call);
  }
  if (!request) {
    throw new ToolError(
      "rate_limited",
      "The owner still has too many of your requests to decide about, so this one wasn't saved. Nothing was changed. Wait until they have decided.",
    );
  }
  const { id, status } = request;
  const getAnswer = `call ${ANSWER_TOOL.name} with request "${id}"`;
  return {
    id,
    message:
      status === "waiting"
        ? `The owner has to approve this first. Nothing was changed yet. To get the answer, ${getAnswer}. They have ${HOURS_TO_DECIDE} hours and may take a while, so tell them it's waiting, and check again later. Don't send this call again.`
        : `You sent this same call before, and the owner has decided. To get the answer, ${getAnswer}. Don't send this call again.`,
  };
}
