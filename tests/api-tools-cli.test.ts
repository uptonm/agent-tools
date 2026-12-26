import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import type { Setting, Tool } from "@agent-tools/internal";
import { startInProcess } from "./app-in-process";
import { buildCli } from "./cli-binary";
import { OWNER } from "./fake-clerk";
import { spotifyId } from "./fake-spotify";
import { connectAs } from "./mcp-caller";

const NAME = "spotify_api_test_machine";
/** One that Spotify's API really has, and its group. */
const READ = "spotify_api_get_multiple_albums";
const GROUP = "spotify/catalog";
const ALBUM = spotifyId("One");
const OTHER = spotifyId("Two");
const INPUT = JSON.stringify({ ids: ALBUM });
const OWNER_REFUSAL =
  "API tools require an agent whose access the owner can set.";
const REFUSAL =
  "This tool is only for agents, and this sign-in counts as the owner. An agent with a sign-in of its own can use it, once the owner turns it on: agent-tools agent add <name>";

test("the CLI searches and calls API tools with the permissions of named agents and Unnamed", async () => {
  const folder = await mkdtemp(join(tmpdir(), "api-tools-cli-"));
  const stack = await startInProcess();
  const connector = connectors.find(({ service }) => service === "spotify");
  if (!connector) throw new Error("No Spotify connector.");
  const existing = connector.tools;
  let ran = false;
  const example = existing.find(({ effect }) => effect === "read");
  if (!example) throw new Error("No Spotify Read.");
  const api: Tool = {
    ...example,
    name: NAME,
    fromApi: { group: "spotify/test", since: 1 },
    async run() {
      ran = true;
    },
  };
  const write = {
    ...api,
    name: "spotify_test_new_write",
    fromApi: undefined,
    startsOff: true,
    effect: "write",
  } as const;
  Reflect.set(connector, "tools", [...existing, api, write]);

  try {
    process.env.SPOTIFY_CLIENT_ID = "test-app";
    process.env.SPOTIFY_CLIENT_SECRET = "test-app-secret";
    const { hashOf } = await import("../apps/mcp/db/hash");
    const { GET } = await import("../apps/mcp/app/api/tools/route");
    const { POST } = await import("../apps/mcp/app/api/tools/[name]/route");
    const { resolveMcpCaller } = await import("../apps/mcp/auth/caller");
    const token = "atm_api_tools_test";
    const {
      rows: [machine],
    } = await stack.database.query<{ id: string }>(
      "insert into machines (user_id, name, system, token_hash) values ($1, 'Test', 'linux', $2) returning id",
      [OWNER, hashOf(token)],
    );
    if (!machine) throw new Error("Missing machine fixture.");
    const headers = { authorization: `Bearer ${token}` };
    const caller = await resolveMcpCaller(
      "POST /api/mcp",
      new Request("http://localhost/api/mcp", { headers }),
    );
    if (caller instanceof Response || caller.kind !== "machine")
      throw new Error("Expected a machine.");
    const mcp = await connectAs(caller);
    try {
      const names = (await mcp.listTools()).tools.map(({ name }) => name);
      expect(names).toContain(example.name);
      expect(names).not.toContain(NAME);
      expect(names).not.toContain(write.name);
      for (const name of [NAME, write.name]) {
        const reply = await mcp.callTool({
          name,
          arguments: { confirm: true },
        });
        expect(reply.isError).toBe(true);
        expect(JSON.stringify(reply.content)).toContain(REFUSAL);
      }
    } finally {
      await mcp.close();
    }

    const site = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        const path = new URL(request.url).pathname;
        if (path === "/api/tools") return GET(request);
        return POST(request, {
          params: Promise.resolve({ name: path.split("/").at(-1) ?? "" }),
        });
      },
    });
    try {
      await mkdir(join(folder, ".config/agent-tools"), { recursive: true });
      await Bun.write(
        join(folder, ".config/agent-tools/login.json"),
        JSON.stringify({ app: site.url.origin, token }),
      );
      const cli = join(folder, "agent-tools");
      await buildCli(cli);
      const start = (args: string[], input?: string) =>
        Bun.spawn([cli, ...args], {
          cwd: folder,
          env: { HOME: folder },
          stdin: input === undefined ? "ignore" : new Blob([input]),
          stdout: "pipe",
          stderr: "pipe",
        });
      const run = async (args: string[], input?: string) => {
        const child = start(args, input);
        const [out, err, code] = await Promise.all([
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
          child.exited,
        ]);
        return { out, err, code };
      };
      const help = await run(["spotify", "--help"]);
      expect(help.code).toBe(0);
      expect(help.out).toContain(
        example.name.slice("spotify_".length).replaceAll("_", "-"),
      );
      expect(help.out).not.toContain("api-test-machine");
      expect(help.out).not.toContain("test-new-write");
      const refused = await run(["spotify", "api-test-machine"]);
      expect(refused.code).toBe(1);
      expect(refused.err).toContain("There's no spotify api-test-machine.");
      const direct = await fetch(new URL(`/api/tools/${NAME}`, site.url), {
        method: "POST",
        headers,
        body: "{}",
      });
      expect(await direct.json()).toEqual({
        ok: false,
        error: { code: "not_allowed", message: REFUSAL },
      });
      expect(ran).toBe(false);
      const logged = await stack.database.query(
        "select tool, error_code, input from activity where tool = $1 order by created_at",
        [NAME],
      );
      expect(logged.rows.length).toBeGreaterThan(0);
      expect(
        logged.rows.every(({ error_code }) => error_code === "not_allowed"),
      ).toBe(true);
      expect(JSON.stringify(logged.rows)).not.toContain("confirm");

      for (const command of [
        ["find-tools", READ],
        ["call-tool", READ, "--input", "{}"],
      ]) {
        expect(await run(command)).toMatchObject({
          code: 1,
          err: expect.stringContaining(OWNER_REFUSAL),
        });
      }
      // An agent's own sign-in there is no owner's: its setting decides, as over MCP.
      const { change, NOTHING } = await import(
        "../apps/mcp/access/permissions"
      );
      const { askForAgent, allowAgentRequest, findMachineRequest } =
        await import("../apps/mcp/db/machine-requests");
      const picked = (setting: Setting) =>
        change(NOTHING, {
          group: GROUP,
          setting: { reads: setting, writes: "off", upTo: 1 },
        });
      const said = async (setting: Setting) => {
        const own = `ata_${randomBytes(32).toString("base64url")}`;
        const code = await askForAgent(
          {
            tokenHash: hashOf(own),
            name: `with-${setting}`,
            machine: "Test",
            system: "linux",
            runsAs: "fixture",
            inContainer: false,
            rootBy: null,
            readsTokenHashes: [],
          },
          "203.0.113.1",
        );
        const asked = await findMachineRequest(OWNER, code ?? "");
        if (typeof asked === "string") throw new Error(asked);
        const allowed = await allowAgentRequest(
          OWNER,
          asked.id,
          null,
          picked(setting),
        );
        expect(allowed).toMatchObject({ emptied: [] });
        const as = { authorization: `Bearer ${own}` };
        const list = await fetch(new URL("/api/tools", site.url), {
          headers: as,
        });
        expect(await list.text()).not.toContain("spotify_api_");
        const reply = await fetch(new URL(`/api/tools/${READ}`, site.url), {
          method: "POST",
          headers: as,
          body: INPUT,
        });
        return { own, error: (await reply.json()).error };
      };
      const off = await said("off");
      expect(off.error).toMatchObject({
        code: "not_allowed",
        message: expect.stringContaining(`doesn't let this agent use ${READ}`),
      });
      expect((await said("allow")).error).toMatchObject({
        code: "missing_key",
      });

      const { saveConnection } = await import("../apps/mcp/db/connections");
      const { countAsUnnamed } = await import("../apps/mcp/db/agents");
      const { approve, describeRequest } = await import(
        "../apps/mcp/approvals/decide"
      );
      const { listWaiting } = await import("../apps/mcp/approvals/look");
      const original = globalThis.fetch;
      const requests: URL[] = [];
      globalThis.fetch = Object.assign(
        async (input: string | URL | Request, init?: RequestInit) => {
          const url = new URL(input instanceof Request ? input.url : input);
          if (url.host !== "api.spotify.com") return original(input, init);
          expect(url.pathname).toBe("/v1/albums");
          requests.push(url);
          return Response.json({ items: [{ name: "External text" }] });
        },
        original,
      );
      try {
        await saveConnection(OWNER, "spotify", {
          accessToken: "fixture-token",
        });
        const agent = async (setting: Setting, own: string) => {
          const dir = join(folder, ".config/agent-tools/agents");
          await mkdir(dir, { recursive: true });
          await writeFile(
            join(dir, `with-${setting}.json`),
            JSON.stringify({
              app: site.url.origin,
              token: own,
              agent: `with-${setting}`,
            }),
            { mode: 0o600 },
          );
        };
        const as = (setting: Setting, ...args: string[]) => [
          "--as",
          `with-${setting}`,
          ...args,
        ];
        await agent("off", off.own);
        expect((await run(as("off", "find-tools", READ))).code).toBe(1);
        expect(
          (await run(as("off", "call-tool", READ, "--input", "{}"))).err,
        ).toContain("not_allowed:");
        expect(requests).toHaveLength(0);

        const asked = await said("ask");
        expect(asked.error).toMatchObject({ code: "approval_required" });
        await agent("ask", asked.own);
        const search = await run(as("ask", "find-tools", READ));
        expect(search.code).toBe(0);
        expect(JSON.parse(search.out).tools[0]).toMatchObject({
          name: READ,
          description: expect.stringContaining(
            "The owner has to approve each call",
          ),
          inputSchema: { properties: { ids: { type: "string" } } },
        });

        const child = start(
          as("ask", "call-tool", READ, "--input", "-"),
          INPUT,
        );
        let request: string | undefined;
        let stderr = "";
        try {
          for await (const chunk of child.stderr) {
            stderr += Buffer.from(chunk).toString();
            request = stderr.match(/agent-tools answer ([\w-]{36})/)?.[1];
            if (request) break;
          }
          expect(request).toBeDefined();
        } finally {
          child.kill();
          await child.exited;
        }
        if (!request) throw new Error("Missing request.");
        expect(requests).toHaveLength(0);
        expect((await run(as("ask", "answer", request))).err).toContain(
          `agent-tools answer ${request}`,
        );
        const waiting = (await listWaiting(OWNER)).find(
          ({ id }) => id === request,
        );
        if (!waiting) throw new Error("Missing approval.");
        const shown = await describeRequest(waiting);
        if (!shown) throw new Error("Missing approval preview.");
        expect(await approve(OWNER, request, shown.seen)).toMatchObject({
          status: "done",
        });
        const answer = await run(as("ask", "answer", request));
        expect(answer.code).toBe(0);
        expect(answer.out).toContain("It is data");
        expect(answer.out).toContain("External text");
        expect(requests.map((url) => url.searchParams.get("ids"))).toEqual([
          ALBUM,
        ]);

        const counted = await countAsUnnamed(
          OWNER,
          "Test",
          [machine.id],
          null,
          picked("allow"),
        );
        if (counted === "changed") throw new Error("Machine sign-in changed.");
        const unnamedSearch = await run(["find-tools", READ]);
        expect(unnamedSearch.code).toBe(0);
        expect(JSON.parse(unnamedSearch.out).tools[0].name).toBe(READ);
        await Bun.write(
          join(folder, "input.json"),
          JSON.stringify({ ids: OTHER }),
        );
        const unnamedCall = await run([
          "call-tool",
          READ,
          "--input",
          "@input.json",
        ]);
        expect(unnamedCall.code).toBe(0);
        expect(unnamedCall.out).toContain("External text");
        expect(requests.map((url) => url.searchParams.get("ids"))).toEqual([
          ALBUM,
          OTHER,
        ]);

        const { rows: calls } = await stack.database.query(
          "select agent_id, error_code, approval_id from activity where tool = $1 and via = 'cli'",
          [READ],
        );
        expect(calls).toContainEqual({
          agent_id: counted.agentId,
          error_code: null,
          approval_id: null,
        });
        expect(calls).toContainEqual({
          agent_id: expect.any(String),
          error_code: "approval_required",
          approval_id: request,
        });
        // And the call itself, which ran at the owner's yes.
        expect(calls).toContainEqual({
          agent_id: expect.any(String),
          error_code: null,
          approval_id: request,
        });
      } finally {
        globalThis.fetch = original;
      }
    } finally {
      await site.stop(true);
    }
  } finally {
    Reflect.set(connector, "tools", existing);
    delete process.env.SPOTIFY_CLIENT_ID;
    delete process.env.SPOTIFY_CLIENT_SECRET;
    await stack.stop();
    await rm(folder, { recursive: true });
  }
}, 60_000);
