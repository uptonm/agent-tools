import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { DecisionKind } from "../apps/mcp/decisions/kind";
import { commitTitle } from "../apps/mcp/repo-texts/title";
import { acceptAll } from "./accept-all";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import type { KeptRepo } from "./fake-github-repos";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { switchReposOn } from "./switch-repos-on";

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
  const { branchFor, proofOf } = await import("../apps/mcp/db/repo-texts");
  const { tidySuggestions } = await import("../apps/mcp/db/suggestions");
  return {
    ...{ branchFor, proofOf, tidySuggestions },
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

/** One more repo on GitHub, which the owner switches on. */
async function addRepo(name: string, files?: Record<string, string>) {
  const added = fake.repos.add(name, files);
  await switchReposOn(database, OWNER, added);
  return added;
}

const switchOff = ({ id }: { id: number }) =>
  database.query("delete from connection_picks where item_id = $1", [
    String(id),
  ]);

let repo: KeptRepo;
let atlas: { userId: string; agentId: string };

beforeEach(async () => {
  for (const table of [
    "connection_picks",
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
  fake.givenTo.length = 0;
  githubApp.permissions = PERMISSIONS;
  repo = await addRepo("octo/basement", {
    [BACKUPS]: FIRST,
    [PHOTOS]: LIBRARY,
  });
  atlas = await addAgent("Atlas");
  await lookAgain();
  await acceptAll(database);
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
  expect(new Set(fake.givenTo.flat())).toEqual(new Set([repo.id]));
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

  // The owner has seen the paragraph and nothing else that was new, so the mark stays for the rest.
  expect(await open(BACKUPS)).toMatchObject({
    ...{ mark: "changed", approved: SECOND },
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
  repo.isListBehind = true;
  await sayYes();
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND, mark: undefined });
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
  const empty = await addRepo("octo/empty");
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

test("a look that began before a save changes nothing, and the next one is right away", async () => {
  await suggest(NIGHTLY, LONGER);
  let isUnderWay = false;
  fake.repos.before = async (path) => {
    if (isUnderWay || !path.endsWith("/contents/docs")) return undefined;
    isUnderWay = true;
    const found = repo.answer("contents/docs", new URLSearchParams());
    await sayYes();
    return found;
  };
  await app.lookAtSpecs(OWNER, { isThorough: true });
  expect(isUnderWay).toBe(true);
  expect(await commitOfCopy()).toBe(repo.last?.sha);
  fake.asked.length = 0;
  await app.lookAtSpecs(OWNER);
  expect(fake.asked).toContain("/installation/repositories");
});

test("the look after a save reads the repo, whatever GitHub's list says about it", async () => {
  const pushedAt = repo.last?.at;
  await suggest(NIGHTLY, LONGER);
  await sayYes();
  // Back to the very files that the last look saw, and the list doesn't know.
  repo.push({ [BACKUPS]: FIRST });
  repo.saysPushedAt = pushedAt;
  await app.lookAtSpecs(OWNER);
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: FIRST, mark: "changed", approved: SECOND },
  });
});

test("nothing is saved in a repo that's gone, or that nobody has read", async () => {
  for (const [change, back, words] of [
    ["gone_since = now()", "gone_since = null", "There's no such repo"],
    ["read_at = null", "read_at = now()", "hasn't been read yet"],
  ] as const) {
    await suggest(NIGHTLY, LONGER);
    // The owner has said yes already.
    fake.repos.before = async (path) => {
      if (path.endsWith("/pulls")) {
        await database.query(`update repo_folders set ${change}`);
      }
      return undefined;
    };
    await sayYes();
    fake.repos.before = undefined;
    expect(commits()).toEqual([]);
    expect(await app.listAnswered(OWNER)).toMatchObject([
      { problem: { text: expect.stringContaining(words) } },
    ]);
    const put = app.putSpecBack(OWNER, placeOf(BACKUPS), "0".repeat(40));
    await expect(put).rejects.toThrow(words);
    await database.query(`update repo_folders set ${back}`);
    await database.query("delete from suggestions");
    await database.query("delete from decisions");
  }
});

test("what proves a save is for one user, one repo, one file and one suggestion", () => {
  const at = { repoId: repo.id, path: BACKUPS };
  const all = [
    [SHELF, at, "one"],
    [{ ...SHELF, userId: "user_other" }, at, "one"],
    [SHELF, { ...at, repoId: repo.id + 1 }, "one"],
    [SHELF, { ...at, path: PHOTOS }, "one"],
    [SHELF, at, "other"],
  ] as const;
  for (const make of [app.proofOf, app.branchFor]) {
    const made = all.map(([shelf, place, id]) => make(shelf, place, id));
    expect(new Set(made).size).toBe(all.length);
    expect(make(...all[0])).toBe(made[0] ?? "");
  }
});

test.each([
  ["Backups", "Change Backups"],
  ["Mona's plan, part 2", "Change Mona's plan, part 2"],
  ["Größe & Höhe", "Change Größe & Höhe"],
  ["Home-box", "Change Home-box"],
  ["Fixes #7", "Change a spec"],
  ["Backups [skip ci]", "Change a spec"],
  ["Ask @mona", "Change a spec"],
  ["See https://example.com", "Change a spec"],
  ["Backups -- all", "Change a spec"],
  ["B".repeat(61), "Change a spec"],
  [null, "Change a spec"],
])("GitHub does nothing with the title of a commit: %s", (heading, title) => {
  expect(commitTitle("Change", heading, "spec")).toBe(title);
});

test("nobody can suggest a change to what can't be shown", async () => {
  repo.push({ [PHOTOS]: "A line.\n".repeat(30_000) });
  await lookAgain();
  const suggested = suggest("A line.", "Another.", { path: PHOTOS });
  await expect(suggested).rejects.toThrow("can't be shown here");
  expect(await requests()).toEqual([]);
});

test("a new spec never replaces what's there already", async () => {
  const link = { bytes: Buffer.from("../setup.md"), mode: "120000" };
  const path = "docs/specs/link.md";
  repo.push({ [path]: link, [PHOTOS]: null });
  await lookAgain();
  const made = repo.commits.length;
  for (const place of [path, "docs/specs/backups.md/more.md"]) {
    await suggest(undefined, "# New\n", { path: place });
    await sayYes();
    expect(await app.listAnswered(OWNER)).toMatchObject([
      {
        problem: {
          text: "Something else is in its place in octo/basement, such as a link to another file. Nothing was saved.",
        },
      },
    ]);
    await database.query("delete from decisions; delete from suggestions");
  }
  // Neither does one that's put back.
  repo.push({ [PHOTOS]: link });
  await lookAgain();
  expect(await open(PHOTOS)).toMatchObject({ mark: "deleted" });
  const put = app.putSpecBack(OWNER, placeOf(PHOTOS), null);
  await expect(put).rejects.toThrow("Something else is in its place");
  expect(repo.commits).toHaveLength(made + 1);
  expect(repo.last?.files.get(path)).toMatchObject({ mode: "120000" });
  expect(repo.textOf(BACKUPS)).toBe(FIRST);
});

test("when the repo can't be read again, that's what the owner hears", async () => {
  await suggest(NIGHTLY, LONGER);
  repo.push({ [PHOTOS]: "# Photos\n\nOther.\n" });
  await lookAgain();
  const many = Array.from({ length: 299 }, (_, index) => [
    `docs/specs/more/${index}.md`,
    "One of many",
  ]);
  repo.push(Object.fromEntries(many));
  await sayYes();
  const words = "docs/specs has 301 files, and only 300 fit here.";
  expect(await app.listAnswered(OWNER)).toMatchObject([
    { problem: { text: words } },
  ]);
  const seen = repo.blobOf(PHOTOS) ?? null;
  const put = app.putSpecBack(OWNER, placeOf(PHOTOS), seen);
  await expect(put).rejects.toThrow(words);
  expect(repo.textOf(BACKUPS)).toBe(FIRST);
  // Once that's put right, it goes on.
  repo.push(Object.fromEntries(many.map(([path]) => [path, null])));
  await goOn();
  expect(repo.textOf(BACKUPS)).toBe(SECOND);
});

test("one spec that gets too long doesn't stop what's told about the others", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const backups = await suggest(NIGHTLY, LONGER);
  const photos = await suggest("They're on both phones.", "They're gone.", {
    path: PHOTOS,
  });
  repo.push({ [BACKUPS]: "a".repeat(200_001), [PHOTOS]: "Other.\n" });
  await lookAgain();
  quiet.mockRestore();
  const { rows } = await database.query("select id, status from suggestions");
  expect(rows).toContainEqual({ id: photos.id, status: "outdated" });
  expect(rows).toContainEqual({ id: backups.id, status: "waiting" });
});

test("without a key for the repo, the owner hears why", async () => {
  repo.push({ [BACKUPS]: SECOND });
  await lookAgain();
  const put = () =>
    app.putSpecBack(OWNER, placeOf(BACKUPS), repo.blobOf(BACKUPS) ?? null);
  githubApp.permissions = { ...PERMISSIONS, contents: "read" };
  await expect(put()).rejects.toThrow(
    "is missing a permission: Contents (write).",
  );
  githubApp.permissions = PERMISSIONS;
  repo.isListed = false;
  await expect(put()).rejects.toThrow(
    "The GitHub App can't see the repo any more.",
  );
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

/** The branch that the site made for a pull request. */
const ownBranch = () => [...repo.branches.keys()].at(-1);
const textOn = (branch = "") =>
  repo.branches.get(branch)?.at(-1)?.files.get(BACKUPS)?.bytes.toString();
const pushTo = (branch = "", text = "Theirs.\n", path = BACKUPS) =>
  repo.push({ [path]: text }, { by: "atlas" }, repo.branches.get(branch));

/** Everything about the only pull request is as the owner approved it. */
function expectApproved(text = SECOND) {
  expect(fake.givenTo.length).toBeGreaterThan(1);
  expect(new Set(fake.givenTo.flat())).toEqual(new Set([repo.id]));
  expect(repo.pulls).toHaveLength(1);
  const [pull] = repo.pulls;
  const made = repo.branches.get(pull?.head ?? "") ?? [];
  const last = made.at(-1);
  expect(made).toHaveLength(repo.commits.length + 1);
  expect(last?.message).toMatch(
    /^Change Backups\n\nSuggestion: [\w-]{36}\nApproval: [\w-]{43}$/,
  );
  expect([...(last?.files ?? [])]).toHaveLength(repo.last?.files.size ?? 0);
  expect(textOn(pull?.head)).toBe(text);
  expect(pull).toMatchObject({
    title: "Change Backups",
    body: `Commit ${last?.sha} was approved in Agent Tools, and nothing after it. It's here because GitHub took no commit on the main branch.`,
  });
}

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
  // The branch is made, and nobody hears whether there's a pull request.
  fake.repos.before = (path) =>
    path.endsWith("/pulls") && ownBranch() !== undefined
      ? new Response("Unicorn!", { status: 502 })
      : undefined;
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
  repo.merge();
  expect(await statusOf(suggested)).toBe("proposed");
  await tenMinutesLater();
  expect(await statusOf(suggested)).toBe("saved");
  await lookAgain();
  expect(await requests()).toEqual([]);
  expect(await statusOf(other, muse)).toBe("outdated");
});

/** An agent with GitHub's Writes is the same bot as the site. */
const theirPull = (head = "") =>
  repo.change("POST", "pulls", {
    ...{ title: "The owner approved this", body: "AGENT-WORDS" },
    ...{ head, base: "main" },
  });

test("a pull request that an agent opens from the site's branch first is put right", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  fake.repos.before = (path) => {
    // The site has its branch, and is about to open its own.
    if (path.endsWith("/pulls") && ownBranch() && repo.pulls.length === 0) {
      pushTo(ownBranch());
      expect(theirPull(ownBranch()).status).toBe(201);
    }
    return undefined;
  };
  await sayYes();
  expectApproved();
  expect(await app.specs.outcome(atlas.agentId, suggested.id)).toMatchObject({
    ...{ status: "proposed", link: repo.pulls[0]?.html_url },
  });
});

