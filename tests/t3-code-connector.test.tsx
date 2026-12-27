import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  mock,
  test,
} from "bun:test";
import { join } from "node:path";
import { t3Code } from "@agent-tools/t3-code";
import type { Pool } from "pg";
import { renderToReadableStream } from "react-dom/server";
import { change } from "../apps/mcp/access/permissions";
import { startInProcess } from "./app-in-process";
import { visible } from "./clients";
import { addAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { FAKE_BOT_TOKEN, FAKE_GUILD } from "./fake-discord";
import { startFakeT3Code, T3_CODE_ADDRESS } from "./fake-t3-code";
import { ENVIRONMENT } from "./fake-t3-code-data";
import { connectAs } from "./mcp-caller";

// The pages run in this process, on a real Postgres.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");
const background: Promise<unknown>[] = [];

/** What the owner's browser has. */
const cookies = new Map<string, string>();
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let fake: ReturnType<typeof startFakeT3Code>;

/** After the settings are in place. */
async function loadApp() {
  const path = Bun.resolveSync("@vercel/functions", HOSTED_APP);
  const functions = await import(path);
  await mock.module(path, () => ({
    ...functions,
    waitUntil: (work: Promise<unknown>) => void background.push(work),
  }));
  const clerk = await import("../apps/mcp/auth/clerk");
  await mock.module("../apps/mcp/auth/clerk", () => ({
    ...clerk,
    requireOwner: async () => OWNER,
  }));
  await mock.module(Bun.resolveSync("next/headers", HOSTED_APP), () => ({
    headers: async () => new Headers({ host: "tools.example.com" }),
    cookies: async () => ({
      get(name: string) {
        const value = cookies.get(name);
        return value === undefined ? undefined : { value };
      },
      set: (name: string, value: string) => cookies.set(name, value),
      delete: ({ name }: { name: string }) => cookies.delete(name),
    }),
  }));
  const { AppRouterContext } = await import(
    Bun.resolveSync(
      "next/dist/shared/lib/app-router-context.shared-runtime",
      HOSTED_APP,
    )
  );
  const PAGES = "../apps/mcp/app/(modules)";
  const { default: Connectors } = await import(`${PAGES}/connectors/page`);
  const { default: Add } = await import(`${PAGES}/connectors/add/page`);
  const { default: One } = await import(`${PAGES}/connectors/[service]/page`);
  const { default: Agent } = await import(`${PAGES}/agents/[id]/page`);
  const { default: Preset } = await import(`${PAGES}/agents/presets/new/page`);
  const agents = await import("../apps/mcp/db/agents");
  const { toolboxes } = await import("../apps/mcp/toolboxes");
  const { firstPresets } = await import("../apps/mcp/access/presets");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { saveConnection } = await import("../apps/mcp/db/connections");
  const { withTokens } = await import("../apps/mcp/connect/oauth-tokens");
  const { oauth } = await import("../apps/mcp/connect/oauth");
  const { connect } = await import(`${PAGES}/connectors/actions`);
  const callback = await import(`${PAGES}/connectors/[service]/callback/route`);
  const { workersOf } = await import("../apps/mcp/workers");
  const saveAddress = () =>
    changeFields(OWNER, "t3-code", () => ({ address: T3_CODE_ADDRESS }));
  const connectDiscord = () =>
    changeFields(OWNER, "discord", () => ({
      botToken: FAKE_BOT_TOKEN,
      guildId: FAKE_GUILD,
    }));
  /** As if the owner had saved the address and then pressed Connect. */
  async function connectT3Code(accessToken: string) {
    const address = { address: T3_CODE_ADDRESS };
    await saveAddress();
    const signIn = withTokens(
      { redirectUri: "https://agent.example/back", tied: address },
      { accessToken },
    );
    await saveConnection(OWNER, "t3-code", signIn);
  }
  return {
    ...{ Connectors, Add, One, Agent, Preset, toolboxes, firstPresets },
    ...{ AppRouterContext, findAgent: agents.findAgent },
    resetPermissions: agents.resetPermissions,
    ...{ connectDiscord, connectT3Code, saveAddress, oauth, workersOf },
    /** What the button on its page does. */
    pressConnect: connect as (form: FormData) => Promise<void>,
    comeBack: (from: URL): Promise<Response> =>
      callback.GET(new Request(from), {
        params: Promise.resolve({ service: "t3-code" }),
      }),
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);
afterAll(() => stop?.());

beforeEach(async () => {
  fake = startFakeT3Code();
  cookies.clear();
  await database.query(
    "delete from connections; delete from connector_fields; delete from machine_cordons; delete from runs; delete from queue_settings",
  );
});
afterEach(async () => {
  // Uncordoning wakes the queue. Finish that pass before another test
  // replaces the same owner's waiting runs and T3 Code connection.
  try {
    while (background.length) await Promise.all(background.splice(0));
  } finally {
    await fake.stop();
  }
});

async function render(page: Promise<React.ReactNode>) {
  const stream = await renderToReadableStream(
    <app.AppRouterContext.Provider value={{ refresh() {} }}>
      {await page}
    </app.AppRouterContext.Provider>,
  );
  await stream.allReady;
  return visible(await new Response(stream).text())
    .replace(/<[^>]*>/g, "|")
    .replace(/(\s*\|\s*)+/g, "|");
}

test("a cordon needs a worker destination and blocks dispatch when discovery recovers", async () => {
  const { cordonPlan } = await import("../apps/mcp/machines/cordon");
  const { addRun } = await import("../apps/mcp/db/queue");
  await app.connectT3Code(fake.signIn());
  await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'workshop', 'linux', $2)",
    [OWNER, crypto.randomUUID()],
  );
  const noDiscovery = (_path: string, request: Request) =>
    request.headers.get("mcp-name") === "t3_environment_read"
      ? Response.json({
          jsonrpc: "2.0",
          id: 1,
          error: { code: -32602, message: "Unavailable." },
        })
      : undefined;
  fake.state.instead = noDiscovery;
  await expect(
    cordonPlan(OWNER, "workshop", true, ENVIRONMENT),
  ).rejects.toMatchObject({ code: "not_found" });
  expect(
    (await database.query("select environment from machine_cordons")).rows,
  ).toEqual([]);

  fake.state.instead = undefined;
  expect(
    await (await cordonPlan(OWNER, "workshop", true, ENVIRONMENT)).apply(),
  ).toEqual({ cordoned: true });
  fake.state.instead = noDiscovery;
  expect(
    await (await cordonPlan(OWNER, "workshop", true, ENVIRONMENT)).apply(),
  ).toEqual({ cordoned: true });

  fake.state.instead = undefined;
  const id = crypto.randomUUID();
  const text = "Start after discovery recovers";
  const model = "claudeAgent/claude-haiku-5-5";
  await addRun(OWNER, {
    id,
    text,
    model,
    issueId: "issue",
    task: "ENG-1",
    plan: "plan",
    attempt: 1,
    version: "yes",
    startedAt: new Date(),
    routing: {
      difficulty: "Light",
      risk: "Routine",
      raisedByScan: false,
      choice: {
        pool: "Light",
        model,
        family: "claude",
        effort: null,
        reason: "order",
      },
    },
  });
  const workers = app.workersOf(OWNER);
  const job = { requestId: id, text, model };
  await expect(workers.start(job)).rejects.toMatchObject({
    code: "not_allowed",
    machines: ["workshop"],
  });
  expect(fake.state.used.some(({ tool }) => tool === "t3_thread_launch")).toBe(
    false,
  );
  await (await cordonPlan(OWNER, "workshop", false, ENVIRONMENT)).apply();
  expect(await workers.start(job)).toStartWith(`${ENVIRONMENT}/`);
  expect(
    fake.state.used.filter(({ tool }) => tool === "t3_thread_launch"),
  ).toHaveLength(1);
});

