import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { catalog } from "@agent-tools/catalog";
import { Pool } from "pg";
import { createAgent, MCP_ADDRESS, MUSE_CALLBACK } from "./agent-client";
import { createClients, factsOn, findForm, visible, waysOn } from "./clients";
import { CLI_CLIENT_ID, OWNER } from "./fake-clerk";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";

// Agents sign in and call tools, against the production build of the hosted app.

const PAGES = join(import.meta.dir, "../apps/mcp/app");
const STRANGER = "user_stranger";
/** All that the SDK's client says when it's refused while connecting. A 401 would send it to sign in again. */
const DISCONNECTED = "HTTP 403";

let stack: LocalStack;
let database: Pool;
let clients: Awaited<ReturnType<typeof createClients>>;
/** Describes an agent, at an address of its own. */
let site: ReturnType<typeof Bun.serve>;

beforeAll(async () => {
  stack = await startLocalStack({ linear: LINEAR_APP });
  clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  await clients.connectLinear(clients.createBrowser(OWNER));
  site = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    tls: stack.clerk.tls,
    fetch: ({ url }) =>
      Response.json({
        client_id: url,
        client_name: "Claude",
        redirect_uris: ["https://claude.ai/api/mcp/auth_callback"],
        token_endpoint_auth_method: "none",
      }),
  });
}, 60_000);

afterAll(async () => {
  await site.stop(true);
  await database.end();
  await stack.stop();
}, 20_000);

const owner = () => clients.createBrowser(OWNER);
const readPage = async (path: string) =>
  visible(await (await owner().open(path)).text());

const agentRow = async (clientId: string) =>
  (
    await database.query("select * from agents where client_id = $1", [
      clientId,
    ])
  ).rows[0];

const agentPage = async (clientId: string) =>
  `/agents/${(await agentRow(clientId)).id}`;

/** Presses a button on an agent's page. */
async function press(button: string, clientId: string) {
  await owner().submit(await agentPage(clientId), `>${button}<`);
}

/** Changes a setting, or how the agent gets to its tools. Each is a form of its own, which can say more. */
async function choose(clientId: string, fields: Record<string, string>) {
  const [first] = Object.keys(fields);
  if (!first) throw new Error("No setting to choose.");
  const page = await agentPage(clientId);
  const [column, name] = first.split(":");
  // Reproduce previously saved columns via the existing choose action. The
  // individual editor no longer offers a control for the whole column.
  if (column === "reads" || column === "writes")
    return owner().submit(page, 'name="toolList"', {
      toolList: undefined,
      ...fields,
    });
  const query = name
    ? new URLSearchParams({ [column === "tool" ? "tool" : "open"]: name })
    : undefined;
  return owner().submit(
    query ? `${page}?${query}` : page,
    `name="${first}"`,
    fields,
  );
}

/** Both columns of a connector. */
const both = (part: string, reads: string, writes = reads) => ({
  [`reads:${part}`]: reads,
  [`writes:${part}`]: writes,
});

/** An agent that signed in, and that the owner then allowed here. */
async function signInAndAllow(options?: Parameters<typeof createAgent>[1]) {
  const agent = createAgent(stack, options);
  await agent.signIn();
  await agent.connect();
  await press("Allow", agent.clientId);
  return agent;
}

/** Asks for the tools with nothing but a token. */
function ask(path: string, token?: string, init: RequestInit = {}) {
  return fetch(new URL(path, stack.app), {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    redirect: "manual",
    ...init,
    headers: {
      ...(token && { authorization: `Bearer ${token}` }),
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
  });
}

const namesOf = (service: string, isRead?: boolean) =>
  catalog
    .filter(({ name }) => name.startsWith(`${service}_`))
    .filter(({ effect }) => !isRead || effect === "read")
    .map(({ name }) => name);

/** An agent can always look up what became of a request. */
const ANSWER = "get_approval_result";
const LINEAR_TOOLS = [ANSWER, ...namesOf("linear")];
const LINEAR_READS = [ANSWER, ...namesOf("linear", true)];

const WAITS =
  "The owner hasn't allowed this agent yet, so it can't use any tool. They can do that at https://tools.example.com/agents. Then try again.";

const CHANGE = { title: "From an agent", team: "ENG", confirm: true };

test("without a sign-in, an agent learns where to get one", async () => {
  for (const method of ["GET", "POST"]) {
    const refused = await ask(
      "/api/mcp",
      undefined,
      method === "GET" ? { method, body: undefined } : {},
    );
    expect(refused.status).toBe(401);
    expect(refused.headers.get("www-authenticate")).toContain(
      'scope="profile", resource_metadata="https://tools.example.com/.well-known/oauth-protected-resource/api/mcp"',
    );
  }
  const guide = await ask(
    "/.well-known/oauth-protected-resource/api/mcp",
    undefined,
    { method: "GET", body: undefined },
  );
  expect(await guide.json()).toMatchObject({
    resource: MCP_ADDRESS,
    authorization_servers: [stack.clerk.issuer],
    scopes_supported: ["profile"],
  });
});

test("one button hands Claude this server's name and address", async () => {
  const page = await (await owner().open("/agents")).text();
  const link = page.match(/href="(https:\/\/claude\.ai\/[^"]*)"/)?.[1] ?? "";
  // Claude's guide names these three, and wants the address encoded.
  expect(link.replaceAll("&amp;", "&")).toBe(
    `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Agent%20Tools&connectorUrl=${encodeURIComponent(MCP_ADDRESS)}`,
  );
});

