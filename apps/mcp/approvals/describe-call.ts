import type { ToolSummary } from "@agent-tools/internal";
import type { FoundTool } from "../calls/run-tool";
import { type CalledBy, ownContext, toolContext } from "../calls/tool-context";
import { previewOnHomeBox } from "../home-box/call";
import { isOwn } from "../toolboxes";
import { refuseUnreadable } from "./readable";

/**
 * What a write would do as things are now, for whoever approves it. Throws when
 * it couldn't run. Nothing is looked up for a read, and there's nothing to say:
 * the page shows its name and what it asks for.
 */
export async function describeCall(
  caller: CalledBy,
  { toolbox, tool }: FoundTool,
  input: unknown,
): Promise<Partial<ToolSummary>> {
  if (!tool.describe || !tool.actionOf) return {};
  const { userId } = caller;
  const context = () =>
    isOwn(toolbox) ? ownContext(caller) : toolContext(userId, toolbox);
  const summary =
    !isOwn(toolbox) && toolbox.runsOn === "home-box" && !tool.fromApi
      ? {
          action: tool.actionOf(input),
          preview: await previewOnHomeBox(userId, toolbox, tool, input),
        }
      : await tool.describe(input, context());
  refuseUnreadable(summary.preview ?? "");
  return summary;
}
