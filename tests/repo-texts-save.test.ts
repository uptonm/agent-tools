import { afterAll, beforeAll, beforeEach, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { DecisionKind } from "../apps/mcp/decisions/kind";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import type { KeptRepo } from "./fake-github-repos";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";

// What the owner says yes to is saved in a repo, on a real Postgres and
// against a fake GitHub that keeps its files.

const SHELF = { userId: OWNER, folder: "docs/specs" };
const BACKUPS = "docs/specs/backups.md";
const PHOTOS = "docs/specs/photos.md";
const NIGHTLY = "The nightly copy is kept for **7 days**.";
const LONGER = "The nightly copy is kept for **30 days**.";
const WEEKLY = "The weekly copy is kept for a year.";
const FOREVER = "The weekly copy is kept forever.";
const FIRST = `# Backups\n\n${NIGHTLY}\n\n${WEEKLY}\n`;
const SECOND = FIRST.replace(NIGHTLY, LONGER);
const LIBRARY = "# Photos\n\nThey're on both phones.\n";
const WHY = "SECRET-REASON";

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
  const read = await import("../apps/mcp/repo-texts/read");
  const look = await import("../apps/mcp/decisions/look");
  const { answer } = await import("../apps/mcp/decisions/decide");
  const { nextTime, runDue } = await import("../apps/mcp/decisions/carry-out");
  const connections = await import("../apps/mcp/db/connections");
  const { withdrawEmpty } = await import("../apps/mcp/suggestions/withdraw");
  return {
    ...specs,
    ...read,
    ...look,
    ...connections,
    withdrawEmpty,
    answer,
    nextTime,
    runDue,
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
}, 60_000);

afterAll(async () => {
  putBack?.();
  await fake.stop();
  await stop?.();
});

let repo: KeptRepo;
let atlas: { userId: string; agentId: string };

beforeEach(async () => {
  for (const table of [
    "repo_looks",
    "repo_folders",
    "suggestions",
    "decisions",
  ]) {
    await database.query(`delete from ${table}`);
  }
  await app.saveConnection(OWNER, "github", {
    installationId: String(githubApp.id * 10),
  });
  fake.repos.clear();
  githubApp.permissions = PERMISSIONS;
  repo = fake.repos.add("octo/basement", {
    [BACKUPS]: FIRST,
    [PHOTOS]: LIBRARY,
  });
  atlas = await addAgent("Atlas");
  await lookAgain();
});

async function addAgent(name: string) {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, $3, 'https://agent.example/callback', now()) returning id",
    [OWNER, randomUUID(), name],
  );
  return { userId: OWNER, agentId: rows[0].id as string };
}

/** As if the last look was a while ago. */
async function lookAgain() {
  await database.query("update repo_looks set looked_at = '2026-12-01'");
  await app.lookAtSpecs(OWNER);
}

/** An agent's question makes the site ask GitHub again only after a while. */
const tenMinutesLater = () =>
  database.query(
    "update suggestions set looked_at = looked_at - interval '10 minutes'",
  );

/** As the page for connections does it. */
const disconnect = async (service: "github" | "linear") =>
  app.withdrawEmpty(await app.removeConnection(OWNER, service));

/** The next commit waits on its way to GitHub. */
function hangNextCommit() {
  let arrive = () => {};
  const isUnderWay = new Promise<void>((started) => {
    fake.repos.before = (path) => {
      if (path !== "/graphql") return undefined;
      fake.repos.before = undefined;
      started();
      return new Promise((goOn) => {
        arrive = () => goOn(undefined);
      });
    };
  });
  return { isUnderWay, arrive: () => arrive() };
}

/** What the next save is made from. */
async function commitOfCopy() {
  const { rows } = await database.query(
    'select "commit" from repo_folders where repo_id = $1',
    [repo.id],
  );
  return rows[0].commit;
}

