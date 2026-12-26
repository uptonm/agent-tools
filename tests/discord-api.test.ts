import { expect, test } from "bun:test";
import { apiTool } from "@agent-tools/api-tools";
import { connectors } from "@agent-tools/catalog";
import type { ToolContext } from "@agent-tools/internal";
import type { ApiCall } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import {
  FAKE_BOT_TOKEN,
  FAKE_DISCORD_APP,
  FAKE_GUILD,
  OTHER_CHANNEL,
  OTHER_GUILD,
  STEADY,
  THREAD,
} from "./fake-discord";
import { callAs } from "./mcp-caller";

const discord = connectors.find(({ service }) => service === "discord");
if (!discord) throw new Error("Discord is missing.");
const generated = await loadApi(discord);
if (!generated) throw new Error("Discord API tools are missing.");

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

const context: ToolContext = {
  userId: "test",
  keys: {
    async read() {
      return {};
    },
  },
};

test("Discord member writes cannot assign roles", async () => {
  const bodyRoles = generated.api.calls
    .filter(({ inputs }) => inputs.some(({ name }) => name === "roles"))
    .map(({ method, path }) => `${method} ${path}`)
    .sort();
  expect(bodyRoles).toEqual([
    "PATCH /guilds/{guild_id}/emojis/{emoji_id}",
    "POST /guilds/{guild_id}/emojis",
  ]);
  for (const method of ["PATCH", "PUT"] as const) {
    const call = callFor("/guilds/{guild_id}/members/{user_id}", method);
    const bodies: unknown[] = [];
    const tool = apiTool(
      {
        ...generated.api,
        async send({ body }) {
          bodies.push(JSON.parse(body ?? "{}"));
          return { response: Response.json({ ok: true }) };
        },
      },
      "Discord",
      call,
    );
    const memberFields = { nick: "fixture-member" };
    const joinFields = method === "PUT" ? { access_token: "fixture-join" } : {};
    await tool.run(
      {
        guild_id: FAKE_GUILD,
        user_id: STEADY,
        roles: JSON.stringify([THREAD]),
        confirm: true,
        ...memberFields,
        ...joinFields,
      },
      context,
    );
    expect(bodies).toEqual([{ ...memberFields, ...joinFields }]);
  }
});

test("Discord hides invite codes in audit changes and returns newly made codes", async () => {
  const audit = callFor("/guilds/{guild_id}/audit-logs");
  const invite = callFor("/channels/{channel_id}/invites", "POST");
  const run = (
    call: ApiCall,
    input: Record<string, unknown>,
    answer: unknown,
  ) =>
    apiTool(
      {
        ...generated.api,
        async send() {
          return { response: Response.json(answer) };
        },
      },
      "Discord",
      call,
    ).run(input, context);
  const changes = [
    {
      key: "code",
      old_value: "fixture-old-invite",
      new_value: "fixture-new-invite",
    },
    {
      key: "vanity_url_code",
      old_value: "fixture-old-vanity",
      new_value: "fixture-new-vanity",
    },
    { key: "name", old_value: "old name", new_value: "new name" },
  ];
  const result = JSON.stringify(
    await run(
      audit,
      { guild_id: FAKE_GUILD },
      {
        audit_log_entries: [{ changes }],
      },
    ),
  );
  expect(result).not.toMatch(/fixture-(old|new)-(invite|vanity)/);
  expect(result).toContain("old name");
  expect(result).toContain("new name");
  const created = await run(
    invite,
    {
      channel_id: THREAD,
      body: '{"max_uses":1}',
      confirm: true,
    },
    { code: "fixture-created-invite" },
  );
  expect(JSON.stringify(created)).toContain("fixture-created-invite");
});

test("Discord leaves out writes that change the connected bot", () => {
  const routes = "/applications/{application_id}/guilds/{guild_id}/commands";
  const omitted = [
    { method: "PATCH", path: "/guilds/{guild_id}/members/@me" },
    { method: "POST", path: routes },
    { method: "PUT", path: routes },
    { method: "PATCH", path: `${routes}/{command_id}` },
    { method: "DELETE", path: `${routes}/{command_id}` },
    { method: "PUT", path: `${routes}/{command_id}/permissions` },
  ] as const;
  for (const route of omitted) {
    expect(
      generated.api.leftOut.some(
        ({ method, path }) => method === route.method && path === route.path,
      ),
    ).toBe(true);
    expect(
      generated.api.calls.some(
        ({ method, path }) => method === route.method && path === route.path,
      ),
    ).toBe(false);
  }
  expect(callFor(routes).effect).toBe("read");
  expect(callFor(`${routes}/{command_id}/permissions`).effect).toBe("read");
});

