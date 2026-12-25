import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { seal, ToolError } from "@agent-tools/internal";
import { linear } from "@agent-tools/linear";
import { Pool } from "pg";
import { createClients, factsOn, stateOn, visible } from "./clients";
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
  await database.query("delete from connections");
  await database.query("delete from connector_fields");
});

/** What Linear's own page shows. */
const see = async (path = "/connectors/linear") =>
  visible(await (await clients.createBrowser(OWNER).open(path)).text());

/** As the form saved it before there was a Connect button. */
async function saveOldKey() {
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  await database.query(
    "insert into connector_fields (user_id, service, field, encrypted_value) values ($1, 'linear', 'apiKey', $2)",
    [OWNER, seal(key, `${OWNER}/linear`, FAKE_KEY)],
  );
}

test("the old key never reaches the browser", async () => {
  await saveOldKey();
  for (const path of ["/connectors", "/connectors/add", "/connectors/linear"]) {
    const page = await clients.createBrowser(OWNER).open(path);
    expect(page.status).toBe(200);
    // Also not in what is only there for the page's script.
    expect(await page.text()).not.toContain(FAKE_KEY);
  }
});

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

  // This server has no Linear app, so there is nothing to connect. The key still works.
  expect((await callBoth()).exitCode).toBe(0);
  let page = await see();
  expect(stateOn(page)).toBe("Working");
  expect(factsOn(page)).toMatchObject({ Organization: "Example" });
  expect(page).not.toContain(">Connect Linear<");
  expect(page).not.toContain(OLD);
  expect(page).not.toContain('name="apiKey"');

  await stack.deploy({ linear: LINEAR_APP });
  expect((await callBoth()).exitCode).toBe(0);
  page = await see();
  expect(page).toContain(OLD);
  expect(page).toContain(">Connect Linear<");

  // Saying no at Linear leaves the key in use.
  const refused = await clients.pressConnect(browser, "Linear");
  const state = refused.searchParams.get("state");
  await browser.open(
    `/connectors/linear/callback?error=access_denied&state=${state}`,
  );
  expect(await see()).toContain(OLD);

  await clients.connectLinear(browser);
  expect((await callBoth()).exitCode).toBe(0);
  page = await see();
  expect(stateOn(page)).toBe("Working");
  expect(factsOn(page)).toMatchObject({ Organization: "Example" });
  expect(page).not.toContain(OLD);
  expect(page).toContain(">Disconnect Linear<");

  // While it works, connecting again gets a new sign-in, and the old one works until then.
  const more = approve(
    await clients.pressConnect(browser, "Linear", "Connect again"),
  );
  expect((await callBoth()).exitCode).toBe(0);
  await browser.open(more.pathname + more.search);
  expect((await callBoth()).exitCode).toBe(0);
  expect(stateOn(await see())).toBe("Working");

  // When the sign-in ends, the old key doesn't quietly take over.
  await browser.submit("/connectors/linear", ">Disconnect Linear");
  await clients.connectLinear(browser, { isRemoved: true });
  expect((await callBoth()).stderr).toBe(
    "unauthorized: Linear doesn't accept this sign-in. Connect Linear again on the Connectors page.\n",
  );
  const back = approve(
    await clients.pressConnect(browser, "Linear", "Sign in again"),
  );
  await browser.open(back.pathname + back.search);
  expect((await callBoth()).exitCode).toBe(0);

  // Disconnecting goes back to it, and the page says so.
  await browser.submit("/connectors/linear", ">Disconnect Linear");
  expect((await callBoth()).exitCode).toBe(0);
  expect(await see()).toContain(OLD);
});

test("only this browser's own sign-in connects, and Disconnect ends it at Linear", async () => {
  const browser = clients.createBrowser(OWNER);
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

  await browser.submit("/connectors/linear", ">Disconnect Linear");
  expect(await savedConnection()).toBeUndefined();
  expect(await see()).toContain(">Connect Linear<");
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
  await browser.submit("/connectors/linear", ">Disconnect Linear");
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
  const page = await connection.signInPage(client, {
    state: "state",
    challenge,
  });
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