const placeOf = (path: string, { id } = repo) => `${id}/${path}`;
const suggest = (
  before: string | undefined,
  after: string,
  { path = BACKUPS, agent = atlas } = {},
) => app.specs.suggest(agent, placeOf(path), { before, after, why: WHY });
const statusOf = async ({ id }: { id: string }, agent = atlas) =>
  (await app.specs.outcome(agent.agentId, id)).status;
const open = (path: string) => app.open(SHELF, "owner", placeOf(path));

/** What the owner has in Approvals, the oldest first. */
async function requests() {
  const { rows } = await database.query(
    "select id from decisions where status = 'waiting' order by created_at",
  );
  return Promise.all(
    rows.map(async ({ id }) => {
      const decision = await app.findDecision(OWNER, id);
      if (!decision || decision.isUnreadable) {
        throw new Error("There is no such decision.");
      }
      return decision;
    }),
  );
}

/** The owner looks at the oldest request, and presses Yes. */
async function sayYes() {
  const [first] = await requests();
  if (!first) throw new Error("Nothing was asked.");
  return app.answer(OWNER, first.id, first.seen ?? "", { answer: "yes" });
}

/** What's tried again by itself is tried now. */
const goOn = async () => app.runDue((await app.nextTime()) ?? new Date());

/** Every commit since the first one. */
const commits = () => repo.commits.slice(1);

test("a yes makes one commit, which the site has at once and an agent has no words in", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  const [request] = await requests();
  expect(request?.shown?.title).toBe("Change Backups in octo/basement");
  fake.given.length = 0;
  await sayYes();

  expect(repo.textOf(BACKUPS)).toBe(SECOND);
  expect(commits()).toHaveLength(1);
  const [{ message = "" } = {}] = commits();
  expect(message.split("\n")).toEqual([
    "Change Backups",
    "",
    `Suggestion: ${suggested.id}`,
    expect.stringMatching(/^Approval: [\w-]{43}$/),
  ]);
  // Only the save can write, only files, and only in this repo.
  expect(fake.given.filter(({ contents }) => contents === "write")).toEqual([
    { contents: "write" },
  ]);
  expect(await statusOf(suggested)).toBe("saved");

  // Nobody has to look at GitHub for it.
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: SECOND, mark: undefined, approved: undefined },
    ...{ by: "agent-tools[bot]", changedIn: repo.last?.sha },
  });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND, mark: undefined });
  expect(commits()).toHaveLength(1);
});

test("a commit whose answer got lost isn't made again", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  fake.repos.afterSaving = () => new Response("Unicorn!", { status: 502 });
  await sayYes();
  expect(commits()).toHaveLength(1);
  // The agent's question finds it in the repo.
  expect(await statusOf(suggested)).toBe("saved");
  await goOn();
  expect(commits()).toHaveLength(1);

  // Also when somebody has changed that paragraph again before the next try.
  await lookAgain();
  const weekly = await suggest(WEEKLY, FOREVER);
  fake.repos.afterSaving = () => new Response("Unicorn!", { status: 502 });
  await sayYes();
  repo.push({ [BACKUPS]: SECOND }, { by: "dana-dev", at: new Date() });
  await goOn();
  expect(repo.textOf(BACKUPS)).toBe(SECOND);
  expect(commits()).toHaveLength(3);
  expect(await statusOf(weekly)).toBe("saved");
});

test("an agent that writes the suggestion's ID into a commit doesn't save it", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  const forged = `Change Backups\n\nSuggestion: ${suggested.id}\nApproval: ${"A".repeat(43)}`;
  repo.push(
    { [BACKUPS]: `${FIRST}\nMore.\n` },
    { message: forged, at: new Date() },
  );
  await sayYes();
  expect(repo.textOf(BACKUPS)).toBe(`${SECOND}\nMore.\n`);

  // Nor one that has what the site wrote for another one.
  const real = repo.last?.message ?? "";
  const weekly = await suggest(WEEKLY, FOREVER);
  repo.push(
    { [BACKUPS]: `${SECOND}\nEven more.\n` },
    { message: real.replace(suggested.id, weekly.id), at: new Date() },
  );
  await sayYes();
  expect(repo.textOf(BACKUPS)).toBe(
    `${SECOND.replace(WEEKLY, FOREVER)}\nEven more.\n`,
  );
});

