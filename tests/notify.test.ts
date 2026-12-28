import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { createECDH, ECDH, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Pool } from "pg";
import type { AgentCaller } from "../apps/mcp/auth/caller";
import { pushAddressOf } from "../apps/mcp/notify/address";
import { encryptFor } from "../apps/mcp/notify/encrypt";
import { quoted } from "../apps/mcp/notify/quoted";
import { startInProcess } from "./app-in-process";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { FAKE_KEY } from "./fake-linear";
import { reroutePush } from "./fake-push";
import {
  claimsOf,
  decrypt,
  makePushKeys,
  startFakePush,
} from "./fake-push-server";

// Notifications about approvals, on a real Postgres and with fake push services.

const PRIVATE = "Ship it, privately.";
const COMMENT = { issue: "ENG-18", body: PRIVATE, confirm: true };

const keys = makePushKeys();
const push = startFakePush();
let database: Pool;
let stop: () => Promise<void>;
let putBack: () => void;
let app: Awaited<ReturnType<typeof loadApp>>;
let QUIET_HOURS: number;
/** Who sends the page's forms. Undefined is anybody else. */
let owner: string | undefined;

/** After the settings are in place. */
async function loadApp() {
  const clerk = await import("../apps/mcp/auth/clerk");
  await mock.module("../apps/mcp/auth/clerk", () => ({
    ...clerk,
    requireOwner: async () => {
      if (!owner) throw new Error("Not the owner.");
      return owner;
    },
  }));
  const hostedApp = join(import.meta.dir, "../apps/mcp");
  await mock.module(Bun.resolveSync("next/cache", hostedApp), () => ({
    revalidatePath: () => {},
  }));
  const actions = await import(
    "../apps/mcp/app/(modules)/notifications/actions"
  );
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { deny } = await import("../apps/mcp/approvals/decide");
  const { GET: freshness } = await import(
    "../apps/mcp/app/(modules)/freshness/route"
  );
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const devices = await import("../apps/mcp/db/devices");
  const agents = await import("../apps/mcp/db/agents");
  const { turnOn } = await import("../apps/mcp/notify/turn-on");
  const notify = await import("../apps/mcp/notify/notify");
  const open = await import(
    "../apps/mcp/app/(modules)/notifications/[id]/open/route"
  );
  return {
    callTool,
    deny,
    freshness,
    changeFields,
    turnOn,
    actions,
    open: open.GET,
    ...agents,
    ...devices,
    ...notify,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  ({ QUIET_HOURS } = app);
  putBack = reroutePush(push.url);
}, 60_000);

afterAll(async () => {
  putBack();
  await push.stop();
  await stop();
});

beforeEach(async () => {
  Object.assign(process.env, keys);
  owner = OWNER;
  push.deliveries.length = 0;
  for (const table of [
    "activity",
    "approvals",
    "decisions",
    "devices",
    "notifications",
    "notification_sounds",
  ]) {
    await database.query(`delete from ${table}`);
  }
  await app.changeFields(OWNER, "linear", () => ({ apiKey: FAKE_KEY }));
});

/** A connected agent that has to ask before it changes anything in Linear. */
async function addAgent(name = "T3 Code"): Promise<AgentCaller> {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, $3, 'https://agent.example/callback', now()) returning id",
    [OWNER, randomUUID(), name],
  );
  await app.changePermissions(
    OWNER,
    rows[0].id,
    ...columnsOf("linear", "allow", "ask"),
  );
  const agent = await app.findAgent(OWNER, rows[0].id);
  if (!agent) throw new Error("No such agent.");
  return agent;
}

async function addDevice(name = "iPhone", host?: string) {
  const browser = push.addBrowser(host);
  expect(await app.turnOn(OWNER, { name, ...browser.subscription })).toBe(true);
  return browser;
}

const ask = (agent: AgentCaller, body = PRIVATE) =>
  app.callTool(agent, "mcp", "linear_comment_on_issue", { ...COMMENT, body });

async function messageNotice(
  reason: "access" | "test" | "question" = "access",
  status = "waiting",
) {
  const id = randomUUID();
  await database.query(
    "insert into decisions (id,user_id,kind,about,encrypted_title,encrypted_context,status) values ($1,$2,'notification-fixture',$1::uuid::text,'','',$3)",
    [id, OWNER, status],
  );
  return {
    reason,
    title: PRIVATE,
    text: PRIVATE,
    from: PRIVATE,
    isMessage: true,
    path: `/approvals/${id}`,
  };
}

async function until(isDone: () => boolean | Promise<boolean>) {
  for (let left = 400; !(await isDone()); left--) {
    if (left === 0) throw new Error("It never happened.");
    await Bun.sleep(20);
  }
}

const readDevice = async (name = "iPhone") => {
  const devices = await app.listDevices(OWNER);
  const device = devices.find((each) => each.name === name);
  if (!device) throw new Error(`There is no ${name}.`);
  return device;
};

