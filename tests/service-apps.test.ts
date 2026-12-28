import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import { seal } from "@agent-tools/internal";
import { Pool } from "pg";
import { createClients, factsOn, stateOn, visible } from "./clients";
import { EVERY_MACHINE_TOOL, MACHINE_OWN_PARTS } from "./every-part";
import { OWNER } from "./fake-clerk";
import { CLOUDFLARE_CLIENT } from "./fake-cloudflare-server";
import { FAKE_DISCORD_APP } from "./fake-discord";
import { PERMISSIONS } from "./fake-github-server";
import { GOOGLE_CLIENT } from "./fake-google-sign-in";
import { FAKE_KEY } from "./fake-linear";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { FAKE_SPOTIFY_APP } from "./fake-spotify";
import {
  FAKE_HOUR_TOKEN,
  FAKE_INSTALLATION,
  FAKE_VERCEL_APP,
  FAKE_VERCEL_TEAM,
  FAKE_VERCEL_TOKEN,
  installVercel,
  installVercelWithState,
  ON_ANOTHER_TEAM,
  REMOVED_INSTALLATION,
  VERCEL_NEXT,
} from "./fake-vercel";
import { forAgents } from "./for-agents";
import { type LocalStack, startLocalStack } from "./local-stack";

/** This server's own app at each service: settings of the deployment, that no page asks for. */

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
let github: { appId: string; privateKey: string };