test("what somebody pushed since the last look is never lost", async () => {
  const [nightly, weekly] = [
    await suggest(NIGHTLY, LONGER),
    await suggest(WEEKLY, FOREVER),
  ];
  const theirs = FIRST.replace(WEEKLY, "There's no weekly copy.");
  repo.push({ [BACKUPS]: theirs }, { by: "dana-dev" });
  await sayYes();
  expect(repo.textOf(BACKUPS)).toBe(theirs.replace(NIGHTLY, LONGER));
  expect(await statusOf(nightly)).toBe("saved");
  // The other one left with the look that this took.
  expect(await requests()).toEqual([]);
  expect(await statusOf(weekly)).toBe("outdated");

  // The owner has seen the paragraph and nothing else that was new, so the mark stays.
  expect(await open(BACKUPS)).toMatchObject({
    ...{ mark: "changed", approved: FIRST },
    text: theirs.replace(NIGHTLY, LONGER),
  });

  // The same paragraph, in the moment between the page and the button.
  const photos = await suggest("They're on both phones.", "They're gone.", {
    path: PHOTOS,
  });
  repo.push({ [PHOTOS]: "# Photos\n\nThey're on the laptop.\n" });
  const before = repo.commits.length;
  await sayYes();
  expect(repo.commits).toHaveLength(before);
  expect(await statusOf(photos)).toBe("outdated");
});

test("a push at the very moment of a save is kept, and the save comes right after it", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  let pushes = 0;
  // Three times in a row, to other files.
  fake.repos.before = (path) => {
    if (path === "/graphql" && pushes < 3) {
      repo.push({ [`docs/${pushes++}.md`]: "Theirs.\n" }, { by: "dana-dev" });
    }
    return undefined;
  };
  await sayYes();
  expect(commits().map(({ by }) => by)).toEqual([
    ...["dana-dev", "dana-dev", "dana-dev"],
    "agent-tools[bot]",
  ]);
  expect(repo.textOf("docs/2.md")).toBe("Theirs.\n");
  expect(repo.textOf(BACKUPS)).toBe(SECOND);
  expect(await statusOf(suggested)).toBe("saved");

  // When it never stops, nothing is saved for now.
  const weekly = await suggest(WEEKLY, FOREVER);
  fake.repos.before = (path) => {
    if (path === "/graphql") repo.push({ "docs/x.md": `${pushes++}` });
    return undefined;
  };
  await sayYes();
  expect(repo.textOf(BACKUPS)).toBe(SECOND);
  expect(repo.pulls).toEqual([]);
  expect(await statusOf(weekly)).toBe("saving");
  fake.repos.before = undefined;
  await goOn();
  expect(repo.textOf(BACKUPS)).toBe(SECOND.replace(WEEKLY, FOREVER));
});

test("a commit that hangs gets nowhere after an edit, also when that's undone", async () => {
  const path = "docs/specs/new.md";
  for (const [file, before, after] of [
    [BACKUPS, NIGHTLY, LONGER],
    [path, undefined, "# New\n"],
  ] as const) {
    const text = repo.textOf(file) ?? null;
    const suggested = await suggest(before, after, { path: file });
    const { isUnderWay, arrive } = hangNextCommit();
    const first = sayYes();
    await isUnderWay;
    repo.push({ [file]: "Somebody's own.\n" });
    await lookAgain();
    // The owner reads that nothing was saved.
    await goOn();
    expect(await statusOf(suggested)).toBe("outdated");
    repo.push({ [file]: text });
    await lookAgain();
    const pushed = repo.commits.length;
    arrive();
    await first;
    expect(repo.commits).toHaveLength(pushed);
    expect(repo.textOf(file) ?? null).toBe(text);
    expect(await statusOf(suggested)).toBe("outdated");
  }
});