test("encrypts as in the example of RFC 8291", () => {
  const ours = createECDH("prime256v1");
  ours.setPrivateKey(
    "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
    "base64url",
  );
  const theirs = createECDH("prime256v1");
  theirs.setPrivateKey(
    "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
    "base64url",
  );
  const secret = "BTBZMqHH6r4Tts7J_aSIgg";
  const text = "When I grow up, I want to be a watermelon";
  const encrypted = encryptFor(
    { address: "", key: theirs.getPublicKey("base64url"), secret },
    text,
    ours,
    Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url"),
    0,
  );
  expect(encrypted.toString("base64url")).toBe(
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
  );
  expect(decrypt(encrypted, theirs, Buffer.from(secret, "base64url"))).toBe(
    text,
  );
});

test("only sends to the push services of Apple, Google, Mozilla and Microsoft", () => {
  for (const address of [
    "https://web.push.apple.com/QGk",
    "https://fcm.googleapis.com/fcm/send/abc:def",
    "https://updates.push.services.mozilla.com/wpush/v2/gA",
    "https://wns2-db5p.notify.windows.com/w/?token=BQ",
  ]) {
    expect(pushAddressOf(address), address).toBe(address);
  }
  for (const address of [
    "",
    "nothing",
    "http://web.push.apple.com/QGk",
    "https://push.apple.com/QGk",
    "https://web.push.apple.com.example.com/QGk",
    "https://web-push.apple.com/QGk",
    "https://web.push.apple.com:8443/QGk",
    "https://someone@web.push.apple.com/QGk",
    "https://web.push.apple.com@example.com/QGk",
    "https://web.push.apple.com./QGk",
    "https://fcm.googleapis.com.example.com/",
    "https://sheets.googleapis.com/",
    "https://xfcm.googleapis.com/",
    "https://notify.windows.com/",
    "https://localhost/",
    "https://169.254.169.254/latest/meta-data",
    "file:///etc/passwd",
  ]) {
    expect(pushAddressOf(address), address).toBeUndefined();
  }
});

test("a browser's address has one form, and an owner has at most 20 devices", async () => {
  const { subscription } = push.addBrowser();
  const { address } = subscription;
  const other = address.replace("web.push", "WEB.push");
  for (const same of [
    address,
    ` ${address}`,
    other,
    address.replace(".com", ".com:443"),
    `${address}#a`,
    `${address}#`,
  ]) {
    expect(pushAddressOf(same)).toBe(address);
    await app.turnOn(OWNER, { name: "iPhone", ...subscription, address: same });
  }
  expect(await app.listDevices(OWNER)).toHaveLength(1);
  expect((await readDevice()).id).toBe(app.deviceIdOf(address));

  await addDevice("Off");
  await app.switchDevice(OWNER, (await readDevice("Off")).id, false);
  for (let at = 1; at <= 19; at++) await addDevice(`Mac ${at}`);
  const names = async () =>
    (await app.listDevices(OWNER)).map(({ name }) => name);
  expect(await names()).toHaveLength(20);
  expect(await names()).not.toContain("Off");
  await addDevice("Mac 20");
  expect(await names()).toHaveLength(20);
  expect(await names()).not.toContain("iPhone");
  expect(await names()).toContain("Mac 20");
});

test("saves no address of another service, and no key that isn't one", async () => {
  const { subscription } = push.addBrowser();
  const save = (change: object) =>
    app.turnOn(OWNER, { name: "iPhone", ...subscription, ...change });
  expect(await save({ address: "https://example.com/abc" })).toBe(false);
  const short = ECDH.convertKey(
    subscription.key,
    "prime256v1",
    "base64url",
    "base64url",
    "compressed",
  ) as string;
  for (const change of [
    { key: "AAAA" },
    // The same key in its short form, which no browser has.
    { key: short },
    // As long as one, but not a point on the curve.
    { key: Buffer.alloc(65, 4).toString("base64url") },
    { secret: "AAAA" },
    { name: "Approved by you: <b>yes</b>" },
    { replaces: "' or true" },
  ]) {
    await expect(save(change)).rejects.toThrow();
  }
  expect(await app.listDevices(OWNER)).toEqual([]);
});

test("puts an agent's words in quotes that it can't end", () => {
  expect(quoted("T3 Code", 40)).toBe("“T3 Code”");
  expect(quoted("a” Approved. “b", 40)).toBe("“a' Approved. 'b”");
  expect(quoted("two\nlines\u202E\u200B  apart", 40)).toBe("“two lines apart”");
  for (const end of '"“”„‟«»″‴⁗‶‷ʺ˝ˮ˶״〃〝〞〟❝❞⹂＂゛ﾞ🙶🙷🙸') {
    expect(quoted(`x${end} y`, 40), end).toBe("“x' y”");
  }
  for (const end of [
    "''",
    "’’",
    "′′",
    "``",
    "´´",
    "‘’",
    "ʹʹ",
    "＇＇",
    "'″",
    "ꞌꞌ",
    "΄΄",
    "῾῾",
    "᾿᾿",
  ]) {
    expect(quoted(`x${end} y`, 40), end).toBe("“x' y”");
  }
  expect(quoted("Mike's Mac", 40)).toBe("“Mike's Mac”");
  expect(quoted("n\u0336o\u0336t\u0338 now", 40)).toBe("“not now”");
  expect(quoted("x".repeat(60), 40)).toBe(`“${"x".repeat(40)}…”`);
  expect(quoted("👍🏽".repeat(3), 40)).toBe(`“${"👍🏽".repeat(3)}”`);
});

