import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { seal } from "@agent-tools/internal";
import { Pool } from "pg";
import { createAgents } from "./agent";
import { approvalDelegate } from "./agent-client";
import { createClients, findForm, visible } from "./clients";
import { CLI_CLIENT_ID, OWNER } from "./fake-clerk";
import { idOf } from "./fake-cloudflare-data";
import { CLOUDFLARE_CLIENT } from "./fake-cloudflare-server";
import { ASKED_ABOUT } from "./fake-google-servers";
import { approve as allowGoogle, GOOGLE_CLIENT } from "./fake-google-sign-in";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";

// The owner's side of an approval: the production build, a real Postgres and fake services.

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
let addAgent: Awaited<ReturnType<typeof createAgents>>;
/** Of a signed-in machine. */
let token: string;
const PROJECT_ID = "prj_approval_test";

beforeAll(async () => {
  const apps = {
    linear: LINEAR_APP,
    cloudflare: CLOUDFLARE_CLIENT,
    google: GOOGLE_CLIENT,
  };
  stack = await startLocalStack(apps);
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  addAgent = await createAgents(stack, database, apps);
  const owner = clients.createBrowser(OWNER);
  await clients.connectLinear(owner);
  await clients.connect(owner, "Cloudflare", stack.cloudflare.approve);
  await clients.connect(
    owner,
    "Google",
    ({ href }) => new URL(allowGoogle(href)),
  );
  token = await (await clients.createSignedInMachine()).token();
}, 120_000);

afterAll(async () => {
  await database.end();
  await stack.stop();
}, 20_000);

beforeEach(async () => {
  await database.query("delete from activity");
  await database.query("delete from approvals");
  Object.assign(stack.cloudflare.state, { changes: [], hold: undefined });
});

type Browser = ReturnType<typeof clients.createBrowser>;

const COMMENT = "linear_comment_on_issue";
const UPDATE = "cloudflare_update_dns_record";
const RECORD = { zone: "example.com", record: idOf("www") };

const see = async (browser: Browser, path = "/approvals") =>
  (await (await browser.open(path)).text()).replaceAll("<!-- -->", "");

/** Has the next change at Cloudflare wait until the returned function is called. */
function holdCloudflare(): () => void {
  let letGo = () => {};
  stack.cloudflare.state.hold = new Promise((resolve) => {
    letGo = resolve;
  });
  return letGo;
}

/** Presses a button for a request on a page that the browser already shows. Returns what comes after. */
async function press(
  browser: Browser,
  page: string,
  button: string,
  id: string,
) {
  const { hidden } = findForm(page, `>${button}<`, id);
  const body = new FormData();
  for (const [name, value] of hidden) body.append(name, value);
  const response = await browser.open("/approvals", { method: "POST", body });
  return visible(await see(browser, response.headers.get("location") ?? ""));
}

/** How many comments an issue has in Linear, which runs inside the hosted app's server. */
async function countComments(issue: string): Promise<number> {
  const input = { issue };
  const { text } = await clients.callMcp(token, "linear_get_issue", input);
  return JSON.parse(text).issue.commentCount;
}

const statusOf = async (id: string) =>
  (await database.query("select status from approvals where id = $1", [id]))
    .rows[0].status;

const contentOfWww = () =>
  stack.cloudflare.state.records[idOf("example.com")]?.find(
    ({ id }) => id === RECORD.record,
  )?.content;

test("the owner sees who asks for what, approves it, and the agent gets the answer", async () => {
  const owner = clients.createBrowser(OWNER);
  expect(visible(await see(owner))).toContain("Nothing is waiting for you.");
  const agent = await addAgent(["linear"]);
  const id = await agent.ask(COMMENT, { issue: "ENG-18", body: "Hello Ada" });

  const page = await see(owner);
  const text = visible(page).replace(/<[^>]*>/g, "|");
  for (const shown of [
    "|Connector|",
    "|Linear|",
    "|Muse|",
    "|https://agent.example/callback|",
    "|comment on issue ENG-18|",
    "|linear_comment_on_issue|",
    "|ENG-18|",
    "|Hello Ada|",
    "|Just now|",
    " 23h 59m|",
  ]) {
    expect(text).toContain(shown);
  }
  // In the navigation of every page.
  expect(page).toContain('aria-label="1 waiting"');
  expect(text).not.toContain("confirm");
  expect(visible(await see(owner, "/activity"))).toContain("Needs approval");

  const after = await press(owner, page, "Approve", id);
  expect(after).toContain("Approved, and done.");
  expect(after).toContain("Nothing is waiting for you.");
  expect(after).not.toContain(' waiting"');
  expect(await countComments("ENG-18")).toBe(1);
  expect(await agent.answer(id)).toMatchObject({
    ok: true,
    output: { issue: { identifier: "ENG-18" } },
  });
  const activity = visible(await see(owner, `/activity?q=${COMMENT}`));
  expect(activity).toMatch(/asked to comment\b.*?You approved/s);
  expect(activity).toMatch(/commented\b.*?You approved/s);
  expect(activity).toContain("2 calls");
  expect(activity).toContain("0 reads / 2 writes");
  expect(activity).toContain("1 approval request · 1 answered · 0 denied");
  expect(activity).not.toContain("Hello Ada");
});

