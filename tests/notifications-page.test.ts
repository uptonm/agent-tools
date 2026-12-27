import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { Pool } from "pg";
import { nameOf } from "../apps/mcp/app/(modules)/notifications/this-browser";
import { createAgents } from "./agent";
import { createClients, visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { makePushKeys } from "./fake-push-server";
import { type LocalStack, startLocalStack } from "./local-stack";

// The pages about notifications: the production build, a real Postgres and fake push services.

const keys = makePushKeys();
let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
let owner: ReturnType<typeof clients.createBrowser>;
let addAgent: Awaited<ReturnType<typeof createAgents>>;

beforeAll(async () => {
  const apps = { linear: LINEAR_APP };
  stack = await startLocalStack(apps);
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  addAgent = await createAgents(stack, database, apps);
  owner = clients.createBrowser(OWNER);
  await clients.connectLinear(owner);
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

beforeEach(async () => {
  for (const table of ["activity", "approvals", "devices", "notifications"]) {
    await database.query(`delete from ${table}`);
  }
});

const see = async (path: string) =>
  visible(await (await owner.open(path)).text());

/** A device that is on, or off, or that nothing gets to. */
async function addDevice(name: string, change = "") {
  const { subscription } = stack.push.addBrowser();
  Object.assign(process.env, keys);
  const { turnOn } = await import("../apps/mcp/notify/turn-on");
  await turnOn(OWNER, { name, ...subscription });
  if (change) {
    await database.query(`update devices set ${change} where name = $1`, [
      name,
    ]);
  }
  return createHash("sha256").update(subscription.address).digest("hex");
}

const readUnseen = async () =>
  (await database.query("select unseen from devices")).rows[0].unseen;

const restart = () => stack.changeSettings(keys);

test("without the settings, nothing mentions notifications", async () => {
  const pages = ["/approvals", "/agents", "/privacy"];
  for (const path of pages) {
    expect(await see(path), path).not.toMatch(/notification/i);
  }
  expect((await owner.open("/notifications")).status).toBe(404);
});

test("only the owner opens the page, and it has the public key alone", async () => {
  await restart();
  const response = await owner.open("/notifications");
  expect(response.status).toBe(200);
  const page = await response.text();
  expect(await (await owner.open("/notifications/settings")).text()).toContain(
    keys.WEB_PUSH_PUBLIC_KEY,
  );
  expect(page).not.toContain(keys.WEB_PUSH_PRIVATE_KEY);
  expect(visible(page)).toContain("Nothing sent yet");
  for (const stranger of [undefined, "user_stranger"]) {
    const browser = clients.createBrowser(stranger);
    const { status, headers } = await browser.open("/notifications");
    expect(status).toBe(307);
    expect(headers.get("location")).toMatch(/sign-in|not-allowed/);
  }
}, 60_000);

test("the page says how each device is doing", async () => {
  const id = await addDevice(
    "iPhone",
    "last_at = now() - interval '5 minutes'",
  );
  await addDevice("iPad", "is_on = false");
  await addDevice("Edge on Windows");
  await addDevice(
    "Chrome on a Mac",
    "failures = 2, failed_since = '2026-12-02T12:00:00Z'",
  );
  const page = visible(
    await (await owner.open("/notifications/settings")).text(),
  );
  const text = page.replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
  expect(text).toContain("|iPhone|Last one 5 min ago|");
  expect(text).toContain("|iPad|Off|");
  expect(text).toContain("|Edge on Windows|On|");
  expect(text).toContain("|Chrome on a Mac|None got there since Dec 2");
  expect(text).toContain("|Send a test|");
  expect(text).toContain("|Sound by reason|");
  expect(page).toContain('aria-label="Sound for question notifications"');
  expect(text).toMatch(/4\|? hours pass/);
  // So that a browser can tell which of them it is.
  expect(page).not.toContain(id);
  expect(await (await owner.open("/notifications/settings")).text()).toContain(
    id,
  );
});

test("the log keeps delivery failures distinct from opening and answering a request", async () => {
  const chrome = stack.push.addBrowser();
  const phone = stack.push.addBrowser();
  const { turnOn } = await import("../apps/mcp/notify/turn-on");
  Object.assign(process.env, keys);
  await turnOn(OWNER, { name: "Chrome on a Mac", ...chrome.subscription });
  await turnOn(OWNER, { name: "iPhone", ...phone.subscription });
  const off = await addDevice("Firefox", "is_on = false");

  const agent = await addAgent(["linear"]);
  const send = async (body: string) => {
    const request = await agent.ask("linear_comment_on_issue", {
      issue: "ENG-18",
      body,
    });
    for (let tryAt = 0; tryAt < 150; tryAt++) {
      const { rows } = await database.query(
        "select id from notifications where request_id = $1 and deliveries is not null",
        [request],
      );
      if (rows[0]) return { request, detail: `/notifications/${rows[0].id}` };
      await Bun.sleep(20);
    }
    throw new Error("The notification did not finish.");
  };

  const delivered = await send("A private comment");
  const browserNotice = chrome.shown().at(-1);
  expect(browserNotice?.navigate).toEndWith(`${delivered.detail}/open`);
  const tap = await owner.open(`${delivered.detail}/open`);
  expect(tap.status).toBe(307);
  expect(tap.headers.get("location")).toBe(`/approvals/${delivered.request}`);
  expect(await see("/notifications?outcome=Opened")).toContain(
    "Comment on issue",
  );
  await database.query("update approvals set status = 'denied' where id = $1", [
    delivered.request,
  ]);
  expect(await see("/notifications?outcome=Answered")).toContain(
    "Comment on issue",
  );

  phone.answer(() => new Response(null, { status: 410 }));
  const partial = await send("Another private comment");
  const failedOnly = await see("/notifications?outcome=Failed");
  expect(failedOnly).toContain("No matching notifications");
  const partialOnly = await see(
    "/notifications?reason=approval&outcome=Partial&q=linear",
  );
  expect(partialOnly).toContain("1/2");
  expect(partialOnly).toContain("iPhone expired");
  expect(partialOnly).toContain("1 of 2");
  expect(partialOnly).not.toContain("A private comment");
  await database.query("update devices set is_on = true where id = $1", [off]);
  const detail = await see(partial.detail);
  expect(detail).toContain("Subscription expired");
  expect(detail).toContain("Devices at send time");
  expect(detail).toMatch(/Firefox[\s\S]{0,50}Off/);
  expect(detail).toContain("Delivery trace");
  expect(detail).toContain("Waiting for you");
  expect(detail).toContain(`href="/approvals/${partial.request}"`);
  expect(detail).toContain(`href="${delivered.detail}"`);
  expect(detail).not.toContain(`href="${partial.detail}"`);
  await database.query("update devices set is_on = false where id = $1", [off]);

  chrome.answer(() => new Response(null, { status: 400 }));
  await send("A failed delivery");
  const failure = await see("/notifications?outcome=Failed");
  expect(failure).toContain("0/2");
  expect(failure).toContain("Push unavailable");
  expect(await see("/notifications?outcome=Any+failure")).toContain("2 of 3");
  expect(
    (await clients.createBrowser("user_stranger").open(partial.detail)).status,
  ).toBe(307);
});

test("Approvals says when a device gets none, whether something waits or not", async () => {
  await addDevice("iPhone");
  expect(await see("/approvals")).not.toContain("gets no notifications");
  await database.query("update devices set failures = 1, failed_since = now()");
  expect(await see("/approvals")).not.toContain("gets no notifications");

  await database.query(
    "update devices set encrypted_subscription = null, failed_since = '2026-12-02T12:00:00Z'",
  );
  const warning = "Your iPhone gets no notifications.";
  const empty = await see("/approvals");
  expect(empty).toContain("Nothing is waiting for you.");
  expect(empty).toContain(warning);
  expect(empty).toContain("None got there since Dec 2");
  expect(empty).toContain('href="/notifications"');

  const agent = await addAgent(["linear"]);
  const input = { issue: "ENG-18", body: "Hello" };
  await agent.ask("linear_comment_on_issue", input);
  expect(await see("/approvals")).toContain(warning);

  // One that the owner turned off isn't a problem.
  await database.query("update devices set is_on = false");
  expect(await see("/approvals")).not.toContain("gets no notifications");
});

test("opening Approvals or a request counts as looking, and other pages don't", async () => {
  const agent = await addAgent(["linear"]);
  const input = { issue: "ENG-18", body: "Hello" };
  const id = await agent.ask("linear_comment_on_issue", input);
  await addDevice("iPhone", "unseen = 3, sounded_at = now()");
  await see("/activity");
  await see("/notifications");
  expect(await readUnseen()).toBe(3);
  await see(`/approvals/${id}`);
  expect(await readUnseen()).toBe(0);
  await database.query("update devices set unseen = 3");
  await see("/approvals");
  expect(await readUnseen()).toBe(0);
  const { rows } = await database.query("select sounded_at from devices");
  expect(rows).toEqual([{ sounded_at: null }]);
});

test("Approvals opens even when the devices can't be read", async () => {
  const agent = await addAgent(["linear"]);
  const input = { issue: "ENG-18", body: "Hello" };
  const id = await agent.ask("linear_comment_on_issue", input);
  await database.query("alter table devices rename to gone");
  try {
    for (const path of ["/approvals", `/approvals/${id}`]) {
      const response = await owner.open(path);
      expect(response.status).toBe(200);
      expect(visible(await response.text())).toContain("Approve");
    }
  } finally {
    await database.query("alter table gone rename to devices");
  }
});

test("a request's page is called what it's about", async () => {
  const agent = await addAgent(["linear"]);
  const titleOf = async (issue: string) => {
    const input = { issue, body: "Hello, privately" };
    const id = await agent.ask("linear_comment_on_issue", input);
    const page = await see(`/approvals/${id}`);
    return page.match(/<title>(.*?)<\/title>/)?.[1];
  };
  expect(await titleOf("ENG-18")).toBe(
    "Comment on issue “comment on issue ENG-18” · Agent Tools",
  );
  expect(await titleOf("ENG-19")).toContain("ENG-19");
});

test("the script for other browsers is there without a sign-in", async () => {
  const response = await fetch(new URL("/notifications.js", stack.app));
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("javascript");
});

test("a device is called what the owner calls it", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)";
  const webkit = "AppleWebKit/537.36 (KHTML, like Gecko)";
  const names = [
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
      5,
      "iPhone",
    ],
    [
      `${mac} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15`,
      5,
      "iPad",
    ],
    [
      `${mac} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15`,
      0,
      "Safari on a Mac",
    ],
    [`${mac} ${webkit} Chrome/150.0.0.0 Safari/537.36`, 0, "Chrome on a Mac"],
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${webkit} Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0`,
      0,
      "Edge on Windows",
    ],
    [
      "Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0",
      0,
      "Firefox on Linux",
    ],
    [
      `Mozilla/5.0 (Linux; Android 10; K) ${webkit} Chrome/150.0.0.0 Mobile Safari/537.36`,
      5,
      "Chrome on Android",
    ],
    ["", 0, "Browser"],
  ] as const;
  for (const [userAgent, touchPoints, name] of names) {
    expect(nameOf(userAgent, touchPoints)).toBe(name);
  }
});
