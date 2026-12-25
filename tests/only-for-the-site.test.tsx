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
import * as catalog from "@agent-tools/catalog";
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

// A connector without tools, which only the site itself uses. T3 Code is one,
// and isn't in the catalog yet. This puts it there, in this process and on a
// real Postgres. Everything else is the site's own code.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");
const connectors = [...catalog.connectors, t3Code];

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let fake: ReturnType<typeof startFakeT3Code>;

/** After the settings are in place. The list first, before anything reads it. */
async function loadApp() {
  await mock.module("@agent-tools/catalog", () => ({ ...catalog, connectors }));
  const clerk = await import("../apps/mcp/auth/clerk");
  await mock.module("../apps/mcp/auth/clerk", () => ({
    ...clerk,
    requireOwner: async () => OWNER,
  }));
  await mock.module(Bun.resolveSync("next/headers", HOSTED_APP), () => ({
    headers: async () => new Headers(),
    cookies: async () => ({ get: () => undefined }),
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
  const connectDiscord = () =>
    changeFields(OWNER, "discord", () => ({
      botToken: FAKE_BOT_TOKEN,
      guildId: FAKE_GUILD,
    }));
  /** As if the owner had saved the address and then pressed Connect. */
  async function connectT3Code(accessToken: string) {
    const address = { address: T3_CODE_ADDRESS };
    await changeFields(OWNER, "t3-code", () => address);
    const signIn = withTokens(
      { redirectUri: "https://agent.example/back", tied: address },
      { accessToken },
    );
    await saveConnection(OWNER, "t3-code", signIn);
  }
  return {
    ...{ Connectors, Add, One, Agent, Preset, toolboxes, firstPresets },
    ...{ AppRouterContext, findAgent: agents.findAgent },
    ...{ connectDiscord, connectT3Code },
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);
afterAll(() => stop?.());

beforeEach(async () => {
  fake = startFakeT3Code();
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

  await app.connectT3Code(fake.signIn());
  const after = await showOne("t3-code");
  expect(after).toContain(
    "|Who may use it|Only for the queue. No agent can use it.|",
  );
  expect(after).toContain("|boris|");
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