beforeAll(async () => {
  stack = await startLocalStack();
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
  github = { appId: String(app.id), privateKey: pem };
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

beforeEach(async () => {
  await database.query("delete from connections");
  await database.query("delete from connector_fields");
});

type Browser = ReturnType<typeof clients.createBrowser>;

const countConnections = async () =>
  (await database.query("select 1 from connections")).rowCount;

const see = async (path = "/connectors") => {
  const response = await clients.createBrowser(OWNER).open(path);
  return visible(await response.text());
};

/** The names as they are in the Vercel project, and in docs/setup.md. */
const allSettings = () => ({
  LINEAR_CLIENT_ID: LINEAR_APP.clientId,
  LINEAR_CLIENT_SECRET: LINEAR_APP.clientSecret,
  DISCORD_CLIENT_ID: FAKE_DISCORD_APP.clientId,
  DISCORD_CLIENT_SECRET: FAKE_DISCORD_APP.clientSecret,
  DISCORD_BOT_TOKEN: FAKE_DISCORD_APP.botToken,
  SPOTIFY_CLIENT_ID: FAKE_SPOTIFY_APP.clientId,
  SPOTIFY_CLIENT_SECRET: FAKE_SPOTIFY_APP.clientSecret,
  GOOGLE_CLIENT_ID: GOOGLE_CLIENT.clientId,
  GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT.clientSecret,
  GITHUB_APP_ID: github.appId,
  GITHUB_PRIVATE_KEY: github.privateKey,
  CLOUDFLARE_CLIENT_ID: CLOUDFLARE_CLIENT.clientId,
  CLOUDFLARE_CLIENT_SECRET: CLOUDFLARE_CLIENT.clientSecret,
  VERCEL_SLUG: FAKE_VERCEL_APP.slug,
  VERCEL_TEAM: FAKE_VERCEL_APP.team,
  VERCEL_CLIENT_ID: FAKE_VERCEL_APP.clientId,
  VERCEL_CLIENT_SECRET: FAKE_VERCEL_APP.clientSecret,
});

/** Every connector that the page to add one leads to. */
const namesOn = (page: string) =>
  connectors
    .filter(({ service }) => page.includes(`href="/connectors/${service}"`))
    .map(({ label }) => label);

const ASKS_FOR_AN_APP = /client ID|client secret|private key|App ID/i;

const withApp = connectors.filter(({ connection }) => connection?.app);
/** Those that can't be connected without it. */
const onlyWithApp = withApp.filter(({ connection }) => !connection?.byHand);
const servicesIn = (names: string[]) =>
  new Set(names.map((name) => name.split("_")[0]));

test("a service whose app isn't set is nowhere, and can't be called by name", async () => {
  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  const page = await see("/connectors/add");
  const help = (await machine.run("--help")).stdout;
  const { stdout } = await machine.run("status");
  const { tools } = await clients.callMcp(token, "x", {});
  const offered = servicesIn(tools.map(({ name }) => name));
  expect(onlyWithApp).toHaveLength(6);
  for (const { service, label, tools } of onlyWithApp) {
    expect(page).not.toContain(label);
    expect(help).not.toContain(`  ${service} `);
    expect(stdout).not.toContain(`"${service}"`);
    expect(offered).not.toContain(service);
    const [tool] = tools;
    // Even with a connection from when it was set.
    await database.query(
      "insert into connections (user_id, service, encrypted_values) values ($1, $2, 'old')",
      [OWNER, service],
    );
    const mcp = await clients.callMcp(token, tool?.name ?? "", {});
    expect(mcp.text).toBe("invalid_input: No such tool.");
    const response = await fetch(`${stack.app}/api/tools/${tool?.name}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: "{}",
    });
    expect(await response.json()).toMatchObject({
      error: { code: "invalid_input", message: "No such tool." },
    });
    // The way back from the service leads nowhere either.
    const back = await clients.comeBack(clients.createBrowser(OWNER), service, {
      code: "code",
      state: "state",
    });
    expect(back).toContain("This sign-in was not started here");
    const own = await clients
      .createBrowser(OWNER)
      .open(`/connectors/${service}`);
    expect(own.status).toBe(404);
  }
  // The others can do without an app, and are all there.
  expect(namesOn(page)).toEqual(
    connectors
      .filter((each) => !onlyWithApp.includes(each))
      .map(({ label }) => label),
  );
  // A machine gets the parts that offer it tools, which need no app.
  for (const part of MACHINE_OWN_PARTS) expect(offered).toContain(part);
  expect(
    tools
      .map(({ name }) => name)
      .filter((name) => name.startsWith("artifacts_"))
      .sort(),
  ).toEqual(["artifacts_get", "artifacts_list", "artifacts_revoke_share"]);
  expect(offered.size).toBe(
    forAgents.length - onlyWithApp.length + MACHINE_OWN_PARTS.length,
  );
});

test("with their apps set, every service is offered, and no page asks for one", async () => {
  await stack.deploy({
    linear: LINEAR_APP,
    discord: FAKE_DISCORD_APP,
    spotify: FAKE_SPOTIFY_APP,
    google: GOOGLE_CLIENT,
    github,
    cloudflare: CLOUDFLARE_CLIENT,
    vercel: FAKE_VERCEL_APP,
  });
  const page = await see("/connectors/add");
  expect(namesOn(page)).toEqual(connectors.map(({ label }) => label));
  for (const { service, label } of withApp) {
    const own = await see(`/connectors/${service}`);
    expect(own).toContain(`>Connect ${label}<`);
    expect(own).not.toMatch(ASKS_FOR_AN_APP);
  }
  expect(page).not.toMatch(ASKS_FOR_AN_APP);
  for (const path of [
    "/connectors",
    "/connectors/add",
    "/machines",
    "/activity",
    "/home-connection",
  ]) {
    expect(await see(path)).not.toMatch(/server.?setup/i);
  }
  const machine = await clients.createSignedInMachine();
  const { tools } = await clients.callMcp(await machine.token(), "x", {});
  expect(tools).toHaveLength(EVERY_MACHINE_TOOL.length);
  expect(tools.some(({ name }) => name === "artifacts_provision_r2")).toBe(
    false,
  );
});

test("Vercel is connected by hand until its app is set, and that token works until Connect", async () => {
  await stack.deploy({});
  const browser = clients.createBrowser(OWNER);
  const machine = await clients.createSignedInMachine();
  const token = await machine.token();
  const seen: string[] = [];
  const seeVercel = async () => {
    const page = await see("/connectors/vercel");
    seen.push(page);
    return page;
  };
  /** The same answer from the CLI and MCP. */
  async function callBoth() {
    const cli = await machine.run("vercel", "list-domains");
    const mcp = await clients.callMcp(token, "vercel_list_domains", {});
    if (mcp.isError) expect(`${mcp.text}\n`).toBe(cli.stderr);
    else expect(JSON.parse(mcp.text)).toEqual(JSON.parse(cli.stdout));
    return cli;
  }
  // As it was before there was a button.
  let page = await seeVercel();
  for (const name of ["token", "team", "defaultProject"]) {
    expect(page).toContain(`name="${name}"`);
  }
  expect(page).toContain("The access token is saved encrypted");
  expect(page).not.toContain("How it connects");
  expect((await callBoth()).stderr).toBe(
    "missing_key: No vercel access token yet. Add it on the Connectors page.\n",
  );
  // Nothing comes back from Vercel to a server without the app.
  const early = { code: "code", state: "state" };
  const refused = await browser.open(
    `/connectors/vercel/callback?${new URLSearchParams(early)}`,
  );
  expect(refused.status).toBe(404);
  await clients.saveSettings(browser, "vercel", {
    token: FAKE_VERCEL_TOKEN,
    team: FAKE_VERCEL_TEAM,
    defaultProject: "site",
  });
  page = await seeVercel();
  expect(stateOn(page)).toBe("Working");
  expect(factsOn(page)).toMatchObject({ Team: FAKE_VERCEL_TEAM });
  expect(page).toContain(">Disconnect Vercel<");
  expect((await callBoth()).exitCode).toBe(0);

  // With the app, the token still works, and nobody is asked for it any more.
  await stack.deploy({ vercel: FAKE_VERCEL_APP });
  const OLD = "This uses the key you saved before, until you connect.";
  page = await seeVercel();
  expect(page).toContain(OLD);
  expect(stateOn(page)).toBe("Working");
  expect(page).not.toContain('name="token"');
  expect(page).not.toContain('name="team"');
  expect(page).toContain('name="defaultProject"');
  expect((await callBoth()).exitCode).toBe(0);

  const install = await clients.pressConnect(browser, "Vercel");
  const done = await clients.comeBack(
    browser,
    "vercel",
    installVercel(install),
  );
  expect(done).toContain("Vercel is connected.");
  expect(done).not.toContain(OLD);
  expect(await countConnections()).toBe(1);
  page = await seeVercel();
  expect(stateOn(page)).toBe("Working");
  // The setting from before still counts.
  expect(factsOn(page)).toMatchObject({
    Team: FAKE_VERCEL_TEAM,
    Project: "site",
    Production: "ready",
  });
  expect((await callBoth()).exitCode).toBe(0);

  // Removed at Vercel. The old token doesn't quietly take over.
  await browser.submit("/connectors/vercel", ">Disconnect Vercel");
  expect(await see("/connectors/vercel")).toContain(OLD);
  const again = await clients.pressConnect(browser, "Vercel");
  await clients.comeBack(
    browser,
    "vercel",
    installVercel(again, REMOVED_INSTALLATION),
  );
  expect((await callBoth()).stderr).toContain("Connect Vercel again");
  page = await seeVercel();
  expect(page).toContain("Vercel doesn't let Agent Tools in any more");
  expect(page).toContain(">Connect again<");

  // Without the app's settings, it's as it was before.
  await stack.deploy({});
  page = await seeVercel();
  expect(page).toContain('name="token"');
  expect(stateOn(page)).toBe("Working");
  expect((await callBoth()).exitCode).toBe(0);

  const { rows } = await database.query(
    "select activity::text as row from activity union all select connector_fields::text from connector_fields union all select connections::text from connections",
  );
  const all = [...seen, stack.log(), ...rows.map(({ row }) => row)].join("\n");
  for (const secret of [
    FAKE_VERCEL_TOKEN,
    FAKE_VERCEL_APP.clientSecret,
    FAKE_HOUR_TOKEN,
  ]) {
    expect(all).not.toContain(secret);
  }
}, 60_000);

/** Vercel's page, for a browser that presses Connect now. */
async function openVercel(browser: Browser) {
  const page = await clients.pressConnect(browser, "Vercel");
  expect(page.origin + page.pathname).toBe(
    "https://vercel.com/example/~/integrations/agent-tools",
  );
  return page;
}

test("Vercel may come back without a state, but only to an attempt of this browser's and with this server's team", async () => {
  await stack.deploy({ vercel: FAKE_VERCEL_APP });
  const NOT_STARTED = "This sign-in was not started here, or it took too long";
  const createBrowser = () => clients.createBrowser(OWNER);
  async function expectRefused(
    browser: Browser,
    answer: Record<string, string>,
    reason = NOT_STARTED,
  ) {
    const page = await clients.comeBack(browser, "vercel", answer);
    expect(page).toContain(reason);
    // It can be tried again from there.
    expect(page).toContain(">Connect Vercel<");
    expect(await countConnections()).toBe(0);
  }

  const browser = createBrowser();
  const page = await openVercel(browser);
  const answer = installVercel(page);
  expect(answer).not.toHaveProperty("state");

  // No attempt at all: another browser gets hold of a good answer.
  await expectRefused(createBrowser(), answer);

  // A state that does come back has to be right, and a wrong one uses up the attempt.
  const right = page.searchParams.get("state") ?? "";
  for (const state of ["", "made-up", `${right.slice(0, -4)}AAAA`]) {
    const asked = createBrowser();
    await openVercel(asked);
    await expectRefused(asked, { ...answer, state });
    await expectRefused(asked, answer);
  }

  // An old attempt, in a browser that kept its cookie for longer than it was told to.
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  const openWithAttempt = (until: number, answer: Record<string, string>) => {
    const attempt = {
      ...{ state: right, verifier: "verifier", until },
      redirectUri: `${stack.app}/connectors/vercel/callback`,
    };
    const label = `${OWNER}/browser/sign-in-vercel`;
    const kept = seal(key, label, JSON.stringify(attempt));
    const session = stack.clerk
      .sessionCookies(OWNER)
      .map((cookie) => cookie.split(";")[0]);
    return createBrowser().open(
      `/connectors/vercel/callback?${new URLSearchParams(answer)}`,
      {
        headers: { cookie: [...session, `sign-in-vercel=${kept}`].join("; ") },
      },
    );
  };
  const old = await openWithAttempt(Date.now() - 1000, answer);
  const refusal = old.headers.get("location") ?? "";
  expect(await see(refusal)).toContain(NOT_STARTED);
  expect(await countConnections()).toBe(0);

  // Another team, whatever the address says and even with the right state.
  for (const withState of [false, true]) {
    const asked = createBrowser();
    const theirs = await openVercel(asked);
    const state = theirs.searchParams.get("state") ?? "";
    await expectRefused(
      asked,
      {
        ...installVercel(theirs, ON_ANOTHER_TEAM),
        ...{ teamId: "team_1", configurationId: FAKE_INSTALLATION },
        ...(withState && { state }),
      },
      "Vercel was not connected, because this isn't the team example.",
    );
  }

  // None of that used up the first browser's attempt, or its code.
  expect(await clients.comeBack(browser, "vercel", answer)).toContain(
    "Vercel is connected.",
  );
  expect(await countConnections()).toBe(1);

  // The attempt works once, and so does the code.
  await database.query("delete from connections");
  await expectRefused(browser, installVercel(page));
  await openVercel(browser);
  await expectRefused(browser, answer, "it was used already or is too old");

  // The attempt that was too old above is fine otherwise, so only its age was wrong.
  const inTime = await openWithAttempt(
    Date.now() + 60_000,
    installVercel(page),
  );
  expect(inTime.headers.get("location")).toStartWith("/connected?");
  expect(await countConnections()).toBe(1);

  // Vercel may also pass the state on.
  await database.query("delete from connections");
  const withState = installVercelWithState(await openVercel(browser));
  expect(withState.state).not.toBe("");
  expect(await clients.comeBack(browser, "vercel", withState)).toContain(
    "Vercel is connected.",
  );
}, 60_000);

test("once it's saved, the browser goes on to Vercel's own page, and to no other", async () => {
  await stack.deploy({ vercel: FAKE_VERCEL_APP });
  const browser = clients.createBrowser(OWNER);
  const comeBackWith = async (next: string | undefined) => {
    const { next: _, ...answer } = installVercel(await openVercel(browser));
    const query = new URLSearchParams({ ...answer, ...(next && { next }) });
    const back = await browser.open(`/connectors/vercel/callback?${query}`);
    return back.headers.get("location") ?? "";
  };

  const path = await comeBackWith(VERCEL_NEXT);
  const { html, page, next } = await clients.goOnFrom(browser, path);
  expect(html).toContain("Vercel is connected");
  expect(html).toContain(`href="${VERCEL_NEXT}"`);
  expect(next).toBe(VERCEL_NEXT);
  expect(page).toStartWith("/connectors/vercel?notice=");
  // Vercel watches the window that it opened, which this header would cut off.
  const { headers } = await browser.open(path);
  expect(headers.get("cross-origin-opener-policy")).toBeNull();

  for (const next of [
    undefined,
    "not an address",
    "http://vercel.com/",
    "https://vercel.com.evil.example/",
    "https://vercel.com@evil.example/",
    "https://evil.example/?https://vercel.com/",
    "//evil.example/",
    "/connectors",
    "javascript:alert(1)//https://vercel.com/",
  ]) {
    await browser.submit("/connectors/vercel", ">Disconnect Vercel<");
    // It's connected all the same.
    const to = await comeBackWith(next);
    expect(to).toStartWith("/connectors/vercel?notice=");
    expect(visible(await (await browser.open(to)).text())).toContain(
      "Vercel is connected.",
    );
  }

  // Nobody can make that page lead elsewhere, and a stranger doesn't get to see it.
  const madeUp = await browser.open("/connected?to=made-up");
  expect(madeUp.headers.get("location")).toBe("/connectors");
  const stranger = await clients.createBrowser("user_stranger").open(path);
  expect(stranger.headers.get("location")).toBe("/not-allowed");
}, 60_000);

test("the old addresses of Server setup are gone", async () => {
  const owner = clients.createBrowser(OWNER);
  for (const path of [
    "/server-setup",
    "/server-setup/github/created?code=code&state=state",
  ]) {
    expect((await owner.open(path)).status).toBe(404);
    const posted = await owner.open(path, { method: "POST", body: "a=b" });
    expect(posted.ok).toBe(false);
  }
});

test("one wrong value only affects its own service", async () => {
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  await database.query(
    "insert into connector_fields (user_id, service, field, encrypted_value) values ($1, 'linear', 'apiKey', $2)",
    [OWNER, seal(key, `${OWNER}/linear`, FAKE_KEY)],
  );
  // One that's wrong, and one that's only half there. Linear's old key needs neither.
  await stack.deploy({
    github: { ...github, privateKey: "not a key" },
    discord: { clientId: FAKE_DISCORD_APP.clientId, clientSecret: "" },
    spotify: FAKE_SPOTIFY_APP,
  });
  expect(await see()).toContain("Example");
  const page = await see("/connectors/add");
  expect(page).toContain("Spotify");
  const linear = await see("/connectors/linear");
  expect(stateOn(linear)).toBe("Working");
  expect(factsOn(linear)).toMatchObject({ Organization: "Example" });
  expect(page).not.toContain("Discord");
  const browser = clients.createBrowser(OWNER);
  const next = await clients.pressConnect(browser, "GitHub");
  const refused = visible(
    await (await browser.open(next.pathname + next.search)).text(),
  );
  expect(refused).toContain("That isn't a private key.");
  expect(refused).not.toContain("not a key.");
  const machine = await clients.createSignedInMachine();
  expect((await machine.run("linear", "list-teams")).exitCode).toBe(0);
});

test("the deploy's check accepts the right values, and says what isn't offered", async () => {
  const all = await stack.checkApps(allSettings());
  expect(all).toMatchObject({ exitCode: 0, stderr: "" });
  expect(all.stdout.match(/: right\./g)).toHaveLength(withApp.length);

  // Empty ones too, as when a whole block is pasted and only some are filled in.
  const none = Object.fromEntries(
    Object.keys(allSettings()).map((name) => [name, " "]),
  );
  for (const settings of [{}, none]) {
    const { exitCode, stdout } = await stack.checkApps(settings);
    expect(exitCode).toBe(0);
    expect(stdout.match(/: not set, so it isn't offered\./g)).toHaveLength(
      onlyWithApp.length,
    );
    expect(stdout).toContain("Vercel: not set, so it is connected by hand.");
  }
});

test("the deploy's check stops for each wrong value but Spotify's, and names only the setting", async () => {
  const right = allSettings();
  const checkWithout = async (name: string) => {
    const service = name.split("_")[0]?.toLowerCase();
    const label = connectors.find((each) => each.service === service)?.label;
    const wrong = `wrong-value-of-${name}`;
    const refused = await stack.checkApps({ ...right, [name]: wrong });
    expect(refused.stdout.match(/: right\./g)).toHaveLength(withApp.length - 1);
    if (service === "spotify") {
      // It may block the app some day, and then everything else has to go on.
      expect({ name, ...refused }).toMatchObject({ exitCode: 0, stderr: "" });
      expect(refused.stdout).toMatch(
        new RegExp(`^Spotify: REFUSED\\. Either it blocked .*${name}`, "m"),
      );
    } else {
      expect({ name, ...refused }).toMatchObject({ name, exitCode: 1 });
      expect(refused.stdout).toMatch(
        new RegExp(`^${label}: WRONG\\. It refuses .*${name}`, "m"),
      );
      expect(refused.stdout.match(/WRONG/g)).toHaveLength(1);
      expect(refused.stderr).toContain("remove all of a service's to hide it");
    }
    const output = refused.stdout + refused.stderr;
    for (const value of [wrong, ...Object.values(right)]) {
      expect(output).not.toContain(value);
    }

    const { [name as keyof typeof right]: _, ...rest } = right;
    const half = await stack.checkApps(rest);
    expect(half.exitCode).toBe(1);
    expect(half.stdout).toContain(`${label}: WRONG. ${name} isn't set.`);
  };
  // A few at a time, because each is a process of its own.
  const names = Object.keys(right).values();
  const checkOn = async () => {
    for (const name of names) await checkWithout(name);
  };
  await Promise.all([checkOn(), checkOn(), checkOn()]);
}, 60_000);

test("only a service's own words stop a deploy, not a firewall or being down", async () => {
  const check = async (status: number, body: string) => {
    const { exitCode, stdout } = await stack.checkApps(allSettings(), {
      status,
      body,
    });
    const linesWith = (words: string) =>
      stdout
        .split("\n")
        .filter((line) => line.includes(words))
        .map((line) => line.split(":")[0]);
    return {
      exitCode,
      unchecked: linesWith("not checked, because it gave no clear answer"),
      wrong: linesWith("WRONG"),
    };
  };
  const everyLabel = withApp.map(({ label }) => label);
  const page = "<!DOCTYPE html><title>Access denied</title>";
  for (const [status, body] of [
    [403, page],
    [403, JSON.stringify({ error: "forbidden" })],
    [200, page],
    [429, page],
    [503, page],
  ] as const) {
    expect({ status, body, ...(await check(status, body)) }).toEqual({
      status,
      body,
      exitCode: 0,
      unchecked: everyLabel,
      wrong: [],
    });
  }
  // The ID and secret are right, but not for this grant. Only Cloudflare's and
  // Vercel's steps ask for the grant that is checked.
  const refused = JSON.stringify({ error: "unauthorized_client" });
  const { wrong, unchecked } = await check(400, refused);
  expect(wrong).toEqual(["Cloudflare", "Vercel"]);
  expect(unchecked).toContain("Linear");
  expect(unchecked).toContain("Google");
}, 60_000);

test("a service that doesn't answer doesn't stop a deploy", async () => {
  const { exitCode, stdout } = await stack.checkApps({
    ...allSettings(),
    FAKE_GITHUB_URL: "http://127.0.0.1:1",
  });
  expect(exitCode).toBe(0);
  expect(stdout).toContain(
    "GitHub: not checked, because it gave no clear answer.",
  );
});
