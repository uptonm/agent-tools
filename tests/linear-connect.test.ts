import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { seal, ToolError } from "@agent-tools/internal";
import { linear } from "@agent-tools/linear";
import { Pool } from "pg";
import { createClients, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { FAKE_KEY } from "./fake-linear";
import { approve, LINEAR_APP } from "./fake-linear-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";

/** Linear from the key that was saved before to the Connect button, and back. */

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;

beforeAll(async () => {
  stack = await startLocalStack();
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

beforeEach(async () => {
  await database.query("delete from server_apps");
  await database.query("delete from connections");
  await database.query("delete from connector_fields");
});

const see = async (path = "/connectors") =>
  visible(await (await clients.createBrowser(OWNER).open(path)).text());

/** Linear's part of a page. */
const seeLinear = async (path?: string) =>
  (await see(path)).match(/<h[23]>Linear<.*?<\/section>/s)?.[0] ?? "";

/** As the form saved it before there was a Connect button. */
async function saveOldKey() {
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  await database.query(
    "insert into connector_fields (user_id, service, field, encrypted_value) values ($1, 'linear', 'apiKey', $2)",
    [OWNER, seal(key, `${OWNER}/linear`, FAKE_KEY)],
  );
}

const savedConnection = async (): Promise<string | undefined> =>
  (await database.query("select encrypted_values from connections")).rows[0]
    ?.encrypted_values;

test("the old key works until Linear is connected, through every step on the way", async () => {
  await saveOldKey();
  const browser = clients.createBrowser(OWNER);
  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  /** The same answer from the CLI and MCP. */
  async function callBoth() {
    const cli = await machine.run("linear", "list-teams");
    const mcp = await clients.callMcp(token, "linear_list_teams", {});
    if (mcp.isError) expect(`${mcp.text}\n`).toBe(cli.stderr);
    else expect(JSON.parse(mcp.text)).toEqual(JSON.parse(cli.stdout));
    return cli;
  }
  const OLD = "This uses the key you saved before, until you connect.";

  // The deploy: nothing is set up yet.
  expect((await callBoth()).exitCode).toBe(0);
  // The status comes in after the rest, at the end of the page.
  const WORKING = "Working. Ada Owner";
  expect(await see()).toContain(WORKING);
  let page = await seeLinear();
  expect(page).toContain(OLD);
  expect(page).toContain("This server has no Linear app yet.");
  expect(page).not.toContain('name="apiKey"');

  await clients.saveLinearApp(browser);
  expect((await callBoth()).exitCode).toBe(0);
  page = await seeLinear();
  expect(page).toContain(OLD);
  expect(page).toContain(">Connect Linear<");

  // Saying no at Linear leaves the key in use.
  const refused = await clients.pressConnect(browser, "Linear");
  const state = refused.searchParams.get("state");
  await browser.open(
    `/connectors/linear/callback?error=access_denied&state=${state}`,
  );
  expect(await seeLinear()).toContain(OLD);

  await clients.connectLinear(browser);
  expect((await callBoth()).exitCode).toBe(0);
  expect(await see()).toContain(WORKING);
  page = await seeLinear();
  expect(page).not.toContain(OLD);
  expect(page).toContain(">Disconnect Linear<");

  // When the sign-in ends, the old key doesn't quietly take over.
  await browser.submit("/connectors", ">Disconnect Linear");
  await clients.connectLinear(browser, { isRemoved: true });
  expect((await callBoth()).stderr).toBe(
    "unauthorized: Linear doesn't accept this sign-in. Connect Linear again on the Connectors page.\n",
  );
  const back = approve(
    await clients.pressConnect(browser, "Linear", "Reconnect"),
  );
  await browser.open(back.pathname + back.search);
  expect((await callBoth()).exitCode).toBe(0);

  // Disconnecting goes back to it, and the page says so.
  await browser.submit("/connectors", ">Disconnect Linear");
  expect((await callBoth()).exitCode).toBe(0);
  expect(await seeLinear()).toContain(OLD);
});

test("Server setup links to a form that's filled in, and checks the app first", async () => {
  const callback = `${stack.app}/connectors/linear/callback`;
  const setup = await seeLinear("/server-setup");
  const link = new URL(setup.match(/href="(https:[^"]+)"/)?.[1] ?? "");
  expect(link.origin + link.pathname).toBe(
    "https://linear.app/settings/api/applications/new",
  );
  expect(JSON.parse(link.searchParams.get("manifest") ?? "")).toEqual({
    schemaVersion: "1.0.0",
    distribution: "private",
    display: { description: expect.any(String) },
    developer: { name: "agent-tools" },
    oauth: {
      client_name: "agent-tools",
      client_uri: stack.app,
      redirect_uris: [callback],
      grant_types: ["authorization_code"],
    },
  });
  expect(setup).toContain(`<code>${callback}</code>`);

  const wrong = { ...LINEAR_APP, clientSecret: "wrong-secret" };
  const browser = clients.createBrowser(OWNER);
  const refused = await clients.saveLinearApp(browser, wrong);
  expect(visible(refused)).toContain(
    "Not saved. Linear rejected this server's client ID or secret.",
  );
  expect(refused).not.toContain("wrong-secret");
  expect((await database.query("select 1 from server_apps")).rowCount).toBe(0);

  await clients.saveLinearApp(browser);
  const saved = await seeLinear("/server-setup");
  expect(saved).toContain("Set up. Saved ");
  expect(saved).not.toContain(LINEAR_APP.clientId);
  expect(saved).not.toContain(LINEAR_APP.clientSecret);
});

test("only this browser's own sign-in connects, and Disconnect ends it at Linear", async () => {
  const browser = clients.createBrowser(OWNER);
  await clients.saveLinearApp(browser);
  const page = await clients.pressConnect(browser, "Linear");
  expect(page.origin + page.pathname).toBe(
    "https://linear.app/oauth/authorize",
  );
  expect(Object.fromEntries(page.searchParams)).toMatchObject({
    client_id: LINEAR_APP.clientId,
    redirect_uri: `${stack.app}/connectors/linear/callback`,
    response_type: "code",
    scope: "read,write",
    actor: "user",
    code_challenge_method: "S256",
  });
  expect(page.href).not.toContain(LINEAR_APP.clientSecret);

  const back = approve(page);
  const elsewhere = clients.createBrowser(OWNER);
  await elsewhere.open(back.pathname + back.search);
  expect(await savedConnection()).toBeUndefined();
  const forged = new URL(back);
  forged.searchParams.set("state", "A".repeat(43));
  await browser.open(forged.pathname + forged.search);
  // That used up the sign-in, so the real answer comes too late.
  await browser.open(back.pathname + back.search);
  expect(await savedConnection()).toBeUndefined();

  await clients.connectLinear(browser);
  const saved = await savedConnection();
  const machine = await clients.createSignedInMachine();
  const create = ["create-issue", "--title=Hi", "--team=ENG", "--confirm"];
  expect((await machine.run("linear", ...create)).stderr).toBe("");

  await browser.submit("/connectors", ">Disconnect Linear");
  expect(await savedConnection()).toBeUndefined();
  expect(await seeLinear()).toContain("Not connected.");
  expect((await machine.run("linear", "list-teams")).stderr).toBe(
    "missing_key: Linear isn't connected. Connect it on the Connectors page.\n",
  );

  // Even with the old tokens back in place, Linear refuses them.
  await database.query(
    "insert into connections (user_id, service, encrypted_values) values ($1, 'linear', $2)",
    [OWNER, saved],
  );
  expect((await machine.run("linear", "list-teams")).stderr).toStartWith(
    "unauthorized: Linear doesn't accept this sign-in.",
  );
  // It's gone at Linear already, so this only forgets it here.
  await browser.submit("/connectors", ">Disconnect Linear");
  expect(await savedConnection()).toBeUndefined();
});

test("a refresh whose answer got lost can be repeated, for 30 minutes", async () => {
  const { connection } = linear;
  if (connection?.kind !== "oauth") throw new Error("Linear has no OAuth.");
  const client = {
    app: LINEAR_APP,
    settings: {},
    redirectUri: "https://tools.example.com/connectors/linear/callback",
  };
  const verifier = "verifier";
  const challenge = new Bun.CryptoHasher("sha256")
    .update(verifier)
    .digest("base64url");
  const page = connection.signInPage(client, { state: "state", challenge });
  const code = approve(new URL(page)).searchParams.get("code") ?? "";
  const answer = { code, issuer: undefined, verifier };
  const { refreshToken = "" } = await connection.exchange(client, answer);

  const lost = await connection.refresh(client, refreshToken);
  const again = await connection.refresh(client, refreshToken);
  expect(again.refreshToken).not.toBe(refreshToken);
  const works = async ({ accessToken = "" }) =>
    linear.status({
      userId: OWNER,
      keys: { read: async () => ({ accessToken }) },
    });
  expect(await works(again)).toMatchObject({ organization: "Example" });
  expect(await works(lost)).toMatchObject({ organization: "Example" });

  const realNow = Date.now;
  Date.now = () => realNow() + 31 * 60_000;
  try {
    const late = connection.refresh(client, refreshToken);
    await expect(late).rejects.toBeInstanceOf(ToolError);
    await expect(late).rejects.toMatchObject({ code: "unauthorized" });
  } finally {
    Date.now = realNow;
  }
});
