import type { ToolSummary } from "@agent-tools/internal";
import type { FoundTool } from "../calls/run-tool";
import { type CalledBy, ownContext, toolContext } from "../calls/tool-context";
import { previewOnHomeBox } from "../home-box/call";
import { spelledOut } from "../texts/hidden";
import { isOwn } from "../toolboxes";
import { asLines } from "./as-lines";
import { refuseUnreadable } from "./readable";

export interface CallSummary extends Partial<ToolSummary> {
  /** The whole answer, which `preview` has in words. A yes hands out this one, and nothing is looked up again. */
  readonly answer?: unknown;
}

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
 * What a write would do as things are now, for whoever approves it. Throws when
 * it couldn't run. Nothing is looked up for a read, and there's nothing to say:
 * the page shows its name and what it asks for. Only a read that hands out
 * words that the owner has approved nowhere is made now: they say yes to those
 * words. `request` is the ID of the one that asks, once it's saved.
 */
export async function describeCall(
  caller: CalledBy,
  { toolbox, tool }: FoundTool,
  input: unknown,
  request?: string,
): Promise<CallSummary> {
  if (isOwn(toolbox) && toolbox.answerToShow && tool.effect === "read") {
    const about = { userId: caller.userId, request };
    const answer = inPlainSight(
      await toolbox.answerToShow(tool.name, input, about),
    );
    const preview = asLines(answer);
    refuseUnreadable(preview);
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