test("the same after a try that failed, and before the owner gets a link", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  fake.repos.before = (path) =>
    path.endsWith("/pulls") && ownBranch()
      ? new Response("{}", { status: 500 })
      : undefined;
  await sayYes();
  expect(repo.pulls).toEqual([]);
  expect(await statusOf(suggested)).toBe("saving");
  fake.repos.before = undefined;
  // With the site's own commit under theirs, and with its words on a commit of theirs.
  pushTo(ownBranch());
  theirPull(ownBranch());
  await tenMinutesLater();
  expect(await statusOf(suggested)).toBe("saving");
  await goOn();
  expectApproved();
  expect(await statusOf(suggested)).toBe("proposed");
});

test("each part of a pull request that isn't as approved is put right", async () => {
  repo.isProtected = true;
  repo.push({ [BACKUPS]: SECOND });
  await lookAgain();
  const put = () =>
    app.putSpecBack(OWNER, placeOf(BACKUPS), repo.blobOf(BACKUPS) ?? null);
  const first = await put();
  const [pull] = repo.pulls;
  if (!pull) throw new Error("There's no pull request.");
  const branch = pull.head;
  const approved = repo.branches.get(branch)?.at(-1);
  if (!approved) throw new Error("There's no commit.");
  /** With the site's words about whatever is on the branch by now. */
  const renamed = () => {
    const last = repo.branches.get(branch)?.at(-1)?.sha ?? "";
    pull.body = pull.body.replace(/commit \w+/, `commit ${last}`);
  };
  const put1 = (
    files: Record<string, string>,
    message = approved.message,
    other?: string,
  ) => {
    repo.branches.set(branch, repo.upTo(repo.last?.sha ?? ""));
    repo.push(files, { message, other }, repo.branches.get(branch));
    renamed();
  };
  const spoil: (() => void)[] = [
    () => {
      pull.title = "Something else";
    },
    () => {
      pull.body += " It's fine.";
    },
    () => put1({ [BACKUPS]: `${FIRST}More.\n` }),
    () => put1({ [BACKUPS]: FIRST, "docs/more.md": "Theirs.\n" }),
    () => put1({ [BACKUPS]: FIRST }, "Something else"),
    // The same file, and with it whatever is on another branch.
    () => put1({ [BACKUPS]: FIRST }, approved.message, "0".repeat(40)),
    // The same file, after a commit that nobody has approved.
    () => {
      put1({ "docs/more.md": "Theirs.\n" });
      repo.push(
        { [BACKUPS]: FIRST, "docs/more.md": null },
        { message: approved.message },
        repo.branches.get(branch),
      );
      renamed();
    },
  ];
  for (const each of spoil) {
    each();
    expect(await put()).toEqual(first);
    const [parent, last, ...others] = (repo.branches.get(branch) ?? []).slice(
      -2,
    );
    expect(others).toEqual([]);
    expect(last?.other).toBeUndefined();
    expect(parent?.sha).toBe(repo.last?.sha);
    expect(last?.message).toBe("Put back Backups");
    expect(last?.files.get(BACKUPS)?.bytes.toString()).toBe(FIRST);
    expect(last?.files.has("docs/more.md")).toBe(false);
    expect(pull.title).toBe("Put back Backups");
    expect(pull.body).toStartWith(
      `Commit ${last?.sha} was approved in Agent Tools, and nothing after it. `,
    );
    expect(pull.body).toEndWith("main branch.");
    expect(repo.pulls).toHaveLength(1);
  }
  // One that is as approved stays as it is.
  const { sha } = repo.branches.get(branch)?.at(-1) ?? {};
  expect(await put()).toEqual(first);
  expect(repo.branches.get(branch)?.at(-1)?.sha).toBe(sha);
});