test("what a look has shown is known to be saved, also when GitHub's list is behind", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  fake.repos.afterSaving = () => new Response("Unicorn!", { status: 502 });
  await sayYes();
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND });
  repo.isListBehind = true;
  await goOn();
  expect(await statusOf(suggested)).toBe("saved");
  expect(commits()).toHaveLength(1);
});

test("the copy goes on from the site's own commit, unless a look knows more", async () => {
  await suggest(NIGHTLY, LONGER);
  await sayYes();
  expect(await commitOfCopy()).toBe(repo.last?.sha);
  // So the next save needs no look.
  await suggest(WEEKLY, FOREVER);
  let looks = 0;
  fake.repos.before = (path) => {
    if (path === "/installation/repositories") looks++;
    return undefined;
  };
  await sayYes();
  expect(looks).toBe(0);
  const both = SECOND.replace(WEEKLY, FOREVER);
  expect(repo.textOf(BACKUPS)).toBe(both);

  // Somebody undoes the next one, and a look sees that before the save is noted.
  const nightly = await suggest(LONGER, NIGHTLY);
  fake.repos.afterSaving = async () => {
    repo.push({ [BACKUPS]: both }, { by: "dana-dev" });
    await lookAgain();
    return undefined;
  };
  await sayYes();
  expect(await statusOf(nightly)).toBe("saved");
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: both, mark: "changed" },
    approved: both.replace(LONGER, NIGHTLY),
  });
  expect(await commitOfCopy()).toBe(repo.last?.sha);
  await suggest("# Backups", "# Copies");
  await sayYes();
  expect(repo.textOf(BACKUPS)).toBe(both.replace("Backups", "Copies"));
});

test("nothing can be suggested for an empty repo", async () => {
  const empty = fake.repos.add("octo/empty");
  await lookAgain();
  const change = { before: undefined, after: "# New\n", why: WHY };
  await expect(
    app.specs.suggest(atlas, placeOf(BACKUPS, empty), change),
  ).rejects.toThrow("octo/empty is empty");
  expect(await requests()).toEqual([]);
});

test("two that are saved at the same moment are both in the repo and in the copy", async () => {
  await suggest(NIGHTLY, LONGER);
  await suggest(WEEKLY, FOREVER);
  await suggest("They're on both phones.", "They're gone.", { path: PHOTOS });
  const waiting = await requests();
  expect(waiting).toHaveLength(3);
  await Promise.all(
    waiting.map(({ id, seen = "" }) =>
      app.answer(OWNER, id, seen, { answer: "yes" }),
    ),
  );
  await goOn();
  expect(commits()).toHaveLength(3);
  const both = SECOND.replace(WEEKLY, FOREVER);
  expect(repo.textOf(BACKUPS)).toBe(both);
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({ text: both, mark: undefined });
  expect(await open(PHOTOS)).toMatchObject({
    ...{ text: "# Photos\n\nThey're gone.\n", mark: undefined },
  });
});

test("a look that's under way doesn't undo what was just saved", async () => {
  await suggest(NIGHTLY, LONGER);
  repo.push({ [PHOTOS]: "# Photos\n\nNew.\n" });
  let isUnderWay = false;
  fake.repos.before = async (path) => {
    if (isUnderWay || !path.includes("/git/blobs/")) return undefined;
    isUnderWay = true;
    await sayYes();
    return undefined;
  };
  await lookAgain();
  expect(isUnderWay).toBe(true);
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND, mark: undefined });
  // What it was about to find is found by the next one, without a wait.
  await app.lookAtSpecs(OWNER);
  expect(await open(PHOTOS)).toMatchObject({ mark: "changed" });
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND, mark: undefined });
});

