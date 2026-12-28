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
  type Tool,
} from "@agent-tools/internal";
import type { Pool } from "pg";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change, NOTHING } from "../apps/mcp/access/permissions";
import { startInProcess } from "./app-in-process";
import { inShort } from "./columns-of";
import { addAgent } from "./discord-agent";
import { OWNER } from "./fake-clerk";

// A column without a tool has nothing to set: no switch on any page, and a
// form that sets it anyway is refused. Otherwise it would count for the first
// tool that comes, and nobody would have decided about that. T3 Code has only
// standard Reads. On the site's own code in this process, and a real Postgres.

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
  await database.query(
    "delete from agent_access_events; delete from agents; delete from presets",
  );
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
  const labels = new Map(app.itemsOf([]).map(({ id, label }) => [id, label]));
  return parts.flatMap(({ id, label }) =>
    COLUMNS.filter((column) => {
      const name = column === "reads" ? "Reads" : "Writes";
      return html.includes(`"${name} of ${labels.get(id) ?? label}"`);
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

test("agent details appear once above permissions with discovery in sign-in settings", async () => {
  const id = await addAgent(database, "Muse");
  await database.query(
    "insert into agent_access_events (user_id, agent_id, kind) values ($1, $2, 'allowed')",
    [OWNER, id],
  );
  const html = await agentPage(id);
  const [profile, permissions] = html.split("Effective access");
  expect(permissions).toContain("Permissions by service");
  for (const label of [
    "Returns to",
    "Last used",
    "Permissions last changed by",
    "Recent access",
    "This week",
  ]) {
    expect(profile).toContain(label);
    expect(html.split(label)).toHaveLength(2);
  }
  expect(profile).toContain("Signed in and allowed");
  expect(profile).toMatch(
    /<details[^>]*><summary>Sign-in settings and activity<\/summary>.*name="toolList".*<\/details>/s,
  );
  expect(profile).toContain("Automatic");
  expect(profile).toContain("Every tool");
  expect(profile).toContain("A search");
  expect(html).not.toContain("Its list of tools");
  expect(html).not.toContain('aria-label="Agent details"');
  expect(html).not.toContain('href="#agent-details"');
  await database.query(
    "update agents set approved_at = allowed_at - interval '2 days' where id = $1",
    [id],
  );
  const later = await agentPage(id);
  expect(later).toContain("Allowed on");
  expect(later).not.toContain("Signed in and allowed");
});

/** A live sign-in only has per-tool controls. Empty columns have no heading. */
function expectToolRows(html: string, tools: readonly Tool[]) {
  expect(sentBy(html)).toEqual([]);
  expect(switchesIn(html)).toEqual([]);
  for (const column of COLUMNS) {
    const sections = html.split(`data-permission-column="${column}"`).slice(1);
    const expected = tools.filter((tool) => columnOf(tool) === column);
    expect(sections.length > 0).toBe(expected.length > 0);
    const shown = sections.flatMap((section) => {
      const body = section.split("</section>")[0] ?? "";
      return body
        .split('data-permission-tool="')
        .slice(1)
        .map((row) => {
          const name = row.split('"')[0];
          expect(row).toContain('value="off" role="radio" aria-checked="true"');
          expect(row).toContain('value="ask" role="radio"');
          expect(row).toContain(
            tools.find((tool) => tool.name === name)?.fromApi
              ? `name="tool" value="${name}"`
              : `name="tool:${name}"`,
          );
          return name;
        });
    });
    expect(shown.sort()).toEqual(expected.map(({ name }) => name).sort());
  }
}

test("an open agent service shows only the individual tools in each column", async () => {
  const id = await addAgent(database, "Muse");
  expectToolRows(await agentPage(id), []);
  for (const part of [
    "specs",
    "t3-code",
    "tasks",
    "approvals",
    "agents",
    "connectors",
    "machines",
  ] as const) {
    const box = app.toolboxes.find(({ service }) => service === part);
    if (!box) throw new Error(`Missing ${part}.`);
    const api = "runsOn" in box ? await loadApi(box) : undefined;
    const tools = [...box.tools, ...(api?.tools ?? [])];
    expectToolRows(await agentPage(id, part), tools);
  }
});

test("letting an agent in, a preset, or a new one only sets columns with tools", async () => {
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
  const id = await addAgent(database, "Muse");
  const linear = connectors.find(({ service }) => service === "linear");
  if (!linear) throw new Error("Linear is a connector.");
  const { api: _api, ...standard } = linear;
  for (const column of [undefined, ...COLUMNS]) {
    const tools = linear.tools.filter(
      (tool) => !column || columnOf(tool) === column,
    );
    const page = await render(
      await app.WhoMayUseIt({
        connector: { ...standard, tools },
        userId: OWNER,
        open: `${id}:linear`,
      }),
    );
    expectToolRows(page, tools);
  }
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
        items: app.itemsOf(
          connectors.map((connector) => ({
            connector,
            isConnected: true,
            hasSaved: true,
          })),
        ),
      }),
    );
    return html.match(/<span>(?:Reads|Writes) [^<]*<\/span>/g)?.join("");
  };
  expect(await said("tasks", "allow", "ask")).toBe(
    "<span>Reads 1 Allow</span><span>Writes 1 Ask</span>",
  );
  expect(await said("t3-code", "allow", "allow")).toBe(
    "<span>Reads 1 Allow</span><span>Writes Off</span>",
  );
});

test("a form that sets such a column anyway is refused, and nothing of it counts", async () => {
  const id = await addAgent(database, "Muse");
  const waiting = await signIn();
  const more = { "reads:t3-code": "allow", "reads:linear": "allow" };
  const refused = "There's nothing to set for writes:t3-code.";
  // On Off too: no page of ours sends it.
  for (const setting of ["allow", "ask", "off"]) {
    const fields = { ...more, "writes:t3-code": setting };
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
  await app.actions.allow(formOf({ id, ...sent, "reads:t3-code": "allow" }));
  const saved = async () => {
    const { rows } = await database.query(
      "select reads, writes from agent_columns where agent_id = $1 and part = 't3-code'",
      [id],
    );
    return rows;
  };
  expect(await saved()).toEqual([{ reads: "allow", writes: "off" }]);
  await app.actions.choose(formOf({ id, "reads:t3-code": "ask" }));
  expect(await saved()).toEqual([{ reads: "ask", writes: "off" }]);
});
