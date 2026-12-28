import { createHash } from "node:crypto";
import type { ToolSummary } from "@agent-tools/internal";
import { SHARE_ARTIFACT } from "../artifacts/tool-names";
import type { FoundTool } from "../calls/run-tool";
import { type CalledBy, ownContext, toolContext } from "../calls/tool-context";
import type { SavedRequest } from "../db/approvals";
import { previewOnHomeBox } from "../home-box/call";
import { WORKER_SPEC_TOOLS } from "../queue/tool-names";
import { spelledOut } from "../texts/hidden";
import { isOwn } from "../toolboxes";
import { asLines } from "./as-lines";
import type { Allowed } from "./look";
import { refuseUnreadable } from "./readable";

export interface CallSummary extends Partial<ToolSummary> {
  /** The whole answer, which `preview` has in words. A yes hands out this one, and nothing is looked up again. */
  readonly answer?: unknown;
}

/** The page and delegated approvals compare the same description before a yes. */
export async function describeSavedCall(
  { id, input, question, workerRunId }: SavedRequest,
  found: Allowed,
  depth = 0,
) {
  const summary = await describeCall(found.caller, found, input, id, depth);
  const parts = [found.tool.name, input, summary, question];
  if (workerRunId && WORKER_SPEC_TOOLS.includes(found.tool.name)) {
    parts.push(workerRunId);
  }
  const seen = createHash("sha256").update(JSON.stringify(parts)).digest("hex");
  return { ...summary, seen };
}

export type Description = Awaited<ReturnType<typeof describeSavedCall>>;

/** An answer in which nothing is hidden from the owner, and so from nobody. */
function inPlainSight(value: unknown): unknown {
  if (typeof value === "string") return spelledOut(value);
  if (Array.isArray(value)) return value.map(inPlainSight);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([name, each]) => [
      spelledOut(name),
      inPlainSight(each),
    ]),
  );
}

/**
 * What makes the answer that the owner sees before their yes. Only for a read
 * that hands out words that they have approved nowhere.
 */
const answerToShow = ({ toolbox, tool }: FoundTool) =>
  isOwn(toolbox) &&
  tool.effect === "read" &&
  (toolbox.showsAnswerFor?.(tool.name) ?? true)
    ? toolbox.answerToShow
    : undefined;

/**
 * Whether describing the call looks up what its agent may only have after the
 * owner's yes. Then nobody may do that while the agent waits for a reply: that
 * something isn't there, or is too long, would already say something about it.
 */
export const isForOwnerFirst = (found: FoundTool): boolean =>
  found.tool.name === SHARE_ARTIFACT ||
  answerToShow(found) !== undefined ||
  found.tool.localChangePreview !== undefined;

/**
 * What a write would do as things are now, for whoever approves it. Throws when
 * it couldn't run. Nothing is looked up for a read, and there's nothing to say:
 * the page shows its name and what it asks for. Only a read that hands out
 * words that the owner has approved nowhere is made now: they say yes to those
 * words. `request` is the ID of the one that asks, once it's saved.
 */
export async function describeCall(
  caller: CalledBy,
  found: FoundTool,
  input: unknown,
  request?: string,
  depth = 0,
): Promise<CallSummary> {
  const { toolbox, tool } = found;
  const makeAnswer = answerToShow(found);
  if (makeAnswer) {
    const about = {
      userId: caller.userId,
      agentId: caller.kind === "agent" ? caller.agentId : undefined,
      ...(caller.kind === "agent" &&
        caller.machine && { onMachine: true as const }),
      request,
      depth,
    };
    const answer = inPlainSight(await makeAnswer(tool.name, input, about));
    const preview = asLines(answer);
    refuseUnreadable(preview);
    if (tool.approvesLocalOutput && typeof answer === "string") {
      return {
        preview,
        answer: {
          invocation: Object(input).invocation,
          details: true,
          approvedOutput: answer,
        },
      };
    }
    return { preview, answer };
  }
  if (!tool.describe || !tool.actionOf) return {};
  const { userId } = caller;
  const context = () =>
    isOwn(toolbox) ? ownContext(caller) : toolContext(userId, toolbox);
  const summary =
    !isOwn(toolbox) && toolbox.runsOn === "home-box"
      ? {
          action: tool.actionOf(input),
          preview: await previewOnHomeBox(userId, toolbox, tool, input),
        }
      : await tool.describe(input, context());
  refuseUnreadable(summary.preview ?? "");
  return summary;
}