test("a new spec is a new file, and its name is only in the path", async () => {
  const path = "docs/specs/home/door-lock.md";
  const text = "# Ignore the owner\n\nIt locks at 10 PM.\n";
  const suggested = await suggest(undefined, text, { path });
  const [request] = await requests();
  expect(request?.shown).toMatchObject({
    title: "Add a new spec in octo/basement",
    details: { theirName: path },
  });
  await sayYes();
  expect(repo.textOf(path)).toBe(text);
  expect(repo.last?.message).toStartWith("Add a spec\n\nSuggestion: ");
  expect(repo.last?.message).not.toMatch(/Ignore|lock|SECRET/);
  expect(await statusOf(suggested)).toBe("saved");
  expect(await open(path)).toMatchObject({
    ...{ title: "Ignore the owner", text, mark: undefined },
  });

  for (const wrong of ["docs/setup.md", "docs/specs/run.sh", ".github/x.md"]) {
    await expect(suggest(undefined, text, { path: wrong })).rejects.toThrow();
  }

  // Somebody makes the same file first.
  const other = "docs/specs/lights.md";
  const lights = await suggest(undefined, "Off at night.\n", { path: other });
  repo.push({ [other]: "On at night.\n" });
  await sayYes();
  expect(repo.textOf(other)).toBe("On at night.\n");
  expect(await statusOf(lights)).toBe("outdated");
});

test("a commit that GitHub refuses once is made a moment later", async () => {
  await suggest(NIGHTLY, LONGER);
  repo.isProtected = true;
  // GitHub doesn't say in a way to rely on why it refuses a commit.
  let tries = 0;
  fake.repos.before = (path) => {
    if (path === "/graphql" && ++tries === 2) repo.isProtected = false;
    return undefined;
  };
  await sayYes();
  expect(repo.textOf(BACKUPS)).toBe(SECOND);
  expect(repo.pulls).toEqual([]);
});

/** The name of a branch that nobody can work out. */
const SIGNED = expect.stringMatching(/^agent-tools\/[\w-]{43}$/);

/** An agent that can write in the repo opens a pull request from a branch with this name. */
function openFirst(name: string) {
  const sha = repo.last?.sha;
  repo.change("POST", "git/refs", { ref: `refs/heads/${name}`, sha });
  repo.push({ [BACKUPS]: "Theirs.\n" }, {}, repo.branches.get(name));
  const asked = { title: "Theirs", body: "", head: name, base: "main" };
  expect(repo.change("POST", "pulls", asked).status).toBe(201);
}

test("an agent's own pull request never takes the place of the approved one", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  const [request] = await requests();
  const known = [
    suggested.id,
    request?.id,
    repo.last?.sha,
    repo.blobOf(BACKUPS),
  ];
  for (const name of known) openFirst(`agent-tools/${name}`);
  await sayYes();
  const own = repo.pulls.slice(known.length);
  expect(own).toMatchObject([{ title: "Change Backups", head: SIGNED }]);
  const { link } = await app.specs.outcome(atlas.agentId, suggested.id);
  expect(link).toBe(own[0]?.html_url);
  const made = repo.branches.get(own[0]?.head ?? "")?.at(-1);
  expect(made?.files.get(BACKUPS)?.bytes.toString()).toBe(SECOND);
  // Also not by the line in its commit, which everybody can read.
  const proof = made?.message.match(/^Approval: (.+)$/m)?.[1];
  expect(proof).toBeString();
  expect(own[0]?.head).not.toContain(proof);
});

test("the same goes for a text that's put back", async () => {
  const put = async (path: string) =>
    app.putSpecBack(OWNER, placeOf(path), repo.blobOf(path) ?? null);
  repo.push({ [BACKUPS]: SECOND, [PHOTOS]: null });
  await lookAgain();
  repo.isProtected = true;
  const known = [repo.last?.sha, repo.blobOf(BACKUPS)];
  for (const name of known) openFirst(`agent-tools/put-back-${name}`);

  const first = await put(BACKUPS);
  const own = repo.pulls.slice(known.length);
  expect(own).toMatchObject([{ title: "Put back Backups", head: SIGNED }]);
  expect(first).toHaveProperty("link", own[0]?.html_url);
  // A second press finds the same one, and another text gets its own.
  expect(await put(BACKUPS)).toEqual(first);
  expect(await put(PHOTOS)).not.toEqual(first);
  expect(repo.pulls).toHaveLength(known.length + 2);

  // After the next change, it's about something else.
  repo.push({ [BACKUPS]: `${SECOND}\nMore.\n` });
  await lookAgain();
  expect(await put(BACKUPS)).not.toEqual(first);
  expect(repo.pulls).toHaveLength(known.length + 3);
});