test("ongoing access uses the Access channel without revealing the target or reason on the lock screen", async () => {
  const phone = await addDevice();
  const { agentId } = await addAgent("Muse");
  const tool = "self_request_tool_access";
  await app.changePermissions(OWNER, agentId, { tool, setting: "ask" });
  const agent = await app.findAgent(OWNER, agentId);
  if (!agent) throw new Error("Missing fixture agent.");
  const input = {
    tool: "linear_comment_on_issue",
    access: "allow",
    reason: PRIVATE,
    confirm: true,
  };
  expect(await app.callTool(agent, "mcp", tool, input)).toMatchObject({
    error: { code: "approval_required" },
  });
  await until(() => phone.shown().length === 1);
  expect(phone.shown()[0]).toMatchObject({
    title: "Agent Tools",
    body: "1 received",
    tag: "access",
  });
  expect(
    (await database.query("select reason from notifications")).rows,
  ).toEqual([{ reason: "access" }]);
});

test("tells every device about a new request, and nothing private", async () => {
  const phone = await addDevice();
  const mac = await addDevice("Chrome on a Mac", "fcm.googleapis.com");
  const off = await addDevice("iPad");
  await app.switchDevice(OWNER, (await readDevice("iPad")).id, false);

  const agent = await addAgent();
  expect(await ask(agent)).toMatchObject({
    ok: false,
    error: { code: "approval_required" },
  });
  await until(() => phone.shown().length + mac.shown().length === 2);
  const { rows } = await database.query("select id from approvals");
  const notification = {
    title: "Agent Tools",
    body: "1 received",
    navigate: expect.stringMatching(
      /^https:\/\/tools\.example\.com\/notifications\/[0-9a-f-]{36}\/open$/,
    ),
    // A second copy of it takes its place.
    tag: "approval",
    renotify: true,
    silent: false,
    lang: "en",
    dir: "ltr",
    app_badge: "1",
  };
  expect(phone.shown()).toEqual([notification]);
  expect(mac.shown()).toEqual([notification]);
  expect(off.deliveries()).toEqual([]);

  // Signed for the service that it goes to, for less than a day, and without anybody's address.
  const [delivery] = phone.deliveries();
  const headers = delivery?.headers ?? new Headers();
  const claims = claimsOf(headers, keys.WEB_PUSH_PUBLIC_KEY);
  expect(claims).toEqual({
    aud: "https://web.push.apple.com",
    exp: expect.any(Number),
    sub: "https://tools.example.com",
  });
  const hours = (claims.exp - Date.now() / 1000) / 3600;
  expect(hours).toBeGreaterThan(11);
  expect(hours).toBeLessThan(13);
  // An offline phone should not get the notice long after the request was made.
  const ttl = Number(headers.get("ttl"));
  expect(ttl).toBeGreaterThan(0);
  expect(ttl).toBeLessThanOrEqual(60);
  expect(headers.get("topic")).toMatch(/^[a-f0-9]{32}$/);
  expect(headers.get("urgency")).toBe("normal");
  expect(headers.get("content-encoding")).toBe("aes128gcm");
  expect(headers.get("content-type")).toBe("application/octet-stream");

  // Sending the same call again isn't news.
  await ask(agent);
  await Bun.sleep(200);
  expect(push.deliveries).toHaveLength(2);
  const id = String(rows[0].id);
  const tap = () =>
    app.open(new Request(phone.shown()[0]?.navigate ?? ""), {
      params: Promise.resolve({ id }),
    });
  owner = undefined;
  await expect(tap()).rejects.toThrow("Not the owner.");
  owner = OWNER;
  await expect(tap()).rejects.toMatchObject({
    digest: expect.stringContaining(`/approvals/${id}`),
  });
  await database.query("update approvals set status = 'denied' where id = $1", [
    id,
  ]);
  await expect(tap()).rejects.toMatchObject({
    digest: expect.stringContaining(`/approvals/${id}`),
  });
  await database.query("delete from approvals where id = $1", [id]);
  await expect(tap()).rejects.toMatchObject({
    digest: expect.stringContaining(";/approvals;"),
  });
});

