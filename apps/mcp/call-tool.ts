import {
  NeedsApproval,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { requestApproval } from "./approvals/request";
import { attempt } from "./attempt";
import type { Caller } from "./auth/caller";
import type { Via } from "./db/schema";
import { knownName, logged } from "./log-call";
import { isWaiting, mayCall, refusalFor } from "./may-call";
import { findTool, runTool } from "./run-tool";

const isConfirmed = (input: unknown) =>
  (Object(input) as { confirm?: unknown }).confirm === true;

const notAllowed = (caller: Caller, name: string) =>
  new ToolError("not_allowed", refusalFor(caller, name));

/** The one way for a caller to use a tool, for the CLI and MCP alike, so every call is logged. */
export function callTool(
  caller: Caller,
  via: Via,
  name: string,
  input: unknown,
): Promise<ToolResult> {
  return logged(caller, via, name, input, async () => {
    let approvalId: string | undefined;
    const result = await attempt(async () => {
      const { userId } = caller;
      // The same for every name, or it could tell which services are set up here.
      if (isWaiting(caller)) throw notAllowed(caller, name);
      const found = await findTool(userId, name);
      if (!found) throw new ToolError("invalid_input", "No such tool.");
      const verdict = mayCall(caller, found.connector, found.tool);
      if (verdict === "refuse") throw notAllowed(caller, name);
      if (caller.kind !== "agent") {
        return runTool(userId, found, input, { isApproved: true });
      }
      if (verdict === "run") {
        try {
          return await runTool(userId, found, input, { isApproved: false });
        } catch (error) {
          // Nothing was changed yet, and this one call is for the owner to decide after all.
          if (!(error instanceof NeedsApproval)) throw error;
        }
      }
      if (!isConfirmed(input)) {
        // Set again, so that this can only ever be the tool's own refusal.
        const refused = { ...Object(input), confirm: false };
        return runTool(userId, found, refused, { isApproved: false });
      }
      const request = await requestApproval(caller, found, input);
      approvalId = request.id;
      throw new ToolError("approval_required", request.message);
    }, knownName(name));
    return { result, approvalId };
  });
}
