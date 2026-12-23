import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { resolveCaller, signedOut } from "../../../auth/caller";
import { createMcpServer } from "../../../mcp-server";

/** Takes a machine token for now. Agents get their own sign-in later. */
export async function POST(request: Request): Promise<Response> {
  const caller = await resolveCaller(request);
  if (!caller) return signedOut();

  // No session id: each request gets its own server, which suits Vercel.
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  await createMcpServer(caller).connect(transport);
  return transport.handleRequest(request);
}
