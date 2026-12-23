import { createEnvKeyStore } from "@agent-tools/internal/key-store/env";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { LOCAL_USER_ID, resolveCaller } from "../../../caller";
import { createMcpServer } from "../../../server";

export const runtime = "nodejs";

const keys = createEnvKeyStore(LOCAL_USER_ID);

export async function POST(request: Request): Promise<Response> {
  const userId = resolveCaller(request);
  if (!userId) return new Response("Unauthorized", { status: 401 });

  // No session id: each request gets its own server, which suits Vercel.
  const transport = new WebStandardStreamableHTTPServerTransport({
    enableJsonResponse: true,
  });
  await createMcpServer({ userId, keys }).connect(transport);
  return transport.handleRequest(request);
}