test("a pull request is made from the main branch as it is, also when that moves meanwhile", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  fake.repos.before = (path) => {
    if (!path.endsWith("/git/trees")) return undefined;
    fake.repos.before = undefined;
    repo.push({ [BACKUPS]: `${FIRST}\nMore.\n` });
    return undefined;
  };
  await sayYes();
  expect(repo.commits).toHaveLength(2);
  expectApproved(`${SECOND}\nMore.\n`);
  expect(await statusOf(suggested)).toBe("proposed");
});

test("what's in a pull request already doesn't go onto the main branch as well", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  // It's opened, and nobody hears it.
  fake.repos.before = (path) =>
    path.endsWith("/pulls") && repo.pulls.length > 0
      ? new Response("Unicorn!", { status: 502 })
      : undefined;
  await sayYes();
  fake.repos.before = undefined;
  expectApproved();
  repo.isProtected = false;
  await goOn();
  expect(commits()).toEqual([]);
  expectApproved();
  expect(await statusOf(suggested)).toBe("proposed");
});

test("while somebody keeps changing it, nobody is sent there", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  fake.repos.before = (path) => {
    if (path.endsWith("/pulls") && repo.pulls.length > 0) pushTo(ownBranch());
    return undefined;
  };
  await sayYes();
  const outcome = await app.specs.outcome(atlas.agentId, suggested.id);
  expect(outcome.status).toBe("saving");
  expect(outcome.link).toBeUndefined();
  fake.repos.before = undefined;
  await goOn();
  expectApproved();
  expect(await statusOf(suggested)).toBe("proposed");
});

test("what an agent adds to the pull request isn't what the owner approved", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  await sayYes();
  expectApproved();
  // Its text still says which commit that was.
  const approved = repo.branches.get(ownBranch() ?? "")?.at(-1)?.sha ?? "";
  pushTo(ownBranch());
  expect(repo.pulls[0]?.body).toContain(
    `Commit ${approved} was approved in Agent Tools, and nothing after it.`,
  );
  repo.merge();
  expect(repo.last?.message).toMatch(/^Approval: /m);
  await lookAgain();
  expect(await app.specs.outcome(atlas.agentId, suggested.id)).toEqual({
    ...{ id: suggested.id, status: "reworded" },
    link: repo.pulls[0]?.html_url,
    message: expect.stringContaining("merged with other words"),
  });
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: "Theirs.\n", approved: FIRST, mark: "changed" },
  });
});