test("as long as Clerk has registration turned off, an agent can't sign in", async () => {
  await expect(createAgent(stack).connect()).rejects.toThrow(
    /dynamic client registration/i,
  );
  Object.assign(stack.clerk.agents.settings, {
    registration: true,
    documents: true,
    audience: true,
  });
});

test.each(["registers", "describes itself in a document"])(
  "an agent that %s signs in, waits, and gets the defaults once it's allowed",
  async (way) => {
    const isMuse = way === "registers";
    const agent = isMuse
      ? createAgent(stack, { protocol: "legacy" })
      : createAgent(stack, {
          name: "Not used",
          callback: "https://claude.ai/api/mcp/auth_callback",
          document: `${site.url}claude.json`,
          protocol: { pin: "2026-07-28" },
        });
    const { shown, location } = await agent.signIn();
    const name = isMuse ? "Muse" : "Claude";
    expect(shown).toContain(name);
    expect(location.href).toStartWith(
      isMuse ? MUSE_CALLBACK : "https://claude.ai/api/mcp/auth_callback",
    );
    expect(agent.page?.searchParams.get("resource")).toBe(MCP_ADDRESS);
    expect(agent.asked.some((url) => url.endsWith("/oauth/register"))).toBe(
      isMuse,
    );
    if (!isMuse) expect(agent.clientId).toBe(`${site.url}claude.json`);

    expect(await agent.toolNames()).toEqual([
      "get_approval_result",
      "find_tools",
      "call_tool",
    ]);
    for (const [tool, input] of [
      ["linear_list_teams", {}],
      ["linear_create_issue", CHANGE],
      ["find_tools", { query: "teams in Linear" }],
      ["call_tool", { name: "linear_list_teams" }],
      ["call_tool", { name: "linear_create_issue", input: CHANGE }],
    ] as const) {
      const text = `not_allowed: ${WAITS}`;
      expect(await agent.call(tool, input)).toEqual({ isError: true, text });
    }

    // Its page shows what the first preset gives, and sends just that.
    const page = await readPage(await agentPage(agent.clientId));
    const { hidden } = findForm(page, ">Allow<");
    expect(Object.fromEntries(hidden)).toMatchObject({
      ...both("linear", "allow"),
      ...both("assistant", "allow"),
      ...both("sonos", "allow"),
      ...both("vercel", "allow", "ask"),
      ...both("protect", "off"),
      "tool:linear_delete_issue": "ask",
    });
    await press("Allow", agent.clientId);
    expect(await agent.toolNames()).toEqual(LINEAR_TOOLS);
    expect(await agent.call("linear_list_teams")).toMatchObject({
      isError: false,
    });
    const refused = await agent.call("protect_list_cameras");
    expect(refused.isError).toBe(true);
    expect(refused.text).toStartWith("not_allowed: The owner doesn't let");

    const origin = isMuse ? "https://agent.meta.ai" : "https://claude.ai";
    const asText = `<span class="own-address whole" dir="ltr">${origin}</span>`;
    expect(await readPage("/agents")).toContain(
      `<span>Returns to</span> ${asText}`,
    );
    const activity = await readPage("/activity");
    // Of each agent so far, four calls while it waited and two after that.
    expect(waysOn(activity)).toEqual(Array(isMuse ? 6 : 12).fill("MCP"));
    expect(visible(activity)).toMatch(
      new RegExp(`>${name}</span>.*?tried to create</span> issue`, "s"),
    );
  },
);

test("only the owner lets an agent in, at this very site", async () => {
  const agent = createAgent(stack);
  await agent.signIn();
  await agent.connect();
  const { id } = await agentRow(agent.clientId);
  const path = `/agents/${id}`;
  const page = await (await owner().open(path)).text();
  const { hidden } = findForm(page, ">Allow<");
  expect(hidden).toContainEqual(["id", id]);
  const allow = (
    browser: ReturnType<typeof owner>,
    headers: Record<string, string> = {},
  ) => {
    const body = new FormData();
    for (const [name, value] of hidden) body.append(name, value);
    return browser.open(path, { method: "POST", body, headers });
  };

  const nobody = clients.createBrowser();
  await allow(nobody);
  await allow(nobody, { authorization: `Bearer ${agent.tokens.access_token}` });
  await allow(clients.createBrowser(STRANGER));
  await allow(clients.createBrowser(OWNER, "https://home.example.com"));
  await allow(owner(), { origin: "https://home.example.com" });
  expect((await agentRow(agent.clientId)).allowed_at).toBeNull();
  expect((await agent.call("linear_list_teams")).text).toContain(WAITS);

  await allow(owner());
  expect((await agent.call("linear_list_teams")).isError).toBe(false);
  // The same page is still open in another tab.
  await choose(agent.clientId, both("linear", "off"));
  await allow(owner());
  expect((await agent.call("linear_list_teams")).isError).toBe(true);
});

test("an agent that the owner doesn't allow stays out, and doesn't wait again", async () => {
  const agent = createAgent(stack);
  await agent.signIn();
  await agent.connect();
  await press("Don&#x27;t allow", agent.clientId);
  await expect(agent.connect()).rejects.toThrow(DISCONNECTED);
  agent.forgetTokens();
  await agent.signIn();
  await expect(agent.connect()).rejects.toThrow(DISCONNECTED);
  const { id } = await agentRow(agent.clientId);
  const list = await (await owner().open("/agents")).text();
  expect(() => findForm(list, id)).toThrow("No form");
  const page = await (await owner().open(`/agents/${id}`)).text();
  expect(() => findForm(page, ">Allow<")).toThrow("No form");
  expect(findForm(page, id, ">Let it back in<")).toBeDefined();
});