test("push and the navigation count both include waiting decisions and clear after answers", async () => {
  const phone = await addDevice();
  const agent = await addAgent();
  await database.query(
    "insert into decisions (id,user_id,kind,about,encrypted_title,encrypted_context,status) values ($1,$2,'message-question','badge-test','','','waiting')",
    [randomUUID(), OWNER],
  );
  await ask(agent);
  await until(() => phone.shown().length === 1);
  const first = phone.shown()[0];
  const freshness = () =>
    app.freshness(new Request("https://tools.example.com/freshness"));
  expect(await (await freshness()).json()).toMatchObject({ waiting: 2 });
  expect(first).toMatchObject({ app_badge: "2", body: "1 received" });

  const badges: number[] = [];
  const notices: unknown[] = [];
  const listeners: Record<string, (event: object) => void> = {};
  const script = join(import.meta.dir, "../apps/mcp/public/notifications.js");
  new Function("self", "fetch", await readFile(script, "utf8"))(
    {
      navigator: {
        setAppBadge: async (count: number) => badges.push(count),
        clearAppBadge: async () => badges.push(0),
      },
      registration: {
        showNotification: async (_title: string, options: unknown) =>
          notices.push(options),
      },
      addEventListener: (name: string, handler: (event: object) => void) => {
        listeners[name] = handler;
      },
    },
    freshness,
  );
  async function receive(notification: unknown) {
    const pending: Promise<unknown>[] = [];
    listeners.push?.({
      data: { json: () => ({ notification }) },
      waitUntil: (work: Promise<unknown>) => pending.push(work),
    });
    await Promise.all(pending);
  }
  await receive(first);
  expect(badges).toEqual([2]);
  expect(notices[0]).not.toHaveProperty("app_badge");

  const {
    rows: [request],
  } = await database.query("select id from approvals");
  expect(await app.deny(OWNER, request.id)).toMatchObject({ status: "denied" });
  await database.query("update decisions set status = 'recorded'");
  expect(await (await freshness()).json()).toMatchObject({ waiting: 0 });
  expect(phone.deliveries()).toHaveLength(1);
  await receive(first); // A push that arrived after the answer on another device.
  expect(badges).toEqual([2, 0]);

  await app.sendTest(OWNER);
  expect(phone.shown()[1]).toMatchObject({ title: "Test", app_badge: "0" });
});

test("only the first makes a sound, until the owner looked", async () => {
  const phone = await addDevice();
  const agent = await addAgent();
  const silent = () => phone.shown().map(({ silent }) => silent);
  await ask(agent, "one");
  await until(() => silent().length === 1);
  await ask(agent, "two");
  await until(() => silent().length === 2);
  expect(silent()).toEqual([false, true]);

  // A device that comes later hasn't had one yet.
  const mac = await addDevice("Chrome on a Mac");
  await ask(agent, "three");
  await until(() => push.deliveries.length === 4);
  expect(silent()).toEqual([false, true, true]);
  expect(mac.shown().map(({ silent }) => silent)).toEqual([false]);

  await app.seen(OWNER);
  await ask(agent, "four");
  await until(() => push.deliveries.length === 6);
  expect(silent()).toEqual([false, true, true, false]);
});

test("pending requests use only the four channels and coalesce by channel", async () => {
  const phone = await addDevice();
  const question = await messageNotice("question");
  app.notify(OWNER, async () => question);
  app.notify(OWNER, async () => question);
  await until(
    async () =>
      (await database.query("select id from notifications")).rowCount === 1,
  );
  const next = await messageNotice("question");
  app.notify(OWNER, async () => next);
  await until(() => phone.shown().length === 1);
  const testRequest = await messageNotice("test");
  app.notify(OWNER, async () => testRequest);
  await until(() => phone.shown().length === 2);
  expect(
    phone.shown().map(({ title, tag, body }) => ({ title, tag, body })),
  ).toEqual([
    { title: "Agent Tools", tag: "question", body: "2 received" },
    { title: "Agent Tools", tag: "test", body: "1 received" },
  ]);
  expect(
    new Set(phone.deliveries().map(({ headers }) => headers.get("topic"))).size,
  ).toBe(2);
  expect(phone.shown()[0]?.navigate).toEndWith(
    `/notifications/${next.path.split("/").at(-1)}/open`,
  );
});

test("status, acknowledgments and expired requests never get a push", async () => {
  const phone = await addDevice();
  const question = await messageNotice("question");
  const update = await messageNotice("question", "recorded");
  const ended = await messageNotice("question");
  app.notify(OWNER, async () => ({
    ...question,
    reason: "status" as "question",
  }));
  app.notify(OWNER, async () => ({ ...question, path: "/tasks" }));
  app.notify(OWNER, async () => update);
  app.notify(OWNER, async () => ({ ...ended, endsAt: new Date(0) }));
  await Bun.sleep(1_000);
  expect(phone.deliveries()).toHaveLength(0);
  expect((await database.query("select id from notifications")).rows).toEqual(
    [],
  );
});

test("an answer stops a delivery retry", async () => {
  const phone = await addDevice();
  const testRequest = await messageNotice("test");
  const id = testRequest.path.split("/").at(-1);
  phone.answer(async () => {
    await database.query(
      "update decisions set status = 'answered' where id = $1",
      [id],
    );
    return new Response(null, { status: 503 });
  });
  app.notify(OWNER, async () => testRequest);
  await until(
    async () =>
      (
        await database.query(
          "select id from notifications where deliveries is not null and id = $1",
          [id],
        )
      ).rowCount === 1,
  );
  expect(phone.shown().map(({ tag }) => tag)).toEqual(["test"]);
  expect((await database.query("select failures from devices")).rows).toEqual([
    { failures: 0 },
  ]);
});

