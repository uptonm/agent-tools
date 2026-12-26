import {
  createMcpHandler,
  isLegacyRequest,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { resolveMcpCaller } from "../../../auth/caller";
import { createMcpServer } from "../../../calls/mcp-server";

/** As much as Vercel lets through. The SDK's own limit is too low for a 3 MB file in base64. */
const maxRequestBodySize = 4_500_000;

/** There are no sessions: each request gets its own server, which suits Vercel. */
export async function POST(request: Request): Promise<Response> {
  const caller = await resolveMcpCaller("POST /api/mcp", request);
  if (caller instanceof Response) return caller;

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

/** Some agents look here first to find out how to sign in. There's nothing else to get. */
export async function GET(request: Request): Promise<Response> {
  const caller = await resolveMcpCaller("GET /api/mcp", request);
  return caller instanceof Response
    ? caller
    : new Response(null, { status: 405, headers: { allow: "POST" } });
}
