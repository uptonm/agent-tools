import type { ToolSummary } from "@agent-tools/internal";
import type { FoundTool } from "../calls/run-tool";
import { toolContext } from "../calls/tool-context";
import { previewOnHomeBox } from "../home-box/call";
import { refuseUnreadable } from "./readable";

/** What a call would do as things are now, for whoever approves it. Throws when it couldn't run. */
export async function describeCall(
  userId: string,
  { connector, tool }: FoundTool,
  input: unknown,
): Promise<ToolSummary> {
  if (!tool.describe || !tool.actionOf) {
    throw new Error(`${tool.name} never has to be approved.`);
  }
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
