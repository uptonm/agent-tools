import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { chmod, copyFile, link, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { nameOf } from "@agent-tools/cloudflare/home-box";
import { Pool } from "pg";
import { buildEditedCli, startServe } from "./cli-binary";
import { createClients, findForm, stateOn, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { idOf } from "./fake-cloudflare-data";
import { CLOUDFLARE_CLIENT } from "./fake-cloudflare-server";
import { installFakeCloudflared } from "./fake-cloudflared";
import { startFakeHomeAssistant } from "./fake-home-assistant";
import { type LocalStack, startLocalStack } from "./local-stack";

/**
 * Setting up the home box with Cloudflare, from the owner's browser to a call
 * that goes through the new tunnel. tests/cloudflare-setup.test.ts goes through
 * everything that can go wrong at Cloudflare.
 */

/** The app is at tools.example.com, so this is the usual address. */
const HOST = "home-connection.example.com";
const EVERYTHING = "Everything is made on Cloudflare.";
const ENDED = "The sign-in there has ended.";
const UNDONE = "What it had made is deleted again.";
const STILL_ACTIVE = "sign-in at Cloudflare may still be active.";

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
let laptop: Awaited<ReturnType<typeof clients.createSignedInMachine>>;
let box: typeof laptop;
let boxId: string;

type Browser = ReturnType<typeof clients.createBrowser>;

beforeAll(async () => {
  stack = await startLocalStack({ cloudflare: CLOUDFLARE_CLIENT });
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  laptop = await clients.createSignedInMachine();
  box = await clients.createSignedInMachine();
  const { rows } = await database.query(
    "select id from machines order by created_at desc limit 1",
  );
  boxId = rows[0].id;
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

let before: ReturnType<typeof everything>;
/** Everything on Cloudflare that the setup could touch. */
const everything = () => {
  const { records, tunnels, applications, policies, serviceTokens } =
    stack.cloudflare.state;
  return structuredClone({
    ...{ records, tunnels, applications, policies, serviceTokens },
  });
};

beforeEach(async () => {
  stack.cloudflare.reset();
  before = everything();
  await database.query("delete from home_boxes");
  await database.query("delete from home_box_setups");
  await database.query(
    "update machines set revoked_at = null, is_home_connection = false",
  );
});

const at = ({ pathname, search }: URL) => pathname + search;
const seeAt = async (browser: Browser, path = "/home-connection") =>
  visible(await (await browser.open(path)).text());

/** The page with the plan. Without a hostname, it's the usual address. */
const pathOfPlan = (hostname = "", machineId = boxId) =>
  `/home-connection/cloudflare?${new URLSearchParams({ machineId, hostname })}`;

/** Agrees to a plan, and returns where that leads: Cloudflare's sign-in, or back here. */
async function agree(browser: Browser, path = pathOfPlan()): Promise<URL> {
  const { response } = await browser.submit(path, "Sign in to Cloudflare");
  return new URL(response.headers.get("location") ?? "", stack.app);
}

/** Opens one address of ours, and returns the page it leads to. */
async function follow(browser: Browser, url: URL) {
  const response = await browser.open(at(url));
  const next = new URL(response.headers.get("location") ?? "", stack.app);
  expect(next.pathname).toBe("/home-connection");
  return seeAt(browser, at(next));
}

/** From the plan to back from Cloudflare. */
const setUp = async (browser: Browser, path = pathOfPlan()) =>
  follow(browser, stack.cloudflare.approve(await agree(browser, path)));

/** Presses "Check now" while the page checks the lock or waits for the box. */
async function checkNow(browser: Browser) {
  const { response } = await browser.submit("/home-connection", "Check now");
  return seeAt(browser, response.headers.get("location") ?? "/home-connection");
}

const tokensOf = async (machine: typeof box) =>
  (
    await fetch(`${stack.app}/api/home-box/token`, {
      method: "POST",
      headers: { authorization: `Bearer ${await machine.token()}` },
    })
  ).json();

const statusFor = async (machine: typeof box) =>
  (
    await fetch(`${stack.app}/api/home-box/status`, {
      headers: { authorization: `Bearer ${await machine.token()}` },
    })
  ).json();

const savedSetup = async () =>
  (await database.query("select * from home_box_setups")).rows[0];

const nameIn = (page: string) =>
  page.match(/agent-tools-home-connection-[0-9a-f]{16}/)?.[0] ?? "no name";

test("one action: from an empty page to a call through the new tunnel", async () => {
  const assistant = startFakeHomeAssistant();
  const cloudflared = await installFakeCloudflared(
    stack.folder,
    stack.cloudflare.url,
  );
  const { path } = cloudflared;
  const serve = await startServe(clients.cli, { home: box.home, path });
  stack.cloudflare.setup.edge.servePort = serve.port;
  await serve.waitFor("Home Connection doesn't run on this machine yet.");
  const browser = clients.createBrowser(OWNER);

  const start = await seeAt(browser);
  expect(start).toContain("agent-tools home-connection install");
  expect(start).toContain("Waiting for your machine…");
  // The link that the command shows.
  const led = await browser.open(`/home-connection?machine=${boxId}`);
  const plan = await seeAt(browser, led.headers.get("location") ?? "");
  const [, steps = ""] =
    plan.match(/What it makes on Cloudflare(.*?)<\/form>/s) ?? [];
  for (const text of [
    "an Access application",
    "one service token",
    "A tunnel",
    "a DNS record",
    "home-connection.[your domain]",
    "in the domain that Agent Tools itself runs on, or else in your only domain",
    "port 8765",
    "Zero Trust has to be set up first",
    "The free plan costs nothing, but Cloudflare asks for a way to pay",
  ]) {
    expect(steps).toContain(text);
  }
  expect(plan).not.toContain("this is deleted");
  expect(stack.cloudflare.state.changes).toEqual([]);

  const page = await agree(browser);
  expect(page.origin + page.pathname).toBe(
    "https://dash.cloudflare.com/oauth2/auth",
  );
  // Also the reads, which the server's client has as required ones.
  expect(page.searchParams.get("scope")?.split(" ").sort()).toEqual([
    "access-app.read",
    "access-app.write",
    "access-policy.read",
    "access-policy.write",
    "access-service-token.read",
    "access-service-token.write",
    "argotunnel.read",
    "argotunnel.write",
    "dns.write",
    "zone.read",
  ]);
  expect(stack.cloudflare.state.changes).toEqual([]);

  // Access takes a moment to lock a new address. The box gets nothing until it does.
  stack.cloudflare.setup.edge.lockDelay = 1;
  const back = stack.cloudflare.approve(page);
  // What else is in the address doesn't count.
  back.searchParams.set("hostname", "elsewhere.example.com");
  const done = await follow(browser, back);
  expect(done).toContain(`${EVERYTHING} ${ENDED}`);
  expect(stateOn(done)).toBe("Checking the lock");
  // Its machine is known, so starting again doesn't wait for one.
  expect(done).toContain("Start again");
  expect(done).not.toContain("Waiting for your machine…");
  expect(stack.cloudflare.activeGrants()).toEqual([]);
  expect(await tokensOf(box)).toEqual({ token: null });
  // The command on the machine at home can say what it waits for.
  expect(await statusFor(box)).toMatchObject({
    state: "unlocked",
    you: { id: boxId },
    machine: { id: boxId },
  });

  const open = await checkNow(browser);
  expect(open).toContain("Not yet: Cloudflare Access isn't protecting");
  expect(await tokensOf(box)).toEqual({ token: null });
  const locked = await checkNow(browser);
  expect(stateOn(locked)).toBe("Starting");
  expect(locked).toContain("to open the tunnel");
  expect(locked).not.toContain("Tunnel offline");

  await serve.waitFor("fake cloudflared: connected", 20_000);
  const online = await checkNow(browser);
  expect(stateOn(online)).toStartWith("Online");
  expect(online).toContain("Dec 24, 2027");
  expect(online).not.toContain("to open the tunnel");
  // Signing in there runs on the box, and so does the call.
  const { address, signIn } = assistant;
  await clients.saveSettings(browser, "assistant", { address });
  await clients.connect(browser, "Home Assistant", signIn.approve);
  const { stdout, stderr } = await laptop.run("assistant", "get-config");
  expect(stderr).toBe("");
  expect(JSON.parse(stdout)).toMatchObject({ location_name: "Test house" });
  expect(new Set(stack.cloudflare.setup.edge.used)).toEqual(
    new Set(["http://127.0.0.1:8765"]),
  );
  expect(stack.cloudflare.state.everOpen).toEqual([]);

  // Opening the way back again, by reloading or going back, does nothing.
  const after = everything();
  const changes = stack.cloudflare.state.changes.length;
  expect(changes).toBe(5);
  const again = await follow(browser, back);
  expect(again).toContain("was not started here");
  expect(everything()).toEqual(after);
  expect(stack.cloudflare.state.changes).toHaveLength(changes);
  expect((await laptop.run("assistant", "get-config")).stderr).toBe("");

  // Only the box itself gets the tunnel's token.
  expect(await tokensOf(laptop)).toEqual({ token: null });
  const { tunnelToken } = await tokensOf(box);
  const secrets = stack.cloudflare.setup.secrets();
  expect(secrets).toHaveLength(2);
  expect(secrets).toContain(tunnelToken);

  const [started, ...more] = await cloudflared.seen();
  expect(more).toEqual([]);
  expect(started?.argv).toEqual([
    ...["tunnel", "--no-autoupdate", "--config", "/dev/null"],
    ...["--metrics", expect.stringMatching(/^127\.0\.0\.1:\d+$/)],
    ...["run", "--token-file", "/dev/stdin"],
  ]);
  const dump = await Promise.all(
    ["home_boxes", "home_box_setups", "activity", "connections"].map((table) =>
      database.query(`select * from ${table}`),
    ),
  );
  const places = {
    pages: [start, plan, done, open, locked, online, again].join("\n"),
    addresses: [page, back].join("\n"),
    app: stack.log(),
    box: serve.output() + JSON.stringify(started),
    database: JSON.stringify(dump.map(({ rows }) => rows)),
    activity: JSON.stringify(dump[2]?.rows),
  };
  for (const [place, text] of Object.entries(places)) {
    for (const secret of [
      ...secrets,
      "cf-access",
      stack.cloudflare.app.clientSecret,
    ]) {
      expect({ place, has: text.includes(secret) }).toEqual({
        place,
        has: false,
      });
    }
  }
  // Setting up is no tool call.
  expect(places.activity).not.toContain(HOST);

  await serve.stop();
  await assistant.stop();
}, 60_000);

test("the command's link chooses its machine, and nothing else happens", async () => {
  const browser = clients.createBrowser(OWNER);
  const usual = await seeAt(browser);
  const placeOf = async (search: string) => {
    const { headers } = await browser.open(`/home-connection?${search}`);
    return headers.get("location");
  };
  expect(await placeOf(`machine=${boxId}`)).toBe(
    `/home-connection/cloudflare?machineId=${boxId}`,
  );

  // Someone else's, one that nobody has, and no ID at all.
  const foreign = crypto.randomUUID();
  await database.query(
    `insert into machines (id, user_id, name, system, token_hash)
     values ($1, 'user_stranger', 'foreign-machine', 'linux', 'no-hash')`,
    [foreign],
  );
  const count = usual.length;
  for (const id of [foreign, crypto.randomUUID(), "x", ""]) {
    expect(await placeOf(`machine=${id}`)).toBeNull();
    const page = await seeAt(browser, `/home-connection?machine=${id}`);
    expect(page).toContain("agent-tools home-connection install");
    expect(page).not.toContain("foreign-machine");
    expect(Math.abs(page.length - count)).toBeLessThan(500);
  }
  await database.query("delete from machines where id = $1", [foreign]);
  await database.query("update machines set revoked_at = now() where id = $1", [
    boxId,
  ]);
  expect(await placeOf(`machine=${boxId}`)).toBeNull();

  expect(await savedSetup()).toBeUndefined();
  const homes = await database.query("select * from home_boxes");
  expect(homes.rows).toEqual([]);
  expect(stack.cloudflare.state.changes).toEqual([]);
});

test("the pages' old address leads to the new one and nowhere else, and the callback isn't moved", async () => {
  const placeOf = async (path: string, browser?: Browser) => {
    const { headers } = await (browser
      ? browser.open(path)
      : fetch(stack.app + path, { redirect: "manual" }));
    return new URL(headers.get("location") ?? "", stack.app);
  };
  const nobody = clients.createBrowser();
  const signIn = stack.clerk.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL;
  const searches = [
    "",
    `?machine=${boxId}`,
    "?machine=a&hostname=",
    "?to=https://evil.example",
    "?//evil.example",
    "?machine=/%5Cevil.example%0d%0aLocation:%20//evil.example",
  ];
  for (const page of ["", "/cloudflare"]) {
    for (const search of searches) {
      const to = await placeOf(`/home-box${page}${search}`);
      expect(to.origin + to.pathname).toBe(
        `${stack.app}/home-connection${page}`,
      );
      // The same values. How they're written may differ.
      expect([...to.searchParams]).toEqual([...new URLSearchParams(search)]);
      const { origin, pathname } = await placeOf(at(to), nobody);
      expect(origin + pathname).toBe(signIn);
    }
  }
  for (const path of [
    "//evil.example/home-box",
    "/home-box//evil.example",
    "/home-box/%2F%2Fevil.example",
    "/home-box%2F%2Fevil.example",
    "/home-box/%5Cevil.example",
    "/home-box@evil.example",
    "/home-box/cloudflare//evil.example",
  ]) {
    expect((await placeOf(path)).origin).toBe(stack.app);
  }

  // Cloudflare only sends the browser back to the address it has. The callback
  // answers there itself: this sign-in wasn't started by this browser.
  const callback = "/home-box/cloudflare/callback?code=a&state=b";
  const owner = clients.createBrowser(OWNER);
  const answered = await placeOf(callback, owner);
  expect(answered.pathname).toBe("/home-connection");
  expect(await seeAt(owner, at(answered))).toContain(
    "This sign-in was not started here",
  );
  const { origin, pathname } = await placeOf(callback, nobody);
  expect(origin + pathname).toBe(signIn);
  expect(stack.cloudflare.state.changes).toEqual([]);
});

test("the forms suggest a Linux machine, or else the one chosen before", async () => {
  const browser = clients.createBrowser(OWNER);
  const suggested = async (path = "/home-connection") => {
    const page = await (await browser.open(path)).text();
    const options = [...page.matchAll(/<option[^>]*>/g)].map(String);
    const chosen = options.filter((option) => option.includes("selected"));
    return chosen.map((option) => option.match(/value="([^"]+)"/)?.[1]);
  };
  const { rows } = await database.query("select id from machines");
  const other = rows.map(({ id }) => id).find((id) => id !== boxId);
  await database.query(
    "update machines set system = case when id = $1 then 'darwin' else 'linux' end",
    [boxId],
  );
  try {
    expect(await suggested()).toEqual([other, other]);
    const changed = `/home-connection?machine=${boxId}&hostname=`;
    expect(await suggested(changed)).toEqual([boxId, boxId]);
    expect(await seeAt(browser, pathOfPlan())).toContain("macOS, signed in");
  } finally {
    await database.query("update machines set system = 'linux'");
  }
});

test("when the usual address is taken, nothing is made or replaced, and the owner chooses", async () => {
  const browser = clients.createBrowser(OWNER);
  const { state } = stack.cloudflare;
  // Each made by hand, and without the others.
  const ways: [string, () => unknown][] = [
    [
      `${HOST} already leads somewhere.`,
      () => {
        const records = state.records[idOf("example.com")] ?? [];
        const [first] = structuredClone(records);
        if (first) records.push({ ...first, id: idOf("theirs"), name: HOST });
      },
    ],
    [
      `There's already an Access application for ${HOST}.`,
      () => {
        const [first] = structuredClone(state.applications);
        const theirs = { id: "theirs", domain: HOST, destinations: [] };
        if (first) state.applications.push({ ...first, ...theirs });
      },
    ],
    [
      `already has a route for ${HOST}.`,
      () =>
        state.routes.set(state.tunnels[0]?.id ?? "", [
          { hostname: HOST, service: "http://nas" },
        ]),
    ],
  ];
  for (const [why, take] of ways) {
    stack.cloudflare.reset();
    take();
    before = everything();
    const page = await setUp(browser);
    expect(page).toContain(why);
    expect(page).toContain("The machine, and an address for it");
    expect(state.changes).toEqual([]);
    expect(everything()).toEqual(before);
  }

  const done = await setUp(browser, pathOfPlan("other.example.com"));
  expect(done).toContain(EVERYTHING);
  expect((await savedSetup()).made.hostname).toBe("other.example.com");
});

test("an address in use stays as it is", async () => {
  const browser = clients.createBrowser(OWNER);
  await setUp(browser, pathOfPlan("home-box.example.com"));
  await checkNow(browser);
  const addresses = async () =>
    (await database.query("select address from home_boxes")).rows;
  const old = [{ address: "https://home-box.example.com" }];
  expect(await addresses()).toEqual(old);
  const changes = stack.cloudflare.state.changes.length;

  // The command's link, and saving something else.
  const led = await browser.open(`/home-connection?machine=${boxId}`);
  expect(led.headers.get("location")).toBeNull();
  await browser.submit(
    "/home-connection?change=agent-tools",
    "Replace Agent Tools key",
  );
  // A plan from before it was there.
  expect(stack.cloudflare.approve(await agree(browser)).pathname).toBe(
    "/home-box/cloudflare/callback",
  );
  expect(await addresses()).toEqual(old);
  expect(stack.cloudflare.state.changes).toHaveLength(changes);
});

test("a machine that isn't in touch is shown as not finished, with the command that repairs it", async () => {
  const browser = clients.createBrowser(OWNER);
  await setUp(browser);
  await tokensOf(box);
  const starting = await checkNow(browser);
  expect(stateOn(starting)).toBe("Starting");
  expect(starting).not.toContain("home-connection install");
  await database.query(
    "update machines set last_seen_at = now() - interval '4 minutes' where id = $1",
    [boxId],
  );
  const page = await seeAt(browser);
  expect(stateOn(page)).toBe("Not finished");
  expect(visible(page)).toContain("The tunnel hasn't opened");
  expect(page).toContain("agent-tools home-connection install");
  // The service runs again.
  await tokensOf(box);
  expect(stateOn(await seeAt(browser))).toBe("Starting");
});

test("no agent can set up the home box", async () => {
  const token = await laptop.token();
  const { tools } = await clients.callMcp(token, "assistant_get_config", {});
  const names = tools.map(({ name }) => name);
  expect(names).toContain("cloudflare_list_tunnels");
  expect(names.filter((name) => /home.?box|set.?up/i.test(name))).toEqual([]);
  expect((await laptop.run("cloudflare", "--help")).stdout).not.toMatch(
    /home.?box|set.?up/i,
  );

  const stranger = clients.createBrowser("user_stranger");
  const nobody = clients.createBrowser();
  const callback = "/home-box/cloudflare/callback?code=a&state=b";
  for (const path of [pathOfPlan(), callback]) {
    for (const browser of [stranger, nobody]) {
      const page = await (await browser.open(path)).text();
      expect(page).not.toContain("Sign in to Cloudflare");
    }
    const { headers, status } = await fetch(new URL(path, stack.app), {
      redirect: "manual",
      headers: { authorization: `Bearer ${token}` },
    });
    expect({ status, to: headers.get("location") ?? "" }).not.toEqual({
      status: 200,
      to: expect.anything(),
    });
    expect(headers.get("location") ?? "").not.toContain("/home-connection");
  }
  // The owner's own form, sent by somebody else.
  const owner = clients.createBrowser(OWNER);
  const { body } = await owner.submit(pathOfPlan(), "Sign in to Cloudflare");
  const replayed = await stranger.open(pathOfPlan(), { method: "POST", body });
  expect(replayed.headers.get("location") ?? "").not.toContain(
    "cloudflare.com",
  );
  expect(await savedSetup()).toBeUndefined();
  expect(stack.cloudflare.state.changes).toEqual([]);
});

test("only the browser that agreed to a plan can finish it, and only with every permission", async () => {
  const browser = clients.createBrowser(OWNER);
  const other = clients.createBrowser(OWNER);
  const elsewhere = stack.cloudflare.approve(await agree(browser));
  expect(await follow(other, elsewhere)).toContain("was not started here");

  // The Connectors page's sign-in isn't this one, and the other way around.
  const connecting = await clients.pressConnect(browser, "Cloudflare");
  const { pathname, search } = stack.cloudflare.approve(connecting);
  expect(pathname).toBe("/connectors/cloudflare/callback");
  const swapped = new URL(`/home-box/cloudflare/callback${search}`, stack.app);
  expect(await follow(browser, swapped)).toContain("was not started here");

  const refused = await agree(browser);
  const no = new URL(refused.searchParams.get("redirect_uri") ?? "");
  no.searchParams.set("error", "access_denied");
  no.searchParams.set("state", refused.searchParams.get("state") ?? "");
  expect(await follow(browser, no)).toContain("access was not allowed");

  for (const without of [["dns.write"], ["access-app.write"]]) {
    const page = await agree(browser);
    const partial = stack.cloudflare.approve(page, { without });
    expect(await follow(browser, partial)).toContain(
      "Cloudflare left out permissions that are needed",
    );
    expect(stack.cloudflare.activeGrants()).toEqual([]);
  }

  // A plan that isn't ours.
  const { body } = await browser.submit(pathOfPlan(), "Sign in to Cloudflare");
  body.set("plan", `${String(body.get("plan")).slice(0, -4)}AAAA`);
  const forged = await browser.open(pathOfPlan(), { method: "POST", body });
  expect(
    await seeAt(browser, forged.headers.get("location") ?? "/home-connection"),
  ).toContain("That didn't come from the plan on this page.");
  expect(stack.cloudflare.state.changes).toEqual([]);
  expect(await tokensOf(box)).toEqual({ token: null });
});

test("it works when Cloudflare gives the permissions to write without those to read", async () => {
  const browser = clients.createBrowser(OWNER);
  const page = await agree(browser);
  const back = stack.cloudflare.approve(page, {
    without: [
      ...["argotunnel.read", "access-app.read"],
      ...["access-policy.read", "access-service-token.read"],
    ],
  });
  expect(await follow(browser, back)).toContain(`${EVERYTHING} ${ENDED}`);
  expect(stack.cloudflare.activeGrants()).toEqual([]);
});

test("an address that can't work isn't even planned", async () => {
  const browser = clients.createBrowser(OWNER);
  const { rows } = await database.query("select id from machines");
  for (const [hostname, machineId] of [
    ["example.com", boxId],
    ["home-box", boxId],
    ["home connection.example.com", boxId],
    ["*.example.com", boxId],
    ["home-box.example.com/path", boxId],
    [HOST, crypto.randomUUID()],
  ] as const) {
    const page = await seeAt(browser, pathOfPlan(hostname, machineId));
    expect(page).toContain("That doesn't work.");
    expect(page).not.toContain("Sign in to Cloudflare");
  }
  expect(rows.length).toBeGreaterThan(1);
  // People paste addresses.
  expect(
    await seeAt(browser, pathOfPlan(" https://Home-Connection.example.com/ ")),
  ).toContain(`>${HOST}<`);
});

test("it stops when things aren't as planned, and makes nothing", async () => {
  const browser = clients.createBrowser(OWNER);
  const isRefused = async (page: string, why: string) => {
    expect(page).toContain(why);
    expect(page).toContain(ENDED);
    expect(stack.cloudflare.activeGrants()).toEqual([]);
    expect(stack.cloudflare.state.changes).toEqual([]);
  };
  await isRefused(
    await setUp(browser, pathOfPlan("tools.example.com")),
    "already leads somewhere",
  );
  await isRefused(
    await setUp(browser, pathOfPlan("home-box.example.net")),
    "isn't directly under a zone",
  );

  // Taken between the plan and the yes.
  const taken = stack.cloudflare.approve(await agree(browser));
  const records = stack.cloudflare.state.records[idOf("example.com")] ?? [];
  const [first] = records;
  if (!first) throw new Error("No records.");
  records.push({ ...first, id: idOf("mine"), name: HOST });
  await isRefused(await follow(browser, taken), "already leads somewhere");
  records.pop();

  const revoked = stack.cloudflare.approve(await agree(browser));
  await database.query("update machines set revoked_at = now() where id = $1", [
    boxId,
  ]);
  await isRefused(await follow(browser, revoked), "That machine was revoked.");
  await database.query("update machines set revoked_at = null");

  const saved = stack.cloudflare.approve(await agree(browser));
  await database.query(
    `insert into home_boxes (user_id, machine_id, address, access_id, encrypted_access_secret, encrypted_token)
     values ($1, $2, 'https://by-hand.example.com', 'id', 'sealed', 'sealed')`,
    [OWNER, boxId],
  );
  // Not a page: what's saved here can't be opened.
  const response = await browser.open(at(saved));
  expect(response.headers.get("location")).toStartWith(
    "/home-connection?notice=",
  );
  await database.query("delete from home_boxes");
  expect(stack.cloudflare.activeGrants()).toEqual([]);
  expect(stack.cloudflare.state.changes).toEqual([]);
  expect(everything()).toEqual(before);
});

test("without Zero Trust it makes nothing, and leads to where that's set up", async () => {
  const browser = clients.createBrowser(OWNER);
  stack.cloudflare.state.hasZeroTrust = false;
  const back = stack.cloudflare.approve(await agree(browser));
  const answer = await browser.open(at(back));
  const page = await browser.open(answer.headers.get("location") ?? "");
  const html = await page.text();
  // The address is a link in the middle of the sentence.
  expect(visible(html).replace(/<[^>]+>/g, "")).toContain(
    `isn't set up in the account yet. Open https://one.dash.cloudflare.com once and choose a plan: the free one is enough. Otherwise, your own role in the account may not allow it. ${ENDED}`,
  );
  expect(html).toContain('href="https://one.dash.cloudflare.com"');
  expect(stack.log()).toContain(
    "The Home Connection setup failed. unauthorized: Cloudflare doesn't allow this sign-in to use Access (its code 10000).",
  );
  expect(stack.log()).not.toContain("Authentication error");
  expect(stack.cloudflare.state.changes).toEqual([]);
  expect(stack.cloudflare.activeGrants()).toEqual([]);

  stack.cloudflare.state.hasZeroTrust = true;
  expect(await setUp(browser)).toContain(EVERYTHING);
});

test("wherever it fails, it cleans up, ends the sign-in, and can run again", async () => {
  const browser = clients.createBrowser(OWNER);
  for (const kind of ["refused", "lost"] as const) {
    for (let change = 1; change <= 5; change++) {
      stack.cloudflare.state.changes.length = 0;
      stack.cloudflare.state.fault = { change, kind };
      const page = await setUp(browser);
      stack.cloudflare.state.fault = undefined;
      // Without an answer, the next setup looks again.
      const isSure = kind === "refused";
      expect({ kind, change, page }).toEqual({
        ...{ kind, change },
        page: expect.stringContaining(
          isSure
            ? `${UNDONE} ${ENDED} Cloudflare says: Made to fail`
            : `once more. ${ENDED}`,
        ),
      });
      expect(page).toContain(UNDONE);
      expect(page).toContain("Show what it will make");
      expect(everything()).toEqual(before);
      expect(stack.cloudflare.activeGrants()).toEqual([]);
      expect(await savedSetup()).toMatchObject({
        ...(isSure && { made: null }),
        ...{ encrypted_keys: null, busy_until: null, sign_in: null },
      });
    }
  }
  expect(stack.cloudflare.state.everOpen).toEqual([]);
  expect(await setUp(browser)).toContain(EVERYTHING);
}, 60_000);

test("a sign-in that Cloudflare won't end is tried twice, and then the page says how", async () => {
  const browser = clients.createBrowser(OWNER);
  stack.cloudflare.state.failedEnds = 1;
  expect(await setUp(browser)).toContain(`${EVERYTHING} ${ENDED}`);
  expect(stack.cloudflare.activeGrants()).toEqual([]);

  await database.query("delete from home_box_setups");
  stack.cloudflare.reset();
  stack.cloudflare.state.failedEnds = 2;
  stack.cloudflare.state.fault = { change: 2, kind: "refused" };
  const page = await setUp(browser);
  expect(page).toContain(UNDONE);
  expect(page).toContain("Cloudflare didn't confirm that the sign-in ended.");
  expect(page).toContain(
    "https://dash.cloudflare.com/profile/access-management/authorization",
  );
  const { endsAt } = (await savedSetup()).sign_in;
  const minutes = (Date.parse(endsAt) - Date.now()) / 60_000;
  expect(minutes).toBeGreaterThan(55);
  expect(minutes).toBeLessThan(61);
  // It keeps saying so, although nothing is left on Cloudflare.
  const later = await seeAt(browser);
  expect(later).toContain(STILL_ACTIVE);
  expect(later).toContain(`It runs out by itself at ${endsAt}.`);
  expect(later).not.toContain("still be on Cloudflare, named");
  // The next ones end their own, or don't get one. The old one is still active, and stays noted.
  const start = await agree(browser);
  const wrong = stack.cloudflare.approve(start);
  wrong.searchParams.set("code", "wrong");
  const refused = await follow(browser, wrong);
  expect(refused).toContain("Cloudflare didn't accept the sign-in.");
  expect(refused).toContain(`It runs out by itself at ${endsAt}.`);
  const done = await setUp(browser);
  expect(done).toContain(`${EVERYTHING} ${ENDED}`);
  expect(done).toContain(STILL_ACTIVE);
  expect(done).toContain(`It runs out by itself at ${endsAt}.`);
  expect(stack.cloudflare.activeGrants()).toHaveLength(1);
});

test("a database that hangs halfway doesn't keep it from cleaning up", async () => {
  const browser = clients.createBrowser(OWNER);
  const back = stack.cloudflare.approve(await agree(browser));
  const running = follow(browser, back);
  while (stack.cloudflare.state.changes.length === 0) await Bun.sleep(1);
  const locker = await database.connect();
  try {
    await locker.query("begin");
    await locker.query("lock table home_box_setups in access exclusive mode");
    expect(everything()).not.toEqual(before);
    const deadline = Date.now() + 25_000;
    while (stack.cloudflare.activeGrants().length > 0) {
      if (Date.now() > deadline) throw new Error("It still hangs.");
      await Bun.sleep(20);
    }
    expect(everything()).toEqual(before);
  } finally {
    await locker.query("rollback");
    locker.release();
  }
  const page = await running;
  expect(page).not.toContain(EVERYTHING);
  expect(page).toContain("Show what it will make");
  expect(await savedSetup()).toMatchObject({ busy_until: null });
}, 60_000);

test("no way of signing in leaves a sign-in behind that nobody hears of", async () => {
  const browser = clients.createBrowser(OWNER);
  // Without a permission, and Cloudflare doesn't confirm that it ended.
  stack.cloudflare.state.failedEnds = 2;
  const page = await agree(browser);
  const partial = stack.cloudflare.approve(page, { without: ["dns.write"] });
  const refused = await follow(browser, partial);
  expect(refused).toContain("permissions that are needed: DNS Write.");
  expect(refused).toContain("Cloudflare didn't confirm that the sign-in");
  expect(refused).toContain(STILL_ACTIVE);
  expect(stack.cloudflare.activeGrants()).toHaveLength(1);

  // The tokens got lost on the way.
  stack.cloudflare.reset();
  await database.query("delete from home_box_setups");
  stack.cloudflare.state.losesTokens = true;
  const lost = await setUp(browser);
  expect(lost).toContain("The sign-in may be active all the same.");
  expect(lost).toContain(STILL_ACTIVE);
  expect(lost).not.toContain("It runs out by itself");
  await database.query(
    `update home_box_setups set sign_in = '{"startedAt":"2026-01-01T00:00:00Z","endsAt":null}'`,
  );
  expect(await seeAt(browser)).not.toContain(STILL_ACTIVE);

  // Cloudflare's docs don't promise that it says how long a sign-in lasts.
  stack.cloudflare.reset();
  stack.cloudflare.state.expiresIn = undefined;
  const done = await setUp(browser);
  expect(done).toContain(`${EVERYTHING} ${ENDED}`);
  expect(done).not.toContain(STILL_ACTIVE);
  expect(stack.cloudflare.activeGrants()).toEqual([]);
});

test("what Cloudflare finishes late is deleted by the next setup", async () => {
  const browser = clients.createBrowser(OWNER);
  stack.cloudflare.state.fault = { change: 2, kind: "late" };
  const page = await setUp(browser);
  stack.cloudflare.state.fault = undefined;
  expect(everything()).toEqual(before);
  stack.cloudflare.state.finishLate();
  const old = nameOf((await savedSetup()).made.tag);
  expect(page).toContain(`the next setup looks for ${old} once more.`);
  expect(JSON.stringify(everything())).toContain(old);

  expect(await setUp(browser)).toContain(EVERYTHING);
  expect(JSON.stringify(everything())).not.toContain(old);
  expect(everything().applications).toHaveLength(
    before.applications.length + 1,
  );
});

test("a setup that isn't finished can't become the home box later", async () => {
  const browser = clients.createBrowser(OWNER);
  await setUp(browser);
  const { ids } = (await savedSetup()).made;
  // Another tab that still checks the lock.
  const check = async () => {
    const page = await (await browser.open("/home-connection")).text();
    const body = new FormData();
    for (const [name, value] of findForm(page, "Check now").hidden) {
      body.append(name, value);
    }
    return () => browser.open("/home-connection", { method: "POST", body });
  };
  const checkInOtherTab = await check();

  // The next setup can't delete it, because somebody built on it.
  const records = stack.cloudflare.state.records[idOf("example.com")] ?? [];
  const [first] = records;
  if (!first) throw new Error("No records.");
  const content = `${ids.tunnel}.cfargotunnel.com`;
  const blog = { id: idOf("blog"), name: "blog.example.com" };
  records.push({ ...first, ...blog, type: "CNAME", content });
  const page = await setUp(browser);
  expect(page).toContain("Nothing was deleted, because blog.example.com");
  expect(page).toContain("Nothing new was made.");
  expect(page).not.toContain("Checking the lock");
  await checkInOtherTab();
  expect(await tokensOf(box)).toEqual({ token: null });
  const kept = everything();

  // The owner takes care of it, and starts over at another address.
  await browser.submit("/home-connection", "Forget them");
  expect(everything()).toEqual(kept);
  expect(await seeAt(browser)).not.toContain("still be on Cloudflare");
  const other = pathOfPlan("home-box-2.example.com");
  expect(await seeAt(browser, other)).toContain("What it makes on Cloudflare");
  expect(await setUp(browser, other)).toContain(EVERYTHING);
  expect(everything().records[idOf("example.com")]?.slice(0, -1)).toEqual(
    kept.records[idOf("example.com")],
  );

  // By hand in the meantime: the older one doesn't take over, not even once that's removed.
  const checkAgain = await check();
  await database.query(
    `insert into home_boxes (user_id, machine_id, address, access_id, encrypted_access_secret, encrypted_token)
     values ($1, $2, 'https://by-hand.example.com', 'id', 'sealed', 'sealed')`,
    [OWNER, boxId],
  );
  await checkAgain();
  const saved = await database.query("select address from home_boxes");
  expect(saved.rows).toEqual([{ address: "https://by-hand.example.com" }]);
  await database.query("delete from home_boxes");
  await checkAgain();
  expect(await tokensOf(box)).toEqual({ token: null });
});

test("a problem that waiting won't solve is shown as what it is", async () => {
  const browser = clients.createBrowser(OWNER);
  await setUp(browser);
  expect(stateOn(await checkNow(browser))).toBe("Starting");
  stack.cloudflare.state.serviceTokens.pop();
  const page = await seeAt(browser);
  expect(page).toContain("Cloudflare refused Home Connection's service token.");
  expect(stateOn(page)).toBe("Offline");
});

test("the DNS tools leave the address alone while it's being set up", async () => {
  const browser = clients.createBrowser(OWNER);
  await clients.connect(browser, "Cloudflare", stack.cloudflare.approve);
  await setUp(browser);
  const { record } = (await savedSetup()).made.ids;
  const { stderr } = await laptop.run(
    ...["cloudflare", "delete-dns-record", "--confirm"],
    ...["--zone", "example.com", "--record", record],
  );
  expect(stderr).toContain(`Agent Tools itself needs ${HOST}`);
  await browser.submit("/connectors/cloudflare", ">Disconnect Cloudflare");
});

test("a run that died halfway blocks nothing, and the next one deletes what it left", async () => {
  const browser = clients.createBrowser(OWNER);
  const died = await seeAt(browser, pathOfPlan());
  expect(died).toContain("agent-tools-home-connection-");
  await setUp(browser);
  // As if it had died before it could note its last IDs, or end its sign-in.
  await database.query(
    `update home_box_setups set busy_until = now() + interval '5 minutes', encrypted_keys = null,
     sign_in = '{"startedAt":"2099-01-01T00:00:00.000Z","endsAt":"2099-01-01T01:00:00.000Z"}', made = jsonb_set(made::jsonb, '{ids}', '{}')`,
  );
  const old = nameOf((await savedSetup()).made.tag);
  const left = everything();

  expect(await seeAt(browser)).toContain("A setup is running.");
  const busy = stack.cloudflare.approve(await agree(browser));
  expect(await follow(browser, busy)).toContain("A setup is running already.");
  expect(everything()).toEqual(left);
  // The code wasn't used, so there's no sign-in to end.
  expect(stack.cloudflare.activeGrants()).toEqual([]);

  await database.query("update home_box_setups set busy_until = now()");
  const page = await seeAt(browser);
  expect(page).toMatch(new RegExp(`named <code[^>]*>${old}</code>`));
  expect(page).toContain(STILL_ACTIVE);
  expect(page).toContain("It runs out by itself at 2099-01-01T01:00:00.000Z.");
  const plan = await seeAt(browser, pathOfPlan());
  expect(plan).toContain("First, this is deleted:");
  expect(nameIn(plan)).toBe(old);

  // Something that looks the same, but that this app didn't make.
  const lookalike = "agent-tools-home-connection-0000000000000000";
  stack.cloudflare.state.tunnels.push({
    ...(left.tunnels[0] as (typeof left.tunnels)[number]),
    ...{ id: crypto.randomUUID(), name: lookalike },
  });
  expect(await setUp(browser)).toContain(EVERYTHING);
  const now = everything();
  const names = JSON.stringify(now);
  expect(names).not.toContain(old);
  expect(names).toContain(lookalike);
  const { made } = await savedSetup();
  expect(names).toContain(nameOf(made.tag));
  expect(now.tunnels).toHaveLength(before.tunnels.length + 2);
  expect(now.applications).toHaveLength(before.applications.length + 1);
  expect(now.serviceTokens).toHaveLength(before.serviceTokens.length + 1);
  expect(stack.cloudflare.state.everOpen).toEqual([]);
});

test("what was set up under the old name is named so, and deleted by the next setup", async () => {
  const browser = clients.createBrowser(OWNER);
  await setUp(browser);
  await checkNow(browser);
  const { made } = await savedSetup();
  const tag = "0123456789abcdef";
  const old = `agent-tools-home-box-${tag}`;
  const renamed = JSON.stringify(everything()).replaceAll(
    nameOf(made.tag),
    old,
  );
  Object.assign(stack.cloudflare.state, JSON.parse(renamed));
  await database.query("update home_box_setups set made = $1", [
    JSON.stringify({ ...made, tag }),
  ]);
  await browser.submit(
    "/home-connection?change=remove",
    ">Remove Home Connection<",
  );
  expect(await seeAt(browser)).toContain(old);
  expect(await seeAt(browser, pathOfPlan())).toContain(old);
  expect(await setUp(browser)).toContain(EVERYTHING);
  expect(JSON.stringify(everything())).not.toContain(old);
  expect(everything().tunnels).toHaveLength(before.tunnels.length + 1);
});

test("two at once: one runs, and the other changes nothing", async () => {
  const [one, two] = [OWNER, OWNER].map((user) => clients.createBrowser(user));
  if (!one || !two) throw new Error("No browsers.");
  const ways = [
    stack.cloudflare.approve(await agree(one)),
    stack.cloudflare.approve(await agree(two)),
  ] as const;
  const pages = await Promise.all([follow(one, ways[0]), follow(two, ways[1])]);
  const made = pages.filter((page) => page.includes(EVERYTHING));
  expect(made).toHaveLength(1);
  // The other came too early, or too late for what its plan said.
  const [other] = pages.filter((page) => !page.includes(EVERYTHING));
  expect(other).toMatch(/A setup is running already|Another setup ran since/);
  expect(stack.cloudflare.state.changes).toHaveLength(5);
  expect(stack.cloudflare.activeGrants()).toEqual([]);
});

test("removing the home box and setting it up again, at the same address", async () => {
  const browser = clients.createBrowser(OWNER);
  await setUp(browser);
  await checkNow(browser);
  const first = await savedSetup();
  expect(await tokensOf(box)).toMatchObject({ token: expect.any(String) });

  // While there's a home box, no setup is offered, and one that was planned before is refused.
  expect(await seeAt(browser)).not.toContain("Show what it will make");
  await browser.submit(
    "/home-connection?change=remove",
    ">Remove Home Connection<",
  );
  expect(await tokensOf(box)).toEqual({ token: null });
  expect(await seeAt(browser)).toContain(`${nameOf(first.made.tag)}`);

  expect(await setUp(browser)).toContain(`${EVERYTHING} ${ENDED}`);
  await checkNow(browser);
  const second = await savedSetup();
  expect(second.made.tag).not.toBe(first.made.tag);
  expect(second.made.hostname).toBe(HOST);
  expect(JSON.stringify(everything())).not.toContain(nameOf(first.made.tag));
  const now = everything();
  expect(now.tunnels).toHaveLength(before.tunnels.length + 1);
  expect(await tokensOf(box)).toMatchObject({
    tunnelToken: expect.any(String),
  });

  expect(stack.cloudflare.state.everOpen).toEqual([]);

  // Somebody built on the old one: then nothing is deleted, and nothing new is made.
  await browser.submit(
    "/home-connection?change=remove",
    ">Remove Home Connection<",
  );
  const [record] = stack.cloudflare.state.records[idOf("example.com")] ?? [];
  if (!record) throw new Error("No records.");
  const content = `${second.made.ids.tunnel}.cfargotunnel.com`;
  const blog = { ...record, id: idOf("blog"), name: "blog.example.com" };
  stack.cloudflare.state.records[idOf("example.com")]?.push({
    ...{ ...blog, type: "CNAME", content },
  });
  const kept = everything();
  const refused = await setUp(browser, pathOfPlan("home-box-2.example.com"));
  expect(refused).toContain("Nothing was deleted, because blog.example.com");
  expect(refused).toContain(ENDED);
  expect(everything()).toEqual(kept);
}, 30_000);

test("the same running box opens the new tunnel after a second setup", async () => {
  const { path } = await installFakeCloudflared(
    stack.folder,
    stack.cloudflare.url,
  );
  // The same, only less patient.
  const cli = await buildEditedCli(stack.folder, async (repo) => {
    const file = join(repo, "apps/cli/serve/tunnel.ts");
    const source = await Bun.file(file).text();
    const faster = source.replace(
      /(LOOK|CHECK)_EVERY_MS = 15_000/g,
      "$1_EVERY_MS = 300",
    );
    expect(faster.match(/ = 300;/g)).toHaveLength(2);
    await Bun.write(file, faster);
  });
  const serve = await startServe(cli, { home: box.home, path });
  stack.cloudflare.setup.edge.servePort = serve.port;
  const browser = clients.createBrowser(OWNER);
  const waitUntilOnline = async () => {
    for (let left = 40; left > 0; left--) {
      if (stateOn(await checkNow(browser)).startsWith("Online")) return;
      await Bun.sleep(250);
    }
    throw new Error(`Not online: ${serve.output()}`);
  };
  await setUp(browser);
  await waitUntilOnline();
  const first = await savedSetup();

  // The old cloudflared is still connected, and connects again whenever it's cut off.
  await browser.submit(
    "/home-connection?change=remove",
    ">Remove Home Connection<",
  );
  expect(await setUp(browser)).toContain(EVERYTHING);
  expect(JSON.stringify(everything())).not.toContain(nameOf(first.made.tag));
  await waitUntilOnline();
  expect(serve.output()).toContain("Looking again.");
  expect(stack.cloudflare.state.everOpen).toEqual([]);
  await serve.stop();
}, 60_000);

test("a connected box keeps its tunnel when it's removed, and closes it when it's signed out", async () => {
  const { path, seen } = await installFakeCloudflared(
    stack.folder,
    stack.cloudflare.url,
  );
  // The same, only asking more often.
  const folder = join(stack.folder, "asks-often");
  const cli = await buildEditedCli(folder, async (repo) => {
    const file = join(repo, "apps/cli/serve/tunnel.ts");
    const faster = (await Bun.file(file).text())
      .replace(/(LOOK|CHECK)_EVERY_MS = 15_000/g, "$1_EVERY_MS = 200")
      .replace("ASK_EVERY_MS = 6 * 60 * 60_000", "ASK_EVERY_MS = 200");
    expect(faster.match(/ = 200;/g)).toHaveLength(3);
    await Bun.write(file, faster);
  });
  const serve = await startServe(cli, { home: box.home, path });
  stack.cloudflare.setup.edge.servePort = serve.port;
  const browser = clients.createBrowser(OWNER);
  await setUp(browser);
  await checkNow(browser);
  await serve.waitFor("fake cloudflared: connected");
  const [started] = await seen();
  const status = started?.argv[started.argv.indexOf("--metrics") + 1];
  const isOpen = async () =>
    (await fetch(`http://${status}/ready`).catch(() => undefined))?.ok ?? false;

  // The next setup deletes this tunnel, and that's how the box notices.
  await browser.submit(
    "/home-connection?change=remove",
    ">Remove Home Connection<",
  );
  await Bun.sleep(1_500);
  expect(await isOpen()).toBe(true);
  expect(serve.output()).not.toContain("Looking again.");

  await database.query("update machines set revoked_at = now() where id = $1", [
    boxId,
  ]);
  await serve.waitFor("Looking again.");
  expect(await isOpen()).toBe(false);
  expect(await seen()).toHaveLength(1);
  await serve.stop();
  await rm(folder, { recursive: true });
}, 60_000);

test("an upgraded box closes the tunnel, starts again and opens it again", async () => {
  const { path, seen } = await installFakeCloudflared(
    stack.folder,
    stack.cloudflare.url,
  );
  const file = join(stack.folder, "installed-agent-tools");
  await link(clients.cli, file);
  const systemd = join(stack.folder, "systemd");
  await Bun.write(
    systemd,
    `#!/bin/sh\nSYSTEMD_EXEC_PID=$$ exec ${file} "$@"\n`,
  );
  await chmod(systemd, 0o755);
  const old = await startServe(systemd, { home: box.home, path });
  stack.cloudflare.setup.edge.servePort = old.port;
  const browser = clients.createBrowser(OWNER);
  await setUp(browser);
  await checkNow(browser);
  await old.waitFor("fake cloudflared: connected", 20_000);
  expect(stateOn(await seeAt(browser))).toStartWith("Online");

  // As `agent-tools upgrade` does.
  await copyFile(clients.cli, `${file}.new`);
  await rename(`${file}.new`, file);
  await old.waitFor("This CLI was replaced. Restarting.", 20_000);
  const replacedAt = Date.now();
  expect(await old.exited).toBe(0);
  // Not held up by the connections that cloudflared keeps.
  expect(Date.now() - replacedAt).toBeLessThan(5_000);
  const [first] = await seen();
  const status = first?.argv[first.argv.indexOf("--metrics") + 1];
  const gone = await fetch(`http://${status}/ready`).catch(() => "gone");
  expect(gone).toBe("gone");
  expect(stateOn(await seeAt(browser))).toBe("Offline");

  const next = await startServe(systemd, {
    ...{ home: box.home, path, port: old.port },
  });
  await next.waitFor("fake cloudflared: connected");
  expect(stateOn(await seeAt(browser))).toStartWith("Online");
  expect(await seen()).toHaveLength(2);
  expect(stack.cloudflare.state.everOpen).toEqual([]);
  await next.stop();
}, 90_000);

test("without the server's client, only the way by hand is there, and nothing says why", async () => {
  const browser = clients.createBrowser(OWNER);
  const agreed = await agree(browser);
  const back = stack.cloudflare.approve(agreed);
  await stack.deploy({});
  try {
    const page = await seeAt(browser);
    expect(page).toContain("agent-tools home-connection install");
    expect(page).toContain("Check and save");
    expect(page).not.toContain("Show what it will make");
    // The command's link leads to the form, with its machine.
    const led = await seeAt(browser, `/home-connection?machine=${boxId}`);
    expect(led).toContain("The tunnel to it");
    expect(led).not.toContain("home-connection install");
    expect(page).not.toMatch(/Server setup|isn't (set|available)/);

    const plan = await browser.open(pathOfPlan());
    expect(new URL(plan.headers.get("location") ?? "", stack.app).href).toBe(
      `${stack.app}/home-connection`,
    );
    // Somebody was at Cloudflare while the client was taken away.
    expect(await follow(browser, back)).toContain(
      "Cloudflare isn't available on this server.",
    );
    expect(await savedSetup()).toMatchObject({ made: null, busy_until: null });
    expect(everything()).toEqual(before);
  } finally {
    await stack.deploy({ cloudflare: CLOUDFLARE_CLIENT });
  }
  expect(await seeAt(browser)).toContain("Show what it will make");
}, 30_000);