test("makes a sound again after some hours, even if the owner never looked", async () => {
  const phone = await addDevice();
  const agent = await addAgent();
  const silent = () => phone.shown().map(({ silent }) => silent);
  const wait = (minutes: number) =>
    database.query(
      `update devices set sounded_at = sounded_at - interval '${minutes} minutes'`,
    );
  await ask(agent, "one");
  await until(() => silent().length === 1);
  await wait(QUIET_HOURS * 60 - 1);
  await ask(agent, "two");
  await until(() => silent().length === 2);
  expect(silent()).toEqual([false, true]);
  // From the last sound, not from the last notification.
  await wait(2);
  await ask(agent, "three");
  await until(() => silent().length === 3);
  await ask(agent, "four");
  await until(() => silent().length === 4);
  expect(silent()).toEqual([false, true, false, true]);
  // All of them are still news.
  const { rows } = await database.query("select unseen from devices");
  expect(rows).toEqual([{ unseen: 4 }]);
});

test("muting a reason or device keeps delivery and leaves the sound timer alone", async () => {
  const phone = await addDevice();
  const mac = await addDevice("Chrome on a Mac");
  const off = await addDevice("iPad");
  await app.actions.switchTo((await readDevice("iPad")).id, false);
  const { id } = await readDevice();
  const agent = await addAgent();
  owner = "user_other";
  await app.actions.muteDevice(id, true);
  await app.actions.muteReason("approval", true);
  owner = OWNER;
  expect((await readDevice()).soundMuted).toBe(false);
  await expect(app.actions.muteReason("finished", true)).rejects.toThrow();
  await app.actions.muteReason("approval", true);
  await ask(agent, "Silent by reason");
  await until(() => push.deliveries.length === 2);
  expect(phone.shown().at(-1)?.silent).toBe(true);
  expect(mac.shown().at(-1)?.silent).toBe(true);

  await app.actions.muteReason("approval", false);
  await app.actions.muteDevice(id, true);
  await ask(agent, "Silent on one device");
  await until(() => push.deliveries.length === 4);
  expect(phone.shown().at(-1)?.silent).toBe(true);
  expect(mac.shown().at(-1)?.silent).toBe(false);

  await app.actions.muteReason("test", true);
  const silentTest = await app.actions.test();
  expect(silentTest.deliveries).toHaveLength(2);
  expect(silentTest.deliveries.every(({ loud }) => !loud)).toBe(true);
  await app.actions.muteReason("test", false);
  const test = await app.actions.test();
  expect(test.deliveries).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: "iPhone",
        result: "sent",
        silence: "muted",
        loud: false,
      }),
      expect.objectContaining({
        name: "Chrome on a Mac",
        result: "sent",
        loud: true,
        elapsedMs: expect.any(Number),
      }),
    ]),
  );
  expect(off.shown()).toHaveLength(0);

  const { subscription } = push.addBrowser();
  await app.turnOn(OWNER, { name: "iPhone", ...subscription, replaces: id });
  expect((await readDevice()).soundMuted).toBe(true);
});

test("an agent's messages never make an approval silent", async () => {
  const phone = await addDevice();
  const agent = await addAgent();
  const silent = () => phone.shown().map(({ silent }) => silent);
  let sent = 0;
  async function next(send: () => unknown) {
    await send();
    sent += 1;
    await until(() => silent().length === sent);
    return silent().at(-1);
  }
  const message = () => next(() => app.notify(OWNER, () => messageNotice()));
  const approval = () => next(() => ask(agent, `${sent}`));
  // Among themselves, only the first makes a sound.
  expect(await message()).toBe(false);
  expect(await message()).toBe(true);
  // The approval after them still does, and then a message has no reason to.
  expect(await approval()).toBe(false);
  expect(await approval()).toBe(true);
  expect(await message()).toBe(true);

  await app.seen(OWNER);
  expect(await approval()).toBe(false);
  expect(await message()).toBe(true);
  await app.seen(OWNER);
  expect(await message()).toBe(false);
  // Hours later, the owner still hasn't looked.
  await database.query(
    `update devices set message_sounded_at = message_sounded_at - interval '${QUIET_HOURS} hours'`,
  );
  expect(await message()).toBe(false);
  // All of them are news.
  const { rows } = await database.query("select unseen from devices");
  expect(rows).toEqual([{ unseen: 2 }]);
});

test("a message that doesn't get there leaves its sound to the next one, and an approval its own", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const phone = await addDevice();
  const agent = await addAgent();
  const sounds = async () => {
    const { rows } = await database.query(
      "select sounded_at is not null as approval, message_sounded_at is not null as message, unseen from devices",
    );
    return rows[0];
  };
  const message = () => app.notify(OWNER, () => messageNotice());
  const failed = async () => (await sounds()).unseen === 0;
  phone.answer(() => new Response(null, { status: 400 }));
  message();
  await until(() => push.deliveries.length > 0);
  await until(failed);
  expect(await sounds()).toEqual({
    ...{ approval: false, message: false, unseen: 0 },
  });
  phone.answer(() => new Response(null, { status: 201 }));
  await ask(agent);
  // It's counted before it's sent, so the count alone doesn't say that it got there.
  await until(() => phone.deliveries().length === 2);
  expect(await sounds()).toMatchObject({ approval: true, unseen: 1 });
  // A failed message doesn't take the approval's away.
  phone.answer(() => new Response(null, { status: 400 }));
  await database.query("update devices set message_sounded_at = null");
  const before = push.deliveries.length;
  message();
  await until(() => push.deliveries.length > before);
  await until(async () => (await sounds()).unseen === 1);
  expect(await sounds()).toEqual({
    ...{ approval: true, message: false, unseen: 1 },
  });
  errors.mockRestore();
});