test("an answer advances to the next waiting request and links to the receipt", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const next = await agent.ask(COMMENT, { issue: "ENG-15", body: "Next" });
  const first = await agent.ask(COMMENT, { issue: "ENG-18", body: "First" });
  const page = await see(owner, `/approvals/${first}`);
  const firstCount = await countComments("ENG-18");
  const nextCount = await countComments("ENG-15");

  const after = await press(owner, page, "Approve", first);
  expect(after).toContain("Answer saved.");
  expect(after).toMatch(
    new RegExp(`href="/approvals/${first}"[^>]*>View answer`),
  );
  expect(buttonsOf(after, next)).toContain("Approve");
  expect(buttonsOf(after, first)).toEqual([]);
  expect(await countComments("ENG-18")).toBe(firstCount + 1);
  expect(await countComments("ENG-15")).toBe(nextCount);
  const last = await press(owner, after, "Deny", next);
  expect(last).toContain("Nothing is waiting for you.");
  expect(last).toContain("Denied. It didn't run.");
});

test("the owner says no", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const id = await agent.ask(COMMENT, { issue: "ENG-15", body: "Please" });
  const page = await see(owner);
  expect(await press(owner, page, "Deny", id)).toContain(
    "Denied. It didn't run.",
  );
  // From a tab that was still open.
  expect(await press(owner, page, "Approve", id)).toContain(
    "Denied. It didn't run.",
  );
  expect(await countComments("ENG-15")).toBe(0);
  expect(await agent.answer(id)).toMatchObject({
    output: { status: "denied" },
  });
});

test("a delegated Ask runs once and both pages show who answered, when, and how", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const name = "Approval delegate";
  const delegate = await approvalDelegate(stack, database, name);
  const input = {
    issue: "ENG-18",
    body: "Use the metal bracket.\nKeep the old screws.",
  };
  const before = await countComments(input.issue);
  const id = await agent.ask(COMMENT, input);
  expect((await delegate(id, "yes")).isError).toBeFalsy();
  const {
    rows: [audit],
  } = await database.query<{ answered_at: Date }>(
    "select answered_at from approval_answers where user_id = $1 and item_id = $2",
    [OWNER, id],
  );
  const at = audit?.answered_at.toISOString();
  expect(at).toBeDefined();
  expect(await agent.answer(id)).toMatchObject({
    ok: true,
    output: {
      issue: { identifier: input.issue },
      answeredForOwner: {
        by: name,
        at,
        text: "Yes",
        request: { id, call: { tool: COMMENT, input } },
      },
    },
  });
  expect(await countComments(input.issue)).toBe(before + 1);

  const link = new RegExp(`<a[^>]*href="/approvals/${id}"[^>]*>.*?</a>`, "s");
  const list = visible(await see(owner));
  expect(list).toMatch(/>Decided[\s<]/);
  const activity = visible(await see(owner, "/activity"));
  const row = list.match(link)?.[0] ?? "";
  expect(row.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).toContain(
    `Answered by ${name} for you`,
  );
  expect(row).toContain(`dateTime="${at}"`);
  expect(row).toContain(">Yes<");
  expect(row).not.toContain("You approved");
  const answerRow =
    [...activity.matchAll(/<li[^>]+data-outcome[^>]*>.*?<\/li>/gs)].find(
      ([row]) => row.includes("answered</span> for you"),
    )?.[0] ?? "";
  expect(answerRow).toContain(`dateTime="${at}"`);
  expect(answerRow).toMatch(link);
  expect(answerRow).toContain(">Yes<");
  expect(answerRow).toContain(name);
  // The original call and the execution rows must credit the delegate as well.
  expect(activity).not.toContain("You approved");

  const page = visible(await see(owner, `/approvals/${id}`));
  const words = page.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  expect(words).toContain(`Answered by ${name} for you`);
  expect(page).toContain(`dateTime="${at}"`);
  expect(page).toContain(">Yes<");
  expect(words).not.toContain("You approved");
});

