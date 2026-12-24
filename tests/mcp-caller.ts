import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { Caller } from "../apps/mcp/auth/caller";

/** A real MCP client for the app's own server, in this process. Import it after the settings are in place. */
export async function connectAs(caller: Caller) {
  const { createMcpServer } = await import("../apps/mcp/calls/mcp-server");
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  await createMcpServer(caller).connect(theirs);
  const client = new Client({ name: "test", version: "0.0.0" });
  await client.connect(ours);
  return client;
}

/** The first text of a tool's answer. */
export async function callAs(
  caller: Caller,
  name: string,
  input: object = {},
): Promise<{ isError?: boolean; text: string }> {
  const client = await connectAs(caller);
  const { isError, content } = await client.callTool({
    name,
    arguments: { ...input },
  });
  const [first] = content as { text: string }[];
  return { isError, text: first?.text ?? "" };
}
