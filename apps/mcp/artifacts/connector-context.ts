import { connectors } from "@agent-tools/catalog";
import { ToolError } from "@agent-tools/internal";
import { toolContext } from "../calls/tool-context";

export function artifactConnectorContext(
  userId: string,
  service: "cloudflare" | "vercel",
) {
  const connector = connectors.find((each) => each.service === service);
  if (!connector) {
    throw new ToolError(
      "internal",
      "The artifact storage connector is unavailable.",
    );
  }
  return toolContext(userId, connector);
}