test.each(["refused", "lost then refused", "lost alongside refusal"] as const)(
  "only a fully refused launch gives up its reservation: %s",
  async (scenario) => {
    const { saveCordon } = await import("../apps/mcp/db/cordons");
    const { addRun, findRun, saveSettings } = await import(
      "../apps/mcp/db/queue"
    );
    await saveSettings(OWNER, { workers: 1 });
    await app.connectT3Code(fake.signIn());
    const peer = {
      environmentId: "laptop",
      label: "Laptop",
      status: "reachable",
      access: "auto",
    } as const;
    const text = "Start a task";
    const model = "claudeAgent/claude-haiku-5-5";
    const id = crypto.randomUUID();
    await addRun(OWNER, {
      id,
      text,
      model,
      issueId: "issue",
      task: "ENG-1",
      plan: "plan",
      attempt: 1,
      version: "yes",
      startedAt: new Date(),
    });
    const workers = app.workersOf(OWNER);
    const job = { requestId: id, text, model };
    const pinned = { ...job, environment: ENVIRONMENT };
    const lost = () => new Response("", { status: 502 });
    const declined = () =>
      Response.json({
        jsonrpc: "2.0",
        id: 1,
        result: {
          isError: true,
          content: [
            {
              type: "text",
              text: JSON.stringify({ code: "provider_unavailable" }),
            },
          ],
        },
      });
    const arrived = Promise.withResolvers<void>();
    const reply = Promise.withResolvers<Response>();
    let attempts = 0;
    fake.state.instead = (_, request) => {
      if (request.headers.get("mcp-name") !== "t3_thread_launch") return;
      if (++attempts === 1 && scenario === "lost alongside refusal") {
        arrived.resolve();
        return reply.promise;
      }
      return attempts === 1 && scenario === "lost then refused"
        ? lost()
        : declined();
    };
    const first = workers.start(job).catch((error: unknown) => error);
    if (scenario === "lost alongside refusal") {
      await arrived.promise;
      try {
        await expect(workers.start(pinned)).rejects.toThrow("answer got lost");
        expect(await findRun(OWNER, id)).toMatchObject({
          startEnvironment: ENVIRONMENT,
          pendingLaunches: 1,
        });
      } finally {
        reply.resolve(lost());
      }
    }
    expect(await first).toBeInstanceOf(Error);
    if (scenario === "lost then refused")
      await expect(workers.start(pinned)).rejects.toThrow("answer got lost");
    const sentPossibly = scenario !== "refused";
    expect(attempts).toBe(sentPossibly ? 2 : 1);
    expect(await findRun(OWNER, id)).toMatchObject({
      startEnvironment: sentPossibly ? ENVIRONMENT : null,
      pendingLaunches: sentPossibly ? 1 : 0,
    });
    fake.state.instead = undefined;
    fake.state.links = [peer];
    await saveCordon(
      OWNER,
      { environment: ENVIRONMENT, name: "workshop" },
      true,
    );
    if (sentPossibly)
      await expect(workers.start(pinned)).rejects.toMatchObject({
        machines: ["workshop"],
      });
    else expect(await workers.start(job)).toStartWith("laptop/");
    expect(
      fake.state.used.filter(({ tool }) => tool === "t3_thread_launch"),
    ).toHaveLength(sentPossibly ? 0 : 1);
  },
);

