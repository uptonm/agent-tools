import { expect, test } from "bun:test";
import { github } from "@agent-tools/github";
import { GITHUB_PAT_SCOPES } from "@agent-tools/internal";
import { startInProcess } from "./app-in-process";
import { addAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { codeIn, importsOf } from "./imports";

test("only a dedicated hosted GitHub sender may import the token reader", async () => {
  for (const folder of ["apps", "packages"]) {
    const imports = await importsOf(await codeIn(folder));
    expect(
      imports
        .filter(({ to }) => to.endsWith("/github-notifications-token"))
        .map(({ file }) => file),
    ).toEqual(folder === "apps" ? ["mcp/calls/github-notifications.ts"] : []);
  }
});

test("personal token versions isolate App settings and invalidate only personal-token requests", async () => {
  const fake = startFakeGithub();
  const undo = rerouteGithub(fake.url);
  const { app, pem } = fake.register({ permissions: PERMISSIONS });
  app.isInstalled = true;
  Object.assign(process.env, {
    GITHUB_APP_ID: String(app.id),
    GITHUB_PRIVATE_KEY: pem,
  });
  const { database, stop } = await startInProcess();
  try {
    const {
      changePersonalToken,
      personalMetadata,
      personalVersion,
      NOTIFICATIONS,
    } = await import("../apps/mcp/db/github-personal");
    const { readNotificationsToken } = await import(
      "../apps/mcp/db/github-notifications-token"
    );
    const { saveConnection, removeConnection } = await import(
      "../apps/mcp/db/connections"
    );
    const { settingsOf } = await import("../apps/mcp/connect/saved");
    const { neonKeyStore } = await import("../apps/mcp/db/key-store");
    const { toolContext } = await import("../apps/mcp/calls/tool-context");
    const { connectionVersion } = await import(
      "../apps/mcp/approvals/connection-version"
    );
    const { saveRequest } = await import("../apps/mcp/db/approvals");
    const { findAgent } = await import("../apps/mcp/db/agents");
    const agentId = await addAgent(database, "Inbox");
    const access = await findAgent(OWNER, agentId);
    expect(access).toBeDefined();
    const values = {
      token: `ghp_${"SentinelA".repeat(4)}`,
    };
    expect(await changePersonalToken(OWNER, undefined, values)).toBe(false);
    await saveConnection(OWNER, "github", {
      installationId: String(app.id * 10),
    });
    const ordinary = async () => [
      await neonKeyStore.read(OWNER, "github"),
      await settingsOf(OWNER, github),
      await toolContext(OWNER, github).keys.read(OWNER, "github"),
      await connectionVersion(OWNER, "github"),
    ];
    const before = await ordinary();
    const current = () => connectionVersion(OWNER, "github", 1, NOTIFICATIONS);
    const queue = async (tool: string, sequence: number) => {
      const request = await saveRequest({
        userId: OWNER,
        agentId,
        service: "github",
        tool,
        connection: await current(),
        input: { sequence },
      });
      if (!request) throw new Error("Expected an approval.");
      return request.id;
    };
    const status = async (id: string) =>
      (
        await database.query(
          "select status,encrypted_input from approvals where id=$1",
          [id],
        )
      ).rows[0];
    const cancelled = { status: "cancelled", encrypted_input: null };
    expect(await changePersonalToken(OWNER, undefined, values)).toBe(true);
    const first = await personalVersion(OWNER);
    if (!first) throw new Error("Token missing.");
    expect(await personalMetadata(OWNER)).toEqual({
      version: first,
      name: "Agent Tools dual auth",
      length: "40",
      expiry: new Date(fake.personal.expiry).toISOString(),
      scopes: GITHUB_PAT_SCOPES,
    });
    expect(await readNotificationsToken(OWNER, first)).toBe(values.token);
    expect(await readNotificationsToken("another", first)).toBeUndefined();
    expect(await ordinary()).toEqual(before);
    const appRequest = await queue("github_get_repo", 0);
    const one = await queue(NOTIFICATIONS, 1);
    const earlier = await current();
    const replacement = { ...values, token: `ghp_${"SentinelB".repeat(4)}` };
    const original = { ...fake.personal };
    for (const invalid of [
      { id: 123 },
      { status: 401 },
      { status: 302 },
      { expiry: "" },
      { expiry: "2020-01-01T00:00:00Z" },
      { expiry: "2026-02-30" },
      { scopes: "" },
      { scopes: `${original.scopes}, ${replacement.token}` },
    ]) {
      Object.assign(fake.personal, original, invalid);
      const result = await changePersonalToken(OWNER, first, replacement);
      expect(result).not.toBe(true);
      expect(String(result)).not.toContain("Sentinel");
    }
    fake.personal.scopes = `${original.scopes}, workflow`;
    expect(await changePersonalToken(OWNER, first, replacement)).toBe(
      "In Tokens (classic), deselect workflow.",
    );
    const scopes = original.scopes.split(", ");
    for (const missing of scopes) {
      fake.personal.scopes = scopes
        .filter((scope) => scope !== missing)
        .join(",");
      expect(await changePersonalToken(OWNER, first, replacement)).toBe(
        `In Tokens (classic), select ${missing}.`,
      );
    }
    Object.assign(fake.personal, original);
    expect(await personalVersion(OWNER)).toBe(first);
    expect((await status(one)).status).toBe("waiting");
    fake.personal.expiry = "2099-01-01T00:00:00Z";
    // If cancelling the queue fails, the credential write rolls back too.
    await database.query(`create function refuse_cancel() returns trigger language plpgsql as
      $$ begin raise exception 'fixture'; end $$;
      create trigger block_cancel before update on approvals for each row execute function refuse_cancel()`);
    await expect(
      changePersonalToken(OWNER, first, replacement),
    ).rejects.toThrow();
    expect(await readNotificationsToken(OWNER, first)).toBe(values.token);
    expect((await status(one)).status).toBe("waiting");
    await database.query("drop trigger block_cancel on approvals");
    expect(await changePersonalToken(OWNER, first, replacement)).toBe(true);
    expect(await current()).not.toBe(earlier);
    expect(await status(one)).toEqual(cancelled);
    expect(await changePersonalToken(OWNER, first, values)).toBe(false);
    expect(await readNotificationsToken(OWNER, first)).toBeUndefined();
    const second = await personalVersion(OWNER);
    if (!second) throw new Error("Missing replacement.");
    expect(await readNotificationsToken(OWNER, second)).toBe(replacement.token);
    expect((await personalMetadata(OWNER))?.expiry).toBe(
      "2099-01-01T00:00:00.000Z",
    );
    expect(await ordinary()).toEqual(before);
    expect(await findAgent(OWNER, agentId)).toEqual(access);
    // Breaking the ciphertext must not break any ordinary read, even metadata.
    await database.query(
      "update github_personal_tokens set encrypted_token='broken'",
    );
    expect(await ordinary()).toEqual(before);
    expect((await personalMetadata(OWNER))?.name).toBe("Agent Tools dual auth");
    const two = await queue(NOTIFICATIONS, 2);
    expect(await changePersonalToken(OWNER, second)).toBe(true);
    expect(await status(two)).toEqual(cancelled);
    expect((await status(appRequest)).status).toBe("waiting");
    expect(await readNotificationsToken(OWNER, second)).toBeUndefined();
    expect(await changePersonalToken(OWNER, undefined, values)).toBe(true);
    const three = await queue(NOTIFICATIONS, 3);
    await removeConnection(OWNER, "github");
    expect(await personalVersion(OWNER)).toBeUndefined();
    expect(await status(three)).toEqual(cancelled);
  } finally {
    undo();
    await fake.stop();
    await stop();
  }
}, 30000);