test("an agent stays signed in when its token expires", async () => {
  const agent = await signInAndAllow();
  const { access_token, refresh_token } = agent.tokens;
  const { issueToken } = stack.clerk;
  const old = { audience: MCP_ADDRESS, expiresIn: -60 };
  agent.useToken(issueToken(agent.clientId, OWNER, old));

  expect((await agent.call("linear_list_teams")).isError).toBe(false);
  expect(agent.tokens.access_token).not.toBe(access_token);
  expect(agent.tokens.refresh_token).not.toBe(refresh_token as string);
  const { rowCount } = await database.query(
    "select 1 from agents where client_id = $1",
    [agent.clientId],
  );
  expect(rowCount).toBe(1);
});

/** Start with an inherited fixture, before exercising individual changes. */
async function resetTools(clientId: string) {
  const { id } = await agentRow(clientId);
  const { rows } = await database.query(
    "select tool from agent_tools where agent_id=$1 and starts_with(tool,'linear_')",
    [id],
  );
  if (rows.length)
    await owner().submit(await agentPage(clientId), 'name="toolList"', {
      toolList: undefined,
      ...Object.fromEntries(rows.map(({ tool }) => [`tool:${tool}`, ""])),
    });
}

test("each setting counts from the next call, for the list and for a call by name", async () => {
  const agent = await signInAndAllow();
  await resetTools(agent.clientId);
  const read = () => agent.call("linear_list_teams");
  const write = () => agent.call("linear_create_issue", CHANGE);

  await choose(agent.clientId, both("linear", "off"));
  expect(await agent.toolNames()).toEqual([]);
  expect((await read()).text).toStartWith("not_allowed:");
  expect((await write()).text).toStartWith("not_allowed:");

  await choose(agent.clientId, both("linear", "allow"));
  expect(await agent.toolNames()).toEqual(LINEAR_TOOLS);
  expect((await read()).isError).toBe(false);
  expect((await write()).isError).toBe(false);

  await choose(agent.clientId, { "writes:linear": "off" });
  expect(await agent.toolNames()).toEqual(LINEAR_READS);
  expect((await read()).isError).toBe(false);
  expect((await write()).text).toStartWith("not_allowed:");

  await choose(agent.clientId, { "writes:linear": "ask" });
  expect(await agent.toolNames()).toEqual(LINEAR_TOOLS);
  expect((await read()).isError).toBe(false);
  expect((await write()).text).toStartWith("approval_required:");

  await choose(agent.clientId, { "reads:linear": "ask" });
  expect((await read()).text).toStartWith("approval_required:");
});