test("a push service can't tell messages apart by their length", async () => {
  const phone = await addDevice();
  await ask(await addAgent("A"));
  await until(() => phone.deliveries().length === 1);
  await ask(await addAgent("An agent with 👍🏽 a very long name".repeat(3)));
  await until(() => phone.deliveries().length === 2);
  const lengths = phone.deliveries().map(({ body }) => body.length);
  expect(lengths).toEqual([2048, 2048]);
  // One that's longer still gets there, as long as a push service takes it.
  const { key, secret } = phone.subscription;
  const long = (length: number) =>
    encryptFor({ address: "", key, secret }, "x".repeat(length));
  expect(long(3000).length).toBeGreaterThan(3000);
  expect(long(3993)).toHaveLength(4096);
  expect(() => long(3994)).toThrow("too long");
});

test("a device that can't be read doesn't stop the others", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const phone = await addDevice();
  await addDevice("Chrome on a Mac");
  await database.query(
    "update devices set encrypted_subscription = 'nothing' where name <> 'iPhone'",
  );
  const agent = await addAgent();
  await ask(agent, "one");
  await until(() => phone.shown().length === 1);
  await ask(agent, "two");
  await until(() => phone.shown().length === 2);
  // The owner hears about the other one, and it isn't deleted.
  await until(
    async () => (await readDevice("Chrome on a Mac")).failsSince !== undefined,
  );
  expect(await app.sendTest(OWNER)).toMatchObject({ sent: 1, failed: 1 });
  const { rows } = await database.query(
    "select encrypted_subscription from devices where name <> 'iPhone'",
  );
  expect(rows).toEqual([{ encrypted_subscription: "nothing" }]);
  expect(errors.mock.calls.flat().join()).toContain("not sent to a device");
  errors.mockRestore();
});

test("a burst sends one notification with its count and makes one sound", async () => {
  const phone = await addDevice();
  const agents = await Promise.all([1, 2, 3, 4].map(() => addAgent()));
  await Promise.all(agents.map((agent) => ask(agent)));
  await until(() => phone.shown().length === 1);
  await Bun.sleep(200);
  expect(phone.shown()).toMatchObject([{ silent: false, body: "4 received" }]);
});

test("the agent doesn't wait for it, and never hears that it failed", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const phone = await addDevice();
  let letGo = () => {};
  const held = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  phone.answer(async () => {
    await held;
    return Response.json({ reason: "BadJwtToken" }, { status: 403 });
  });
  const agent = await addAgent();
  const answer = await ask(agent);
  expect(answer).toMatchObject({ error: { code: "approval_required" } });
  await until(() => phone.deliveries().length === 1);
  letGo();
  const readRow = async () =>
    (await database.query("select unseen, failures from devices")).rows[0];
  await until(async () => (await readRow()).failures === 1);
  // It wasn't the first that he heard, so the next one makes a sound.
  expect(await readRow()).toEqual({ unseen: 0, failures: 1 });
  expect((await readDevice()).failsSince).toBeUndefined();
  const [line] = errors.mock.calls.flat();
  expect(line).toBe(
    "Notification: web.push.apple.com answered 403 BadJwtToken",
  );

  // The second in a row counts, and one that gets there ends that.
  await ask(agent, "two");
  await until(async () => (await readDevice()).failsSince !== undefined);
  phone.answer();
  await ask(agent, "three");
  await until(async () => (await readDevice()).failsSince === undefined);
  expect(phone.shown().at(-1)?.silent).toBe(false);

  // Without the table, an approval still works.
  await database.query("alter table devices rename to gone");
  expect(await ask(agent, "four")).toMatchObject({
    error: { code: "approval_required" },
  });
  await until(() =>
    errors.mock.calls.flat().some((line) => /not sent/.test(String(line))),
  );
  await database.query("alter table gone rename to devices");
  const log = errors.mock.calls.flat().join("\n");
  expect(log).not.toContain(phone.subscription.address.split("/").at(-1) ?? "");
  expect(log).not.toContain(PRIVATE);
  errors.mockRestore();
});

test("tries again when the push service has a hiccup", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const phone = await addDevice();
  phone.answer(() => {
    phone.answer();
    return new Response(null, { status: 503 });
  });
  await ask(await addAgent());
  await until(() => phone.deliveries().length === 2);
  await until(async () => (await readDevice()).lastAt !== undefined);
  expect((await readDevice()).failsSince).toBeUndefined();
  errors.mockRestore();
});

