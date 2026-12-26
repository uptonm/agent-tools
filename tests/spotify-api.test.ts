import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import type { ApiCall } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { findTools } from "../apps/mcp/calls/find-tools";
import { titleShown } from "../apps/mcp/calls/run-tool";
import { toolboxes } from "../apps/mcp/toolboxes";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { FAKE_ACCESS_TOKEN, spotifyId } from "./fake-spotify";
import { callAs, connectAs } from "./mcp-caller";

const spotify = connectors.find(({ service }) => service === "spotify");
if (!spotify) throw new Error("Spotify is missing.");
const generated = await loadApi(spotify);
if (!generated) throw new Error("Spotify API tools are missing.");

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

const phrases = [
  "list open issues",
  "merge a pull request",
  "create a pull request",
  "comment on an issue",
  "why did the build fail",
  "read the log of a run",
  "create a dns record",
  "delete dns record",
  "list deployments",
  "roll back production",
  "set an environment variable",
  "send a mail",
  "search my mail",
  "what is on my calendar",
  "create an issue in linear",
  "list projects",
  "play music",
  "what is playing",
  "send a message to a channel",
  "list files in a repo",
  "get a file",
  "search code",
  "list tunnels",
  "who is on the wifi",
  "list cameras",
];

test("the first result for each of the 25 phrases is made by hand, with every Spotify API tool available", () => {
  const all = toolboxes.map((box) =>
    box.service === "spotify"
      ? {
          ...box,
          tools: [...box.tools, ...generated.tools],
        }
      : box,
  );
  for (const query of phrases) {
    const best = findTools(all, query).tools[0];
    expect([query, !!best && !best.fromApi]).toEqual([query, true]);
  }
});