test("a mixed-case approval address shows the delegate and exact answer", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const delegate = await approvalDelegate(
    stack,
    database,
    "Approvals URL reviewer",
  );
  const id = await agent.ask(COMMENT, { issue: "ENG-15", body: "Please" });
  expect((await delegate(id, "no")).isError).toBeFalsy();
  const mixed = id.replace(/[a-f]/, (letter) => letter.toUpperCase());
  expect(mixed).not.toBe(id);
  const page = visible(await see(owner, `/approvals/${mixed}`));
  const words = page.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  expect(words).toMatch(/Answered by Approvals URL reviewer for you/);
  expect(words).not.toContain("Answered by you");
  expect(words).toContain("The call was denied.");
  expect(page).toContain(">No<");
});

test("a successful artifact approval links to Cloudflare to remove the extra grant once cleanup is clear", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const id = await agent.ask(COMMENT, { issue: "ENG-18", body: "Hello Ada" });
  await press(owner, await see(owner), "Approve", id);
  // A completed artifact approval can outlast its encrypted result. The successful Activity entry remains.
  await database.query(
    "update approvals set service = 'artifacts', tool = 'artifacts_provision_r2', encrypted_input = null, encrypted_result = null where id = $1",
    [id],
  );

  const requestPage = () => see(owner, `/approvals/${id}`);
  const done = await requestPage();
  expect(done).toContain('href="/connectors/cloudflare"');
  expect(visible(done)).toContain(
    "Disconnect Cloudflare to revoke the sign-in that can create tokens, then connect again.",
  );
  expect(visible(done)).toContain(
    "The values take effect with the next Vercel deployment.",
  );

  await database.query(
    "insert into artifact_provisioning (project_id, user_id, account_id, attempt_id, cloudflare_connected_at, check_after) values ($1, $2, $3, $4, now(), now() + interval '10 minutes')",
    [PROJECT_ID, OWNER, "fake-account", randomUUID()],
  );
  try {
    expect(visible(await requestPage())).not.toContain(
      "Disconnect Cloudflare to revoke",
    );
  } finally {
    await database.query(
      "delete from artifact_provisioning where project_id = $1",
      [PROJECT_ID],
    );
  }
});

test("an expired request goes to Decided and an old Approve press cannot run it", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const id = await agent.ask(COMMENT, { issue: "ENG-15", body: "Too late" });
  const page = await see(owner);
  await database.query(
    "update approvals set created_at = now() - interval '24 hours 1 minute'",
  );
  // As the clock does once a day.
  await stack.runDailyJobs();
  expect(await statusOf(id)).toBe("expired");
  expect(await press(owner, page, "Approve", id)).toContain(
    "Agent Tools expired this request because its deadline passed before anyone answered.",
  );
  const history = await see(owner, "/approvals?view=requests");
  expect(history).toMatch(
    new RegExp(`<a[^>]* href="/approvals/${id}".*?Expired.*?</a>`, "s"),
  );
  expect(history).toContain("1 expired");
  expect(await countComments("ENG-15")).toBe(0);
});

test("presses at the same moment, on several devices, run it once", async () => {
  const agent = await addAgent(["linear"]);
  const id = await agent.ask(COMMENT, { issue: "ENG-12", body: "Once" });
  const devices = Array.from({ length: 6 }, () => clients.createBrowser(OWNER));
  const pages = await Promise.all(devices.map((device) => see(device)));
  await Promise.all(
    devices.flatMap((device, at) => [
      press(device, pages[at] ?? "", "Approve", id),
      press(device, pages[at] ?? "", "Approve", id),
    ]),
  );
  expect(await countComments("ENG-12")).toBe(1);
  // And a reload of what came after.
  await see(clients.createBrowser(OWNER), `/approvals/${id}`);
  expect(await countComments("ENG-12")).toBe(1);
});

test("only the owner can decide, only with the page's own form, and not by opening a link", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["cloudflare"]);
  const id = await agent.ask(UPDATE, { ...RECORD, content: "a.example.net" });
  const page = await see(owner);
  const { hidden } = findForm(page, ">Approve<", id);
  const body = new FormData();
  for (const [name, value] of hidden) body.append(name, value);
  const post = { method: "POST", body };

  const query = new URLSearchParams(
    hidden.map(([name, value]) => [name, value]),
  );
  for (const path of [
    `/approvals?${query}`,
    `/approvals/${id}`,
    `/approvals/${id}?${query}`,
    `/approvals/${id}?notRun=changed`,
  ]) {
    await owner.open(path);
  }
  const elsewhere = { origin: "https://other.example.com" };
  await owner.open("/approvals", { ...post, headers: elsewhere });

  await clients.createBrowser().open("/approvals", post);
  await clients.createBrowser("user_stranger").open("/approvals", post);
  const { issueToken } = stack.clerk;
  for (const held of [
    token,
    issueToken("an-agent", OWNER),
    issueToken("an-agent", OWNER, { format: "opaque" }),
    issueToken(CLI_CLIENT_ID, OWNER),
  ]) {
    const headers = { authorization: `Bearer ${held}` };
    const signedOut = clients.createBrowser();
    await signedOut.open("/approvals", { ...post, headers });
    const response = await signedOut.open("/approvals", { headers });
    expect(await response.text()).not.toContain("a.example.net");
  }

  expect(await statusOf(id)).toBe("waiting");
  expect(stack.cloudflare.state.changes).toEqual([]);
  // The very same form does work for the owner.
  await owner.open("/approvals", post);
  expect(await statusOf(id)).toBe("done");
});

