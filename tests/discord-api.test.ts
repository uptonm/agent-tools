import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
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
    const permissions = callFor(
      "/applications/{application_id}/guilds/{guild_id}/commands/{command_id}/permissions",
      "PUT",
    );
    const crossChannel = await callAs(await caller(), permissions.name, {
      application_id: FAKE_DISCORD_APP.clientId,
      guild_id: FAKE_GUILD,
      command_id: THREAD,
      permissions: JSON.stringify([
        { type: 3, id: OTHER_CHANNEL, permission: true },
      ]),
      confirm: true,
    });
    expect(crossChannel.isError).toBe(true);
    expect(crossChannel.text).toContain("no such channel");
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