test("an address that the browser gave up is deleted, and the owner can tell", async () => {
  const phone = await addDevice();
  phone.answer(() => new Response(null, { status: 410 }));
  const agent = await addAgent();
  await ask(agent);
  await until(async () => (await readDevice()).failsSince !== undefined);
  const { rows } = await database.query(
    "select encrypted_subscription from devices",
  );
  expect(rows).toEqual([{ encrypted_subscription: null }]);
  await ask(agent, "two");
  await Bun.sleep(200);
  expect(phone.deliveries()).toHaveLength(1);

  // Turned on again, it's the same iPhone and not a second one.
  await addDevice();
  expect(await app.listDevices(OWNER)).toHaveLength(1);
  expect((await readDevice()).failsSince).toBeUndefined();

  // Or turned off, there's nothing left to turn on.
  await database.query("update devices set encrypted_subscription = null");
  await app.switchDevice(OWNER, (await readDevice()).id, false);
  expect(await app.listDevices(OWNER)).toEqual([]);
});

test("a browser with a new address takes the place of its old one", async () => {
  await addDevice();
  await addDevice("Chrome on a Mac");
  const { id } = await readDevice();
  const { subscription } = push.addBrowser();
  await app.turnOn(OWNER, { name: "iPhone", ...subscription, replaces: id });
  const devices = await app.listDevices(OWNER);
  expect(devices.map(({ name }) => name).sort()).toEqual([
    "Chrome on a Mac",
    "iPhone",
  ]);
  expect((await readDevice()).id).not.toBe(id);
});

test("nobody else's devices are read, switched or told", async () => {
  const phone = await addDevice();
  const { id } = await readDevice();
  await app.switchDevice("user_other", id, false);
  await app.turnOn("user_other", { name: "Mine", ...phone.subscription });
  expect(await app.listDevices("user_other")).toEqual([]);
  expect(await app.listTargets("user_other")).toEqual([]);
  expect(await readDevice()).toMatchObject({ name: "iPhone", isOn: true });
});

test("a delayed test reaches only the chosen device, checking again after the wait", async () => {
  const phone = await addDevice();
  const tablet = await addDevice("iPad");
  const mac = await addDevice("Chrome on a Mac");
  const id = app.deviceIdOf(phone.subscription.address);
  const other = app.deviceIdOf(tablet.subscription.address);
  await app.actions.testAfterClosing(id);
  await app.actions.testAfterClosing(other);
  await app.actions.switchTo(other, false);
  expect(push.deliveries).toEqual([]);
  await Bun.sleep(10_100);
  await until(() => phone.shown().length === 1);
  expect(phone.shown()[0]).toMatchObject({
    title: "Test",
    body: "1 received",
    navigate: expect.stringMatching(/\/notifications\/[0-9a-f-]{36}\/open$/),
  });
  expect(tablet.shown()).toEqual([]);
  expect(mac.shown()).toEqual([]);
}, 20_000);

test("forgetting requires an off device of this owner and prevents remote reactivation", async () => {
  const phone = await addDevice();
  const id = app.deviceIdOf(phone.subscription.address);
  expect(await app.actions.forget(id)).toBe(false);
  await app.actions.switchTo(id, false);
  expect(await app.forgetDevice("user_other", id)).toBe(false);
  expect(await app.actions.forget(id)).toBe(true);
  await app.actions.switchTo(id, true);
  expect(await app.listDevices(OWNER)).toEqual([]);
  expect(await app.sendTest(OWNER, id)).toEqual({
    sent: 0,
    failed: 0,
    deliveries: [],
  });
  expect(phone.shown()).toEqual([]);
});

test("a 404 retires only the tested endpoint", async () => {
  const phone = await addDevice();
  const mac = await addDevice("Chrome on a Mac");
  const id = app.deviceIdOf(phone.subscription.address);
  phone.answer(() => new Response(null, { status: 404 }));
  expect(await app.sendTest(OWNER, id)).toMatchObject({ sent: 0, failed: 1 });
  expect(await app.sendTest(OWNER, id)).toMatchObject({ deliveries: [] });
  expect(phone.deliveries()).toHaveLength(1);
  expect(mac.deliveries()).toHaveLength(0);
  expect(await app.listTargets(OWNER)).toMatchObject([
    { name: "Chrome on a Mac" },
  ]);
});

test("a test goes to every device with a sound, and counts for nothing", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  const phone = await addDevice();
  const mac = await addDevice("Chrome on a Mac");
  mac.answer(() => new Response(null, { status: 410 }));
  expect(await app.sendTest(OWNER)).toMatchObject({ sent: 1, failed: 1 });
  expect(phone.shown()).toMatchObject([
    {
      title: "Test",
      silent: false,
      navigate: expect.stringMatching(/\/notifications\/[0-9a-f-]{36}\/open$/),
    },
  ]);
  await ask(await addAgent());
  await until(() => phone.shown().length === 2);
  expect(phone.shown().at(-1)?.silent).toBe(false);
  errors.mockRestore();
});