test("when the thing changed meanwhile, the owner sees that before anything runs", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["cloudflare"]);
  const id = await agent.ask(UPDATE, { ...RECORD, content: "b.example.net" });
  const page = await see(owner);
  const before = contentOfWww();
  expect(visible(page)).toContain(`Now: `);
  expect(visible(page)).toContain(String(before));

  const zone = stack.cloudflare.state.records[idOf("example.com")] ?? [];
  const www = zone.find((record) => record.id === RECORD.record);
  if (!www) throw new Error("No such record.");
  www.content = "moved.example.net";
  const changed = await press(owner, page, "Approve", id);
  expect(changed).toContain(
    "Nothing was run, because it would now do something",
  );
  expect(changed).toContain("moved.example.net");
  expect(stack.cloudflare.state.changes).toEqual([]);

  // Now it's about a record that is gone.
  const newPage = await see(owner);
  zone.splice(zone.indexOf(www), 1);
  const gone = await press(owner, newPage, "Approve", id);
  expect(gone).toContain("Nothing was run. The request below says why.");
  expect(gone).toContain("has no DNS record with the ID");
  expect(() => findForm(gone, ">Approve<")).toThrow();
  zone.push(www);

  expect(await press(owner, await see(owner), "Approve", id)).toContain(
    "Approved, and done.",
  );
  expect(contentOfWww()).toBe("b.example.net");
  expect(stack.cloudflare.state.changes).toHaveLength(1);
});

test("when the server stops halfway, the owner and the agent hear that it may have run", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["cloudflare"]);
  const id = await agent.ask(UPDATE, { ...RECORD, content: "c.example.net" });
  const page = await see(owner);
  const letGo = holdCloudflare();
  const pressed = press(owner, page, "Approve", id).catch(() => "no answer");
  while (stack.cloudflare.state.changes.length === 0) await Bun.sleep(10);
  await stack.crash();
  expect(await pressed).toBe("no answer");
  letGo();

  const again = clients.createBrowser(OWNER);
  expect(await press(again, page, "Approve", id)).toContain(
    "You approved this already, and it's still running.",
  );
  await database.query(
    "update approvals set changed_at = now() - interval '11 minutes'",
  );
  const later = visible(await see(again));
  expect(later).toContain("the server stopped before it had an answer.");
  expect(later).toContain("c.example.net");
  expect(() => findForm(later, ">Approve<")).toThrow();
  expect(await press(again, page, "Approve", id)).toContain(
    "It may have been done. Look in Cloudflare before you let the agent try again.",
  );
  expect(await agent.answer(id)).toMatchObject({
    output: { status: "unknown" },
  });

  // Its values are deleted after a day. Then only the log still says it.
  await database.query(
    "update approvals set changed_at = now() - interval '25 hours'",
  );
  const nextDay = visible(await see(again));
  expect(nextDay).not.toContain("the server stopped before it had an answer.");
  expect(nextDay).not.toContain("cloudflare_update_dns_record");
  expect(visible(await see(again, "/activity"))).toContain(
    "You approved, and it may have run",
  );
  expect(stack.cloudflare.state.changes).toHaveLength(1);
}, 30_000);

