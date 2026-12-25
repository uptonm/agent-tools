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
import { connectors } from "@agent-tools/catalog";
import { t3Code } from "@agent-tools/t3-code";
import type { Pool } from "pg";
import { renderToReadableStream } from "react-dom/server";
import { startInProcess } from "./app-in-process";
import { visible } from "./clients";
import { addAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { FAKE_BOT_TOKEN, FAKE_GUILD } from "./fake-discord";
import { startFakeT3Code, T3_CODE_ADDRESS } from "./fake-t3-code";
import { connectAs } from "./mcp-caller";

// A connector without tools, which only the site itself uses. T3 Code is one.
// The pages run in this process, on a real Postgres.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");

/** What the owner's browser has. */
const cookies = new Map<string, string>();
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let fake: ReturnType<typeof startFakeT3Code>;

/** After the settings are in place. */
async function loadApp() {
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
  await database.query("delete from connections; delete from connector_fields");
});
afterEach(() => fake.stop());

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

const searchParams = Promise.resolve({});
const showOne = (service: string) =>
  render(app.One({ params: Promise.resolve({ service }), searchParams }));

test("only one without tools says what it's for instead", () => {
  for (const { service, tools, onlyFor } of connectors) {
    expect([service, onlyFor !== undefined]).toEqual([
      service,
      tools.length === 0,
    ]);
  }
  expect(t3Code.onlyFor).toBe("the queue");
});

test("no agent can be allowed to use it, whatever is set", async () => {
  expect(app.toolboxes.map(({ service }) => service)).not.toContain("t3-code");
  for (const { permissions } of app.firstPresets()) {
    expect([...permissions.columns.keys()]).not.toContain("t3-code");
  }
  // Both are connected, or an agent's page would leave them out anyway.
  await app.connectDiscord();
  await app.connectT3Code(fake.signIn());
  const id = await addAgent(database, "Muse");
  const agent = await app.findAgent(OWNER, id);
  if (!agent) throw new Error("It's gone.");
  const client = await connectAs(agent);
  expect(JSON.stringify(await client.listTools())).not.toMatch(/t3.?code/i);

  const pages = [
    app.Agent({ params: Promise.resolve({ id }), searchParams }),
    app.Preset(),
  ];
  for (const page of pages) {
    const text = await render(page);
    expect(text).toContain("Discord");
    expect(text).not.toContain("T3 Code");
  }
});

test("its pages say that no agent can use it, before and after it's connected", async () => {
  await addAgent(database, "Muse");
  expect(
    await render(app.Add({ searchParams: Promise.resolve({ q: "t3" }) })),
  ).toContain("|T3 Code|Starts agents on your machine.|");
  const before = await showOne("t3-code");
  expect(before).toContain(
    "|Who may use it|Only for the queue. No agent can use it.|",
  );
  expect(before).not.toContain("What agents can do");
  expect(before).toContain("Pick Auto.");
  expect(before).toContain("a worker could merge too");
  expect(before).toContain("without asking you");

  await app.connectT3Code(fake.signIn());
  const after = await showOne("t3-code");
  expect(after).toContain(
    "|Who may use it|Only for the queue. No agent can use it.|",
  );
  expect(after).toContain("|workshop|");
  expect(after).not.toContain("Last used");
  expect(after).not.toContain("Muse");
});

test("the list says who uses it, and nothing about calls that Activity doesn't have", async () => {
  await app.connectDiscord();
  await app.connectT3Code(fake.signIn());
  const text = await render(app.Connectors({ searchParams }));
  expect(text).toContain("|T3 Code|");
  expect(text).toContain("|Only the queue|");
  // Only Discord's row still says it. On a phone, that one has a warning
  // there, because nothing answers for Discord here.
  expect(text.match(/Not lately/g)).toHaveLength(1);
  expect(text).toMatch(/\|(No agents|\d+ agents?)\|/);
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
    "not started here",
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
