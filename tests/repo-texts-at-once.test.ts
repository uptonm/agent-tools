import { afterAll, beforeAll, expect, mock, spyOn, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { DecisionKind } from "../apps/mcp/decisions/kind";
import { acceptAll } from "./accept-all";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { switchReposOn } from "./switch-repos-on";

// Agents, the owner, the clock and others who push, all at once and in any
// order, on a real Postgres and a fake GitHub. Whatever happened, each commit
// of the site is one yes, and nothing that anybody pushed is lost.

const SHELF = { userId: OWNER, folder: "docs/specs" };
const [ONE, TWO, NEW] = ["one", "two", "new"].map(
  (name) => `docs/specs/${name}.md`,
) as [string, string, string];
const ROUNDS = 8;

const kinds: Record<string, DecisionKind> = {};
const fake = startFakeGithub();
const { app: githubApp, pem } = fake.register({ permissions: PERMISSIONS });
githubApp.isInstalled = true;

let putBack: () => void;
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  await mock.module("../apps/mcp/decision-kinds", () => ({
    decisionKinds: kinds,
  }));
  const specs = await import("../apps/mcp/repo-texts/specs");
  const { open } = await import("../apps/mcp/repo-texts/read");
  const { listWaiting } = await import("../apps/mcp/decisions/look");
  const decide = await import("../apps/mcp/decisions/decide");
  const { nextTime, runDue } = await import("../apps/mcp/decisions/carry-out");
  const { saveConnection } = await import("../apps/mcp/db/connections");
  return {
    ...{ ...specs, ...decide, open, listWaiting },
    ...{ nextTime, runDue, saveConnection },
  };
}

beforeAll(async () => {
  Object.assign(process.env, {
    GITHUB_APP_ID: String(githubApp.id),
    GITHUB_PRIVATE_KEY: pem,
  });
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  kinds.specs = app.specs.decision;
  putBack = rerouteGithub(fake.url);
  await app.saveConnection(OWNER, "github", {
    installationId: String(githubApp.id * 10),
  });
}, 60_000);

afterAll(async () => {
  putBack?.();
  await fake.stop();
  await stop?.();
});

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

const lost = () => new Response("Unicorn!", { status: 502 });