test("Spotify API access, settings, search, calls and missing scopes through MCP", async () => {
  const stack = await startInProcess();
  const original = globalThis.fetch;
  let sends = 0;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host !== "api.spotify.com") return original(input, init);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        `Bearer ${FAKE_ACCESS_TOKEN}`,
      );
      expect(init?.redirect).toBe("manual");
      sends++;
      if (url.pathname === "/v1/albums")
        return Response.json({
          albums: [
            {
              name: "An invented album",
              privateKey: "fixture-only-private",
              note: FAKE_ACCESS_TOKEN,
            },
          ],
        });
      return Response.json(
        {
          error: {
            message: "Insufficient client scope",
            credential: FAKE_ACCESS_TOKEN,
          },
        },
        { status: 403 },
      );
    },
    original,
  );
  process.env.SPOTIFY_CLIENT_ID = "fake-app";
  process.env.SPOTIFY_CLIENT_SECRET = "fake-secret";
  try {
    const app = await import("../apps/mcp/db/agents");
    const { saveConnection } = await import("../apps/mcp/db/connections");
    const { addPreset, listPresets } = await import("../apps/mcp/db/presets");
    const { callTool } = await import("../apps/mcp/calls/call-tool");
    await saveConnection(OWNER, "spotify", { accessToken: FAKE_ACCESS_TOKEN });
    const clientId = "spotify-api-test";
    await app.addAgent(OWNER, {
      clientId,
      name: "Muse",
      returnsTo: "https://agent.example",
    });
    const id = (
      await stack.database.query("select id from agents where client_id = $1", [
        clientId,
      ])
    ).rows[0].id as string;
    await app.allowAgent(OWNER, id, standard());
    await app.setToolList(OWNER, id, "all");
    const caller = async () => {
      const agent = await app.findAgent(OWNER, id);
      if (!agent) throw new Error("Expected the test agent.");
      return agent;
    };
    const album = callFor("/albums");
    const input = { ids: spotifyId("Album") };
    expect((await callAs(await caller(), album.name, input)).isError).toBe(
      true,
    );
    expect((await callTool(await caller(), "mcp", album.name, input)).ok).toBe(
      false,
    );
    expect(sends).toBe(0);

    const allowed = change(
      standard(),
      ...generated.api.config.groups.map(
        ({ name }) =>
          ({
            group: name,
            setting: {
              reads: "allow",
              writes: "allow",
              upTo: generated.api.update,
            },
          }) as const,
      ),
    );
    await app.resetPermissions(OWNER, id, allowed);
    const saved = (await caller()).permissions;
    expect(saved.groups).toEqual(allowed.groups);
    await addPreset(OWNER, {
      name: "My API groups",
      about: "For this test",
      permissions: saved,
    });
    expect(
      (await listPresets(OWNER)).find(({ name }) => name === "My API groups")
        ?.permissions.groups,
    ).toEqual(saved.groups);

    const mcp = await connectAs(await caller());
    try {
      const names = (await mcp.listTools()).tools.map(({ name }) => name);
      expect(names).toContain("find_tools");
      expect(names).toContain("call_tool");
      expect(names).not.toContain(album.name);
      const found = await mcp.callTool({
        name: "find_tools",
        arguments: { query: album.name },
      });
      expect(JSON.stringify(found.content)).toContain(album.name);
      expect(JSON.stringify(found.content)).toContain(
        "From Spotify's API description:",
      );
    } finally {
      await mcp.close();
    }
    const success = await callAs(await caller(), "call_tool", {
      name: album.name,
      input,
    });
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("An invented album");
    expect(success.text).not.toContain("fixture-only-private");
    expect(success.text).not.toContain(FAKE_ACCESS_TOKEN);
    expect((await callTool(await caller(), "mcp", album.name, input)).ok).toBe(
      true,
    );

    for (const [path, method, args, right] of [
      ["/me/top/{type}", "GET", { type: "artists" }, "user-top-read"],
      ["/me/player/recently-played", "GET", {}, "user-read-recently-played"],
      [
        "/me/player/currently-playing",
        "GET",
        {},
        "user-read-currently-playing",
      ],
      [
        "/playlists/{playlist_id}/images",
        "PUT",
        { playlist_id: spotifyId("Cover"), body: "dGVzdA==", confirm: true },
        "ugc-image-upload",
      ],
    ] as const) {
      const result = await callAs(
        await caller(),
        callFor(path, method).name,
        args,
      );
      expect(result.isError).toBe(true);
      expect(result.text).toContain(right);
      expect(result.text).not.toContain(FAKE_ACCESS_TOKEN);
    }
    const seek = callFor("/me/player/seek", "PUT");
    await app.changePermissions(OWNER, id, {
      tool: seek.name,
      setting: "ask",
      since: seek.since,
    });
    const asked = await callTool(await caller(), "mcp", seek.name, {
      position_ms: 1,
      confirm: true,
    });
    expect(asked.ok).toBe(false);
    const { alwaysAllow, describeRequest } = await import(
      "../apps/mcp/approvals/decide"
    );
    const { listWaiting } = await import("../apps/mcp/approvals/look");
    const waiting = (await listWaiting(OWNER)).find(
      ({ tool }) => tool === seek.name,
    );
    if (!waiting) throw new Error("Expected a waiting API request.");
    // An agent that may read Approvals sees it by its title, with what it asks for.
    const { listPending } = await import("../apps/mcp/inbox/for-agents");
    const { pending } = await listPending(OWNER, { limit: 10 });
    expect(pending.find(({ id }) => id === waiting.id)?.summary).toBe(
      `${seek.title}: “position_ms: 1”`,
    );
    const shown = await describeRequest(waiting);
    if (!shown) throw new Error("Expected the request to still wait.");
    expect(await alwaysAllow(OWNER, waiting.id, shown.seen)).toMatchObject({
      status: "done",
    });
    expect((await caller()).permissions.tools.get(seek.name)).toBe("allow");
    expect((await caller()).permissions.toolVersions?.get(seek.name)).toBe(
      seek.since,
    );
    const heard = await callAs(await caller(), "get_approval_result", {
      request: waiting.id,
    });
    expect(heard.text).not.toContain("already deleted");
    expect(heard.text).not.toContain("You have no request with this ID.");

    await app.changePermissions(OWNER, id, {
      tool: album.name,
      setting: "off",
      since: album.since,
    });
    expect((await caller()).permissions.toolVersions?.get(album.name)).toBe(
      album.since,
    );
    expect((await callAs(await caller(), album.name, input)).isError).toBe(
      true,
    );

    // An old build can write these names again, but it cannot give them versions.
    await stack.database.query(
      "update agent_tools set since = null where agent_id = $1",
      [id],
    );
    expect((await caller()).permissions.groups).toBeUndefined();
    expect(
      (await callAs(await caller(), callFor("/artists").name, { ids: "test" }))
        .isError,
    ).toBe(true);
  } finally {
    globalThis.fetch = original;
    delete process.env.SPOTIFY_CLIENT_ID;
    delete process.env.SPOTIFY_CLIENT_SECRET;
    await stack.stop();
  }
}, 60_000);

test("a failed API load is tried again", async () => {
  let tries = 0;
  const connector = {
    ...spotify,
    async api() {
      tries += 1;
      if (tries === 1) throw new Error("once");
      if (!spotify.api) throw new Error("Spotify has no API tools.");
      return spotify.api();
    },
  };
  await expect(loadApi(connector)).rejects.toThrow("once");
  expect((await loadApi(connector))?.api.calls.length).toBeGreaterThan(0);
  expect(tries).toBe(2);
});

test("the list and the notification keep a handmade title and an API tool title", async () => {
  expect(await titleShown("linear", "linear_comment_on_issue")).toBe(
    "Comment on issue",
  );
  const album = callFor("/albums");
  expect(await titleShown("spotify", album.name)).toBe(album.title);
});
