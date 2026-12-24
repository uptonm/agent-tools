import {
  createMcpHandler,
  isLegacyRequest,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { resolveMachine, signedOut } from "../../../auth/caller";
import { createMcpServer } from "../../../mcp-server";

/** As much as Vercel lets through. The SDK's own limit is too low for a 3 MB file in base64. */
const maxRequestBodySize = 4_500_000;

/**
 * Takes a machine token for now. Agents get their own sign-in later.
 *
 * There are no sessions: each request gets its own server, which suits Vercel.
 */
export async function POST(request: Request): Promise<Response> {
  const caller = await resolveMachine(request);
  if (!caller) return signedOut();

  // Clients from before MCP 2026-07-28. The handler below would take them too,
  // but answers them with an event stream, and some only read plain JSON.
  if (await isLegacyRequest(request, undefined, { maxRequestBodySize })) {
    const transport = new WebStandardStreamableHTTPServerTransport({
      enableJsonResponse: true,
      maxRequestBodySize,
    });
    await createMcpServer(caller).connect(transport);
    return transport.handleRequest(request);
  }
  const { fetch } = createMcpHandler(() => createMcpServer(caller), {
    legacy: "reject",
    maxRequestBodySize,
    // We never announce a change, and a subscription would keep the function running.
    maxSubscriptions: 0,
  });
  return fetch(request);
}