/** Linear's row on an agent's page, with all its editable controls. */
async function linearRow(clientId: string) {
  const page = await readPage(`${await agentPage(clientId)}?open=linear`);
  const row = page
    .split(/(?=<div(?: class="[^"]*")? data-permission-part=)/)
    .find((each) => each.includes('data-permission-part="linear"'));
  if (!row) throw new Error("No row for Linear.");
  return row;
}

// Each individual override has its own Reset control. Counts in the
// header now describe effective access instead of listing exceptions.
const overrides = (row: string) => row.match(/>Reset</g)?.length ?? 0;

test("agent details show effective access and open one service at a time", async () => {
  const agent = await signInAndAllow();
  const path = await agentPage(agent.clientId);
  await resetTools(agent.clientId);
  await choose(agent.clientId, both("linear", "allow", "ask"));

  const page = await readPage(path);
  expect(page).toContain("Effective access");
  expect(page).toContain("Read without asking");
  expect(page).toContain('name="tool:linear_list_teams"');
  expect(page).not.toContain('name="tool:approvals_get_approval"');

  const linked = await readPage(`${path}?tool=approvals_get_approval`);
  expect(linked).toContain('id="approvals_get_approval"');
  expect(linked).not.toContain('name="tool:linear_list_teams"');
  expect(await readPage(`${path}?open=`)).not.toContain(
    'name="tool:linear_list_teams"',
  );
});

test("a custom tool doesn't follow its column until it's reset", async () => {
  const agent = await signInAndAllow();
  await resetTools(agent.clientId);
  const write = () => agent.call("linear_create_issue", CHANGE);
  const open = `${await agentPage(agent.clientId)}?tool=linear_create_issue`;
  const field = "tool:linear_create_issue";
  await owner().submit(open, `name="${field}"`, { [field]: "allow" });
  expect(overrides(await linearRow(agent.clientId))).toBe(1);

  await choose(agent.clientId, { "writes:linear": "ask" });
  expect((await write()).isError).toBe(false);
  await owner().submit(open, ">Reset<");
  expect(overrides(await linearRow(agent.clientId))).toBe(0);
  expect((await write()).text).toStartWith("approval_required:");
});

test("a column that's off keeps its individual exceptions until each is explicitly switched off", async () => {
  const agent = await signInAndAllow();
  await resetTools(agent.clientId);
  const row = () => linearRow(agent.clientId);
  const open = `${await agentPage(agent.clientId)}?tool=linear_create_issue`;
  const setTool = (tool: string, setting: string) =>
    owner().submit(open, `name="tool:${tool}"`, { [`tool:${tool}`]: setting });
  await setTool("linear_create_issue", "allow");
  await setTool("linear_delete_issue", "ask");
  await setTool("linear_list_teams", "off");
  expect(overrides(await row())).toBe(3);

  await choose(agent.clientId, both("linear", "off"));
  expect(await agent.toolNames()).toEqual([
    ANSWER,
    "linear_create_issue",
    "linear_delete_issue",
  ]);
  expect(await row()).toContain("1 Allow, 1 Ask,");
  expect(await row()).not.toContain("Turn both off<");
  expect(overrides(await row())).toBe(3);

  await setTool("linear_create_issue", "off");
  expect(await agent.toolNames()).toEqual([ANSWER, "linear_delete_issue"]);
  await setTool("linear_delete_issue", "off");
  expect(await agent.toolNames()).toEqual([]);
  expect(await row()).toContain("0 Allow, 0 Ask,");
  expect(overrides(await row())).toBe(3);
  expect(await row()).not.toContain("Turn both off<");
  // Nobody asked for them back.
  await choose(agent.clientId, { "writes:linear": "allow" });
  const names = await agent.toolNames();
  expect(names).not.toContain("linear_create_issue");
  expect(names).not.toContain("linear_delete_issue");
});

test("a connector's page says who may use it, and changes that", async () => {
  const agent = await signInAndAllow({ name: "Allowed already" });
  const waiting = createAgent(stack, { name: "Not let in yet" });
  await waiting.signIn();
  const page = await readPage("/connectors/linear");
  expect(page).toContain("Allowed already");
  expect(page).not.toContain("Not let in yet");

  const { id } = await agentRow(agent.clientId);
  const form = [`value="${id}"`, 'name="tool:linear_create_issue"'];
  const asks = { "tool:linear_create_issue": "ask" };
  await owner().submit(`/connectors/linear?open=${id}:linear`, form, asks);
  const asked = await agent.call("linear_create_issue", CHANGE);
  expect(asked.text).toStartWith("approval_required:");
  await agent.call("linear_list_teams");
  expect(factsOn(await readPage(`/agents/${id}`))).toMatchObject({
    Calls: "1",
    "Asked you": "1",
    Denied: "0",
  });
  const [request] = asked.text.match(/[0-9a-f-]{36}/) ?? [];
  const approvalText = async () =>
    (await readPage(`/approvals/${request}`)).replace(/<[^>]*>/g, "");
  const tool = "“Create issue” is on";
  expect(await approvalText()).toContain(
    `${tool} Ask for Allowed already. Change it`,
  );
  await choose(agent.clientId, { "tool:linear_create_issue": "allow" });
  expect(await approvalText()).toContain(
    `${tool} Allow for Allowed already now. Change it`,
  );
});

/** An agent that signed in and has to ask before it changes anything in Linear. */
async function signInToAsk() {
  const agent = await signInAndAllow();
  await choose(agent.clientId, { "writes:linear": "ask" });
  return {
    ...agent,
    clientId: agent.clientId,
    /** Asks for a new issue. Returns the request's ID. */
    async askFor(title: string) {
      const input = { ...CHANGE, title };
      const { text } = await agent.call("linear_create_issue", input);
      return text.match(/[0-9a-f-]{36}/)?.[0] ?? "";
    },
    answer: (request: string) => agent.call("get_approval_result", { request }),
    async countIssues(title: string) {
      const { text } = await agent.call("linear_search_issues", {
        query: title,
      });
      return text.split(`"title":"${title}"`).length - 1;
    },
  };
}

/** What the owner's browser sends when they press Approve for one request. */
async function approvalOf(request: string) {
  const page = await (await owner().open("/approvals")).text();
  const { hidden } = findForm(page, ">Approve<", request);
  return () => {
    const body = new FormData();
    for (const [name, value] of hidden) body.append(name, value);
    return owner().open("/approvals", { method: "POST", body });
  };
}

test("an agent that has to ask gets its answer once the owner approves", async () => {
  const agent = await signInToAsk();
  const other = await signInToAsk();
  const title = "Asked for first";
  const request = await agent.askFor(title);
  expect((await agent.answer(request)).text).toContain('"waiting"');
  expect(await agent.countIssues(title)).toBe(0);

  const approve = await approvalOf(request);
  await approve();
  const { isError, text } = await agent.answer(request);
  expect(isError).toBe(false);
  expect(text).toContain(title);
  // Somebody else's request looks like one that doesn't exist.
  const nothing = await other.answer(crypto.randomUUID());
  expect(nothing.isError).toBe(true);
  expect(await other.answer(request)).toEqual(nothing);

  await approve();
  expect(await agent.countIssues(title)).toBe(1);
});

test("what an agent asked for before it was disconnected never runs", async () => {
  const agent = await signInToAsk();
  const title = "Asked for too late";
  const request = await agent.askFor(title);
  const approve = await approvalOf(request);
  await press("Disconnect", agent.clientId);
  await approve();
  await press("Let it back in", agent.clientId);
  await choose(agent.clientId, { "writes:linear": "ask" });
  await approve();
  expect((await agent.answer(request)).text).toContain('"cancelled"');
  expect(await agent.countIssues(title)).toBe(0);
});

test("one press pauses every agent, and what they asked for outlasts it", async () => {
  const agent = await signInToAsk();
  const other = await signInAndAllow({ name: "Another" });
  const title = "Asked for before the pause";
  const request = await agent.askFor(title);
  const approve = await approvalOf(request);

  await owner().submit("/agents", ">Pause agents and queue<");
  for (const each of [agent, other]) {
    const { isError, text } = await each.call("linear_list_teams");
    expect({ isError, text }).toEqual({
      isError: true,
      text: "not_allowed: The owner paused all agents, so you can't use any tool now. Nothing was changed. Don't try again until they tell you to go on.",
    });
  }
  const agents = await readPage("/agents");
  expect(agents).toContain(">Agents and queue are paused</h2>");
  expect(agents).not.toContain(">Pause agents and queue<");
  expect(agents).not.toContain(">Go to Agents<");
  for (const path of ["/activity", await agentPage(other.clientId)]) {
    expect(await readPage(path)).toContain(">Go to Agents<");
  }

  // The page with the button is still open in another tab.
  await approve();
  const page = await readPage(`/approvals/${request}`);
  expect(page).toContain("You can't approve it while all agents are paused");
  expect(page).toContain(">Deny<");
  expect(page).not.toContain(">Approve<");

  await owner().submit("/agents", ">Resume agents and queue<");
  expect((await other.call("linear_list_teams")).isError).toBe(false);
  expect(await agent.countIssues(title)).toBe(0);
  await approve();
  expect(await agent.countIssues(title)).toBe(1);
  expect(await readPage("/activity")).not.toContain(">Go to Agents<");
});

test("the owner can pause one agent, and resume all leaves it paused", async () => {
  const claude = await signInToAsk();
  const akira = await signInAndAllow({ name: "Akira" });
  const { id } = await agentRow(claude.clientId);
  const title = "Waiting through an individual pause";
  const request = await claude.askFor(title);
  const approve = await approvalOf(request);
  await owner().submit("/agents", [`value="${id}"`, ">Pause agent<"]);

  for (const [tool, input] of [
    ["linear_list_teams", {}],
    ["linear_create_issue", CHANGE],
    ["find_tools", { query: "teams" }],
    ["call_tool", { name: "linear_list_teams" }],
    ["call_tool", {}],
    [ANSWER, { request }],
  ] as const) {
    const { isError, text } = await claude.call(tool, input);
    expect({ isError, text }).toEqual({
      isError: true,
      text: "not_allowed: The owner paused you, so you can't use any tool now. Nothing was changed. Don't retry until the owner resumes you.",
    });
  }
  expect((await akira.call("linear_list_teams")).isError).toBe(false);
  await approve();
  const approval = await readPage(`/approvals/${request}`);
  expect(approval).toContain("You can't approve it while this agent is paused");
  expect(approval).toContain(">Deny<");
  expect(approval).not.toContain(">Approve<");

  await owner().submit("/agents", ">Pause agents and queue<");
  const list = await readPage("/agents");
  expect(list).toContain("Individually paused");
  expect(list).toContain("Paused with all agents");
  await owner().submit("/agents", ">Resume agents and queue<");
  expect((await akira.call("linear_list_teams")).isError).toBe(false);
  expect((await claude.call("linear_list_teams")).isError).toBe(true);

  await owner().submit("/agents", [`value="${id}"`, ">Resume agent<"]);
  expect((await claude.call("linear_list_teams")).isError).toBe(false);
  expect((await claude.answer(request)).text).toContain('"waiting"');
  expect((await claude.call("linear_create_issue", CHANGE)).text).toStartWith(
    "approval_required:",
  );
  await approve();
  expect(await claude.countIssues(title)).toBe(1);
});

test("a new preset is there for the next agent", async () => {
  const create = () =>
    owner().submit("/agents/presets/new", ">Create preset<", {
      name: "Researcher",
      about: "Reads and takes notes",
      "tool:linear_list_teams": "allow",
    });
  const { response } = await create();
  expect(response.headers.get("location")).toBe("/agents/connect");
  const list = await readPage("/agents/connect");
  expect(list).toContain("Reads and takes notes");
  // Both columns are off, and that isn't all.
  expect(list).toContain(
    "<span>Reads Off</span><span>Writes Off</span><span>1 custom</span>",
  );
  expect(visible(await (await create()).response.text())).toContain(
    "There's already a preset with this name.",
  );

  const agent = createAgent(stack);
  await agent.signIn();
  await agent.connect();
  expect(await readPage(await agentPage(agent.clientId))).toContain(
    "Reads and takes notes",
  );
});

test("resuming sign-ins preserves individual and combined pauses and saved permissions", async () => {
  const first = await signInToAsk();
  const second = await signInAndAllow({ name: "Claude desktop" });
  const { id } = await agentRow(second.clientId);
  const saved = await linearOf(first.clientId);
  await owner().submit("/agents", [`value="${id}"`, ">Pause agent<"]);

  const request = await first.askFor("Queued before the sign-in pause");
  const approve = await approvalOf(request);
  await owner().submit("/agents", ">Pause all sign-ins<");
  expect(await readPage("/agents")).toContain(
    "Queue workers keep running and can pick up new work.",
  );
  expect((await first.call("linear_list_teams")).isError).toBe(true);
  await approve();
  expect(await readPage(`/approvals/${request}`)).toContain(
    "all agent sign-ins are paused",
  );

  await owner().submit("/agents", ">Pause agents and queue<");
  await owner().submit("/agents", ">Resume all sign-ins<");
  expect(await readPage("/agents")).toContain("Combined pause is on");
  expect((await first.call("linear_list_teams")).isError).toBe(true);

  await owner().submit("/agents", ">Resume agents and queue<");
  expect((await first.call("linear_list_teams")).isError).toBe(false);
  expect((await second.call("linear_list_teams")).text).toContain(
    "The owner paused you",
  );
  expect(await linearOf(first.clientId)).toEqual(saved);
  await approve();
  expect(await first.countIssues("Queued before the sign-in pause")).toBe(1);
});

test("a name can't hide a part of itself, and its address is next to it", async () => {
  const agent = createAgent(stack, { name: "Approved by you \u202e<b>" });
  await agent.signIn();
  await agent.connect();
  const name =
    '<span class="own-name" dir="auto">Approved by you <mark>[1 hidden character: U+202E]</mark>&lt;b&gt;</span>';
  const page = await readPage(await agentPage(agent.clientId));
  expect(page).toContain(`<h1 class="ls-h1">${name}</h1>`);
  expect(page).toContain(
    '<span class="own-address whole" dir="ltr">https://agent.meta.ai</span>',
  );
  expect(await readPage("/agents")).toContain(
    "Approved by you <mark>[1 hidden character: U+202E]</mark>&lt;b&gt;",
  );
});

/** What Linear's two columns are on. */
const linearOf = async (clientId: string) =>
  (
    await database.query(
      "select reads, writes from agent_columns where agent_id = $1 and part = 'linear'",
      [(await agentRow(clientId)).id],
    )
  ).rows;

test("the page takes no setting, connector or tool that isn't one", async () => {
  const agent = await signInAndAllow();
  await choose(agent.clientId, both("linear", "allow", "off"));
  const before = await agentRow(agent.clientId);
  const all = async () => [
    await linearOf(agent.clientId),
    (
      await database.query(
        "select part as name from agent_columns where agent_id = $1 union all select tool from agent_tools where agent_id = $1 order by name",
        [before.id],
      )
    ).rows,
  ];
  const saved = await all();
  const more = { "writes:linear": "allow" };
  for (const fields of [
    // One wrong value, and nothing of the form counts.
    { ...more, "reads:linear": "everything" },
    { ...more, "tool:linear_create_issue": "read" },
    { ...more, toolList: "none" },
    // Names that nothing has.
    { "writes:linear": "off", "writes:nothing": "allow" },
    { "writes:linear": "off", "tool:linear_do_anything": "allow" },
  ] as Record<string, string>[]) {
    await choose(agent.clientId, fields);
    expect(await all()).toEqual(saved);
  }
  expect(saved[0]).toEqual([{ reads: "allow", writes: "off" }]);
});

test("the owner can give an agent a search instead of its tools", async () => {
  const agent = await signInAndAllow();
  await resetTools(agent.clientId);
  await choose(agent.clientId, { "writes:linear": "off", toolList: "search" });
  expect(await agent.toolNames()).toEqual([ANSWER, "find_tools", "call_tool"]);

  const found = await agent.call("find_tools", { query: "teams in Linear" });
  expect(found.text).toContain('"name":"linear_list_teams"');
  const direct = await agent.call("linear_list_teams");
  expect(direct.isError).toBe(false);
  expect(await agent.call("call_tool", { name: "linear_list_teams" })).toEqual(
    direct,
  );

  await choose(agent.clientId, { toolList: "all" });
  expect(await agent.toolNames()).toEqual(LINEAR_READS);
});

test("a disconnected agent stays out until the owner lets it back in", async () => {
  const agent = await signInAndAllow();
  const other = await signInAndAllow({ name: "Another" });
  const connected = await agent.connect();
  const callAgain = () => connected.callTool({ name: "linear_list_teams" });
  await choose(agent.clientId, both("linear", "allow"));
  expect((await callAgain()).isError).toBe(false);

  await press("Disconnect", agent.clientId);
  // Clerk's token is still valid, and it's the very next call.
  await expect(callAgain()).rejects.toThrow(
    "The owner disconnected this agent. Only they can let it back in, at https://tools.example.com/agents.",
  );
  expect((await other.call("linear_list_teams")).isError).toBe(false);

  // A new token from Clerk doesn't help.
  const { issueToken } = stack.clerk;
  const old = { audience: MCP_ADDRESS, expiresIn: -60 };
  agent.useToken(issueToken(agent.clientId, OWNER, old));
  const { access_token } = agent.tokens;
  await expect(agent.call("linear_list_teams")).rejects.toThrow(DISCONNECTED);
  expect(agent.tokens.access_token).not.toBe(access_token);

  // Neither does a new approval on Clerk's page, with the same client ID.
  const { clientId } = agent;
  agent.forgetTokens();
  await agent.signIn();
  expect(agent.clientId).toBe(clientId);
  await expect(agent.call("linear_list_teams")).rejects.toThrow(DISCONNECTED);

  await press("Let it back in", agent.clientId);
  expect((await agent.call("linear_list_teams")).isError).toBe(false);
});

test("an agent that the owner turns away gets nothing", async () => {
  const agent = createAgent(stack);
  await expect(agent.connect()).rejects.toThrow();
  const { location } = await agent.answerPage("Deny");
  expect(location.searchParams.get("error")).toBe("access_denied");
  expect(location.searchParams.has("code")).toBe(false);
  expect(await agentRow(agent.clientId)).toBeUndefined();
});

test("somebody else can't let an agent in with their own account", async () => {
  const agent = createAgent(stack);
  await agent.signIn(STRANGER);
  await expect(agent.connect()).rejects.toThrow();
  expect(await agentRow(agent.clientId)).toBeUndefined();
  expect((await ask("/api/mcp", agent.tokens.access_token)).status).toBe(401);
});

test.each(["jwt", "opaque"] as const)(
  "only a token for this server, from the owner to an agent, gets in: %s",
  async (format) => {
    const { issueToken, agents } = stack.clerk;
    const id = `client_${format}`;
    agents.addClient({ id });
    agents.addClient({ id: `${id}_silent`, hasConsentPage: false });
    const ours = { format, audience: MCP_ADDRESS };
    const refused = {
      "another server": issueToken(id, OWNER, {
        format,
        audience: "https://other.example/mcp",
      }),
      "an address that begins like ours": issueToken(id, OWNER, {
        format,
        audience: `${MCP_ADDRESS}/more`,
      }),
      "no server": issueToken(id, OWNER, { format }),
      "somebody else": issueToken(id, STRANGER, ours),
      "the CLI": issueToken(CLI_CLIENT_ID, OWNER, ours),
      "an older CLI, as it signed in": issueToken(CLI_CLIENT_ID, OWNER, {
        format,
      }),
      "an app without Clerk's page": issueToken(`${id}_silent`, OWNER, ours),
      "an app that Clerk doesn't know": issueToken("client_gone", OWNER, ours),
      ...(format === "jwt" && {
        "another Clerk": issueToken(id, OWNER, {
          ...ours,
          isFromStranger: true,
        }),
        yesterday: issueToken(id, OWNER, { ...ours, expiresIn: -60 }),
        "a browser": stack.clerk
          .sessionCookies(OWNER)[0]
          ?.replace("__session=", ""),
      }),
      nobody: "oat_made_up",
    };
    for (const [from, token] of Object.entries(refused)) {
      const response = await ask("/api/mcp", token);
      expect([from, response.status]).toEqual([from, 401]);
      expect(response.headers.get("www-authenticate")).toContain(
        "resource_metadata=",
      );
    }
    const { rows } = await database.query(
      "select 1 from agents where client_id = any($1)",
      [[id, `${id}_silent`, "client_gone", CLI_CLIENT_ID]],
    );
    expect(rows).toEqual([]);

    // The same agent gets in with the right one.
    const good = await ask("/api/mcp", issueToken(id, OWNER, ours));
    expect(good.status).toBe(200);
  },
);

test("the owner sees why an agent couldn't connect", async () => {
  const { issueToken, agents } = stack.clerk;
  agents.addClient({
    id: "client_vague",
    // Turns the text after it around, which would hide the address.
    name: "Muse \u202e<b>",
    redirectUris: [MUSE_CALLBACK, "http://localhost:8787/x", "cursor://mcp/x"],
  });
  const refused = await ask("/api/mcp", issueToken("client_vague", OWNER));
  expect(await refused.json()).toEqual({
    error: "invalid_token",
    error_description: `This sign-in is for no server in particular. Sign in again, and send resource=${MCP_ADDRESS} with it.`,
  });
  const page = await readPage("/agents");
  expect(page).toContain("Sign-in failed");
  expect(page).toContain("[1 hidden character: U+202E]</mark>&lt;b&gt;<");
  expect(page).toContain(
    ">https://agent.meta.ai, http://localhost:8787, cursor://mcp<",
  );
  const failed = await readPage("/agents/failed?client=client_vague");
  expect(failed).toContain("doesn't say which server it's for");
  expect(failed).toContain(">client_vague<");

  // Once it gets in, there's nothing left to explain.
  const audience = MCP_ADDRESS;
  await ask("/api/mcp", issueToken("client_vague", OWNER, { audience }));
  expect(await readPage("/agents")).not.toContain("Sign-in failed");
});

test.each(["jwt", "opaque"] as const)(
  "an agent's token opens nothing but MCP: %s",
  async (format) => {
    const id = `client_elsewhere_${format}`;
    stack.clerk.agents.addClient({ id });
    const token = stack.clerk.issueToken(id, OWNER, {
      format,
      audience: MCP_ADDRESS,
    });
    expect((await ask("/api/mcp", token)).status).toBe(200);
    await press("Allow", id);

    const post = (body: object) => ({ body: JSON.stringify(body) });
    const get = { method: "GET", body: undefined };
    const refused: Record<string, [path: string, init: RequestInit][]> = {
      "api/machines": [["/api/machines", get]],
      "api/tools": [["/api/tools", get]],
      "api/tools/[name]": [["/api/tools/linear_list_teams", post({})]],
      "api/tools/[name]/answer": [
        [
          "/api/tools/google_gmail_send_message/answer",
          post({ input: {}, ticket: "made-up", choice: "ALLOW" }),
        ],
      ],
      "api/connectors": [["/api/connectors", get]],
      "api/daemons": [["/api/daemons", post({ action: "list" })]],
      "api/daemons/heartbeat": [
        [
          "/api/daemons/heartbeat",
          post({ capabilities: ["queue-worker"], code: "test", release: 1 }),
        ],
      ],
      "api/home-box/token": [["/api/home-box/token", post({})]],
      "api/home-box/status": [["/api/home-box/status", get]],
      "api/worker-power": [["/api/worker-power", post({ available: true })]],
      // Where an agent on a machine asks, and what tells it whose its sign-in is. A token of Clerk's is neither.
      "api/sign-ins": [["/api/sign-ins", get]],
      "api/who": [["/api/who", get]],
      "api/cli/release": [
        ["/api/cli/release", get],
        ["/api/cli/release", post({ platform: "linux-x64" })],
      ],
    };
    for (const [path, init] of Object.values(refused).flat()) {
      const response = await ask(path, token, init);
      expect([path, response.status]).toEqual([path, 401]);
    }
    // This one goes by a code from the Machines page. A token is no code.
    const install = await fetch(new URL("/api/cli/install", stack.app), {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: new URLSearchParams({
        code: "0".repeat(40),
        platform: "linux-x64",
      }),
    });
    expect([install.status, await install.text()]).toEqual([
      403,
      "This command was used already, or it's too old. Make a new one on the Machines page.\n",
    ]);
    // These are for everybody. One answers nothing, and the others tell a CLI
    // up to v29 that it's too old.
    for (const path of ["/api/clean-up", "/api/clock"]) {
      const byItself = await ask(path, token, get);
      expect([byItself.status, await byItself.text()]).toEqual([204, ""]);
    }
    expect(await (await ask("/api/cli/sign-in", token, get)).json()).toEqual({
      issuer: "https://tools.example.com/api/cli/sign-in",
      clientId: "agent-tools",
    });
    // A Clerk token grants no access to a share. Only its download link does.
    const share = await ask(
      `/api/artifacts/share/11111111-1111-4111-8111-111111111111/${"x".repeat(43)}`,
      token,
      get,
    );
    expect(share.status).toBe(404);
    // A new route has to be added above, or to the ones that are tested elsewhere.
    const routes = [
      ...new Bun.Glob("**/route.ts").scanSync({ cwd: PAGES, dot: true }),
    ];
    // A folder such as `(modules)` isn't a part of the address.
    const addresses = routes.map((path) =>
      dirname(path).replace(/\(\w+\)\//g, ""),
    );
    expect(addresses.sort()).toEqual(
      [
        ...Object.keys(refused),
        ".well-known/oauth-authorization-server/api/cli/sign-in",
        ".well-known/oauth-protected-resource/api/mcp",
        "api/clean-up",
        "api/clock",
        "api/artifacts/share/[id]/[token]",
        "api/cli/install",
        "api/cli/sign-in",
        "api/mcp",
        "agents/[id]/picture/[version]",
        "freshness",
        "approvals/[id]/file/[name]",
        "connectors/[service]/callback",
        "home-box/cloudflare/callback",
        "notifications/[id]/open",
      ].sort(),
    );

    // One of its own requests has a file, which only the owner can get.
    await choose(id, { "writes:sonos": "ask" });
    const sound = Buffer.from("ID3 a sound").toString("base64");
    const notify = { room: "Kitchen", file: sound, confirm: true };
    const params = { name: "sonos_notify", arguments: notify };
    const asked = await ask(
      "/api/mcp",
      token,
      post({ jsonrpc: "2.0", id: 1, method: "tools/call", params }),
    );
    const [request] = (await asked.text()).match(/[0-9a-f-]{36}/) ?? [];
    const file = `approvals/${request}/file/file`;
    const download = await owner().open(`/${file}`);
    expect(await download.text()).toBe("ID3 a sound");

    // A profile link is also for the owner, even if the agent knows its exact version.
    const webp =
      "UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoBAAEAAUAmJaACdLoAA5gA/qTX/1OP/k4/+Tj+vt/V2J8KCwAAAA==";
    const source = `data:image/webp;base64,${webp}`;
    const [{ id: agentId }] = (
      await database.query(
        "insert into agent_profiles (agent_id, picture) select id, $2 from agents where client_id = $1 returning agent_id as id",
        [id, source],
      )
    ).rows;
    const version = createHash("sha256").update(source).digest("base64url");
    const portrait = `agents/${agentId}/picture/${version}`;
    const image = await owner().open(`/${portrait}`);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/webp");
    expect(image.headers.get("cache-control")).toBe("private, no-store");
    expect(Buffer.from(await image.arrayBuffer())).toEqual(
      Buffer.from(webp, "base64"),
    );
    expect(
      (await owner().open(`/agents/${agentId}/picture/stale`)).status,
    ).toBe(404);

    // Pages, and the forms on them: here, one that would let an agent do more.
    const pages = [
      "connectors",
      "connectors/linear",
      "connectors/linear/callback?code=x&state=x",
      "machines",
      "agents",
      (await agentPage(id)).slice(1),
      portrait,
      "activity",
      "approvals",
      "freshness?page=approvals",
      "freshness?page=tasks",
      file,
      "notifications/00000000-0000-4000-8000-000000000001/open",
      "home-box",
      "home-box/cloudflare",
      "home-box/cloudflare/callback?code=x&state=x",
    ];
    for (const path of ["/", ...pages.map((page) => `/${page}`)]) {
      const response = await ask(path, token, get);
      const isOut = [307, 401, 404].includes(response.status);
      expect([path, isOut]).toEqual([path, true]);
      const text = await response.text();
      expect(text).not.toContain("<h1");
      expect(text).not.toContain("a sound");
      if (path === `/${portrait}`) {
        expect(response.headers.get("content-type")).not.toBe("image/webp");
      }
    }
    const { body } = await choose(id, both("linear", "off"));
    body.set("writes:linear", "allow");
    await fetch(new URL(await agentPage(id), stack.app), {
      method: "POST",
      body,
      redirect: "manual",
      headers: { authorization: `Bearer ${token}`, origin: stack.app },
    });
    expect(await linearOf(id)).toEqual([{ reads: "off", writes: "off" }]);
  },
);

test("first calls at the same time add an agent once", async () => {
  const id = "client_hasty";
  stack.clerk.agents.addClient({ id });
  const audience = MCP_ADDRESS;
  const token = stack.clerk.issueToken(id, OWNER, { audience });
  const answers = await Promise.all(
    Array.from({ length: 8 }, () => ask("/api/mcp", token)),
  );
  expect(answers.map(({ status }) => status)).toEqual(Array(8).fill(200));
  const { rows } = await database.query(
    "select count(*)::int as n from agents where client_id = $1",
    [id],
  );
  expect(rows).toEqual([{ n: 1 }]);
});

test.each([
  ["at all", { hasNewKeyId: true }, 0],
  // An opaque token takes two questions, and this is the second.
  ["who uses the token", { format: "opaque" }, 1],
] as const)(
  "while Clerk can't be asked %s, an agent isn't told to sign in again",
  async (_, kind, answers) => {
    const id = `client_patient_${answers}`;
    stack.clerk.agents.addClient({ id });
    const audience = MCP_ADDRESS;
    const token = stack.clerk.issueToken(id, OWNER, { audience, ...kind });
    stack.clerk.setDown(true, answers);
    const answer = await ask("/api/mcp", token);
    stack.clerk.setDown(false);
    expect(answer.status).toBe(503);
    expect(answer.headers.has("www-authenticate")).toBe(false);
    expect(await answer.text()).toContain("Try again in a minute.");
  },
);
