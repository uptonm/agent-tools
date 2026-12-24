import { clerkIssuer } from "../../../../../auth/clerk";
import { AGENT_SCOPE, mcpAddress } from "../../../../../auth/mcp-address";

/** Tells an agent that it signs in at Clerk, as MCP and RFC 9728 want it. */
export function GET(): Response {
  return Response.json({
    resource: mcpAddress(),
    resource_name: "Agent Tools",
    authorization_servers: [clerkIssuer()],
    scopes_supported: [AGENT_SCOPE],
    bearer_methods_supported: ["header"],
  });
}
