import { StatusIndicator } from "@agent-tools/design-kit";
import type { Connector, ToolResult } from "@agent-tools/internal";
import { problemOf } from "./check";

/** How a connector is doing, as a dot and a word. */
export function CheckState({
  connector,
  result,
}: {
  connector: Connector;
  result: ToolResult;
}) {
  if (result.ok)
    return (
      <StatusIndicator tone="success">
        {connector.service === "github" ? "App connected" : "Working"}
      </StatusIndicator>
    );
  const isWaiting = result.error.code === "home_box_offline";
  return (
    <StatusIndicator tone={isWaiting ? "neutral" : "danger"} hollow={isWaiting}>
      {problemOf(connector, result)}
    </StatusIndicator>
  );
}
