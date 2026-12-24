import { afterAll, beforeAll, expect, mock, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { DecisionKind } from "../apps/mcp/decisions/kind";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { FakeHome } from "./fake-text-home";

// Agents, the owner and the clock, all at once and in any order, on a real
// Postgres. Whatever happened, the same few things hold in the end.

const PLACE = "docs/specs/backups.md";
const ROUNDS = 16;

const kinds: Record<string, DecisionKind> = {};
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

async function loadApp() {
  await mock.module("../apps/mcp/decision-kinds", () => ({
    decisionKinds: kinds,
  }));
  const { suggestionsFor } = await import(
    "../apps/mcp/suggestions/suggestions"
  );
  const { countWaiting, listWaiting } = await import(
    "../apps/mcp/decisions/look"
  );
  const decide = await import("../apps/mcp/decisions/decide");
  const { nextTime, runDue } = await import("../apps/mcp/decisions/carry-out");
  const { disconnectAgent } = await import("../apps/mcp/db/agents");
  const { withdrawEmpty } = await import("../apps/mcp/suggestions/withdraw");
  return {
    ...decide,
    countWaiting,
    disconnectAgent,
    withdrawEmpty,
    listWaiting,
    nextTime,
    runDue,
    suggestionsFor,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
}, 60_000);

afterAll(() => stop?.());

async function addAgent(name: string) {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, $3, 'https://agent.example/callback', now()) returning id",
    [OWNER, randomUUID(), name],
  );
  return { userId: OWNER, agentId: rows[0].id as string, name };
}

/** The same numbers for the same seed. */
function dice(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

async function round(seed: number): Promise<string[]> {
  const random = dice(seed);
  const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
  const home = new FakeHome({ [PLACE]: "Backups" });
  home.slow = 6;
  home.put(PLACE, "Line 0.\n\nLine 1.\n\nLine 2.\n\nLine 3.\n\nLine 4.\n");
  const paragraphs = () =>
    home.texts.get(PLACE)?.text.trim().split("\n\n") ?? [];
  const fake = app.suggestionsFor(home);
  kinds.fake = fake.decision;
  const agents = await Promise.all(
    ["Atlas", "Muse", "Iris", "Juno"].map(addAgent),
  );
  /** What each suggestion wanted, and which of them the owner said yes to. */
  const wanted = new Map<string, string>();
  const chosen = new Set<string>();

  const decisionsThat = async (status: string) =>
    (await app.listWaiting(OWNER)).flatMap((one) =>
      one.isUnreadable || one.status !== status ? [] : [one],
    );

  const things = {
    async suggest() {
      const [agent, before] = [pick(agents), pick(paragraphs())];
      if (!agent || !before) return;
      const after = `${before.slice(0, 7)} by ${agent.name} ${Math.floor(random() * 3)}.`;
      const change = { before, after, why: "It overlaps." };
      const { id } = await fake.suggest(agent, PLACE, change);
      wanted.set(id, after);
    },
    async answer() {
      const decision = pick(await decisionsThat("waiting"));
      if (!decision) return;
      const { id, seen = "", can, shown } = decision;
      const choice = pick(shown?.choices ?? [])?.value;
      const yes = choice
        ? ({ answer: "choice", choice } as const)
        : ({ answer: "yes" } as const);
      const isNo = random() < 0.25 || !(can.yes || can.choose);
      // The owner reads for a moment, and something else happens meanwhile.
      await Bun.sleep(random() * 8);
      const said = isNo ? ({ answer: "no" } as const) : yes;
      const outcome = await app.answer(OWNER, id, seen, said);
      if (isNo || outcome === "changed") return;
      chosen.add(choice ?? shown?.version ?? "");
    },
    async goOn() {
      const stuck = pick(await decisionsThat("stuck"));
      if (!stuck) return;
      if (random() < 0.5) await app.tryAgain(OWNER, stuck.id);
      else await app.drop(OWNER, stuck.id);
    },
    async ask() {
      const [agent, id] = [pick(agents), pick([...wanted.keys()].slice(-4))];
      if (agent && id) await fake.outcome(agent.agentId, id);
    },
    clock: async () => app.runDue((await app.nextTime()) ?? new Date()),
    change: () => fake.textChanged(OWNER, PLACE),
    async leave() {
      const agent = pick(agents);
      if (!agent) return;
      const empty = await app.disconnectAgent(OWNER, agent.agentId);
      await app.withdrawEmpty(empty);
      await Bun.sleep(random() * 10);
      await database.query(
        "update agents set disconnected_at = null where id = $1",
        [agent.agentId],
      );
    },
    async fail() {
      home.fails = pick(["before", "after", "for good"] as const);
    },
  };
  const { suggest, answer, goOn, ask, clock, change, leave, fail } = things;
  const mix = [
    ...[suggest, suggest, suggest, suggest, suggest, suggest],
    ...[answer, answer, answer, answer, answer],
    ...[goOn, goOn, ask, ask, clock, clock, change, leave, fail, fail],
  ];
  for (let batch = 0; batch < 8; batch++) {
    await Promise.all(
      Array.from({ length: 7 }, async () => {
        await Bun.sleep(random() * 12);
        // Some are refused, such as one for a paragraph that has just gone.
        await pick(mix)?.().catch(() => {});
      }),
    );
  }
  // Until nothing is tried again by itself.
  for (let left = 12; left > 0; left--) {
    home.fails = undefined;
    const next = await app.nextTime();
    if (!next) break;
    await app.runDue(next);
  }

  const wrong: string[] = [];
  const saved = home.saved.map(({ id }) => id);
  for (const { id, text } of home.saved) {
    if (!chosen.has(id)) wrong.push("saved without a yes");
    if (saved.indexOf(id) !== saved.lastIndexOf(id)) wrong.push("saved twice");
    if (!text.includes(wanted.get(id) ?? "?")) wrong.push("saved as another");
  }
  const { rows } = await database.query(
    "select id, status, encrypted_change is not null as kept, exists (select from decisions d where d.about = s.request::text and d.status in ('waiting', 'answered', 'stuck')) as asked from suggestions s",
  );
  for (const { id, status, kept, asked } of rows) {
    if ((status === "saved") !== saved.includes(id)) {
      wrong.push(`${status}, and in the text: ${saved.includes(id)}`);
    }
    const isOpen = ["waiting", "saving", "failed"].includes(status);
    if (isOpen !== kept) wrong.push(`${status}, and kept: ${kept}`);
    if (isOpen && !asked) wrong.push(`${status}, and nobody asks the owner`);
  }
  return wrong.map((what) => `seed ${seed}: ${what}`);
}

test("whatever happens at once, a yes is saved once, and nothing else is", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  for (let seed = 1; seed <= ROUNDS; seed++) {
    await database.query("delete from suggestions");
    await database.query("delete from decisions");
    expect(await round(seed)).toEqual([]);
  }
  quiet.mockRestore();
}, 60_000);
