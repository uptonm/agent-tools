import { isStopped, mayCall } from "../access/may-call";
import { findShownTool } from "../calls/run-tool";
import { findAgent } from "../db/agents";
import { DELEGATED_ANSWER_TOOL } from "./delegation";

/** The owner can let an agent see what the owner would decide on, even on Ask. */
export async function maySeeApprovalPreview(userId: string, agentId?: string) {
  if (!agentId) return false;
  const [caller, found] = await Promise.all([
    findAgent(userId, agentId),
    findShownTool(DELEGATED_ANSWER_TOOL),
  ]);
  return Boolean(
    caller &&
      found &&
      !isStopped(caller) &&
      mayCall(caller, found.toolbox, found.tool) !== "refuse",
  );
}
