import { afterEach, beforeEach, expect, test } from "bun:test";
import { createEnvKeyStore } from "@agent-tools/internal/key-store/env";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { runCli } from "../apps/cli/run";
import { POST } from "../apps/mcp/app/api/mcp/route";
import { FAKE_KEY } from "./fake-linear";

const cli = (...argv: string[]) =>
  runCli(argv, { userId: "local", keys: createEnvKeyStore("local") });

/** A real MCP client, wired straight to the route handler instead of a socket. */
async function connect(host = "localhost"): Promise<Client> {
  const client = new Client({ name: "test", version: "0.0.0" });
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://${host}/api/mcp`),
    {
      fetch: async (url, init) => {
        const request = new Request(url, init);
        request.headers.set("host", host);
        return request.method === "POST"
          ? POST(request)
          : new Response(null, { status: 405 });
      },
    },
  );
  await client.connect(transport);
  return client;
}

async function callMcp(input: Record<string, unknown>) {
  const client = await connect();
  const result = await client.callTool({
    name: "linear_list_my_issues",
    arguments: input,
  });
  const [content] = result.content as { text: string }[];
  return { isError: result.isError ?? false, text: content?.text ?? "" };
}

let savedKey: string | undefined;
beforeEach(() => {
  savedKey = Bun.env.LINEAR_API_KEY;
  Bun.env.LINEAR_API_KEY = FAKE_KEY;
});
afterEach(() => {
  if (savedKey === undefined) delete Bun.env.LINEAR_API_KEY;
  else Bun.env.LINEAR_API_KEY = savedKey;
});

test("the CLI and the MCP route return the same issues", async () => {
  const fromCli = await cli("linear", "list-my-issues", "--limit", "2");
  const fromMcp = await callMcp({ limit: 2 });

  expect(fromCli.exitCode).toBe(0);
  expect(fromMcp.isError).toBe(false);
  const output = JSON.parse(fromCli.stdout ?? "");
  expect(JSON.parse(fromMcp.text)).toEqual(output);
  expect(output.hasMore).toBe(true);
  expect(output.issues).toHaveLength(2);
  expect(output.issues[0]).toMatchObject({
    identifier: "ENG-12",
    state: "In Progress",
  });
});

test("both reject bad input with the same message", async () => {
  const fromCli = await cli("linear", "list-my-issues", "--limit", "0");
  const fromMcp = await callMcp({ limit: 0 });

  expect(fromCli.exitCode).toBe(1);
  expect(fromCli.stderr).toStartWith("invalid_input:");
  expect(fromMcp).toEqual({ isError: true, text: fromCli.stderr ?? "" });
});

test("both report a rejected key without repeating it", async () => {
  Bun.env.LINEAR_API_KEY = "wrong-key";
  const fromCli = await cli("linear", "list-my-issues");
  const fromMcp = await callMcp({});

  expect(fromCli.stderr).toBe("unauthorized: api.linear.app rejected the key.");
  expect(fromMcp).toEqual({ isError: true, text: fromCli.stderr ?? "" });
});

test("both report a missing key", async () => {
  delete Bun.env.LINEAR_API_KEY;
  const fromCli = await cli("linear", "list-my-issues");
  const fromMcp = await callMcp({});

  expect(fromCli.stderr).toStartWith("missing_key:");
  expect(fromMcp).toEqual({ isError: true, text: fromCli.stderr ?? "" });
});

test("a key belongs to one user", async () => {
  const keys = createEnvKeyStore("local");
  expect(await keys.get("local", "linear")).toBe(FAKE_KEY);
  await expect(keys.get("someone-else", "linear")).rejects.toThrow(
    "No linear key",
  );
});

test("MCP annotations come from the tool's effect", async () => {
  const { tools } = await (await connect()).listTools();
  expect(tools).toHaveLength(1);
  expect(tools[0]).toMatchObject({
    name: "linear_list_my_issues",
    annotations: { readOnlyHint: true, destructiveHint: false },
  });
});

test("the MCP route refuses callers from other hosts", async () => {
  await expect(connect("agent-tools.example.com")).rejects.toThrow(
    "Unauthorized",
  );
});