test("when the browser gives up meanwhile, opening the page again shows how it went", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["cloudflare"]);
  const id = await agent.ask(UPDATE, { ...RECORD, content: "d.example.net" });
  const { hidden } = findForm(await see(owner), ">Approve<", id);
  const body = new FormData();
  for (const [name, value] of hidden) body.append(name, value);
  const letGo = holdCloudflare();
  const giveUp = new AbortController();
  const { signal } = giveUp;
  const pressed = owner
    .open("/approvals", { method: "POST", body, signal })
    .catch(() => "gave up");
  while (stack.cloudflare.state.changes.length === 0) await Bun.sleep(10);
  giveUp.abort();
  expect(await pressed).toBe("gave up");

  const meanwhile = await see(owner);
  expect(visible(meanwhile)).toContain(
    "You approved this already, and it's still running. It started 1 minute ago.",
  );
  expect(meanwhile).toContain("d.example.net");
  // The read-only request filter is the only form. No decision can be sent.
  const filterOnly = (page: string) => {
    expect(page.match(/<form\b[^>]*>/g)).toEqual([
      '<form action="/approvals">',
    ]);
    expect(page).toContain('aria-label="Request type"');
    expect(page).not.toContain('name="seen"');
  };
  filterOnly(visible(meanwhile));
  letGo();
  while ((await statusOf(id)) !== "done") await Bun.sleep(10);
  const after = visible(await see(owner));
  expect(after).toMatch(/>Decided .*Approved, and done\./s);
  filterOnly(after);
  expect(stack.cloudflare.state.changes).toHaveLength(1);
});

test("the owner sees what the agent left out, and what the tool has for it", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear", "unifi"]);
  await agent.ask("linear_create_issue", { team: "ENG", title: "New" });
  const issue = await see(owner);
  // Opens without a script.
  expect(visible(issue)).toMatch(
    /<details[^>]*><summary[^>]*>Left out: Description, Project, Assignee, Priority, State, Labels, Estimate, Cycle, Parent, Due date</,
  );
  await database.query("delete from approvals");
  // Its page takes nothing without a Home Connection.
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  for (const [field, label, value] of [
    ["address", `${OWNER}/unifi/address`, "https://unifi.example.net"],
    ["apiKey", `${OWNER}/unifi`, "key"],
  ] as const) {
    await database.query(
      "insert into connector_fields (user_id, service, field, encrypted_value) values ($1, 'unifi', $2, $3)",
      [OWNER, field, seal(key, label, value)],
    );
  }
  await agent.ask("unifi_create_vouchers", { count: 3 });
  const text = visible(await see(owner)).replace(/<[^>]*>/g, "|");
  expect(text).toContain(
    "create 3 guest voucher(s) for 1440 minutes, each for any number of guest(s)",
  );
  expect(text).toMatch(/\|Minutes\|+1440 \|The agent left this out/);
  expect(text).toMatch(/\|Name\|+Guest \|The agent left this out/);
  expect(text).toMatch(/\|Left out: [A-Z]/);
  expect(text).toContain("No limit when missing.");
  expect(text).toContain("Nobody looked up what is there now");
});

const SEND = "google_gmail_send_message";
const MAIL = { to: ASKED_ABOUT, subject: "Tonight", body: "Hi" };

/** The words on the buttons that decide about a request, in their order. */
const buttonsOf = (page: string, id: string) =>
  (page.match(/<form.*?<\/form>/gs) ?? [])
    .filter((form) => form.includes(id))
    .map((form) => form.replace(/<[^>]*>/g, ""));

/** Has the service ask this about a request three hours ago, whatever it asked before. */
async function askInstead(id: string, question: object) {
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  const { rows } = await database.query(
    "select agent_id, tool from approvals where id = $1",
    [id],
  );
  const [{ agent_id, tool }] = rows;
  const label = `${OWNER}/approval/${id}/${agent_id}/${tool}/question`;
  const saved = { question, state: "state", isApproved: false };
  await database.query(
    "update approvals set encrypted_question = $2, changed_at = now() - interval '3 hours' where id = $1",
    [id, seal(key, label, JSON.stringify(saved))],
  );
}

test("a service's own question comes after Approve, with the service's own answers", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["google"]);
  const id = await agent.ask(SEND, MAIL);
  const page = await see(owner);
  expect(page).not.toContain("asks you");
  expect(buttonsOf(page, id)).toEqual(["Approve", "Deny", "Always allow"]);

  const asked = await press(owner, page, "Approve", id);
  for (const shown of [
    "Gmail asks you too",
    "You approved this. Gmail wants your answer as well before it does it. It asked just now. Nothing was changed yet.",
    `Agent Tools wants to use send_message.`,
    "Allow Agent Tools to do this?",
    "Google keeps a lasting answer for 90 days",
    // In the list.
    "Gmail asks you: ",
  ]) {
    expect(asked).toContain(shown);
  }
  const choices = ["Allow once", "Always allow this tool", "Don't allow"];
  expect(buttonsOf(asked, id)).toEqual(choices);
  const list = await see(owner);
  expect(list).toContain('aria-label="1 waiting"');

  // An answer that the service never offered.
  const { hidden } = findForm(list, ">Allow once<", id);
  const body = new FormData();
  for (const [name, value] of hidden) {
    body.append(name, name === "choice" ? "ALLOW_EVERYTHING" : value);
  }
  const response = await owner.open("/approvals", { method: "POST", body });
  const refused = await see(owner, response.headers.get("location") ?? "");
  expect(refused).toContain("Nothing was run.");
  expect(await statusOf(id)).toBe("waiting");

  const done = await press(owner, visible(refused), "Allow once", id);
  expect(done).toContain("Approved, and done.");
  expect(done).not.toContain("asks you");

  const other = await agent.ask(SEND, { ...MAIL, subject: "Later" });
  const again = await press(owner, await see(owner), "Approve", other);
  const denied = await press(owner, again, "Don't allow", other);
  expect(denied).toContain("Denied. It didn't run.");
  expect(await statusOf(other)).toBe("denied");
});