async function round(seed: number): Promise<string[]> {
  const random = dice(seed);
  const pick = <T>(all: readonly T[]) => all[Math.floor(random() * all.length)];
  const textOf = (name: string) =>
    `# ${name}\n\n${[0, 1, 2, 3].map((n) => `Line ${n}.`).join("\n\n")}\n`;
  fake.repos.clear();
  const repo = fake.repos.add("octo/basement", {
    [ONE]: textOf("One"),
    [TWO]: textOf("Two"),
  });
  await switchReposOn(database, OWNER, repo);
  const placeOf = (path: string) => `${repo.id}/${path}`;
  const lookAgain = async () => {
    await database.query("update repo_looks set looked_at = '2026-12-01'");
    await app.lookAtSpecs(OWNER);
  };
  await lookAgain();
  await acceptAll(database);
  const agents = await Promise.all(["Atlas", "Muse", "Iris"].map(addAgent));
  /** What each suggestion wanted. */
  const wanted = new Map<
    string,
    { path: string; before: string | undefined; after: string }
  >();
  /** Which of them the owner said yes to, and what came back. */
  const chosen: { id: string; outcome?: string }[] = [];
  /** Those that an agent read weren't saved. */
  const refused = new Set<string>();
  let edits = 0;
  let hangs = 0;
  let losses = 0;
  let lostBefore = 0;
  fake.repos.before = async (path) => {
    if (path !== "/graphql") {
      await Bun.sleep(random() * 4);
      return undefined;
    }
    if (losses > 0) {
      losses--;
      // Before anything has happened, or after it. After three of the first kind in a row, a pull request would be right.
      if (lostBefore < 2 && random() < 0.4) {
        lostBefore++;
        return lost();
      }
      fake.repos.afterSaving = lost;
    }
    if (hangs > 0) {
      hangs--;
      await Bun.sleep(random() * 150);
    }
    return undefined;
  };
  const somewhere = () => pick([ONE, ONE, TWO, NEW]) ?? ONE;
  const paragraphsIn = (path: string) =>
    repo.textOf(path)?.trim().split("\n\n") ?? [];

  const decisionsThat = async (status: string) =>
    (await app.listWaiting(OWNER)).flatMap((one) =>
      one.isUnreadable || one.status !== status ? [] : [one],
    );

  const things = {
    async suggest() {
      const path = somewhere();
      const [agent, before] = [pick(agents), pick(paragraphsIn(path).slice(1))];
      if (!agent) return;
      const start = before?.slice(0, 7) ?? "# New\n\nLine 0.";
      const after = `${start} by ${agent.name} ${Math.floor(random() * 3)}.`;
      const change = { before, after, why: "It overlaps." };
      const { id } = await app.specs.suggest(agent, placeOf(path), change);
      wanted.set(id, { path, before, after });
    },
    async answer() {
      const decision = pick(await decisionsThat("waiting"));
      if (!decision) return;
      const { id, seen = "", shown, can } = decision;
      const choice = pick(shown?.choices ?? [])?.value;
      if (!(can.yes || can.choose)) return;
      const answered: (typeof chosen)[number] = {
        id: choice ?? shown?.version ?? "",
      };
      const isNo = random() < 0.1;
      if (!isNo) chosen.push(answered);
      const yes = choice
        ? ({ answer: "choice", choice } as const)
        : ({ answer: "yes" } as const);
      const said = isNo ? ({ answer: "no" } as const) : yes;
      answered.outcome = await app.answer(OWNER, id, seen, said);
    },
    async goOn() {
      const stuck = pick(await decisionsThat("stuck"));
      if (!stuck) return;
      if (random() < 0.7) await app.tryAgain(OWNER, stuck.id);
      else await app.drop(OWNER, stuck.id);
    },
    async ask() {
      const [agent, id] = [pick(agents), pick([...wanted.keys()].slice(-4))];
      if (!agent || !id) return;
      const { status } = await app.specs.outcome(agent.agentId, id);
      if (status === "outdated") refused.add(id);
    },
    clock: async () => app.runDue((await app.nextTime()) ?? new Date()),
    look: lookAgain,
    /** Somebody else, for good or only for a while. */
    async push() {
      const path = somewhere();
      const before = repo.textOf(path) ?? null;
      const all = paragraphsIn(path);
      all[Math.floor(random() * all.length)] = `Edited ${edits++}.`;
      const other = `${all.join("\n\n")}\n`;
      repo.push({ [path]: other });
      if (random() < 0.1) return;
      await Bun.sleep(random() * 60);
      if (repo.textOf(path) === other) repo.push({ [path]: before });
    },
    pushElsewhere: async () =>
      void repo.push({ "docs/setup.md": `${edits++}` }),
    hang: async () => void hangs++,
    lose: async () => void losses++,
  };
  const { suggest, answer, goOn, ask, clock, look } = things;
  const { push, pushElsewhere, hang, lose } = things;
  const mix = [
    ...[suggest, suggest, suggest, suggest, suggest],
    ...[answer, answer, answer, answer, answer, answer],
    ...[goOn, ask, clock, clock, clock, clock, look, look],
    ...[push, push, push, pushElsewhere, hang, hang, hang, lose],
  ];
  const all: Promise<unknown>[] = [];
  for (let left = 70; left > 0; left--) {
    // Some are refused, such as one for a paragraph that has just gone.
    all.push(pick(mix)?.().catch(() => {}) ?? Promise.resolve());
    await Bun.sleep(random() * 14);
  }
  await Promise.all(all);
  hangs = 0;
  losses = 0;
  fake.repos.before = undefined;
  fake.repos.afterSaving = undefined;
  for (const _ of ["by itself", "by the owner"]) {
    for (let left = 12; left > 0; left--) {
      const next = await app.nextTime();
      if (!next) break;
      await app.runDue(next);
    }
    for (const { id } of await decisionsThat("stuck")) {
      await app.tryAgain(OWNER, id);
    }
  }

  const wrong: string[] = [];
  const saved: string[] = [];
  for (const [index, { by, message, files }] of repo.commits.entries()) {
    if (by !== "agent-tools[bot]") continue;
    const id = message.match(/^Suggestion: (.+)$/m)?.[1] ?? "";
    const one = wanted.get(id);
    const parent = repo.commits[index - 1]?.files;
    if (!one || !parent) {
      wrong.push("a commit about nothing");
      continue;
    }
    if (saved.includes(id)) wrong.push("saved twice");
    saved.push(id);
    const yes = chosen.filter((each) => each.id === id);
    if (!yes.some(({ outcome }) => outcome !== "changed")) {
      wrong.push("saved without a yes");
    }
    if (refused.has(id)) wrong.push("saved, though its agent read it isn't");
    // Only that paragraph, in what was there right before.
    const { path, before, after } = one;
    const was = parent.get(path)?.bytes.toString();
    const is = files.get(path)?.bytes.toString();
    const should = before ? was?.replace(before, after) : `${after}\n`;
    if (is?.trim() !== should?.trim() || (!before && was !== undefined)) {
      wrong.push(`somebody's text got lost: ${was} became ${is}`);
    }
    for (const [other, file] of parent) {
      if (other !== path && files.get(other) !== file) {
        wrong.push("another file changed");
      }
    }
  }
  const { rows } = await database.query("select id, status from suggestions");
  for (const { id, status } of rows) {
    // Whoever drops one reads that the last try may still have worked.
    const isIn = saved.includes(id);
    if (status !== "dropped" && (status === "saved") !== isIn) {
      wrong.push(`${status}, and in the repo: ${isIn}`);
    }
  }
  if (repo.pulls.length > 0) wrong.push("a pull request, and nobody needs one");
  await lookAgain();
  for (const path of [ONE, TWO, NEW]) {
    const copy = await app.open(SHELF, "owner", placeOf(path));
    if (copy?.text !== repo.textOf(path)) wrong.push("the copy is another");
  }
  counted.push(saved.length);
  return wrong.map((what) => `seed ${seed}: ${what}`);
}

/** How many commits the site made in each round. */
const counted: number[] = [];

test("whatever happens at once, a commit is one yes, and nobody's push is lost", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  for (let seed = 1; seed <= ROUNDS; seed++) {
    for (const table of [
      ...["repo_looks", "repo_folders", "suggestions", "decisions"],
    ]) {
      await database.query(`delete from ${table}`);
    }
    expect(await round(seed)).toEqual([]);
  }
  // Or all of this would say nothing.
  expect(counted.reduce((sum, each) => sum + each, 0)).toBeGreaterThan(
    counted.length,
  );
  quiet.mockRestore();
}, 60_000);