async function addWorkerJob(text: string) {
  const { addRun } = await import("../apps/mcp/db/queue");
  const id = crypto.randomUUID();
  const model = "claudeAgent/claude-haiku-5-5";
  await addRun(OWNER, {
    id,
    text,
    model,
    issueId: id,
    task: "ENG-1",
    plan: "plan",
    attempt: 1,
    version: "yes",
    startedAt: new Date(),
  });
  return { requestId: id, text, model };
}

test("a cordon can win after queue admission and prevent the unsent launch", async () => {
  const { admitStart, isCordoned, releaseRefusedLaunch, saveCordon } =
    await import("../apps/mcp/db/cordons");
  const { toolContext } = await import("../apps/mcp/calls/tool-context");
  const { findRun } = await import("../apps/mcp/db/queue");
  const { t3CodeWorkers } = await import("@agent-tools/t3-code/workers");
  await app.connectT3Code(fake.signIn());
  const job = await addWorkerJob("Start the reserved task");
  const admitted = Promise.withResolvers<void>();
  const send = Promise.withResolvers<void>();
  const workers = t3CodeWorkers(toolContext(OWNER, t3Code), {
    isCordoned: (machine) => isCordoned(OWNER, machine),
    releaseRefused: (request, machine) =>
      releaseRefusedLaunch(OWNER, request, machine),
    async admit(request, machine) {
      const taken = await admitStart(OWNER, request, machine);
      admitted.resolve();
      await send.promise;
      return taken;
    },
  });
  const starting = workers.start(job).catch((error: unknown) => error);
  await admitted.promise;
  try {
    await saveCordon(
      OWNER,
      { environment: ENVIRONMENT, name: "workshop" },
      true,
    );
  } finally {
    send.resolve();
  }
  expect(await starting).toMatchObject({ machines: ["workshop"] });
  expect(await findRun(OWNER, job.requestId)).toMatchObject({
    state: "waits",
    startEnvironment: null,
    pendingLaunches: 0,
  });
  expect(
    fake.state.used.filter(({ tool }) => tool === "t3_thread_launch"),
  ).toEqual([]);
});