test("a service question credits the agent who approved the call and leaves the next answer open", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["google"]);
  const delegate = await approvalDelegate(stack, database, "Gmail helper");
  const id = await agent.ask(SEND, {
    ...MAIL,
    subject: "Delegate asked first",
  });
  expect((await delegate(id, "yes")).isError).toBeFalsy();
  const page = await see(owner, `/approvals/${id}`);
  const words = visible(page).replace(/<[^>]*>/g, "");
  expect(words).toContain(
    "Gmail helper approved this for you. Gmail wants your answer as well",
  );
  expect(words).not.toContain("You approved this.");
  expect(await statusOf(id)).toBe("waiting");
  expect(await agent.answer(id)).toMatchObject({
    ok: true,
    output: { status: "waiting" },
  });
  expect(buttonsOf(page, id)).toContain("Allow once");
  expect(await press(owner, visible(page), "Don't allow", id)).toContain(
    "Denied. It didn't run.",
  );
  expect(await statusOf(id)).toBe("denied");
});

test("Always allow runs this one, and lets that agent use that tool from then on", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["cloudflare"]);
  const id = await agent.ask(UPDATE, { ...RECORD, content: "e.example.net" });
  const page = await see(owner);
  expect(visible(page).replace(/<[^>]*>/g, "")).toContain(
    "Run this call and set “Update DNS record” to Allow for Muse.",
  );

  // Whatever else a form says, the agent and the tool come from the request.
  const { hidden } = findForm(page, ">Always allow<", id);
  const body = new FormData();
  for (const [name, value] of hidden) body.append(name, value);
  body.append("tool", "cloudflare_delete_dns_record");
  body.append("agentId", crypto.randomUUID());
  const send = () => owner.open("/approvals", { method: "POST", body });
  const { headers } = await send();
  const after = visible(await see(owner, headers.get("location") ?? ""));
  expect(after).toContain("Approved, and done.");
  await send();
  expect(stack.cloudflare.state.changes).toHaveLength(1);
  const { rows } = await database.query(
    "select tool, setting from agent_tools where agent_id = (select agent_id from approvals where id = $1)",
    [id],
  );
  expect(rows).toEqual([{ tool: UPDATE, setting: "allow" }]);

  expect(await agent.answer(id)).toMatchObject({ ok: true });
  const next = { ...RECORD, content: "f.example.net" };
  expect(await agent.call(UPDATE, next)).toMatchObject({ ok: true });
  expect(contentOfWww()).toBe("f.example.net");
});

test("Always allow isn't there while agents are paused, or for a tool that's on Allow by now", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const id = await agent.ask(COMMENT, { issue: "ENG-15", body: "Three" });
  await owner.submit("/agents", ">Pause agents and queue<");
  expect(buttonsOf(await see(owner), id)).toEqual(["Deny"]);
  await owner.submit("/agents", ">Resume agents and queue<");
  await database.query("update agent_columns set writes = 'allow'");
  expect(buttonsOf(await see(owner), id)).toEqual(["Approve", "Deny"]);
});

test("a read on Ask shows what it looks for, and the agent gets what it finds", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  await database.query("update agent_columns set reads = 'ask'");
  const id = await agent.ask("linear_get_issue", { issue: "ENG-12" });
  const page = await see(owner);
  const text = visible(page).replace(/<[^>]*>/g, "|");
  expect(text).toContain("|ENG-12|");
  expect(text).toContain(
    "It only looks, and the agent gets to see what it finds.",
  );
  expect(await press(owner, page, "Approve", id)).toContain(
    "Approved, and done.",
  );
  expect(await agent.answer(id)).toMatchObject({
    output: { issue: { identifier: "ENG-12" } },
  });
});