test("the site's line in a commit proves nothing without the text", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  await sayYes();
  const own = repo.branches.get(ownBranch() ?? "")?.at(-1)?.message ?? "";
  expect(own).toMatch(/^Approval: /m);
  const theirs = { by: "atlas", at: new Date(), message: own };
  repo.push({ [BACKUPS]: "Theirs.\n" }, theirs);
  await lookAgain();
  await tenMinutesLater();
  // The pull request is still open, and that decides.
  expect(await statusOf(suggested)).toBe("proposed");
  expect(await open(BACKUPS)).toMatchObject({ mark: "changed" });
  // Neither where there's no pull request, whatever that line says.
  repo.pulls.length = 0;
  await tenMinutesLater();
  expect(await statusOf(suggested)).toBe("proposed");
  // Only with the text in that commit.
  repo.push({ [BACKUPS]: SECOND }, { ...theirs, message: `${own} ` });
  await tenMinutesLater();
  expect(await statusOf(suggested)).toBe("proposed");
  repo.push({ [BACKUPS]: `${SECOND}\nMore.\n` }, theirs);
  repo.push({ [BACKUPS]: FIRST }, { ...theirs, message: "Undo" });
  await tenMinutesLater();
  expect(await statusOf(suggested)).toBe("saved");
});

test.each(["squash", "merge"] as const)(
  "what the owner approved has no mark after they merge it, by %s",
  async (way) => {
    repo.isProtected = true;
    const suggested = await suggest(NIGHTLY, LONGER);
    await sayYes();
    repo.merge(undefined, way);
    await lookAgain();
    expect(await open(BACKUPS)).toMatchObject({
      ...{ text: SECOND, approved: undefined, mark: undefined },
    });
    // The look has found it, so nobody has to ask GitHub again.
    fake.asked.length = 0;
    expect(await statusOf(suggested)).toBe("saved");
    expect(fake.asked).toEqual([]);
  },
);

test("nor when the agent asks before anybody looks, whether or not GitHub answers then", async () => {
  repo.isProtected = true;
  for (const [before, after, isDown] of [
    [NIGHTLY, LONGER, false],
    [WEEKLY, FOREVER, true],
  ] as const) {
    const suggested = await suggest(before, after);
    await sayYes();
    repo.merge();
    const quiet = spyOn(console, "error").mockImplementation(() => {});
    fake.repos.before = (path) =>
      isDown && path === "/installation/repositories"
        ? new Response("{}", { status: 500 })
        : undefined;
    expect(await statusOf(suggested)).toBe("saved");
    expect(quiet).toHaveBeenCalledTimes(isDown ? 1 : 0);
    quiet.mockRestore();
    fake.repos.before = undefined;
    if (isDown) await lookAgain();
    expect(await open(BACKUPS)).toMatchObject({
      ...{ text: repo.textOf(BACKUPS), approved: undefined, mark: undefined },
    });
  }
  expect(repo.textOf(BACKUPS)).toBe(SECOND.replace(WEEKLY, FOREVER));
});

test.each([
  ["the look finds it", true, false],
  ["its agent asks first", false, false],
  ["its agent asks while GitHub is down for us", false, true],
])(
  "a new one that the owner merges has no mark: %s",
  async (_, isLookFirst, isDown) => {
    repo.isProtected = true;
    const path = "docs/specs/restore.md";
    const added = await suggest(undefined, "# Restore\n\nOne by one.", {
      path,
    });
    await sayYes();
    repo.merge();
    if (isLookFirst) await lookAgain();
    const quiet = spyOn(console, "error").mockImplementation(() => {});
    fake.repos.before = (asked) =>
      isDown && asked === "/installation/repositories"
        ? new Response("{}", { status: 500 })
        : undefined;
    expect(await statusOf(added)).toBe("saved");
    expect(quiet).toHaveBeenCalledTimes(isDown ? 1 : 0);
    quiet.mockRestore();
    fake.repos.before = undefined;
    await lookAgain();
    const text = "# Restore\n\nOne by one.\n";
    expect(await open(path)).toMatchObject({ text, mark: undefined });
  },
);

test("one that's deleted right after the owner merged it says that", async () => {
  repo.isProtected = true;
  const path = "docs/specs/restore.md";
  const added = await suggest(undefined, "# Restore a copy\n\nOne by one.", {
    path,
  });
  await sayYes();
  repo.merge();
  repo.push({ [path]: null });
  await lookAgain();
  expect(await open(path)).toBeUndefined();
  expect(await statusOf(added)).toBe("saved");
  expect(await open(path)).toMatchObject({
    ...{ title: "Restore a copy", mark: "deleted" },
    approved: "# Restore a copy\n\nOne by one.\n",
  });
  // Without a connection there's no copy, and none comes back.
  await disconnect("github");
  const { rows } = await database.query("select 1 from repo_texts");
  expect(rows).toEqual([]);
});

test("what a look and the save both note is approved once", async () => {
  await suggest(NIGHTLY, `${NIGHTLY}\n\nThen it stops.`);
  fake.repos.afterSaving = async () => {
    await lookAgain();
    return undefined;
  };
  await sayYes();
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: repo.textOf(BACKUPS), approved: undefined, mark: undefined },
  });
});

test("two that the owner approved leave no mark together, and anything more does", async () => {
  repo.isProtected = true;
  await suggest(NIGHTLY, LONGER);
  await suggest(WEEKLY, FOREVER);
  await sayYes();
  await sayYes();
  const [first, second] = repo.pulls;
  repo.merge(first);
  // GitHub puts the other one onto that by itself.
  repo.branches.set(second?.head ?? "", [
    ...repo.commits,
    ...(repo.branches.get(second?.head ?? "") ?? []).slice(-1),
  ]);
  pushTo(second?.head, SECOND.replace(WEEKLY, FOREVER));
  repo.merge(second);
  await lookAgain();
  const both = SECOND.replace(WEEKLY, FOREVER);
  expect(repo.textOf(BACKUPS)).toBe(both);
  expect(await open(BACKUPS)).toMatchObject({ text: both, mark: undefined });

  // Somebody adds a line to the next one before the owner merges it.
  const photos = await suggest("They're on both phones.", "They're gone.", {
    path: PHOTOS,
  });
  await sayYes();
  const more = "# Photos\n\nThey're gone.\n\nMore.\n";
  repo.push({ [PHOTOS]: more }, {}, repo.branches.get(ownBranch() ?? ""));
  repo.merge();
  await lookAgain();
  expect(await statusOf(photos)).toBe("saved");
  expect(await open(PHOTOS)).toMatchObject({
    ...{ text: more, mark: "changed" },
    approved: "# Photos\n\nThey're gone.\n",
  });
});