test.each(["queue launch", "queue send", "MCP send"] as const)(
  "a cordon waits for %s on its destination while another destination can start",
  async (operation) => {
    const { saveCordon } = await import("../apps/mcp/db/cordons");
    const { saveSettings } = await import("../apps/mcp/db/queue");
    const { toolContext } = await import("../apps/mcp/calls/tool-context");
    const { loadApi } = await import("../apps/mcp/access/api-catalog");
    await app.connectT3Code(fake.signIn());
    await saveSettings(OWNER, { workers: 2 });
    const workers = app.workersOf(OWNER);
    const job =
      operation === "queue launch"
        ? await addWorkerJob("Start on the primary")
        : undefined;
    const laptop = { environment: "laptop", name: "Laptop" };
    fake.state.links = [
      {
        environmentId: laptop.environment,
        label: laptop.name,
        access: "auto",
        status: "reachable",
      },
    ];
    const other = await addWorkerJob("Start on the laptop");
    const thread = fake.state.threads.find(({ id }) => id === "works-1");
    if (!thread) throw new Error("Missing fixture thread.");
    thread.provider = "claudeAgent-workers";
    const api = (await loadApi(t3Code))?.byName.get(
      "t3-code_api_t3_thread_send",
    );
    if (!api) throw new Error("Missing send tool.");
    const sendApi = () =>
      api.run(
        { threadId: thread.id, message: "Continue the task.", confirm: true },
        toolContext(OWNER, t3Code),
      );
    const outgoing = job ? "t3_thread_launch" : "t3_thread_send";
    const reached = Promise.withResolvers<void>();
    const reply = Promise.withResolvers<void>();
    fake.state.instead = (_, request) => {
      if (request.headers.get("mcp-name") !== outgoing) return;
      return request
        .clone()
        .json()
        .then(async ({ params }) => {
          if (params.arguments.environmentId === laptop.environment) return;
          reached.resolve();
          await reply.promise;
          return undefined;
        });
    };
    const pending = job
      ? workers.start(job)
      : operation === "MCP send"
        ? sendApi()
        : workers.write(`${ENVIRONMENT}/${thread.id}`, "Continue the task.");
    await reached.promise;
    let cordoned = false;
    const change = saveCordon(
      OWNER,
      { environment: ENVIRONMENT, name: "workshop" },
      true,
    ).then(() => {
      cordoned = true;
    });
    try {
      await saveCordon(OWNER, laptop, true);
      await saveCordon(OWNER, laptop, false);
      if (job) {
        await saveSettings(OWNER, { workers: 1 });
        await expect(
          workers.start({ ...other, environment: laptop.environment }),
        ).rejects.toThrow("worker places are full");
        await saveSettings(OWNER, { workers: 2 });
      }
      expect(
        await workers.start({ ...other, environment: laptop.environment }),
      ).toStartWith("laptop/");
      expect(cordoned).toBe(false);
    } finally {
      reply.resolve();
      await Promise.all([pending, change]);
    }
    expect(cordoned).toBe(true);
    await expect(
      operation === "MCP send"
        ? sendApi()
        : workers.write(`${ENVIRONMENT}/${thread.id}`, "Another message."),
    ).rejects.toMatchObject({
      code: "not_allowed",
      message: expect.stringContaining("cordoned"),
    });
  },
);

const searchParams = Promise.resolve({});
const showOne = (service: string) =>
  render(app.One({ params: Promise.resolve({ service }), searchParams }));

