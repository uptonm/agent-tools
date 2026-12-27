import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import {
  type Column,
  columnOf,
  type PartId,
  partsOf,
  type Setting,
} from "@agent-tools/internal";
import type { Pool } from "pg";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { startInProcess } from "./app-in-process";
import { inShort } from "./columns-of";
import { addAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";

// A column without a tool has nothing to set: no switch on any page, and a
// form that sets it anyway is refused. Otherwise it would count for the first
// tool that comes, and nobody would have decided about that. Specs has only
// Reads. On the site's own code in this process, and a real Postgres.

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");
const COLUMNS: Column[] = ["reads", "writes"];

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  const clerk = await import("../apps/mcp/auth/clerk");
  await mock.module("../apps/mcp/auth/clerk", () => ({
    ...clerk,
    requireOwner: async () => OWNER,
  }));
  await mock.module(Bun.resolveSync("next/cache", HOSTED_APP), () => ({
    revalidatePath: () => {},
  }));
  await mock.module(Bun.resolveSync("next/headers", HOSTED_APP), () => ({
    headers: async () => new Headers(),
  }));
  const agents = await import("../apps/mcp/db/agents");
  const presets = await import("../apps/mcp/db/presets");
  const { toolboxes } = await import("../apps/mcp/toolboxes");
  const actions = await import("../apps/mcp/app/(modules)/agents/actions");
  const { savePreset } = await import(
    "../apps/mcp/app/(modules)/agents/presets/actions"
  );
  const agent = await import("../apps/mcp/app/(modules)/agents/[id]/page");
  const preset = await import(
    "../apps/mcp/app/(modules)/agents/presets/[id]/page"
  );
  const another = await import(
    "../apps/mcp/app/(modules)/agents/presets/new/page"
  );
  const { PresetList } = await import(
    "../apps/mcp/app/(modules)/agents/presets/preset-list"
  );
  const { WhoMayUseIt } = await import(
    "../apps/mcp/app/(modules)/connectors/[service]/who-may-use-it"
  );
  const { itemsOf } = await import(
    "../apps/mcp/app/(modules)/agents/permissions"
  );
  return {
    ...{ ...agents, ...presets, toolboxes, actions, savePreset },
    ...{ PresetList, WhoMayUseIt, itemsOf },
    AgentPage: agent.default,
    PresetPage: preset.default,
    NewPreset: another.default,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop?.());

beforeEach(async () => {
  await database.query("delete from agents; delete from presets");
  await database.query("delete from given_presets");
});

async function render(page: ReactNode) {
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  return new Response(stream).text();
}

const formOf = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  return form;
};

/** One that signed in and waits for the owner. */
async function signIn(): Promise<string> {
  const clientId = randomUUID();
  const returnsTo = "https://agent.example";
  await app.addAgent(OWNER, { clientId, name: "Muse", returnsTo });
  const { rows } = await database.query(
    "select id from agents where client_id = $1",
    [clientId],
  );
  return rows[0].id;
}

const agentPage = async (id: string, open?: PartId) =>
  render(
    await app.AgentPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve({ open }),
    }),
  );

/** What a page has a switch for: "reads:specs". */
const switchesIn = (html: string) => {
  const parts = app.toolboxes.flatMap(partsOf);
  return parts.flatMap(({ id, label }) =>
    COLUMNS.filter((column) => {
      const name = column === "reads" ? "Reads" : "Writes";
      return html.includes(`"${name} of ${label}"`);
    }).map((column) => `${column}:${id}`),
  );
};

/** What it sends with its next form, without what's inside of a switch. */
const sentBy = (html: string) =>
  [...html.matchAll(/name="((?:reads|writes):[^"]+)"/g)].map(
    ([, name]) => name,
  );

/** Each column of these that has a tool. */
function withTools(shown: readonly string[]) {
  const ids = new Set(shown.map((field) => field.replace(/^\w+:/, "")));
  return app.toolboxes
    .flatMap(partsOf)
    .filter(({ id }) => ids.has(id))
    .flatMap(({ id, tools }) =>
      COLUMNS.filter((column) =>
        tools.some((tool) => columnOf(tool) === column),
      ).map((column) => `${column}:${id}`),
    );
}

async function permissionsOf(id: string) {
  const agent = await app.findAgent(OWNER, id);
  if (!agent) throw new Error("It's disconnected.");
  return agent.permissions;
}

