import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import type { Setting, Tool } from "@agent-tools/internal";
import { startInProcess } from "./app-in-process";
import { buildCli } from "./cli-binary";
import { OWNER } from "./fake-clerk";
import { connectAs } from "./mcp-caller";

const NAME = "spotify_api_test_machine";
/** One that Spotify's API really has, and its group. */
const READ = "spotify_api_get_recently_played";
const GROUP = "spotify/listening-history";
const REFUSAL =
  "This tool is only for agents, and this sign-in counts as the owner. An agent with a sign-in of its own can use it, once the owner turns it on: agent-tools agent add <name>";

test("the owner's sign-in on a machine can't list or call API tools, and an agent's own goes by its setting", async () => {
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
    await stack.database.query(
      "insert into machines (user_id, name, system, token_hash) values ($1, 'Test', 'linux', $2)",
      [OWNER, hashOf(token)],
    );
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
      const run = async (...args: string[]) => {
        const child = Bun.spawn([cli, "spotify", ...args], {
          cwd: folder,
          env: { HOME: folder },
          stdout: "pipe",
          stderr: "pipe",
        });
        const [out, err, code] = await Promise.all([
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
          child.exited,
        ]);
        return { out, err, code };
      };
      const help = await run("--help");
      expect(help.code).toBe(0);
      expect(help.out).toContain(
        example.name.slice("spotify_".length).replaceAll("_", "-"),
      );
      expect(help.out).not.toContain("api-test-machine");
      expect(help.out).not.toContain("test-new-write");
      const refused = await run("api-test-machine");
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

      // An agent's own sign-in there is no owner's: its setting decides, as over MCP.
      const { change, NOTHING } = await import(
        "../apps/mcp/access/permissions"
      );
      const { askForAgent, allowAgentRequest, findMachineRequest } =
        await import("../apps/mcp/db/machine-requests");
      const said = async (setting: Setting) => {
        const own = `ata_${randomBytes(32).toString("base64url")}`;
        const code = await askForAgent(
          {
            tokenHash: hashOf(own),
            name: `with-${setting}`,
            machine: "boris",
            system: "linux",
            runsAs: "claude",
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
          change(NOTHING, {
            group: GROUP,
            setting: { reads: setting, writes: "off", upTo: 1 },
          }),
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
          body: "{}",
        });
        return (await reply.json()).error;
      };
      expect(await said("off")).toMatchObject({
        code: "not_allowed",
        message: expect.stringContaining(`doesn't let this agent use ${READ}`),
      });
      // It goes on to the service, which isn't connected yet. Nothing is sent.
      expect(await said("allow")).toMatchObject({ code: "missing_key" });
      const { saveConnection } = await import("../apps/mcp/db/connections");
      await saveConnection(OWNER, "spotify", { accessToken: "token" });
      expect(await said("ask")).toMatchObject({ code: "approval_required" });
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
