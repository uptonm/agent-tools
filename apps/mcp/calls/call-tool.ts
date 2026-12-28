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
import { START_PENDING, workerRunFor } from "../db/queue";
import type { Via } from "../db/schema/activity";
import { WORKER_RUN_TOOLS, WORKER_SPEC_TOOLS } from "../queue/tool-names";
import { attempt } from "../server/attempt";
import { heardBy } from "./heard";
import { knownName, listedTool, logged } from "./log-call";
import { withReturnedFile } from "./returned-file";
import { type FoundTool, findTool, runTool, runWorkerSpec } from "./run-tool";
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

  const result = await logged(
    caller,
    via,
    name,
    input,
    async (activityId, dispatchedWith) => {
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
          return await runTool(machine, found, input, { answer });
        } catch (error) {
          if (error instanceof ServiceAsks && via === "cli") {
            question = await toTerminalQuestion(machine, found, input, error);
          }
          throw error;
        }
      }

      async function runForAgent(
        agent: AgentCaller,
        found: FoundTool,
        workerRunId?: string,
      ) {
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
        let values = input;
        if (workerRunId && WORKER_SPEC_TOOLS.includes(name)) {
          const { run: _run, ...specInput } = Object(input);
          values = specInput;
        }
        if (!mayHear(agent, toolbox, tool)) {
          // Its own refusal only knows the input. Everything after it may have looked something up.
          tool.check(values);
          hear = (result) => heardBy(agent, found, result);
        }
        if (tool.effect !== "read" && !isConfirmed(input)) {
          // Set again, so that this can only ever be the tool's own refusal.
          const refused = { ...Object(values), confirm: false };
          return runTool(agent, found, refused);
        }
        if (mayCall(agent, toolbox, tool) === "ask") {
          return waitFor(
            await requestApproval(agent, found, values, workerRunId),
          );
        }
        if (tool.effect === "read") {
          return workerRunId && WORKER_SPEC_TOOLS.includes(name)
            ? runWorkerSpec(agent, found, values, workerRunId)
            : runTool(agent, found, values, { dispatchedWith });
        }
        const ran = await runUnlessAsked(
          agent,
          found,
          values,
          workerRunId,
          {
            activityId,
          },
          dispatchedWith,
        );
        return "output" in ran ? ran.output : waitFor(ran.request);
      }

      const result = await attempt(async () => {
        // The same for every name, or it could tell which services are set up here.
        const isRunTool = WORKER_RUN_TOOLS.includes(name);
        const isSpecTool = WORKER_SPEC_TOOLS.includes(name);
        const worker =
          caller.kind === "agent" &&
          caller.machine &&
          !caller.isWaiting &&
          !caller.isGloballyPaused &&
          via === "cli" &&
          (isRunTool || isSpecTool)
            ? caller
            : undefined;
        const run = (Object(input) as { run?: unknown }).run;
        if (isStopped(caller) && (!worker || typeof run !== "string")) {
          const refused = notAllowed(caller, name);
          if (worker && isSpecTool && run === undefined) {
            throw new ToolError(
              "not_allowed",
              `${refused.message} A queue worker supplies its run ID with --run.`,
            );
          }
          throw refused;
        }
        const found = await findTool(caller.userId, name);
        const permission = found && mayCall(caller, found.toolbox, found.tool);
        const workerRun =
          worker &&
          permission &&
          permission !== "refuse" &&
          typeof run === "string"
            ? await workerRunFor(worker.userId, worker.agentId, run)
            : undefined;
        if (
          workerRun?.state === "waits" &&
          (isStopped(caller) || permission === "ask")
        ) {
          throw new ToolError("upstream", START_PENDING);
        }
        const workerRunId =
          workerRun?.state === "waits" ? undefined : workerRun?.id;
        if (isStopped(caller) && !workerRunId) throw notAllowed(caller, name);
        if (!found) throw new ToolError("invalid_input", "No such tool.");
        if (permission === "refuse") {
          if (caller.kind === "machine")
            throw new ToolError("not_allowed", AGENTS_ONLY);
          throw notAllowed(caller, name);
        }
        if (worker && isSpecTool && typeof run === "string" && !workerRun) {
          found.tool.check(input);
          throw new ToolError(
            "not_found",
            "This sign-in has no active queue run with that ID. Use your own run's ID for queue work, or leave out --run for an ordinary read.",
          );
        }
        tool = found.tool;
        return caller.kind === "agent"
          ? runForAgent(caller, found, workerRunId)
          : runForMachine(caller, found);
      }, knownName(name));
      if (result.ok || !question) return { result, approvalId, previewOnly };
      const error = { ...result.error, question };
      return { result: { ...result, error }, approvalId };
    },
  );
  const heard = hear(result);
  if (via === "cli" && tool && heard.ok) return withReturnedFile(tool, heard);
  // A CLI waits for the owner by itself, so it gets the request apart from the words.
  const waits =
    via === "cli" && !heard.ok && heard.error.code === "approval_required";
  return waits && approvalId
    ? { ...heard, error: { ...heard.error, request: approvalId } }
    : heard;
}