test("an open service only has switches for columns with tools", async () => {
  const id = await addAgent(database, "Muse");
  expect(switchesIn(await agentPage(id))).toEqual([]);
  const html = (
    await Promise.all(
      (["specs", "t3-code", "tasks", "approvals"] as const).map((part) =>
        agentPage(id, part),
      ),
    )
  ).join("");
  const switches = switchesIn(html);
  expect(switches).toEqual(withTools(switches));
  expect(switches).toContain("reads:specs");
  expect(switches).not.toContain("writes:specs");
  expect(switches).toContain("reads:t3-code");
  expect(switches).not.toContain("writes:t3-code");
  expect(switches).toContain("writes:tasks");
  expect(new Set(sentBy(html))).toEqual(new Set(switches));
  // Its place stays, so that Writes are below Writes in every row.
  const rows = html.split('aria-label="Reads of ').slice(1);
  const onlyLooks = /^(?:Specs|T3 Code)"/;
  const looking = rows.filter((row) => onlyLooks.test(row));
  expect(looking).toHaveLength(2);
  expect(html).toContain('aria-label="Writes of Approvals"');
  for (const row of looking) {
    expect(row).toMatch(/<div class="[^"]*writes[^"]*"><\/div>/);
  }
  const others = rows.filter((row) => !onlyLooks.test(row));
  expect(others).toHaveLength(2);
  for (const row of others) {
    expect(row).not.toMatch(/<div class="[^"]*writes[^"]*"><\/div>/);
  }
});

test("neither does letting an agent in, a preset, or a new one", async () => {
  const [preset] = await app.listPresets(OWNER);
  if (!preset) throw new Error("There are four.");
  const pages = {
    "letting in": await agentPage(await signIn()),
    preset: await render(
      await app.PresetPage({ params: Promise.resolve({ id: preset.id }) }),
    ),
    "new preset": await render(await app.NewPreset()),
  };
  for (const [name, html] of Object.entries(pages)) {
    const switches = switchesIn(html);
    expect([name, switches]).toEqual([name, withTools(switches)]);
    expect(switches).toContain("reads:specs");
    // What the form sends is what it shows.
    expect([name, sentBy(html).toSorted()]).toEqual([
      name,
      switches.toSorted(),
    ]);
  }
});

test("a connector's page goes by its tools too, whatever connector it is", async () => {
  await addAgent(database, "Muse");
  const linear = connectors.find(({ service }) => service === "linear");
  if (!linear) throw new Error("Linear is a connector.");
  const page = async (column?: Column) => {
    const tools = linear.tools.filter(
      (tool) => !column || columnOf(tool) === column,
    );
    const connector = { ...linear, tools };
    return switchesIn(
      await render(await app.WhoMayUseIt({ connector, userId: OWNER })),
    );
  };
  expect(await page()).toEqual(["reads:linear", "writes:linear"]);
  expect(await page("reads")).toEqual(["reads:linear"]);
  expect(await page("writes")).toEqual(["writes:linear"]);
});

test("the words about a preset count only what can be set", async () => {
  const [preset] = await app.listPresets(OWNER);
  if (!preset) throw new Error("There are four.");
  const said = async (part: PartId, reads: Setting, writes: Setting) => {
    const permissions = change(
      NOTHING,
      { part, column: "reads", setting: reads },
      { part, column: "writes", setting: writes },
    );
    const html = await render(
      app.PresetList({
        presets: [{ ...preset, permissions }],
        items: app.itemsOf([]),
      }),
    );
    return html.match(/<span>(?:Reads|Writes) [^<]*<\/span>/g)?.join("");
  };
  expect(await said("tasks", "allow", "ask")).toBe(
    "<span>Reads 1 Allow</span><span>Writes 1 Ask</span>",
  );
  expect(await said("specs", "allow", "allow")).toBe(
    "<span>Reads 1 Allow</span><span>Writes Off</span>",
  );
});

test("a form that sets such a column anyway is refused, and nothing of it counts", async () => {
  const id = await addAgent(database, "Muse");
  const waiting = await signIn();
  const more = { "reads:specs": "allow", "reads:linear": "allow" };
  const refused = "There's nothing to set for writes:specs.";
  // On Off too: no page of ours sends it.
  for (const setting of ["allow", "ask", "off"]) {
    const fields = { ...more, "writes:specs": setting };
    await expect(app.actions.choose(formOf({ id, ...fields }))).rejects.toThrow(
      refused,
    );
    await expect(
      app.actions.allow(formOf({ id: waiting, ...fields })),
    ).rejects.toThrow(refused);
    await expect(
      app.savePreset(undefined, formOf({ name: "Mine", ...fields })),
    ).rejects.toThrow(refused);
  }
  expect(inShort(await permissionsOf(id))).toEqual({});
  expect((await app.findAgent(OWNER, waiting))?.isWaiting).toBe(true);
  const presets = await app.listPresets(OWNER);
  expect(presets.map(({ name }) => name)).not.toContain("Mine");
});

test("an agent that's let in with Reads has Off in the other column, for when its first tool comes", async () => {
  const id = await signIn();
  const html = await agentPage(id);
  const sent = Object.fromEntries(
    sentBy(html).map((name = "") => [name, "off"]),
  );
  await app.actions.allow(formOf({ id, ...sent, "reads:specs": "allow" }));
  const saved = async () => {
    const { rows } = await database.query(
      "select reads, writes from agent_columns where agent_id = $1 and part = 'specs'",
      [id],
    );
    return rows;
  };
  expect(await saved()).toEqual([{ reads: "allow", writes: "off" }]);
  await app.actions.choose(formOf({ id, "reads:specs": "ask" }));
  expect(await saved()).toEqual([{ reads: "ask", writes: "off" }]);
});