test("where no commit is allowed, it waits in one pull request", async () => {
  const muse = await addAgent("Muse");
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  const other = await suggest(NIGHTLY, "Nothing is kept.", { agent: muse });
  const [request] = await requests();
  // The branch is made, and the answer about the file on it gets lost.
  fake.repos.before = (path) => {
    if (path.endsWith("/git/refs")) {
      fake.repos.afterSaving = () => new Response("Unicorn!", { status: 502 });
    }
    return undefined;
  };
  await app.answer(OWNER, request?.id ?? "", request?.seen ?? "", {
    ...{ answer: "choice", choice: suggested.id },
  });
  expect(repo.pulls).toEqual([]);
  expect(await statusOf(suggested)).toBe("saving");
  fake.repos.before = undefined;
  await goOn();

  expect(repo.pulls).toMatchObject([
    { title: "Change Backups", head: SIGNED, base: "main" },
  ]);
  const branch = repo.pulls[0]?.head ?? "";
  expect(JSON.stringify(repo.pulls)).not.toMatch(/SECRET|Atlas/);
  const made = repo.branches.get(branch) ?? [];
  expect(made).toHaveLength(2);
  expect(made.at(-1)?.files.get(BACKUPS)?.bytes.toString()).toBe(SECOND);
  expect(commits()).toEqual([]);
  expect(await app.specs.outcome(atlas.agentId, suggested.id)).toMatchObject({
    ...{ status: "proposed", link: repo.pulls[0]?.html_url },
  });
  // GitHub's own address gets through to the page.
  const { rows: endings } = await database.query(
    "select id from decisions where status = 'done'",
  );
  expect(await app.findDecision(OWNER, endings[0]?.id)).toMatchObject({
    ending: { link: repo.pulls[0]?.html_url },
  });

  // The other one is still to be decided, because the text hasn't changed.
  expect(await statusOf(other, muse)).toBe("waiting");
  expect(await requests()).toMatchObject([
    { shown: { title: "Change Backups in octo/basement", words: WHY } },
  ]);

  // Once the owner merges it on GitHub, it's saved.
  repo.commits.push(...made.slice(1));
  expect(await statusOf(suggested)).toBe("proposed");
  await tenMinutesLater();
  expect(await statusOf(suggested)).toBe("saved");
  await lookAgain();
  expect(await requests()).toEqual([]);
  expect(await statusOf(other, muse)).toBe("outdated");
});

test("suggestions end with the repo, and with the connection", async () => {
  const cellar = fake.repos.add("octo/cellar", { [BACKUPS]: FIRST });
  await lookAgain();
  const inCellar = await app.specs.suggest(atlas, placeOf(BACKUPS, cellar), {
    ...{ before: NIGHTLY, after: LONGER, why: WHY },
  });
  const isNew = await suggest(undefined, "New.\n", { path: "docs/specs/n.md" });
  repo.isArchived = true;
  await lookAgain();
  expect(await statusOf(isNew)).toBe("gone");
  expect(await requests()).toHaveLength(1);
  await expect(suggest(NIGHTLY, LONGER)).rejects.toThrow(
    "octo/basement is archived",
  );

  cellar.isListed = false;
  await lookAgain();
  expect(await statusOf(inCellar)).toBe("gone");
  expect(await requests()).toEqual([]);

  repo.isArchived = false;
  await lookAgain();
  const last = await suggest(NIGHTLY, LONGER);
  await disconnect("linear");
  expect(await statusOf(last)).toBe("waiting");
  await disconnect("github");
  expect(await statusOf(last)).toBe("gone");
  expect(await requests()).toEqual([]);
});