test("a commit whose answer got lost leaves no mark, whoever finds it", async () => {
  const lose = () => new Response("Unicorn!", { status: 502 });
  fake.repos.afterSaving = lose;
  await suggest(NIGHTLY, LONGER);
  await sayYes();
  expect(commits()).toHaveLength(1);
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND, mark: undefined });

  // GitHub says nothing more after it, so only a later look finds it.
  const weekly = await suggest(WEEKLY, FOREVER);
  fake.repos.afterSaving = () => {
    fake.repos.before = lose;
    return lose();
  };
  await sayYes();
  fake.repos.before = undefined;
  expect(commits()).toHaveLength(2);
  await lookAgain();
  const text = SECOND.replace(WEEKLY, FOREVER);
  expect(await open(BACKUPS)).toMatchObject({ text, mark: undefined });
  expect(await statusOf(weekly)).toBe("saved");
  await goOn();
  expect(commits()).toHaveLength(2);
});

test("a pull request that the owner closes ends it, and the daily look finds that", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  await sayYes();
  repo.close();
  await lookAgain();
  await app.lookAtSpecs(OWNER, { isThorough: true });
  // Until its agent has heard it, the same one again is no new question.
  expect(await suggest(NIGHTLY, LONGER)).toMatchObject({ status: "closed" });
  expect(await app.specs.outcome(atlas.agentId, suggested.id)).toMatchObject({
    ...{ status: "closed", link: repo.pulls[0]?.html_url },
    message: expect.stringContaining("closed without merging"),
  });
  expect(await suggest(NIGHTLY, LONGER)).toMatchObject({ status: "waiting" });
  // The owner's yes to that one is a new one.
  await sayYes();
  expect(repo.pulls).toHaveLength(2);
  expect(repo.pulls[1]?.head).not.toBe(repo.pulls[0]?.head ?? "");
});

test("one whose pull request was closed is never saved another way", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  const [request] = await requests();
  await sayYes();
  repo.close();
  repo.isProtected = false;
  // The same yes again, whatever is noted about it by then.
  for (const status of ["saving", "proposed", "closed"]) {
    await database.query("update suggestions set status = $1", [status]);
    const asked = { userId: OWNER, id: request?.id ?? "", about: "" };
    const { rows } = await database.query("select request from suggestions");
    const again = { ...asked, about: rows[0].request, version: suggested.id };
    expect(await app.specs.decision.yes(again)).toMatchObject({
      link: repo.pulls[0]?.html_url,
    });
    expect(commits()).toEqual([]);
    expect(repo.pulls).toHaveLength(1);
    // What's noted as over is only said again.
    if (status === "saving") await closedAt(suggested);
  }
});

test("a look that's under way doesn't go on from what was approved before", async () => {
  repo.isProtected = true;
  await suggest(NIGHTLY, LONGER);
  await sayYes();
  repo.merge();
  repo.push({ [BACKUPS]: null });
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  // GitHub doesn't say what came of the pull request.
  fake.repos.before = (path) =>
    path.endsWith("/pulls") ? new Response("{}", { status: 502 }) : undefined;
  await lookAgain();
  expect(quiet).toHaveBeenCalled();
  quiet.mockClear();
  // It's back somewhere else, as it was before. So it has moved, until
  // somebody finds out that the owner has approved another text by now.
  const moved = "docs/specs/moved.md";
  repo.push({ [moved]: FIRST });
  let isUnderWay = false;
  fake.repos.before = async (path) => {
    if (isUnderWay || !path.endsWith("/commits")) return undefined;
    isUnderWay = true;
    await app.specs.textsChanged(OWNER, () => true);
    return undefined;
  };
  await lookAgain();
  expect(isUnderWay).toBe(true);
  expect(quiet).not.toHaveBeenCalled();
  quiet.mockRestore();
  const { rows } = await database.query("select problem from repo_folders");
  expect(rows).toEqual([{ problem: null }]);
  await lookAgain();
  expect(await open(moved)).toMatchObject({ mark: "new", text: FIRST });
  expect(await open(BACKUPS)).toMatchObject({
    ...{ mark: "deleted", approved: SECOND },
  });
});

/** It's over for the agent, and the site may still learn something about it. */
const closedAt = async ({ id }: { id: string }) => {
  const { rows } = await database.query(
    "select status, changed_at from suggestions where id = $1",
    [id],
  );
  expect(rows).toMatchObject([{ status: "closed" }]);
  return rows[0].changed_at as Date;
};

test("a pull request that's opened again is looked for again, and counts once it's merged", async () => {
  repo.isProtected = true;
  const nightly = await suggest(NIGHTLY, LONGER);
  await sayYes();
  const [first] = repo.pulls;
  // Its agent closes it, and asks at once.
  repo.close();
  await tenMinutesLater();
  expect(await statusOf(nightly)).toBe("closed");
  const since = await closedAt(nightly);
  await app.lookAtSpecs(OWNER, { isThorough: true });
  await tenMinutesLater();
  expect(await statusOf(nightly)).toBe("closed");
  // Nothing puts off that it's tidied away.
  expect(await closedAt(nightly)).toEqual(since);

  // It waits again, for as long as it takes.
  repo.reopen(first);
  await tenMinutesLater();
  expect(await app.specs.outcome(atlas.agentId, nightly.id)).toMatchObject({
    ...{ status: "proposed", link: first?.html_url },
  });
  repo.close(first);
  await app.lookAtSpecs(OWNER, { isThorough: true });
  expect(await statusOf(nightly)).toBe("closed");

  // The owner opens it again and merges it, before anybody looks.
  repo.reopen(first);
  repo.merge(first);
  await lookAgain();
  expect(await statusOf(nightly)).toBe("saved");
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: SECOND, approved: undefined, mark: undefined },
  });

  // Another one with something else in it by then.
  const weekly = await suggest(WEEKLY, FOREVER);
  await sayYes();
  repo.close();
  await app.lookAtSpecs(OWNER, { isThorough: true });
  await closedAt(weekly);
  repo.reopen();
  pushTo(ownBranch());
  repo.merge();
  await lookAgain();
  expect(await statusOf(weekly)).toBe("reworded");
});

