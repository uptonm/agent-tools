import type { ToolSummary } from "@agent-tools/internal";
import type { FoundTool } from "../calls/run-tool";
import { toolContext } from "../calls/tool-context";
import { previewOnHomeBox } from "../home-box/call";
import { refuseUnreadable } from "./readable";

/**
 * What a write would do as things are now, for whoever approves it. Throws when
 * it couldn't run. Nothing is looked up for a read, and there's nothing to say:
 * the page shows its name and what it asks for.
 */
export async function describeCall(
  userId: string,
  { connector, tool }: FoundTool,
  input: unknown,
): Promise<Partial<ToolSummary>> {
  if (!tool.describe || !tool.actionOf) return {};
  const summary =
    connector.runsOn === "home-box"
      ? {
          action: tool.actionOf(input),
          preview: await previewOnHomeBox(userId, connector, tool, input),
        }
      : await tool.describe(input, toolContext(userId, connector));
  refuseUnreadable(summary.preview ?? "");
  return summary;
}