test("knows what came while a device was away", async () => {
  await addDevice();
  const { id } = await readDevice();
  const find = (seconds = 60) => app.findUnseen(OWNER, id, seconds);
  expect(await find()).toBeUndefined();
  const agent = await addAgent();
  await ask(agent);
  await until(async () => (await find()) !== undefined);
  const { rows } = await database.query("select id from approvals");
  expect(await find()).toEqual({
    count: 1,
    lastPath: `/approvals/${rows[0].id}`,
  });
  // It was there before the device was put away.
  expect(await find(0)).toBeUndefined();
  await app.seen(OWNER);
  expect(await find()).toBeUndefined();
});

test("without the two settings, or with two that don't fit, nothing is sent", async () => {
  const errors = spyOn(console, "error").mockImplementation(() => {});
  await addDevice();
  const agent = await addAgent();
  const other = makePushKeys();
  for (const [at, change] of [
    { WEB_PUSH_PUBLIC_KEY: "", WEB_PUSH_PRIVATE_KEY: "" },
    { WEB_PUSH_PRIVATE_KEY: "" },
    { WEB_PUSH_PUBLIC_KEY: other.WEB_PUSH_PUBLIC_KEY },
    { WEB_PUSH_PRIVATE_KEY: "not a key" },
  ].entries()) {
    Object.assign(process.env, keys, change);
    errors.mockClear();
    expect(await ask(agent, `number ${at}`)).toMatchObject({
      error: { code: "approval_required" },
    });
    await Bun.sleep(100);
    expect(push.deliveries).toEqual([]);
    expect(errors.mock.calls.length > 0).toBe(at > 0);
    // The page isn't there, so its buttons do nothing either.
    const { id } = await readDevice();
    await expect(app.actions.switchTo(id, false)).rejects.toThrow("sends no");
    const { subscription } = push.addBrowser();
    const browser = { name: "iPad", ...subscription, replaces: undefined };
    await expect(app.actions.turnOnHere(browser)).rejects.toThrow("sends no");
    expect(await app.listDevices(OWNER)).toMatchObject([{ isOn: true }]);
    expect(errors.mock.calls.flat().join()).not.toContain(
      keys.WEB_PUSH_PRIVATE_KEY,
    );
  }
  errors.mockRestore();
});

test("the page's buttons only work for the owner", async () => {
  const { turnOnHere, switchTo, test: sendTest, findNews } = app.actions;
  const { subscription } = push.addBrowser();
  const browser = { name: "iPhone", ...subscription, replaces: undefined };
  const id = app.deviceIdOf(subscription.address);
  const press = () => [
    turnOnHere(browser),
    switchTo(id, false),
    app.actions.forget(id),
    app.actions.testAfterClosing(id),
    sendTest(),
    findNews(id, 60),
  ];

  owner = undefined;
  for (const pressed of press()) {
    expect(pressed).rejects.toThrow("Not the owner.");
  }
  expect(await app.listDevices(OWNER)).toEqual([]);
  expect(push.deliveries).toEqual([]);

  owner = OWNER;
  const elsewhere = { ...browser, address: "https://example.com/push" };
  expect(await turnOnHere(elsewhere)).toBe(false);
  expect(await turnOnHere(browser)).toBe(true);
  expect(await readDevice()).toMatchObject({ id, isOn: true });
  expect(await sendTest()).toMatchObject({ summary: "Sent to 1 device." });
  await switchTo(id, false);
  expect(await readDevice()).toMatchObject({ id, isOn: false });
  await switchTo(id, true);
  expect(await readDevice()).toMatchObject({ id, isOn: true });
  expect(switchTo("' or true", true)).rejects.toThrow();
});

test("a device that comes back opens the one request, or the list", async () => {
  const phone = await addDevice();
  const id = app.deviceIdOf(phone.subscription.address);
  const { findNews } = app.actions;
  const agent = await addAgent();
  expect(await findNews(id, 60)).toBeUndefined();
  await ask(agent);
  await until(() => phone.deliveries().length === 1);
  const { rows } = await database.query("select id from approvals");
  expect(await findNews(id, 60)).toBe(`/approvals/${rows[0].id}`);
  await ask(agent, "two");
  await until(() => phone.deliveries().length === 2);
  expect(await findNews(id, 60)).toBe("/approvals");
  await app.seen(OWNER);
  expect(await findNews(id, 60)).toBeUndefined();
});

test("a tap only opens a page of this site", async () => {
  const listeners: Record<string, (event: object) => void> = {};
  const opened: string[] = [];
  const self = {
    addEventListener: (name: string, does: (event: object) => void) => {
      listeners[name] = does;
    },
    location: new URL("https://tools.example.com/notifications.js"),
    clients: { openWindow: (address: string) => opened.push(address) },
  };
  const script = join(import.meta.dir, "../apps/mcp/public/notifications.js");
  new Function("self", await readFile(script, "utf8"))(self);
  const tap = (navigate: string) =>
    listeners.notificationclick?.({
      notification: { close: () => {}, data: { navigate } },
      waitUntil: () => {},
    });
  tap("https://tools.example.com/approvals/1");
  tap("https://tools.example.com.evil.example/approvals/1");
  tap("http://tools.example.com/approvals/1");
  tap("javascript:alert(1)");
  expect(opened).toEqual(["https://tools.example.com/approvals/1"]);
});