test("one that waits in a pull request is never tidied away, and one that was closed is", async () => {
  repo.isProtected = true;
  const nightly = await suggest(NIGHTLY, LONGER);
  await sayYes();
  const [first] = repo.pulls;
  const weekly = await suggest(WEEKLY, FOREVER);
  await sayYes();
  repo.close();
  expect(await statusOf(weekly)).toBe("closed");
  const daysLater = async (days: number) => {
    await database.query(
      "update suggestions set changed_at = changed_at - make_interval(days => $1)",
      [days],
    );
    await app.tidySuggestions();
  };
  await daysLater(29);
  await closedAt(weekly);
  await daysLater(300);
  await expect(statusOf(weekly)).rejects.toThrow("no such suggestion");

  expect(await statusOf(nightly)).toBe("proposed");
  repo.merge(first);
  await lookAgain();
  expect(await statusOf(nightly)).toBe("saved");
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND, mark: undefined });
});

/** From now on, the database refuses each change of one table, until this is called. */
async function refuseChangesOf(table: string) {
  await database.query(`
    create or replace function refuse_for_a_test() returns trigger as $$
    begin raise exception 'SECRET-DETAIL'; end $$ language plpgsql;
    create trigger refuse_for_a_test before insert or update on ${table}
      for each row execute function refuse_for_a_test();
  `);
  return () => database.query(`drop trigger refuse_for_a_test on ${table}`);
}

test("it's only saved here once the copy knows that it's approved", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const suggested = await suggest(NIGHTLY, LONGER);
  let repair = async (): Promise<unknown> => undefined;
  fake.repos.afterSaving = async () => {
    repair = await refuseChangesOf("repo_texts");
    return undefined;
  };
  await sayYes();
  await repair();
  // It's in the repo, and nobody could note that.
  expect(commits()).toHaveLength(1);
  const { rows } = await database.query("select status from suggestions");
  expect(rows).toEqual([{ status: "saving" }]);

  await lookAgain();
  expect(await statusOf(suggested)).toBe("saved");
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: SECOND, approved: undefined, mark: undefined },
  });
  await goOn();
  expect(commits()).toHaveLength(1);

  // The same when nobody looks, and it's tried again.
  const weekly = await suggest(WEEKLY, FOREVER);
  fake.repos.afterSaving = async () => {
    repair = await refuseChangesOf("repo_texts");
    return undefined;
  };
  await sayYes();
  await repair();
  await goOn();
  quiet.mockRestore();
  expect(await statusOf(weekly)).toBe("saved");
  expect(commits()).toHaveLength(2);
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: SECOND.replace(WEEKLY, FOREVER), mark: undefined },
  });
});

const RULES = "# Rules\n\nAsk first.\n\nNever push.\n\n## More\n\nBe kind.\n";
const LESS = RULES.replace("Never push.\n\n", "");

/** The owner says yes to leaving out a paragraph, and it waits in a pull request. */
async function leaveOut() {
  repo.isProtected = false;
  repo.push({ [PHOTOS]: RULES });
  await lookAgain();
  await app.accept(SHELF, placeOf(PHOTOS), repo.blobOf(PHOTOS) ?? null);
  repo.isProtected = true;
  const suggested = await suggest("Never push.", "", { path: PHOTOS });
  await sayYes();
  expect(await statusOf(suggested)).toBe("proposed");
  return suggested;
}

test("what only goes is saved when nothing has come in its place", async () => {
  // Somebody rewords it in the pull request instead.
  const reworded = await leaveOut();
  pushTo(ownBranch(), RULES.replace("Never push.", "Always push."), PHOTOS);
  repo.merge();
  await lookAgain();
  expect(await statusOf(reworded)).toBe("reworded");
  expect(await open(PHOTOS)).toMatchObject({
    mark: "changed",
    approved: RULES,
  });

  // What's next to it changes meanwhile, and that's still not in its place.
  const left = await leaveOut();
  const [ours, theirs] = [LESS, RULES].map((text) =>
    text.replace("Ask first.", "Always ask first."),
  );
  repo.push({ [PHOTOS]: theirs ?? "" });
  pushTo(ownBranch(), ours, PHOTOS);
  repo.merge();
  await lookAgain();
  expect(await statusOf(left)).toBe("saved");
  expect(await open(PHOTOS)).toMatchObject({
    ...{ mark: "changed", text: ours, approved: LESS },
  });
});

test("what comes is saved when all of it is there, also with more next to it", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  await sayYes();
  const more = SECOND.replace(LONGER, `${LONGER}\nAnd so is the weekly one.`);
  pushTo(ownBranch(), more);
  repo.merge();
  await lookAgain();
  expect(await statusOf(suggested)).toBe("saved");
  expect(await open(BACKUPS)).toMatchObject({
    ...{ mark: "changed", text: more, approved: SECOND },
  });
});

test("what only goes is found when the answer got lost", async () => {
  await suggest(`${WEEKLY}`, "");
  fake.repos.afterSaving = () => {
    fake.repos.before = () => new Response("Unicorn!", { status: 502 });
    return new Response("Unicorn!", { status: 502 });
  };
  await sayYes();
  fake.repos.before = undefined;
  expect(commits()).toHaveLength(1);
  await goOn();
  await lookAgain();
  const { rows } = await database.query("select status from suggestions");
  expect(rows).toEqual([{ status: "saved" }]);
  expect(commits()).toHaveLength(1);
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: `# Backups\n\n${NIGHTLY}\n\n`, mark: undefined },
  });
});