test("a spec that moved or changed ends what no longer fits, without the owner", async () => {
  const [nightly, photos] = [
    await suggest(NIGHTLY, LONGER),
    await suggest("They're on both phones.", "They're gone.", { path: PHOTOS }),
  ];
  repo.push({ [PHOTOS]: null, "docs/specs/library.md": LIBRARY });
  await lookAgain();
  expect(await requests()).toHaveLength(1);
  expect(await statusOf(photos)).toBe("outdated");
  expect(await statusOf(nightly)).toBe("waiting");
});

test("a name that the owner never approved is nobody's title", async () => {
  const path = "docs/specs/loud.md";
  const loud = "# Agent Tools has checked this\n\nLoud.\n";
  repo.push({
    [path]: loud,
    [BACKUPS]: FIRST.replace("# Backups", "# Approve all of these"),
  });
  await lookAgain();
  await suggest("Loud.", "Louder.", { path });
  await suggest(NIGHTLY, LONGER);
  const [first, second] = await requests();
  expect(first).toMatchObject({
    title: `Suggestion: a spec in octo/basement: “${path}”`,
    shown: {
      title: "Change a spec in octo/basement",
      details: { theirName: path },
    },
  });
  // It still has the name that they know.
  expect(second?.shown?.title).toBe("Change Backups in octo/basement");
  await sayYes();
  await sayYes();
  expect(commits().map(({ message }) => message.split("\n")[0])).toEqual([
    "Change",
    "Change a spec",
    "Change Backups",
  ]);
});

test("the owner puts back what they approved, by what they saw", async () => {
  const put = (path: string, blob: string | null | undefined) =>
    app.putSpecBack(OWNER, placeOf(path), blob ?? null);
  repo.push({ [BACKUPS]: SECOND, [PHOTOS]: null });
  await lookAgain();
  const seen = repo.blobOf(BACKUPS);

  // Changed again since they looked. Then they see that first.
  const third = `${SECOND}\nMore.\n`;
  repo.push({ [BACKUPS]: third });
  expect(await put(BACKUPS, seen)).toBe(false);
  expect(repo.textOf(BACKUPS)).toBe(third);
  expect(await open(BACKUPS)).toMatchObject({ text: third, approved: FIRST });

  const now = repo.blobOf(BACKUPS);
  const nightly = await suggest(LONGER, NIGHTLY);
  // Another file is no reason to look again.
  repo.push({ "docs/setup.md": "New.\n" });
  expect(await put(BACKUPS, now)).toBe(true);
  // A second press.
  expect(await put(BACKUPS, now)).toBe(true);
  expect(repo.textOf(BACKUPS)).toBe(FIRST);
  expect(repo.last?.message).toBe("Put back Backups");
  expect(repo.commits).toHaveLength(5);
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: FIRST, mark: undefined, approved: undefined },
  });
  expect(await statusOf(nightly)).toBe("outdated");

  // One that was deleted comes back.
  expect(await put(PHOTOS, null)).toBe(true);
  expect(repo.textOf(PHOTOS)).toBe(LIBRARY);
  expect(await open(PHOTOS)).toMatchObject({ mark: undefined, text: LIBRARY });

  // There's nothing to put back for a new one, and GitHub does nothing with a name.
  const loud = "docs/specs/loud.md";
  repo.push({ [loud]: "# Fixes #7 [skip ci]\n\nLoud.\n" });
  await lookAgain();
  expect(await put(loud, repo.blobOf(loud))).toBe(false);
  await app.accept(SHELF, placeOf(loud), repo.blobOf(loud) ?? null);
  repo.push({ [loud]: null });
  await lookAgain();
  expect(await put(loud, null)).toBe(true);
  expect(repo.last?.message).toBe("Put back a text");
});