test("Discord API tools stay Off, then run, hide secrets, and refuse another server", async () => {
  const stack = await startInProcess();
  const original = globalThis.fetch;
  let sends = 0;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host !== "discord.com") return original(input, init);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        `Bot ${FAKE_BOT_TOKEN}`,
      );
      expect(init?.redirect).toBe("manual");
      sends++;
      if (url.pathname === "/api/v10/invites/fixture-local") {
        return Response.json({
          guild: { id: FAKE_GUILD },
          code: "sample-invite-response",
        });
      }
      if (url.pathname === "/api/v10/invites/fixture-other") {
        return Response.json({ guild: { id: OTHER_GUILD } });
      }
      const response = await original(input, init);
      if (url.pathname === "/api/v10/users/@me" && response.ok) {
        const body = (await response.json()) as Record<string, unknown>;
        return Response.json({
          ...body,
          token: FAKE_BOT_TOKEN,
          privateKey: "fixture-only-private",
        });
      }
      return response;
    },
    original,
  );
  process.env.DISCORD_CLIENT_ID = FAKE_DISCORD_APP.clientId;
  process.env.DISCORD_CLIENT_SECRET = FAKE_DISCORD_APP.clientSecret;
  process.env.DISCORD_BOT_TOKEN = FAKE_DISCORD_APP.botToken;
  try {
    const app = await import("../apps/mcp/db/agents");
    const { changeFields } = await import("../apps/mcp/db/key-store");
    await changeFields(OWNER, "discord", () => ({
      botToken: FAKE_BOT_TOKEN,
      guildId: FAKE_GUILD,
    }));
    const clientId = "discord-api-test";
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

    const me = callFor("/users/@me");
    expect((await callAs(await caller(), me.name, {})).isError).toBe(true);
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

    const success = await callAs(await caller(), me.name, {});
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("home-bot");
    expect(success.text).not.toContain("fixture-only-private");
    expect(success.text).not.toContain(FAKE_BOT_TOKEN);

    const message = callFor("/channels/{channel_id}/messages/{message_id}");
    const ours = await callAs(await caller(), message.name, {
      channel_id: THREAD,
      message_id: STEADY,
    });
    expect(ours.isError).not.toBe(true);

    const otherChannel = await callAs(await caller(), message.name, {
      channel_id: OTHER_CHANNEL,
      message_id: STEADY,
    });
    expect(otherChannel.isError).toBe(true);
    expect(otherChannel.text).toContain("no such channel");

    const preview = callFor("/guilds/{guild_id}/preview");
    const otherGuild = await callAs(await caller(), preview.name, {
      guild_id: OTHER_GUILD,
    });
    expect(otherGuild.isError).toBe(true);

    const invite = callFor("/invites/{code}");
    const localInvite = await callAs(await caller(), invite.name, {
      code: "fixture-local",
    });
    expect(localInvite.isError).not.toBe(true);
    expect(localInvite.text).not.toContain("sample-invite-response");
    const otherInvite = await callAs(await caller(), invite.name, {
      code: "fixture-other",
    });
    expect(otherInvite.isError).toBe(true);
    expect(otherInvite.text).toContain("no such channel");
  } finally {
    globalThis.fetch = original;
    delete process.env.DISCORD_CLIENT_ID;
    delete process.env.DISCORD_CLIENT_SECRET;
    delete process.env.DISCORD_BOT_TOKEN;
    await stack.stop();
  }
}, 60_000);

test("Discord exposes only supported single-server routes and names access changes", () => {
  const routes = generated.api.calls.map(
    ({ path, method }) => `${method} ${path}`,
  );
  for (const excluded of [
    "GET /users/@me/guilds",
    "GET /stickers/{sticker_id}",
    "GET /applications/{application_id}/activity-instances/{instance_id}",
    "GET /lobbies/{lobby_id}",
    "POST /applications/{application_id}/commands",
    "DELETE /users/@me/guilds/{guild_id}",
    "DELETE /guilds/{guild_id}/integrations/{integration_id}",
  ])
    expect(routes).not.toContain(excluded);
  expect(
    callFor("/users/@me/channels", "POST").inputs.map(({ name, type }) => [
      name,
      type,
    ]),
  ).toEqual([["recipient_id", "string"]]);
  expect(callFor("/guilds/{guild_id}/onboarding", "PUT").group).toBe(
    "discord/access",
  );
  expect(callFor("/guilds/{guild_id}", "PATCH").careful).toBe(
    "Changes protection",
  );
  expect(callFor("/channels/{channel_id}/invites", "POST").careful).toBe(
    "Changes who gets in",
  );
});