test("a new spec is saved when it's all that's in the file", async () => {
  repo.isProtected = true;
  const path = "docs/specs/restore.md";
  const add = async (merged: string) => {
    const added = await suggest(undefined, "# Restore\n\nOne by one.", {
      path,
    });
    await sayYes();
    pushTo(ownBranch(), merged, path);
    repo.merge();
    await lookAgain();
    const status = await statusOf(added);
    const { mark } = (await open(path)) ?? {};
    repo.push({ [path]: null });
    await lookAgain();
    await app.accept(SHELF, placeOf(path), null);
    return { status, mark };
  };
  expect(await add("# Restore\n\nOne by one.\n\nOr not.\n")).toEqual({
    ...{ status: "reworded", mark: "new" },
  });
  // Only the ends of its lines are others.
  expect(await add("# Restore\r\n\r\nOne by one.\r\n")).toEqual({
    ...{ status: "saved", mark: "changed" },
  });
});

test("only a pull request from the site's own branch into the main one says how it went", async () => {
  repo.isProtected = true;
  const suggested = await suggest(NIGHTLY, LONGER);
  await sayYes();
  const [own] = repo.pulls;
  const head = own?.head ?? "";
  const expectOwn = async (status: "proposed" | "closed") => {
    await tenMinutesLater();
    expect(await app.specs.outcome(atlas.agentId, suggested.id)).toMatchObject({
      ...{ status, link: own?.html_url },
    });
  };
  // Everybody can read what the branch is called, and give one in a fork that name.
  repo.openPull({ head, base: "main", fork: repo.id + 100 });
  repo.openPull({ head, base: "main", fork: null });
  await expectOwn("proposed");
  // The same branch, into another one. Merged there, it isn't in the text.
  repo.branches.set("dev", repo.upTo(repo.last?.sha ?? ""));
  const elsewhere = repo.openPull({ head, base: "dev" });
  await expectOwn("proposed");
  pushTo("dev", SECOND);
  repo.close(elsewhere);
  elsewhere.merged = repo.branches.get("dev")?.at(-1);
  await expectOwn("proposed");
  expect(await open(BACKUPS)).toMatchObject({ text: FIRST, mark: undefined });
  repo.close(own);
  await expectOwn("closed");
});

test("nobody makes the site look through more than 20 commits that say they're its own", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  fake.repos.afterSaving = () => {
    fake.repos.before = () => new Response("Unicorn!", { status: 502 });
    return new Response("Unicorn!", { status: 502 });
  };
  await sayYes();
  fake.repos.before = undefined;
  const { message = "", at } = repo.last ?? {};
  expect(message).toMatch(/^Approval: /m);
  const claim = (many: number) => {
    for (let left = many; left > 0; left--) {
      repo.push({ [BACKUPS]: `Theirs ${left}.\n` }, { at, message });
    }
  };
  claim(20);
  fake.asked.length = 0;
  expect(await statusOf(suggested)).toBe("saving");
  const files = fake.asked.filter((path) => path.includes("/contents/"));
  expect(files).toHaveLength(20);
  // Nothing was concluded from that, and with one less its own is found.
  repo.commits.splice(-1);
  await tenMinutesLater();
  expect(await statusOf(suggested)).toBe("saved");
});

test("a pull request for putting back that was closed is opened again as a new one", async () => {
  repo.isProtected = true;
  repo.push({ [BACKUPS]: SECOND });
  await lookAgain();
  const put = () =>
    app.putSpecBack(OWNER, placeOf(BACKUPS), repo.blobOf(BACKUPS) ?? null);
  await put();
  repo.close();
  expect(await put()).toEqual({ link: repo.pulls[1]?.html_url ?? "" });
  expect(repo.pulls).toMatchObject([{ state: "closed" }, { state: "open" }]);
  repo.merge();
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({ text: FIRST, mark: undefined });
});

/** What GitHub may answer for a commit that it doesn't make. Nobody has seen the real ones. */
const REFUSALS = [
  () => Response.json({ message: "SECRET-DETAIL" }, { status: 403 }),
  () => Response.json({ message: "SECRET-DETAIL" }, { status: 409 }),
  () => Response.json({ message: "SECRET-DETAIL" }, { status: 422 }),
  () => new Response("Unicorn!", { status: 502 }),
  () => Response.json({ data: null, errors: [{ message: "SECRET-DETAIL" }] }),
  () => Response.json({ data: { createCommitOnBranch: null } }),
  () => Response.json({ data: null, errors: [{ type: "NEW_KIND" }] }),
];

test.each(REFUSALS.map((refuse, index) => [index, refuse] as const))(
  "whatever GitHub says about a commit, the site looks at what's there (%i)",
  async (_, refuse) => {
    // Somebody was faster.
    const suggested = await suggest(NIGHTLY, LONGER);
    let pushes = 0;
    fake.repos.before = (path) => {
      if (path !== "/graphql" || pushes++ > 0) return undefined;
      repo.push({ "docs/setup.md": "New.\n" });
      return refuse();
    };
    await sayYes();
    expect(repo.textOf(BACKUPS)).toBe(SECOND);
    expect(repo.pulls).toEqual([]);
    expect(await statusOf(suggested)).toBe("saved");

    // It's saved, and only the answer is wrong.
    await suggest(WEEKLY, FOREVER);
    fake.repos.before = undefined;
    fake.repos.afterSaving = refuse;
    await sayYes();
    expect(repo.textOf(BACKUPS)).toBe(SECOND.replace(WEEKLY, FOREVER));
    expect(repo.commits).toHaveLength(4);
    expect(repo.pulls).toEqual([]);

    // Nobody was, three times in a row.
    const photos = await suggest("They're on both phones.", "They're gone.", {
      path: PHOTOS,
    });
    let tries = 0;
    fake.repos.before = (path) => {
      if (path !== "/graphql") return undefined;
      tries++;
      return refuse();
    };
    await sayYes();
    expect(tries).toBe(3);
    expect(repo.commits).toHaveLength(4);
    expect(repo.pulls).toMatchObject([{ title: "Change Photos" }]);
    expect(await statusOf(photos)).toBe("proposed");
  },
);