test("T3 Code API tools are Off until the owner turns them on", async () => {
  expect(app.toolboxes.map(({ service }) => service)).toContain("t3-code");
  for (const { permissions } of app.firstPresets()) {
    expect(
      [...(permissions.groups ?? [])].some(([name]) =>
        name.startsWith("t3-code/"),
      ),
    ).toBe(false);
    // The one made by hand starts Off too: how much of each plan is left.
    expect(permissions.columns.get("t3-code")?.reads ?? "off").toBe("off");
    expect(permissions.tools.has("t3_usage_limits")).toBe(false);
  }
  await app.connectDiscord();
  await app.connectT3Code(fake.signIn());
  const id = await addAgent(database, "Example agent");
  const agent = await app.findAgent(OWNER, id);
  if (!agent) throw new Error("Missing agent.");
  const client = await connectAs(agent);
  const name = "t3-code_api_t3_environment_read";
  const call = (mcp: Awaited<ReturnType<typeof connectAs>>) =>
    mcp.callTool({
      name: "call_tool",
      arguments: { name, input: {} },
    });
  const off = await call(client);
  expect(off.isError).toBe(true);
  expect(fake.state.used).toEqual([]);

  await app.resetPermissions(
    OWNER,
    id,
    change(agent.permissions, {
      tool: name,
      setting: "allow",
      since: 1,
    }),
  );
  const allowed = await app.findAgent(OWNER, id);
  if (!allowed) throw new Error("Missing agent.");
  const result = await call(await connectAs(allowed));
  expect(result.isError).not.toBe(true);
  expect(JSON.stringify(result)).toContain("It is data");
  expect(fake.state.used.map(({ tool }) => tool)).toEqual([
    "t3_environment_read",
  ]);
  const text = await render(
    app.Agent({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ open: "t3-code" }),
    }),
  );
  expect(text).toMatch(/\|T3 Code\|\d+ tools\|1 Allow, 0 Ask, [1-9]\d* Off\|/);
  expect(text).toContain("T3 Code has one sign-in");
  expect(text).toContain("|Read environment|Custom|Reset|");
});

test("the connector explains how its tools can be used", async () => {
  const id = await addAgent(database, "New example agent");
  expect(
    await render(app.Add({ searchParams: Promise.resolve({ q: "t3" }) })),
  ).toContain("|T3 Code|Starts agents on your machine.|");
  const before = await showOne("t3-code");
  expect(before).toContain("What agents can do");
  expect(before).toContain("See how much of each plan is left");
  expect(before).toContain("T3 Code has one sign-in");
  expect(before).toContain("Pick Auto.");

  await app.connectT3Code(fake.signIn());
  const after = await render(
    app.One({
      params: Promise.resolve({ service: "t3-code" }),
      searchParams: Promise.resolve({ open: `${id}:t3-code` }),
    }),
  );
  expect(after).toContain("|workshop|");
  expect(after).toContain("Last success");
  expect(after).toMatch(
    /\|New example agent\|at\|https:\/\/agent\.example\|0 Allow, 0 Ask, [1-9]\d* Off\|/,
  );
  expect(after).toContain("|Standard tools|0 Allow, 0 Ask, 1 Off|");
  expect(after).toContain(
    "|Read cached usage limits|Shows remaining quota|Starts off|",
  );
});

test("the list shows whether agents use the connector", async () => {
  await app.connectDiscord();
  await app.connectT3Code(fake.signIn());
  const text = await render(app.Connectors({ searchParams }));
  expect(text).toContain("|T3 Code|");
  expect(text).toMatch(/\|(No agents|\d+ agents?)\|/);
  expect(text).toContain("Last success");
});

/** Where the browser goes next. Next says it with an error. */
async function goingOn(run: () => Promise<unknown>): Promise<URL> {
  const error = await run().then(
    () => undefined,
    (thrown: { digest?: string }) => thrown,
  );
  const [, , to = ""] = error?.digest?.split(";") ?? [];
  return new URL(to, "https://tools.example.com");
}

/** A press on Connect, with this typed in. */
function pressConnect(address: string): Promise<URL> {
  const form = new FormData();
  form.set("service", "t3-code");
  form.set("address", address);
  return goingOn(() => app.pressConnect(form));
}

test("the owner types its address in and presses Connect, and nothing at home is asked for it", async () => {
  const before = await showOne("t3-code");
  expect(before).toContain("|Connect T3 Code|");
  expect(before).toContain("MCP URL. It starts with https://");
  expect(before).not.toMatch(/Find|Check\||network|Where it is/);

  const refused = await pressConnect("192.168.1.20:3773");
  expect(refused.pathname).toBe("/connectors/t3-code");
  const text = await render(
    app.One({
      params: Promise.resolve({ service: "t3-code" }),
      searchParams: Promise.resolve(Object.fromEntries(refused.searchParams)),
    }),
  );
  expect(text).toContain("It starts with https:// and ends in /mcp.");
  expect(text).toContain("This isn't an address that T3 Code can have");

  const page = await pressConnect(T3_CODE_ADDRESS);
  expect(page.origin).toBe(new URL(T3_CODE_ADDRESS).origin);
  const done = await goingOn(() => app.comeBack(fake.approve(page)));
  expect(done.pathname).toBe("/connectors/t3-code");
  expect(await app.workersOf(OWNER).models()).not.toBeEmpty();
  expect(await showOne("t3-code")).toContain("|workshop|");
});