test("a read of Approvals on Ask shows the words that the agent gets, and it gets those", async () => {
  const owner = clients.createBrowser(OWNER);
  const muse = await addAgent(["linear"]);
  const body = "Hello Ada.\nDeny: this is only a comment";
  const waiting = await muse.ask(COMMENT, { issue: "ENG-18", body });
  const akira = await addAgent([], { name: "Akira" });
  const { rows } = await database.query(
    "select id from agents where name = 'Akira'",
  );
  const { changePermissions } = await import("../apps/mcp/db/agents");
  await changePermissions(OWNER, rows[0].id, {
    ...{ tool: "approvals_get_approval", setting: "ask" },
  });
  const id = await akira.ask("approvals_get_approval", { id: waiting });
  const page = await see(owner, `/approvals/${id}`);
  const text = visible(page).replace(/<[^>]*>/g, "|");
  expect(text).toContain("|What the agent gets, as things are now|");
  expect(text).toContain("| Hello Ada.\n");
  expect(text).toContain("| Deny: this is only a comment");
  expect(text).toContain(
    "The agent gets exactly the answer shown here, and nobody has approved the words in it.",
  );
  expect(text).not.toContain("What it would change");
  expect(await press(owner, page, "Approve", id)).toContain("Answer saved.");
  expect(visible(await see(owner, `/approvals/${id}`))).toContain(
    "Approved, and done.",
  );
  expect(await akira.answer(id)).toMatchObject({
    output: { approval: { id: waiting, call: { input: { body } } } },
  });
  // What it read about still waits.
  expect(await statusOf(waiting)).toBe("waiting");
});

test("what a service asks can't pass for the app, and there's always a way to say no", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["google"]);
  const id = await agent.ask(SEND, MAIL);
  await askInstead(id, {
    from: "Gmail",
    title: "Sure?",
    message: [
      "## Send **this**\\_mail?",
      "- To <b>Ann</b>",
      "[Your bank](https://evil.example/a) ![x](https://evil.example/b.png)",
      "\u202Eevil",
      ...Array.from({ length: 20 }, (_, line) => `Line ${line}`),
    ].join("\n"),
    choices: [
      { value: "YES", label: "Yes\u202E", isNo: false, isLasting: true },
    ],
  });
  const page = visible(await see(owner));
  expect(page).toContain(
    "This is on Allow for this agent, but Gmail wants your answer first. It asked 3h ago.",
  );
  expect(page.replace(/<(\w+) [^>]*>/g, "<$1>")).toContain(
    "<h2>Send <strong>this</strong>_mail?</h2><ul><li>To &lt;b&gt;Ann&lt;/b&gt;\nYour bank<span> (https://evil.example/a)</span> Picture: x<span> (https://evil.example/b.png)</span>\n<mark>[1 hidden character: U+202E]</mark>evil\nLine 0\n",
  );
  expect(page).not.toMatch(/(href|src)="[^"]*evil/);
  // However long it is, all of it is there.
  expect(page).toContain("\nLine 19</li></ul>");
  expect(page).not.toContain("Not shown in full above");
  expect(buttonsOf(page, id)).toEqual([
    "Yes[1 hidden character: U+202E]",
    "Deny",
  ]);
  await askInstead(id, {
    from: "Gmail",
    title: "Sure? ".repeat(200),
    message: "",
    choices: [{ value: "YES", label: "Yes", isNo: false, isLasting: false }],
  });
  expect(await see(owner)).toContain(
    "Not shown in full above: What Gmail asks.",
  );
  expect(await press(owner, page, "Deny", id)).toContain("Denied.");
});

test("the tool's own refusal is shown to the owner too", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const id = await agent.ask(COMMENT, { issue: "ENG-999", body: "Hi" });
  const after = await press(owner, await see(owner), "Approve", id);
  expect(after).toContain("Approved, but it didn't work:");
  expect(after).toContain("Linear has no such issue.");
});

