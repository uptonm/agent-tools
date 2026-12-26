import {
  ServiceAsks,
  type TerminalQuestion,
  type Tool,
  ToolError,
  type ToolResult,
} from "@agent-tools/internal";
import { AGENTS_ONLY, mayMachineCall } from "../access/machine-tools";
import { isStopped, mayCall, mayHear, refusalFor } from "../access/may-call";
import { requestApproval, runUnlessAsked } from "../approvals/request";
import type { AgentCaller, Caller, MachineCaller } from "../auth/caller";
import type { Via } from "../db/schema/activity";
import { attempt } from "../server/attempt";
import { heardBy } from "./heard";
import { knownName, listedTool, logged } from "./log-call";
import { withReturnedFile } from "./returned-file";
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
 * The one way for a caller to use a tool, for the CLI and MCP alike, so calls
 * and approval requests are logged. `answered` is what somebody said at their terminal, after
 * the same call came back with a question.
 */
export async function callTool(
  caller: Caller,
  via: Via,
  name: string,
  input: unknown,
  answered?: Answered,
): Promise<ToolResult> {
  if (
    caller.kind === "machine" &&
    (!mayMachineCall({ name }) || !mayMachineCall(listedTool(name) ?? { name }))
  ) {
    const result = {
      ok: false,
      error: { code: "not_allowed", message: AGENTS_ONLY },
    } as const;
    // Record the refusal without looking up a connector or keeping the supplied input.
    return logged(caller, via, name, undefined, async () => ({ result }));
  }
  /** From here on, an agent only hears what it may read. The log has all of it. */
  let hear = (result: ToolResult) => result;
  /** The request that the owner decides about, if this call made one or found one. */
  let approvalId: string | undefined;
  let tool: Tool | undefined;

  const result = await logged(caller, via, name, input, async (activityId) => {
    let question: TerminalQuestion | undefined;
    let previewOnly = false;

    /** What the agent hears instead of an answer, while its owner has to decide. */
    function waitFor(request: { id: string; message: string }): never {
      approvalId = request.id;
      throw new ToolError("approval_required", request.message);
    }

    /** The owner's own call. A CLI has somebody in front of it, for a question from the service. */
    async function runForMachine(machine: MachineCaller, found: FoundTool) {
      const answer =
        via === "cli" && answered
          ? await openAnswer(machine, found, input, answered)
          : undefined;
      try {
        return await runTool(machine, found, input, answer);
      } catch (error) {
        if (error instanceof ServiceAsks && via === "cli") {
          question = await toTerminalQuestion(machine, found, input, error);
        }
        throw error;
      }
    }

    async function runForAgent(agent: AgentCaller, found: FoundTool) {
      const { toolbox, tool } = found;
      if (tool.onCallingMachine) {
        if (via !== "cli" || !agent.machine) {
          throw new ToolError("invalid_input", "No such tool.");
        }
        hear = (result) => heardBy(agent, found, result);
        if (mayCall(agent, toolbox, tool) !== "ask")
          return runTool(agent, found, input);
        if (
          (tool.approvesLocalOutput || tool.localChangePreview) &&
          !Object.hasOwn(Object(input), "snapshot")
        ) {
          tool.check(input);
          previewOnly = true;
          return {
            invocation: Object(input).invocation,
            details: false,
            capture: true,
          };
        }
        return waitFor(await requestApproval(agent, found, input));
      }
      if (!mayHear(agent, toolbox, tool)) {
        // Its own refusal only knows the input. Everything after it may have looked something up.
        tool.check(input);
        hear = (result) => heardBy(agent, found, result);
      }
      if (tool.effect !== "read" && !isConfirmed(input)) {
        // Set again, so that this can only ever be the tool's own refusal.
        const refused = { ...Object(input), confirm: false };
        return runTool(agent, found, refused);
      }
      if (mayCall(agent, toolbox, tool) === "ask") {
        return waitFor(await requestApproval(agent, found, input));
      }
      if (tool.effect === "read") return runTool(agent, found, input);
      const ran = await runUnlessAsked(agent, found, input, { activityId });
      return "output" in ran ? ran.output : waitFor(ran.request);
    }

    const result = await attempt(async () => {
      // The same for every name, or it could tell which services are set up here.
      if (isStopped(caller)) throw notAllowed(caller, name);
      const found = await findTool(caller.userId, name);
      if (!found) throw new ToolError("invalid_input", "No such tool.");
      if (mayCall(caller, found.toolbox, found.tool) === "refuse") {
        if (caller.kind === "machine")
          throw new ToolError("not_allowed", AGENTS_ONLY);
        throw notAllowed(caller, name);
      }
      tool = found.tool;
      return caller.kind === "agent"
        ? runForAgent(caller, found)
        : runForMachine(caller, found);
    }, knownName(name));
    if (result.ok || !question) return { result, approvalId, previewOnly };
    const error = { ...result.error, question };
    return { result: { ...result, error }, approvalId };
  });
  const heard = hear(result);
  if (via === "cli" && tool && heard.ok) return withReturnedFile(tool, heard);
  // A CLI waits for the owner by itself, so it gets the request apart from the words.
  const waits =
    via === "cli" && !heard.ok && heard.error.code === "approval_required";
  return waits && approvalId
    ? { ...heard, error: { ...heard.error, request: approvalId } }
    : heard;
}