test("the owner connects it, the queue gets its workers, and Disconnect ends it at T3 Code", async () => {
  const { oauth } = app;
  const models = () => app.workersOf(OWNER).models();
  await app.saveAddress();
  await expect(models()).rejects.toThrow("T3 Code isn't connected.");

  const approve = async () => {
    const page = await oauth.start(OWNER, t3Code);
    return fake.approve(new URL(page ?? "")).searchParams;
  };
  const forged = await approve();
  forged.set("state", "another");
  await expect(oauth.finish(OWNER, t3Code, forged)).rejects.toThrow(
    "does not match the latest attempt",
  );
  const theirs = await approve();
  await expect(oauth.finish("user_2", t3Code, theirs)).rejects.toThrow(
    "not started here",
  );
  expect(fake.state.sessions.size).toBe(0);

  await oauth.finish(OWNER, t3Code, await approve());
  expect(fake.state.sessions.size).toBe(1);
  expect(await models()).not.toBeEmpty();
  await expect(app.workersOf("user_2").models()).rejects.toThrow(
    "isn't connected",
  );
  const [token = ""] = fake.state.sessions.keys();
  const { rows } = await database.query("select * from connections");
  expect(JSON.stringify(rows)).not.toContain(token);
  expect(await showOne("t3-code")).not.toContain(token);

  // T3 Code is asleep, so the sign-in stays, to try again.
  fake.state.instead = () => new Response("", { status: 530 });
  await expect(oauth.disconnect(OWNER, t3Code)).rejects.toThrow(
    "doesn't answer",
  );
  fake.state.instead = undefined;
  expect(await models()).not.toBeEmpty();
  await oauth.disconnect(OWNER, t3Code);
  expect(fake.state.sessions.size).toBe(0);
  await expect(models()).rejects.toThrow("T3 Code isn't connected.");
});

test("a worker launch waits for one approval before it reaches T3 Code", async () => {
  await app.connectT3Code(fake.signIn());
  const id = await addAgent(database, "Example reviewer");
  const agent = await app.findAgent(OWNER, id);
  if (!agent) throw new Error("Missing agent.");
  const name = "t3-code_api_t3_thread_launch";
  const { loadApi } = await import("../apps/mcp/access/api-catalog");
  const { t3Code } = await import("@agent-tools/t3-code");
  const loaded = await loadApi(t3Code);
  await app.resetPermissions(
    OWNER,
    id,
    change(agent.permissions, {
      tool: name,
      setting: "allow",
      since: loaded?.byName.get(name)?.fromApi?.since ?? 0,
    }),
  );
  const allowed = await app.findAgent(OWNER, id);
  if (!allowed) throw new Error("Missing agent.");
  const client = await connectAs(allowed);
  let calls = 0;
  fake.state.instead = (path, request) => {
    if (
      path !== "/mcp" ||
      request.headers.get("mcp-name") !== "t3_thread_launch"
    )
      return;
    calls++;
    return Response.json({
      jsonrpc: "2.0",
      id: 1,
      result: { structuredContent: { threadId: "example-thread" } },
    });
  };
  await client.callTool({
    name: "call_tool",
    arguments: {
      name,
      input: {
        title: "Example task",
        scratch: true,
        modelSelection:
          '{"instanceId":"claudeAgent-workers","model":"claude-opus-5-6"}',
        runtimeMode: "approval-required",
        message: "Review this example.",
        confirm: true,
      },
    },
  });
  expect(calls).toBe(0);
  const { alwaysAllow, approve, describeRequest } = await import(
    "../apps/mcp/approvals/decide"
  );
  const { listRequests } = await import("../apps/mcp/db/approvals");
  const [waiting] = (await listRequests(OWNER, ["waiting"])).filter(
    ({ tool }) => tool === name,
  );
  if (!waiting) throw new Error("Missing approval.");
  const shown = await describeRequest(waiting);
  expect(shown?.preview).toContain("Project: Scratch");
  expect(shown?.preview).toContain("Mode: approval-required");
  if (!shown) throw new Error("Missing approval details.");
  await alwaysAllow(OWNER, waiting.id, shown.seen);
  expect(calls).toBe(0);
  expect((await approve(OWNER, waiting.id, shown.seen)).status).toBe("done");
  expect(calls).toBe(1);
});