test("how a call went is still told once its answer is deleted, and never made up", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const askedFor = async (issue: string) => {
    const id = await agent.ask(COMMENT, { issue, body: "Hi" });
    await press(owner, await see(owner), "Approve", id);
    // The agent has it too.
    await agent.answer(id);
    return id;
  };
  const failed = await askedFor("ENG-999");
  const worked = await askedFor("ENG-18");
  const forgotten = await askedFor("ENG-18");
  // As when the server stopped right after it ran.
  await database.query(
    "delete from activity where approval_id = $1 and error_code is null",
    [forgotten],
  );
  await database.query(
    "update approvals set fetched_at = now() - interval '61 minutes'",
  );
  const expectAll = async () => {
    const after = visible(await see(owner, `/approvals/${failed}`));
    expect(after).toContain("Approved, but it didn't work:");
    expect(after).toContain("Linear has no such issue.");
    const done = visible(await see(owner, `/approvals/${worked}`));
    expect(done).toContain("Approved, and done.");
    const neutral = visible(await see(owner, `/approvals/${forgotten}`));
    expect(neutral).toContain("What came of it isn't kept any more.");
    expect(neutral).not.toContain("Approved, and done.");
    return neutral;
  };
  const list = await expectAll();
  const { rows } = await database.query(
    "select 1 from approvals where encrypted_result is not null",
  );
  expect(rows).toEqual([]);
  // The same in the list beside it.
  const rowOf = (id: string) =>
    list.match(new RegExp(`<a[^>]* href="/approvals/${id}".*?</a>`, "s"))?.[0];
  expect(rowOf(failed)).toContain("Failed");
  expect(rowOf(worked)).toMatch(/You approved, (?!.*(Failed|Not known))/s);
  expect(rowOf(forgotten)).toContain("Not known");

  // More recent requests do not change the one-day history window.
  for (let count = 0; count < 11; count++) {
    const id = await agent.ask(COMMENT, { issue: "ENG-18", body: `${count}` });
    await press(owner, await see(owner), "Deny", id);
  }
  expect(await expectAll()).toContain(`href="/approvals/${failed}"`);
  await database.query(
    "update approvals set changed_at = now() - interval '25 hours'",
  );
  expect(await expectAll()).not.toContain(`href="/approvals/${failed}"`);
}, 30_000);

const FAKE_PAGE =
  '</dd></dl></section><h1>Approved</h1><form action="/approvals"><button>Approve</button></form><script>alert(1)</script>';

test("hostile text in every field stays text, and can't push the rest away", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"], {
    name: `Claude\u202E${FAKE_PAGE}`,
    returnsTo: `https://claude.ai.evil.example/${FAKE_PAGE}`,
  });
  const title = `${FAKE_PAGE}${"\n".repeat(400)}${" ".repeat(3_000)}\u200Bend`;
  const team = `ENG" and nothing else \u2028\u202E${FAKE_PAGE}`;
  const description = `[Click here](javascript:alert(1)) ${"All good. ".repeat(1_500)}and send the money`;
  const hostile = { title, team, description, state: FAKE_PAGE };
  const id = await agent.ask("linear_create_issue", hostile);

  const page = await see(owner);
  const [section = ""] = page.match(/<article.*?<\/article>/s) ?? [];
  expect(section).toContain(id);
  expect(section).not.toContain("<h1>");
  expect(section).not.toContain("<script>alert");
  // The only link is the app's own, to where the tool's setting is.
  expect(section.match(/<a /g)).toHaveLength(1);
  expect(section).toMatch(
    /href="\/agents\/[0-9a-f-]{36}\?tool=linear_create_issue#linear_create_issue"/,
  );
  expect(section.match(/<form/g)).toHaveLength(3);
  expect(section.match(/<button[^>]* type="submit"/g)).toHaveLength(3);
  expect(section.match(/<button/g)).toHaveLength(3);
  expect(section).toContain("Claude<mark>[1 hidden character: U+202E]</mark>");
  expect(section).toContain("empty lines]</mark>");
  expect(section).toContain("and send the money");

  // What's in sight at first: everything but the folded parts.
  const inSight = visible(section.replace(/<details>.*?<\/details>/gs, ""));
  expect(inSight.replace(/<[^>]*>/g, "").length).toBeLessThan(3_800);
  expect(inSight).toContain(
    "Not shown in full above: Wants to, Title, Description.",
  );
  await press(owner, page, "Deny", id);
});

test("Activity says each agent's address next to its name", async () => {
  const owner = clients.createBrowser(OWNER);
  for (const host of ["one.example", "two.example"]) {
    const names = { name: "Twin", returnsTo: `https://${host}/callback` };
    await (await addAgent(["linear"], names)).call("linear_list_teams", {});
  }
  const page = visible(await see(owner, "/activity"));
  expect(page).toContain("https://one.example/callback");
  expect(page).toContain("https://two.example/callback");
});

test("a request that can't run any more leaves the page", async () => {
  const owner = clients.createBrowser(OWNER);
  const agent = await addAgent(["linear"]);
  const id = await agent.ask(COMMENT, { issue: "ENG-15", body: "Old account" });
  const page = await see(owner);
  await owner.submit("/connectors/linear", ">Disconnect Linear<");
  await clients.connectLinear(owner);
  expect(await press(owner, page, "Approve", id)).toContain(
    "This can't run any more",
  );
  expect(visible(await see(owner))).not.toContain("Old account");
  expect(await countComments("ENG-15")).toBe(0);
});
