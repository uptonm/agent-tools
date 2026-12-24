import {
  ServiceAsks,
  type TerminalQuestion,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { requestApproval, runUnlessAsked } from "./approvals/request";
import { attempt } from "./attempt";
import type { Caller } from "./auth/caller";
import type { Via } from "./db/schema";
import { knownName, logged } from "./log-call";
import { isStopped, mayCall, refusalFor } from "./may-call";
import { type FoundTool, findTool, runTool } from "./run-tool";
import {
  type Answered,
  openAnswer,
  toTerminalQuestion,
} from "./terminal-question";

const isConfirmed = (input: unknown) =>
  (Object(input) as { confirm?: unknown }).confirm === true;

const notAllowed = (caller: Caller, name: string) =>
  new ToolError("not_allowed", refusalFor(caller, name));

/**
 * The one way for a caller to use a tool, for the CLI and MCP alike, so every
 * call is logged. `answered` is what somebody said at their terminal, after
 * the same call came back with a question.
 */
export function callTool(
  caller: Caller,
  via: Via,
  name: string,
  input: unknown,
  answered?: Answered,
): Promise<ToolResult> {
  return logged(caller, via, name, input, async () => {
    let approvalId: string | undefined;
    let question: TerminalQuestion | undefined;

    /** What the agent hears instead of an answer, while its owner has to decide. */
    function waitFor(request: { id: string; message: string }): never {
      approvalId = request.id;
      throw new ToolError("approval_required", request.message);
    }

    /**
     * A service may ask the owner something before it does this. An agent's
     * owner finds that in Approvals, and a CLI has somebody in front of it.
     * Everybody else gets the question as the error that it is.
     */
    async function runFor({ userId }: Caller, found: FoundTool) {
      if (caller.kind === "agent" && isConfirmed(input)) {
        const ran = await runUnlessAsked(caller, found, input);
        return "output" in ran ? ran.output : waitFor(ran.request);
      }
      if (caller.kind !== "machine" || via !== "cli") {
        return runTool(userId, found, input);
      }
      const answer =
        answered && (await openAnswer(caller, found, input, answered));
      try {
        return await runTool(userId, found, input, answer);
      } catch (error) {
        if (error instanceof ServiceAsks) {
          question = await toTerminalQuestion(caller, found, input, error);
        }
        throw error;
      }
    }

    const result = await attempt(async () => {
      const { userId } = caller;
      // The same for every name, or it could tell which services are set up here.
      if (isStopped(caller)) throw notAllowed(caller, name);
      const found = await findTool(userId, name);
      if (!found) throw new ToolError("invalid_input", "No such tool.");
      const verdict = mayCall(caller, found.connector, found.tool);
      if (verdict === "run") return runFor(caller, found);
      if (verdict === "ask" && caller.kind === "agent") {
        // One that only looks takes no confirmation.
        if (found.tool.effect !== "read" && !isConfirmed(input)) {
          // Set again, so that this can only ever be the tool's own refusal.
          return runTool(userId, found, { ...Object(input), confirm: false });
        }
        return waitFor(await requestApproval(caller, found, input));
      }
      throw notAllowed(caller, name);
    }, knownName(name));
    if (result.ok || !question) return { result, approvalId };
    const error = { ...result.error, question };
    return { result: { ...result, error }, approvalId };
  });
}
