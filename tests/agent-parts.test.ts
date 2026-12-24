import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import {
  type Connector,
  type Level,
  partsOf,
  type Service,
  type Tool,
} from "@agent-tools/internal";
import type { Pool } from "pg";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { levelsOf } from "./part-levels";

// From one level for each app to one for each of its parts, and back again
// with a rollback. On a real Postgres. Nobody may get more on the way.

const MIGRATIONS = join(import.meta.dir, "../apps/mcp/db/migrations");
const LEVELS: readonly Level[] = ["off", "read", "ask", "allow"];
const VERDICTS = ["refuse", "ask", "run"];
type Verdict = "refuse" | "ask" | "run";

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  const agents = await import("../apps/mcp/db/agents");
  const { mayCall } = await import("../apps/mcp/may-call");
  return { ...agents, mayCall };
}

/** Every migration in its order, and `atParts` right before the one that brings the parts. */
async function migrate(atParts: () => Promise<void>) {
  const journal = Bun.file(join(MIGRATIONS, "meta/_journal.json"));
  const { entries }: { entries: { tag: string }[] } = await journal.json();
  for (const { tag } of entries) {
    if (tag.endsWith("_agent_parts")) await atParts();
    await database.query(await Bun.file(join(MIGRATIONS, `${tag}.sql`)).text());
  }
}

/** Agents from before the parts, by what they had for every app. */
const before = new Map<Level | "nothing", string>();

/** As the version before parts saved it. */
async function saveOldLevel(agentId: string, service: Service, level: Level) {
  await database.query(
    "insert into agent_levels (agent_id, service, level) values ($1, $2, $3) on conflict (agent_id, service) do update set level = $3",
    [agentId, service, level],
  );
}

async function addOldAgent(level: Level | "nothing") {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to) values ($1, $2, 'Muse', 'https://agent.example') returning id",
    [OWNER, randomUUID()],
  );
  before.set(level, rows[0].id);
  if (level === "nothing") return;
  for (const { service } of connectors) {
    await saveOldLevel(rows[0].id, service, level);
  }
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  // Once more, with agents that were there before.
  await database.query("drop schema public cascade; create schema public");
  await migrate(async () => {
    for (const level of [...LEVELS, "nothing"] as const) {
      await addOldAgent(level);
    }
  });
}, 60_000);

afterAll(() => stop());

/** The rule of the version before parts, as it was. */
function oldRule(level: Level | undefined, { effect }: Tool): Verdict {
  if (level === "allow") return "run";
  if (level === "ask") return effect === "read" ? "run" : "ask";
  return level === "read" && effect === "read" ? "run" : "refuse";
}

/** Parts from after the migration. An agent from before has none until the owner gives it. */
const LATER_PARTS = [
  "google/gmail-write",
  "google/calendar-events",
  "google/drive-files",
  "spotify/control",
];

const isMore = (one: Verdict, other: Verdict) =>
  VERDICTS.indexOf(one) > VERDICTS.indexOf(other);

const everyTool = connectors.flatMap((connector) =>
  partsOf(connector).flatMap(({ id, tools }) =>
    tools.map((tool) => ({
      connector,
      tool,
      isLater: LATER_PARTS.includes(id),
    })),
  ),
);

/** What today's version says about every tool. */
async function verdictsOf(agentId: string) {
  const caller = await app.findAgent(OWNER, agentId);
  if (!caller) throw new Error("No such agent.");
  return (connector: Connector, tool: Tool) =>
    app.mayCall(caller, connector, tool);
}

/** What the version before parts would say, with what is saved now. */
async function oldVerdictsOf(agentId: string) {
  const { rows } = await database.query(
    "select service, level from agent_levels where agent_id = $1",
    [agentId],
  );
  const levels = new Map<Service, Level>(
    rows.map(({ service, level }) => [service, level]),
  );
  return ({ service }: Connector, tool: Tool) =>
    oldRule(levels.get(service), tool);
}

test.each([...LEVELS, "nothing"] as const)(
  "an agent that had %p for every app may do the same, or is asked",
  async (level) => {
    const agentId = before.get(level) ?? "";
    const verdict = await verdictsOf(agentId);
    for (const { connector, tool, isLater } of everyTool) {
      const old = oldRule(level === "nothing" ? undefined : level, tool);
      const now = old === "run" && tool.alwaysAsks ? "ask" : old;
      const expected = isLater ? "refuse" : now;
      const answer = verdict(connector, tool);
      expect([tool.name, answer]).toEqual([tool.name, expected]);
      expect(isMore(answer, old)).toBe(false);
    }
  },
);

test("after a rollback, an agent from before has what it had", async () => {
  for (const [level, id] of before) {
    const old = await oldVerdictsOf(id);
    for (const { connector, tool } of everyTool) {
      const had = oldRule(level === "nothing" ? undefined : level, tool);
      expect(old(connector, tool)).toBe(had);
    }
  }
});

let agentId: string;

beforeEach(async () => {
  const clientId = randomUUID();
  await app.addAgent(OWNER, {
    clientId,
    name: "Muse",
    returnsTo: "https://agent.example",
  });
  const { rows } = await database.query(
    "select id from agents where client_id = $1",
    [clientId],
  );
  agentId = rows[0].id;
});

test("after a rollback, an agent that waited gets nothing", async () => {
  const old = await oldVerdictsOf(agentId);
  for (const { connector, tool } of everyTool) {
    expect(old(connector, tool)).toBe("refuse");
  }
});

/** Each part with each level, while the others have another one. */
const mixes = connectors.flatMap((connector) =>
  partsOf(connector).flatMap(({ id }) =>
    LEVELS.flatMap((others) =>
      LEVELS.map((level) => [
        ...levelsOf(connector.service, others),
        [id, level] as const,
      ]),
    ),
  ),
);

test("after a rollback, no mix of levels gives an agent more", async () => {
  await app.allowAgent(OWNER, agentId);
  const check = async () => {
    const old = await oldVerdictsOf(agentId);
    const now = await verdictsOf(agentId);
    const more = everyTool.filter(({ connector, tool }) =>
      isMore(old(connector, tool), now(connector, tool)),
    );
    expect(more.map(({ tool }) => tool.name)).toEqual([]);
  };
  await check();
  for (const mix of mixes) {
    await app.setLevels(OWNER, agentId, mix);
    await check();
  }
}, 30_000);

test("what the owner changes in the version before parts can only take away", async () => {
  await app.allowAgent(OWNER, agentId);
  await app.setLevels(OWNER, agentId, [
    ["google/gmail", "ask"],
    ["google/calendar", "allow"],
    ["linear", "allow"],
    ["github", "read"],
  ]);
  const levels = async () =>
    Object.fromEntries((await app.findAgent(OWNER, agentId))?.levels ?? []);
  await saveOldLevel(agentId, "google", "read");
  await saveOldLevel(agentId, "linear", "ask");
  await saveOldLevel(agentId, "github", "allow");
  const taken = {
    "google/gmail": "read",
    "google/calendar": "read",
    "google/drive": "off",
    linear: "ask",
    github: "read",
  };
  expect(await levels()).toMatchObject(taken);
  // Here, the owner can give it again.
  await app.setLevels(OWNER, agentId, [["google/calendar", "allow"]]);
  expect(await levels()).toMatchObject({
    ...taken,
    "google/calendar": "allow",
  });
});