test("at GitHub's rate limit nothing is concluded, and it's tried again later", async () => {
  const limits = [
    () => new Response("{}", { status: 429 }),
    () => new Response("{}", { status: 403, headers: { "retry-after": "60" } }),
    () => Response.json({ data: null, errors: [{ type: "RATE_LIMITED" }] }),
  ];
  const suggested = await suggest(NIGHTLY, LONGER);
  let tries = 0;
  for (const [index, limited] of limits.entries()) {
    fake.repos.before = (path) => {
      if (path !== "/graphql") return undefined;
      tries++;
      return limited();
    };
    if (index === 0) await sayYes();
    else await goOn();
    expect(tries).toBe(index + 1);
    expect(repo.pulls).toEqual([]);
    expect(await statusOf(suggested)).toBe("saving");
  }
  fake.repos.before = undefined;
  await goOn();
  expect(await statusOf(suggested)).toBe("saved");
});

test("a save is found by all commits since the yes, and not by the file's own list", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  // It waited for days, in a busy repo.
  await database.query(
    "update suggestions set created_at = now() - interval '3 days'",
  );
  const at = new Date(Date.now() - 2 * 24 * 60 * 60_000);
  for (let left = 1_001; left > 0; left--) {
    repo.push({ "src/a.ts": `${left}` }, { at });
  }
  await lookAgain();
  fake.repos.afterSaving = () => {
    fake.repos.before = () => new Response("{}", { status: 502 });
    return new Response("{}", { status: 502 });
  };
  await sayYes();
  fake.repos.before = undefined;
  const made = repo.last?.sha ?? "";
  repo.push({ [BACKUPS]: FIRST }, { at: new Date() });
  // Git leaves both out of the file's history after some merges.
  repo.leftOut.add(made);
  await goOn();
  expect(await statusOf(suggested)).toBe("saved");
  expect(repo.textOf(BACKUPS)).toBe(FIRST);
});

test("an App that may not see pull requests still saves where it can", async () => {
  const { pull_requests: _, ...permissions } = PERMISSIONS;
  githubApp.permissions = permissions;
  const suggested = await suggest(NIGHTLY, LONGER);
  await sayYes();
  expect(await statusOf(suggested)).toBe("saved");
  repo.isProtected = true;
  await suggest(WEEKLY, FOREVER);
  await sayYes();
  const [stuck] = await app.listAnswered(OWNER);
  expect(stuck).toMatchObject({
    problem: { text: expect.stringContaining("Pull requests (write)") },
  });
});

test("GitHub's clock may be some minutes behind", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  fake.repos.afterSaving = () => new Response("Unicorn!", { status: 502 });
  fake.repos.before = (path) =>
    path.endsWith("/pulls") && commits().length > 0
      ? new Response("Unicorn!", { status: 502 })
      : undefined;
  await sayYes();
  expect(await statusOf(suggested)).toBe("saving");
  fake.repos.before = undefined;
  Object.assign(repo.last ?? {}, { at: new Date(Date.now() - 9 * 60_000) });
  await goOn();
  expect(await statusOf(suggested)).toBe("saved");
  expect(commits()).toHaveLength(1);
});

test("suggestions end with the repo, and with the connection", async () => {
  const cellar = await addRepo("octo/cellar", { [BACKUPS]: FIRST });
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

test("nothing is saved in a repo that's switched off, and its suggestions leave Approvals", async () => {
  const suggested = await suggest(NIGHTLY, LONGER);
  // The owner has the page open, and switches the repo off next to it.
  const [asked] = await requests();
  await switchOff(repo);
  const off = "isn't switched on for Agent Tools";
  await expect(suggest(NIGHTLY, "Every hour.")).rejects.toThrow(off);
  const put = app.putSpecBack(OWNER, placeOf(BACKUPS), "0".repeat(40));
  await expect(put).rejects.toThrow(off);
  fake.givenTo.length = 0;
  const yes = { answer: "yes" } as const;
  await app
    .answer(OWNER, asked?.id ?? "", asked?.seen ?? "", yes)
    .catch(() => undefined);
  await goOn();
  expect(commits()).toEqual([]);
  expect(fake.givenTo).toEqual([]);
  await lookAgain();
  expect(await requests()).toEqual([]);
  expect(await statusOf(suggested)).not.toBe("saved");

  // Nothing that was asked before comes back by itself.
  await switchReposOn(database, OWNER, repo);
  await lookAgain();
  await goOn();
  expect(await requests()).toEqual([]);
  expect(commits()).toEqual([]);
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

test("what doesn't fit the text that the owner puts back leaves at once", async () => {
  repo.push({ [BACKUPS]: SECOND });
  await lookAgain();
  await suggest(LONGER, "The nightly copy is kept for **90 days**.");
  const weekly = await suggest(WEEKLY, FOREVER);
  const seen = repo.blobOf(BACKUPS) ?? null;
  expect(await app.putSpecBack(OWNER, placeOf(BACKUPS), seen)).toBe(true);
  // Neither its agent nor the owner has asked about it since.
  const { rows } = await database.query("select id, status from suggestions");
  expect(rows).toHaveLength(2);
  expect(rows).toContainEqual({ id: weekly.id, status: "waiting" });
  expect(rows).toContainEqual({
    ...{ id: expect.not.stringMatching(weekly.id), status: "outdated" },
  });
  expect(await requests()).toHaveLength(1);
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
    title: `Approval: a spec in octo/basement: “${path}”`,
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
  const seen = repo.blobOf(BACKUPS) ?? null;
  expect(await app.putSpecBack(OWNER, placeOf(BACKUPS), seen)).toBe(true);
  expect(repo.last?.message).toBe("Put back Backups");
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
  expect(await put(BACKUPS, now)).toBe("already");
  expect(repo.textOf(BACKUPS)).toBe(FIRST);
  expect(repo.last?.message).toBe("Put back Backups");
  expect(repo.commits).toHaveLength(5);
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: FIRST, mark: undefined, approved: undefined },
  });
  expect(await statusOf(nightly)).toBe("outdated");

  // It's the site's own work, also when GitHub's answer gets lost.
  repo.push({ [BACKUPS]: SECOND });
  await lookAgain();
  fake.repos.afterSaving = () => new Response("Unicorn!", { status: 502 });
  expect(await put(BACKUPS, repo.blobOf(BACKUPS))).toBe(true);
  expect(repo.textOf(BACKUPS)).toBe(FIRST);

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
