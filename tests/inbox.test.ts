import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { DecisionKind } from "../apps/mcp/decisions/kind";
import { startInProcess } from "./app-in-process";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { FAKE_KEY } from "./fake-linear";

// Everything that needs the owner, in one order, on a real Postgres. There's no
// kind of decision yet, so these are invented.

const kind: DecisionKind = {
  show: async ({ about }) => ({ title: about, version: "1" }),
  yes: async () => {},
};
/** In the order of the page. */
const kinds: Record<string, DecisionKind> = { gate: kind, question: kind };

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  await mock.module("../apps/mcp/decision-kinds", () => ({
    decisionKinds: kinds,
  }));
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const agents = await import("../apps/mcp/db/agents");
  const { ask } = await import("../apps/mcp/decisions/ask");
  const { answer } = await import("../apps/mcp/decisions/decide");
  const { findDecision } = await import("../apps/mcp/decisions/look");
  const { countWaiting } = await import("../apps/mcp/inbox/count");
  const { listWaiting } = await import("../apps/mcp/inbox/list");
  return {
    ...agents,
    callTool,
    changeFields,
    ask,
    answer,
    findDecision,
    countWaiting,
    listWaiting,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  await app.changeFields(OWNER, "linear", () => ({ apiKey: FAKE_KEY }));
}, 60_000);

afterAll(() => stop?.());

/** An agent that has to ask before it writes a comment, and does. */
async function askToComment(body: string) {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, 'T3 Code', 'https://agent.example/callback', now()) returning id",
    [OWNER, randomUUID()],
  );
  await app.changePermissions(
    OWNER,
    rows[0].id,
    ...columnsOf("linear", "allow", "ask"),
  );
  const agent = await app.findAgent(OWNER, rows[0].id);
  if (!agent) throw new Error("No such agent.");
  await app.callTool(agent, "mcp", "linear_comment_on_issue", {
    issue: "ENG-18",
    body,
    confirm: true,
  });
}

const decide = (kind: string, about: string) =>
  app.ask(OWNER, { kind, about, notice: { title: about, text: "Asks." } });

const order = async () =>
  (await app.listWaiting(OWNER)).map((each) => {
    if ("request" in each) return each.request.input;
    return each.decision.isUnreadable ? each.id : each.decision.about;
  });

const comment = (body: string) => expect.objectContaining({ body });

test("puts requests first, then decisions by kind, each with the newest first", async () => {
  expect(await app.listWaiting(OWNER)).toEqual([]);
  expect(await app.countWaiting(OWNER)).toBe(0);
  await decide("question", "Which color?");
  await askToComment("one");
  await decide("gate", "Buy the domain");
  await askToComment("two");
  const gate = await decide("gate", "Try the app");
  const all = [
    comment("two"),
    comment("one"),
    "Try the app",
    "Buy the domain",
    "Which color?",
  ];
  expect(await order()).toEqual(all);
  expect(await app.countWaiting(OWNER)).toBe(all.length);
  expect(await app.listWaiting("user_other")).toEqual([]);
  expect(await app.countWaiting("user_other")).toBe(0);

  const found = await app.findDecision(OWNER, gate);
  if (!found || found.isUnreadable) throw new Error("No such decision.");
  await app.answer(OWNER, gate, found.seen ?? "", { answer: "yes" });
  expect(await order()).toEqual(all.filter((each) => each !== "Try the app"));
  expect(await app.countWaiting(OWNER)).toBe(all.length - 1);

  // One that can't be read is in its place too, or the number would be wrong.
  const { rows } = await database.query(
    "update decisions set about = 'something else' where kind = 'gate' and status = 'waiting' returning id",
  );
  expect(await order()).toEqual([
    ...[comment("two"), comment("one"), rows[0].id, "Which color?"],
  ]);
  expect(await app.countWaiting(OWNER)).toBe(all.length - 1);
});
