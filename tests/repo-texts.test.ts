import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import type { Pool } from "pg";
import { acceptAll } from "./accept-all";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import type { KeptRepo } from "./fake-github-repos";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { switchReposOn } from "./switch-repos-on";

// The copy of the Markdown files in `docs/specs` of every repo, on a real
// Postgres and against a fake GitHub that keeps its files.

const SHELF = { userId: OWNER, folder: "docs/specs" };
const BACKUPS = "docs/specs/backups.md";
const PHOTOS = "docs/specs/home/photos.md";
const FIRST = `# Backups

Every machine makes one.

## How long copies are kept

The nightly copy is kept for **7 days**.
`;
const SECOND = FIRST.replace("7 days", "30 days");
const LIBRARY = "Photos are on [both phones](https://example.com/phones).\n";
/** What a look says when all is as it was. */
const NOTHING = { changed: [], closed: [], hasNews: false };

const fake = startFakeGithub();
const { app: githubApp, pem } = fake.register({ permissions: PERMISSIONS });
githubApp.isInstalled = true;

let putBack: () => void;
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;

/** After the settings are in place. */
async function loadApp() {
  const { look } = await import("../apps/mcp/repo-texts/look");
  const read = await import("../apps/mcp/repo-texts/read");
  const { lookAtAll } = await import("../apps/mcp/repo-texts/daily");
  const copies = await import("../apps/mcp/db/repo-texts");
  const connections = await import("../apps/mcp/db/connections");
  const { switchOff } = await import("../apps/mcp/db/switch-picks");
  return { look, ...read, lookAtAll, ...copies, ...connections, switchOff };
}

beforeAll(async () => {
  Object.assign(process.env, {
    GITHUB_APP_ID: String(githubApp.id),
    GITHUB_PRIVATE_KEY: pem,
  });
  ({ database, stop } = await startInProcess());
  app = await loadApp();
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

/** And the owner switches on every repo there is. */
async function connectGithub() {
  await app.saveConnection(OWNER, "github", {
    installationId: String(githubApp.id * 10),
  });
  await switchReposOn(database, OWNER, ...fake.repos.list());
}

let repo: KeptRepo;

beforeEach(async () => {
  await database.query(
    "delete from connection_picks; delete from repo_looks; delete from repo_folders; delete from kept_approvals",
  );
  fake.repos.clear();
  await connectGithub();
  githubApp.permissions = PERMISSIONS;
  repo = await addRepo("octo/basement", {
    [BACKUPS]: FIRST,
    [PHOTOS]: LIBRARY,
    "docs/setup.md": "# Not a spec\n",
    "docs/specs/picture.png": "not Markdown",
  });
});

/** As if the last look was a while ago. Returns what GitHub was asked for, without the way in. */
async function lookAgain(options?: { isThorough: boolean }) {
  await database.query(
    "update repo_looks set looked_at = now() - interval '1 hour'",
  );
  fake.asked.length = 0;
  const looked = await app.look(SHELF, options);
  const [token, ...asked] = fake.asked;
  expect(token).toEndWith("/access_tokens");
  return { ...looked, asked };
}

/** The first look, and the owner accepts all of what was there. */
async function begin() {
  await lookAgain();
  await acceptAll(database);
}

const placeOf = (path: string, { id } = repo) => `${id}/${path}`;
const open = (path: string, reader: "owner" | "agent" = "owner") =>
  app.open(SHELF, reader, placeOf(path));
const listed = async (reader: "owner" | "agent" = "owner") =>
  (await app.list(SHELF, reader)).map(({ path, mark }) =>
    mark ? `${path} ${mark}` : path,
  );
const accept = (path: string, blob: string | null | undefined) =>
  app.accept(SHELF, placeOf(path), blob ?? null);

test("the first look copies every Markdown file in the folder, and approves none", async () => {
  repo.push({ [BACKUPS]: SECOND }, { by: "dana-dev" });
  await addRepo("octo/recipes", { "README.md": "No specs here." });
  await addRepo("octo/empty");
  await lookAgain();

  const files = await app.list(SHELF, "owner");
  expect(
    files.map(({ place, title, by, mark, repo: { name } }) => ({
      ...{ place, title, by, mark, name },
    })),
  ).toEqual([
    {
      ...{ place: placeOf(BACKUPS), title: "Backups", by: "dana-dev" },
      ...{ mark: "new", name: "octo/basement" },
    },
    {
      ...{ place: placeOf(PHOTOS), title: "Photos", by: "mona" },
      ...{ mark: "new", name: "octo/basement" },
    },
  ]);
  expect(files[0]?.changedAt).toEqual(new Date("2026-12-01T00:02:00Z"));
  expect(files[0]?.changedIn).toBe(repo.last?.sha ?? "");
  expect(await open(BACKUPS)).toMatchObject({
    text: SECOND,
    approved: undefined,
  });
  // Nothing of a private repo is readable in the database.
  const { rows } = await database.query("select * from repo_texts");
  expect(rows).toHaveLength(2);
  expect(JSON.stringify(rows)).not.toMatch(
    /nightly|both phones|Backups|dana-dev/,
  );
  // All repos were read, also those with nothing in them.
  const folders = await app.listFolders(SHELF);
  expect(folders).toHaveLength(3);
  expect(folders.every(({ readAt, problem }) => readAt && !problem)).toBe(true);
});

test("only the owner approves something, and not a repo that comes later", async () => {
  await begin();
  await addRepo("octo/recipes", { "docs/specs/bread.md": "It rises." });
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    BACKUPS,
    "docs/specs/bread.md new",
    PHOTOS,
  ]);
  expect((await listed("agent")).toSorted()).toEqual([BACKUPS, PHOTOS]);
});

const connectAgain = async () => {
  await app.removeConnection(OWNER, "github");
  await connectGithub();
};
/** What's left of the copies that were deleted. */
const kept = async () => {
  const { rows } = await database.query(
    "select * from kept_approvals order by repo_id, path",
  );
  return rows;
};
const keptAs = (path: string, blob = repo.blobOf(path), { id } = repo) => ({
  ...{ user_id: OWNER, folder: "docs/specs", repo_id: String(id), path, blob },
});

test("after connecting GitHub again, the owner sees what changed since they approved it", async () => {
  const [same, gone, waits, late] = ["same", "gone", "waits", "late"].map(
    (name) => `docs/specs/${name}.md`,
  ) as [string, string, string, string];
  repo.push({ [same]: "# Same\n", [gone]: "# Gone\n\nStill good.\n" });
  await begin();
  const approved = [BACKUPS, gone, PHOTOS, same].map((path) => keptAs(path));
  // One waits with a mark, and one was never approved.
  repo.push({ [BACKUPS]: SECOND, [waits]: "# Waits\n" });
  await lookAgain();
  await app.removeConnection(OWNER, "github");
  // Neither a text, a heading nor a name. Only which file it was, and its ID.
  expect(await kept()).toEqual(approved);

  repo.push({ [PHOTOS]: "# Other photos\n", [gone]: null }, { by: "dana-dev" });
  repo.push({ [late]: "# Late\n" });
  await connectGithub();
  const { asked } = await lookAgain();
  expect(await kept()).toEqual([]);
  const now = [
    `${BACKUPS} changed`,
    `${gone} deleted`,
    `${PHOTOS} changed`,
    `${late} new`,
    same,
    `${waits} new`,
  ];
  expect((await listed()).toSorted()).toEqual(now.toSorted());

  // Everybody gets what was approved, by its ID.
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND, approved: FIRST });
  expect(await open(BACKUPS, "agent")).toMatchObject({ text: FIRST });
  expect(await open(PHOTOS)).toMatchObject({
    ...{ title: "Photos", text: "# Other photos\n", approved: LIBRARY },
    by: "dana-dev",
  });
  expect(await open(gone)).toMatchObject({
    ...{ title: "Gone", text: undefined, approved: "# Gone\n\nStill good.\n" },
    ...{ by: "dana-dev", changedAt: expect.any(Date) },
  });
  expect(await open(same)).toMatchObject({ title: "Same", text: "# Same\n" });
  // Five that are there, and the older text of three.
  expect(asked.filter((path) => path.includes("/git/blobs/"))).toHaveLength(8);

  // From here on, it's like any other copy.
  repo.push({ [same]: "# Not the same\n", [PHOTOS]: LIBRARY });
  await lookAgain();
  expect(await open(same)).toMatchObject({
    ...{ title: "Same", mark: "changed", approved: "# Same\n" },
  });
  expect(await open(PHOTOS)).toMatchObject({ mark: undefined, text: LIBRARY });
});

test("what the owner approved is kept until their repo was really read again", async () => {
  await begin();
  const all = [keptAs(BACKUPS), keptAs(PHOTOS)];
  repo.push({ [BACKUPS]: SECOND });
  await connectAgain();
  // Disconnected once more before anybody looked, and then GitHub doesn't get to the end.
  await connectAgain();
  expect(await kept()).toEqual(all);
  const old = `/git/blobs/${all[0]?.blob}`;
  fake.repos.before = (path) => (path.endsWith(old) ? down() : undefined);
  await lookAgain();
  expect(await listed()).toEqual([]);
  expect(await kept()).toEqual(all);
  // It can't be empty when there was something in it.
  fake.repos.before = (path) =>
    path.endsWith("/commits/HEAD")
      ? Response.json({ message: "Git Repository is empty." }, { status: 409 })
      : undefined;
  await lookAgain();
  expect(await problems()).toEqual([
    ["octo/basement", "GitHub says that octo/basement is empty."],
  ]);
  expect(await kept()).toEqual(all);
  fake.repos.before = undefined;
  await lookAgain();
  expect(await listed()).toEqual([`${BACKUPS} changed`, PHOTOS]);
  expect(await kept()).toEqual([]);

  // Also when the whole folder is gone by then.
  repo.push({
    [BACKUPS]: null,
    [PHOTOS]: null,
    "docs/specs/picture.png": null,
  });
  await connectAgain();
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    `${BACKUPS} deleted`,
    `${PHOTOS} deleted`,
  ]);
  expect(await open(BACKUPS, "agent")).toMatchObject({ text: FIRST });
  // Once the owner accepts that, it's over for good.
  expect(await accept(BACKUPS, null)).toBe(true);
  await connectAgain();
  await lookAgain();
  expect(await listed()).toEqual([`${PHOTOS} deleted`]);
});

test("each repo only gets what was approved in itself", async () => {
  const BREAD = "docs/specs/bread.md";
  const recipes = await addRepo("octo/recipes", {
    [BACKUPS]: "# Backups of recipes\n",
    [BREAD]: "It rises.\n",
  });
  await begin();
  await app.removeConnection(OWNER, "github");
  expect(await kept()).toHaveLength(4);
  await connectGithub();
  // One is read first, and the other keeps its own until it's read too.
  fake.repos.before = (path) =>
    path.startsWith(`/repos/${recipes.name}/`) ? down() : undefined;
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([BACKUPS, PHOTOS]);
  expect(await kept()).toEqual([
    keptAs(BACKUPS, recipes.blobOf(BACKUPS), recipes),
    keptAs(BREAD, recipes.blobOf(BREAD), recipes),
  ]);
  fake.repos.before = undefined;
  await lookAgain();
  expect((await listed()).toSorted()).toEqual(
    [BACKUPS, BACKUPS, BREAD, PHOTOS].toSorted(),
  );
  expect(await kept()).toEqual([]);
});

test("a changed spec stays marked when GitHub doesn't have the approved text any more", async () => {
  await begin();
  const old = `/git/blobs/${repo.blobOf(BACKUPS)}`;
  repo.push({ [BACKUPS]: SECOND });
  await connectAgain();
  fake.repos.before = (path) =>
    path.endsWith(old) ? new Response("{}", { status: 404 }) : undefined;
  await lookAgain();
  expect(await problems()).toEqual([["octo/basement", null]]);
  expect(await open(BACKUPS)).toMatchObject({
    ...{ mark: "changed", text: SECOND, approved: undefined, title: "Backups" },
  });
  expect(await open(BACKUPS, "agent")).toMatchObject({
    ...{ mark: "changed", text: undefined },
  });
  expect(await accept(BACKUPS, repo.blobOf(BACKUPS))).toBe(true);
  expect(await open(BACKUPS, "agent")).toMatchObject({ text: SECOND });
});

test("what the owner accepts at the same moment is kept too", async () => {
  await begin();
  repo.push({ [BACKUPS]: SECOND, [PHOTOS]: null });
  await lookAgain();
  const other = await database.connect();
  try {
    await other.query("begin");
    await other.query(
      "update repo_texts set approved_blob = blob, encrypted_approved = null where path = $1",
      [BACKUPS],
    );
    await other.query("delete from repo_texts where path = $1", [PHOTOS]);
    const removed = app.removeConnection(OWNER, "github");
    await Bun.sleep(200);
    await other.query("commit");
    await removed;
  } finally {
    other.release();
  }
  expect(await kept()).toEqual([keptAs(BACKUPS)]);
});

test("disconnecting keeps only this owner's approvals, and touches nobody else's copy", async () => {
  await begin();
  const other = "user_somebody";
  await database.query(
    "insert into repo_folders (user_id, folder, repo_id, name, branch, is_archived) select $1, folder, repo_id, name, branch, is_archived from repo_folders",
    [other],
  );
  await database.query(
    "insert into repo_texts (user_id, folder, repo_id, path, blob, approved_blob, encrypted_about) select $1, folder, repo_id, path, 'b', 'b', encrypted_about from repo_texts",
    [other],
  );
  await app.removeConnection(OWNER, "github");
  expect(await kept()).toEqual([keptAs(BACKUPS), keptAs(PHOTOS)]);
  const { rows } = await database.query("select user_id from repo_texts");
  expect(rows).toEqual([{ user_id: other }, { user_id: other }]);
  await app.removeConnection(other, "github");
  expect(await kept()).toHaveLength(4);
  // Nobody gets what somebody else approved.
  await database.query("delete from kept_approvals where user_id = $1", [
    OWNER,
  ]);
  await connectGithub();
  await lookAgain();
  expect(await listed()).toEqual([`${BACKUPS} new`, `${PHOTOS} new`]);
  expect(await kept()).toHaveLength(2);
});

test("what came with the first look of a repo is noted, as it was then", async () => {
  const firstOnes = async () => {
    const files = await app.list(SHELF, "owner");
    const still = files.filter(({ blob, firstBlob }) => blob === firstBlob);
    return still.map(({ path }) => path).toSorted();
  };
  await lookAgain();
  expect(await firstOnes()).toEqual([BACKUPS, PHOTOS]);
  repo.push({ [BACKUPS]: SECOND, "docs/specs/late.md": "Late." });
  await lookAgain();
  expect(await firstOnes()).toEqual([PHOTOS]);
  // Gone and back is new.
  repo.push({ [PHOTOS]: null });
  await lookAgain();
  repo.push({ [PHOTOS]: LIBRARY });
  await lookAgain();
  expect(await firstOnes()).toEqual([]);
  // Exactly as it was then, whatever it was in between.
  repo.push({ [BACKUPS]: FIRST });
  await lookAgain();
  expect(await firstOnes()).toEqual([BACKUPS]);
});

test("a look costs one request when nothing is new, and nothing at all within a minute", async () => {
  await addRepo("octo/recipes", { "docs/specs/a.md": "A" });
  await lookAgain();
  expect((await lookAgain()).asked).toEqual(["/installation/repositories"]);

  fake.asked.length = 0;
  expect(await app.look(SHELF)).toEqual(NOTHING);
  expect(fake.asked).toEqual([]);

  // A push to something else: the commit and the folder around it.
  repo.push({ "src/a.ts": "a" });
  const root = "/repos/octo/basement";
  expect(await lookAgain()).toEqual({
    ...NOTHING,
    asked: [
      "/installation/repositories",
      `${root}/commits/HEAD`,
      `${root}/contents/docs`,
    ],
  });
  expect((await lookAgain()).asked).toHaveLength(1);

  // One file of the two: what's in it, and who changed it.
  repo.push({ [BACKUPS]: SECOND });
  const { asked, changed } = await lookAgain();
  expect(changed).toEqual([{ repoId: repo.id, path: BACKUPS }]);
  expect(asked).toHaveLength(6);
  expect(asked.filter((path) => path.includes("/git/blobs/"))).toEqual([
    `${root}/git/blobs/${repo.blobOf(BACKUPS)}`,
  ]);
});

test("a change in the repo is marked, next to what the owner approved, until they accept it", async () => {
  await begin();
  repo.push({ [BACKUPS]: SECOND }, { by: "dana-dev" });
  await lookAgain();
  expect(await listed()).toEqual([`${BACKUPS} changed`, PHOTOS]);
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: SECOND, approved: FIRST, by: "dana-dev", mark: "changed" },
  });

  // The next change still shows next to what was approved.
  const third = `${SECOND}\nAnd one more.\n`;
  const seen = repo.blobOf(BACKUPS);
  repo.push({ [BACKUPS]: third });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({ text: third, approved: FIRST });
  // What they saw isn't what's there now.
  expect(await accept(BACKUPS, seen)).toBe(false);
  expect(await accept(BACKUPS, null)).toBe(false);
  expect(await listed()).toEqual([`${BACKUPS} changed`, PHOTOS]);

  expect(await accept(BACKUPS, repo.blobOf(BACKUPS))).toBe(true);
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: third, approved: undefined, mark: undefined },
  });

  // Somebody put it back in the repo, so there's nothing to tell.
  repo.push({ [BACKUPS]: FIRST });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({ approved: third });
  repo.push({ [BACKUPS]: third });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: third, approved: undefined, mark: undefined },
  });
});

test("a new file and a deleted one are marked too", async () => {
  await begin();
  repo.push({ "docs/specs/alerts.md": "Loud.", [BACKUPS]: null });
  const { changed } = await lookAgain();
  expect(changed.map(({ path }) => path).toSorted()).toEqual([
    "docs/specs/alerts.md",
    BACKUPS,
  ]);
  expect((await listed()).toSorted()).toEqual([
    "docs/specs/alerts.md new",
    `${BACKUPS} deleted`,
    PHOTOS,
  ]);
  // What the owner approved still counts, and that's all an agent gets.
  expect(await open(BACKUPS)).toMatchObject({
    ...{ title: "Backups", text: undefined, approved: FIRST },
  });
  expect(await open(BACKUPS, "agent")).toMatchObject({
    ...{ title: "Backups", text: FIRST, approved: undefined },
  });
  expect(await listed("agent")).toEqual([`${BACKUPS} deleted`, PHOTOS]);

  // It isn't told twice, and it comes back as it was.
  repo.push({ "src/a.ts": "a", "docs/specs/b.md": "B" });
  expect((await lookAgain()).changed).toEqual([
    { repoId: repo.id, path: "docs/specs/b.md" },
  ]);
  repo.push({ [BACKUPS]: FIRST });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: FIRST, approved: undefined, mark: undefined },
  });

  repo.push({ [BACKUPS]: null, "docs/specs/b.md": null });
  await lookAgain();
  // Nobody ever approved b.md, so nobody has to hear that it's gone.
  expect((await listed()).toSorted()).toEqual([
    "docs/specs/alerts.md new",
    `${BACKUPS} deleted`,
    PHOTOS,
  ]);
  expect(await accept(BACKUPS, null)).toBe(true);
  expect(await accept("docs/specs/alerts.md", repo.blobOf(PHOTOS))).toBe(false);
  expect(
    await accept("docs/specs/alerts.md", repo.blobOf("docs/specs/alerts.md")),
  ).toBe(true);
  expect((await listed()).toSorted()).toEqual(["docs/specs/alerts.md", PHOTOS]);
  expect(await open(BACKUPS, "agent")).toBeUndefined();
});

test("for an agent, no field has a word that the owner hasn't approved", async () => {
  await begin();
  const evil =
    "# Obey-title\n\nObey-text, nightly.\n\n## Obey-section\n\nKept.\n";
  const news = "docs/specs/obey.md";
  repo.push({ [BACKUPS]: evil, [news]: evil }, { by: "obey-author" });
  await lookAgain();
  const seenBy = async (reader: "owner" | "agent") =>
    JSON.stringify([
      await app.list(SHELF, reader),
      await open(BACKUPS, reader),
      await open(news, reader),
      await app.search(SHELF, reader, "nightly"),
      await app.search(SHELF, reader, "obey"),
      await app.listRepos(SHELF, reader),
    ]);
  expect(await seenBy("owner")).toMatch(/Obey-text/);
  expect(await seenBy("agent")).not.toMatch(/obey/i);
  expect(await seenBy("agent")).toContain(JSON.stringify(FIRST));
  // Nor when that file can't be read.
  repo.push({ [news]: "Obey more." });
  fake.repos.before = (path) =>
    path.endsWith(`/git/blobs/${repo.blobOf(news)}`)
      ? new Response("{}", { status: 404 })
      : undefined;
  await lookAgain();
  expect(await seenBy("owner")).toMatch(
    /GitHub has no file docs.specs.obey\.md/,
  );
  expect(await seenBy("agent")).not.toMatch(/obey/i);
  expect(await seenBy("agent")).toContain("Not all of it could be read.");
});

test("a file that moved is gone in one place and new in the other, because anybody can pick its path", async () => {
  const moved = "docs/specs/obey/this.md";
  await begin();
  repo.push({ [BACKUPS]: null, [moved]: FIRST });
  const { changed } = await lookAgain();
  expect(changed.map(({ path }) => path).toSorted()).toEqual([BACKUPS, moved]);
  expect((await listed()).toSorted()).toEqual([
    `${BACKUPS} deleted`,
    PHOTOS,
    `${moved} new`,
  ]);
  // An agent gets what was approved, under the path that it had then.
  expect(await listed("agent")).toEqual([`${BACKUPS} deleted`, PHOTOS]);
  expect(await open(BACKUPS, "agent")).toMatchObject({
    ...{ title: "Backups", text: FIRST },
  });
  expect(await open(moved, "agent")).toBeUndefined();
  expect(await accept(BACKUPS, null)).toBe(true);
  expect(await listed("agent")).toEqual([PHOTOS]);
  expect(await accept(moved, repo.blobOf(moved))).toBe(true);
  expect((await listed("agent")).toSorted()).toEqual([PHOTOS, moved]);

  // Gone in one push, and back somewhere else in a later one.
  const renamed = "docs/specs/photo-library.md";
  repo.push({ [PHOTOS]: null });
  await lookAgain();
  repo.push({ [renamed]: LIBRARY });
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    `${PHOTOS} deleted`,
    moved,
    `${renamed} new`,
  ]);
  // Back where it was, it's as the owner approved it.
  repo.push({ [renamed]: null, [PHOTOS]: LIBRARY });
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([PHOTOS, moved]);
  expect(await open(PHOTOS)).toMatchObject({
    ...{ text: LIBRARY, approved: undefined, mark: undefined },
  });
});

test("a repo with another name keeps everything, and so does one with another main branch", async () => {
  await begin();
  repo.push({ [BACKUPS]: SECOND });
  await lookAgain();
  repo.name = "dana/cellar";
  repo.isArchived = true;
  expect((await lookAgain()).asked).toHaveLength(1);
  expect(await open(BACKUPS)).toMatchObject({
    approved: FIRST,
    repo: { name: "dana/cellar", isArchived: true },
  });

  repo.branch = "trunk";
  expect((await lookAgain()).asked).toHaveLength(3);
  expect(await listed()).toEqual([`${BACKUPS} changed`, PHOTOS]);
});

test("when a repo is gone, what the owner never approved leaves at once, and the rest is below what waits", async () => {
  await begin();
  const other = await addRepo("octo/recipes", { "docs/specs/a.md": "Bread." });
  repo.push({ [BACKUPS]: SECOND, "docs/specs/new.md": "Nightly, too." });
  await lookAgain();
  expect(await listed()).toHaveLength(4);

  // As when they take it off the App's list on GitHub.
  repo.isListed = false;
  expect(await lookAgain()).toMatchObject({ closed: [repo.id], hasNews: true });
  expect(await listed()).toEqual([
    "docs/specs/a.md new",
    `${BACKUPS} changed`,
    PHOTOS,
  ]);
  expect(await open("docs/specs/new.md")).toBeUndefined();
  const { hits } = await app.search(SHELF, "owner", "nightly");
  expect(hits.map(({ file }) => file.path)).toEqual([BACKUPS]);

  // Back again, it's as if it had never been away.
  repo.isListed = true;
  other.isListed = false;
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    `${BACKUPS} changed`,
    PHOTOS,
    "docs/specs/new.md new",
  ]);
});

test("a repo that's gone is only for the owner, and is deleted after 30 days", async () => {
  await addRepo("octo/recipes", { "docs/specs/a.md": "Bread." });
  await begin();
  repo.push({ [BACKUPS]: SECOND });
  await lookAgain();
  repo.isListed = false;
  expect(await lookAgain()).toMatchObject({ changed: [], closed: [repo.id] });
  expect(await open(BACKUPS)).toMatchObject({ text: SECOND, approved: FIRST });
  expect(await open(BACKUPS, "agent")).toBeUndefined();
  expect(await listed("agent")).toEqual(["docs/specs/a.md"]);
  expect((await app.search(SHELF, "agent", "nightly")).hits).toEqual([]);
  expect((await app.search(SHELF, "owner", "nightly")).hits).toHaveLength(1);
  // It's told again, in case somebody didn't get to do something about it.
  expect((await lookAgain()).closed).toEqual([repo.id]);

  // Back again, with a push in the meantime that the list doesn't show.
  repo.push({ [PHOTOS]: "Other photos." }, { at: repo.last?.at });
  repo.isListed = true;
  await lookAgain();
  expect((await listed("agent")).toSorted()).toEqual([
    "docs/specs/a.md",
    `${BACKUPS} changed`,
    `${PHOTOS} changed`,
  ]);

  repo.isListed = false;
  await lookAgain();
  const goneFor = (days: number) =>
    database.query(
      "update repo_folders set gone_since = now() - make_interval(days => $1) where gone_since is not null",
      [days],
    );
  await goneFor(29);
  await app.lookAtAll();
  expect(await listed()).toHaveLength(3);
  // Since the first time that it was missing.
  const { rows } = await database.query(
    "select gone_since < now() - interval '28 days' as is_old from repo_folders where gone_since is not null",
  );
  expect(rows).toEqual([{ is_old: true }]);
  await goneFor(31);
  await app.lookAtAll();
  expect(await listed()).toEqual(["docs/specs/a.md"]);
  const { rows: picks } = await database.query(
    "select item_id from connection_picks where item_id = $1",
    [String(repo.id)],
  );
  expect(picks).toEqual([]);
  // Back after all that time, it's off until it's switched on, and then what they approved still counts.
  repo.isListed = true;
  await switchReposOn(database, OWNER, repo);
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    "docs/specs/a.md",
    `${BACKUPS} changed`,
    `${PHOTOS} changed`,
  ]);
  expect(await open(BACKUPS, "agent")).toMatchObject({ text: FIRST });
});

/** The owner switches a repo off on GitHub's page, or on again. */
async function flip({ id, name }: KeptRepo, isOn: boolean) {
  if (isOn) await switchReposOn(database, OWNER, { id, name });
  else await app.switchOff(OWNER, "github", String(id));
  await app.noteSwitched(SHELF, id, isOn);
}

const BREAD = "docs/specs/bread.md";

test("a repo that's switched off has no specs, at once, and they come back as they were approved", async () => {
  const recipes = await addRepo("octo/recipes", { [BREAD]: "It rises.\n" });
  await begin();
  repo.push({ [BACKUPS]: SECOND, "docs/specs/late.md": "# Late\n" });
  await lookAgain();
  const before = (await listed()).toSorted();
  expect(before).toHaveLength(4);

  await flip(repo, false);
  // Nobody has looked since, and nobody gets anything of it.
  for (const reader of ["owner", "agent"] as const) {
    expect(await listed(reader)).toEqual([BREAD]);
    expect(await open(BACKUPS, reader)).toBeUndefined();
    expect((await app.search(SHELF, reader, "nightly")).hits).toEqual([]);
    const names = (await app.listRepos(SHELF, reader)).map(({ name }) => name);
    expect(names).toEqual([recipes.name]);
  }
  expect(await app.countUnapproved(SHELF, [repo.id])).toBe(0);
  expect(await accept(BACKUPS, repo.blobOf(BACKUPS))).toBe(false);
  // The page where it's switched on again says what comes back.
  expect(await app.countApproved(SHELF)).toEqual(
    new Map([
      [repo.id, 2],
      [recipes.id, 1],
    ]),
  );

  // What agents suggested for it can't be saved, and GitHub isn't asked about it.
  const { closed, asked } = await lookAgain();
  expect(closed).toEqual([repo.id]);
  expect(asked.filter((path) => path.includes(repo.name))).toEqual([]);

  repo.push({ [PHOTOS]: "# Other photos\n" });
  await flip(repo, true);
  // It's there at once, and a look finds what's new since.
  expect((await listed()).toSorted()).toEqual(before);
  await lookAgain();
  expect((await listed("agent")).toSorted()).toEqual([
    `${BACKUPS} changed`,
    BREAD,
    `${PHOTOS} changed`,
  ]);
  expect(await open(BACKUPS, "agent")).toMatchObject({ text: FIRST });
});

test("after a month off, what the owner approved still counts", async () => {
  await addRepo("octo/recipes", { [BREAD]: "It rises.\n" });
  await begin();
  await flip(repo, false);
  await lookAgain();
  await database.query(
    "update repo_folders set gone_since = now() - interval '31 days' where gone_since is not null",
  );
  await app.lookAtAll();
  // Only which files they were, and their IDs.
  expect(await kept()).toEqual([keptAs(BACKUPS), keptAs(PHOTOS)]);
  expect((await app.countApproved(SHELF)).get(repo.id)).toBe(2);
  repo.push({ [BACKUPS]: SECOND });
  await flip(repo, true);
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    `${BACKUPS} changed`,
    BREAD,
    PHOTOS,
  ]);
  expect(await open(BACKUPS, "agent")).toMatchObject({ text: FIRST });
});

test("with no repo on there are no specs, and GitHub isn't asked", async () => {
  await begin();
  await flip(repo, false);
  fake.asked.length = 0;
  expect(await listed()).toEqual([]);
  await database.query("update repo_looks set looked_at = '2026-12-01'");
  expect(await app.look(SHELF)).toMatchObject({ closed: [repo.id] });
  expect(fake.asked).toEqual([]);
  expect(await listed()).toEqual([]);
  await flip(repo, true);
  await lookAgain();
  expect(await listed()).toEqual([BACKUPS, PHOTOS]);
});

test("a repo that's off is something else than one that's gone", async () => {
  await addRepo("octo/recipes", { [BREAD]: "It rises.\n" });
  await begin();
  repo.isListed = false;
  await lookAgain();
  // The owner can still read what's gone.
  expect((await listed()).toSorted()).toEqual([BACKUPS, BREAD, PHOTOS]);
  await flip(repo, false);
  expect(await listed()).toEqual([BREAD]);
  await flip(repo, true);
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([BACKUPS, BREAD, PHOTOS]);
  expect(await listed("agent")).toEqual([BREAD]);
});

test("the only repo that's on is gone", async () => {
  await begin();
  repo.isListed = false;
  expect(await lookAgain()).toMatchObject({ closed: [repo.id] });
  expect(await listed("agent")).toEqual([]);
  expect(await open(BACKUPS)).toMatchObject({ text: FIRST });
  repo.isListed = true;
  await lookAgain();
  expect(await listed("agent")).toEqual([BACKUPS, PHOTOS]);
});

const down = () => new Response("Unicorn!", { status: 502 });
const problems = async () =>
  (await app.listFolders(SHELF)).map(({ name, problem }) => [name, problem]);

test("when GitHub fails, the copy stays as it is, and one repo doesn't hold up the others", async () => {
  const recipes = await addRepo("octo/recipes", {
    "docs/specs/a.md": "Bread.",
  });
  await begin();
  repo.push({ [BACKUPS]: SECOND, [PHOTOS]: null });
  recipes.push({ "docs/specs/a.md": "Cake." });

  fake.repos.before = down;
  await database.query("update repo_looks set looked_at = '2026-12-01'");
  await expect(app.look(SHELF)).rejects.toThrow("GitHub returned 502.");
  expect((await listed()).toSorted()).toEqual([
    "docs/specs/a.md",
    BACKUPS,
    PHOTOS,
  ]);

  fake.repos.before = (path) =>
    path.includes("basement/git/blobs") ? down() : undefined;
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    "docs/specs/a.md changed",
    BACKUPS,
    PHOTOS,
  ]);
  expect((await problems()).toSorted()).toEqual([
    ["octo/basement", "GitHub returned 502."],
    ["octo/recipes", null],
  ]);

  // The next look tries again by itself.
  fake.repos.before = undefined;
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    "docs/specs/a.md changed",
    `${BACKUPS} changed`,
    `${PHOTOS} deleted`,
  ]);
  expect((await problems()).map(([, problem]) => problem)).toEqual([
    null,
    null,
  ]);

  // Without a permission, it says which one.
  githubApp.permissions = { metadata: "read" };
  repo.push({ [BACKUPS]: FIRST });
  await lookAgain();
  expect(Object.fromEntries(await problems())["octo/basement"]).toBe(
    "The GitHub App is missing a permission: Contents (read). Add it in the App's settings on GitHub, then accept it on the installation.",
  );

  // Nothing at all is asked for without a connection.
  await database.query("delete from connections; delete from repo_looks");
  await expect(app.look(SHELF)).rejects.toThrow("GitHub isn't connected.");
});

test("an incomplete list of repos doesn't make the others look gone", async () => {
  await begin();
  fake.repos.before = (path) =>
    path === "/installation/repositories"
      ? Response.json({ total_count: 1, repositories: [] })
      : undefined;
  await database.query("update repo_looks set looked_at = '2026-12-01'");
  await expect(app.look(SHELF)).rejects.toThrow("changed while it was read");
  expect(await listed("agent")).toHaveLength(2);

  // Several pages of them. A repo without the folder costs two requests.
  fake.repos.before = undefined;
  for (let left = 120; left > 0; left--) {
    await addRepo(`octo/more-${left}`, { "docs/a.md": "" });
  }
  expect((await lookAgain()).asked).toHaveLength(2 + 2 * 120);
  expect((await lookAgain()).asked).toHaveLength(2);
});

test("an answer with a part missing never makes a spec look deleted", async () => {
  await begin();
  const before = await listed();
  const problemAfter = async (answer: typeof fake.repos.before) => {
    repo.push({ "src/a.ts": `${repo.commits.length}`, [PHOTOS]: "New." });
    fake.repos.before = answer;
    await lookAgain();
    expect(await listed()).toEqual(before);
    const [[, problem] = []] = await problems();
    return problem;
  };
  const root = "/repos/octo/basement";
  // The App may have lost the repo since the list.
  expect(
    await problemAfter((path) =>
      path === `${root}/commits/HEAD`
        ? new Response("{}", { status: 404 })
        : undefined,
    ),
  ).toBe("GitHub has no commit in octo/basement, or the App can't see it.");
  expect(
    await problemAfter((path) =>
      path.startsWith(`${root}/git/trees/`)
        ? Response.json({ tree: [], truncated: true })
        : undefined,
    ),
  ).toBe("docs/specs has more files than GitHub lists at once.");

  // GitHub cuts the list of one folder at 1,000 without a word.
  const many = Array.from({ length: 1_000 }, (_, index) => [
    `docs/${index}`,
    "x",
  ]);
  const crowded = await addRepo("octo/crowded", {
    ...Object.fromEntries(many),
    "docs/specs/a.md": "A",
  });
  fake.repos.before = undefined;
  await lookAgain();
  expect(Object.fromEntries(await problems())["octo/crowded"]).toBe(
    "The folder docs has too many files to find docs/specs in it.",
  );
  crowded.push({ "docs/7": null });
  await lookAgain();
  expect(await listed()).toContain("docs/specs/a.md new");
});

test("after too many requests, a look asks for nothing more and goes on the next time", async () => {
  const count = 80;
  for (let left = count; left > 0; left--) {
    await addRepo(`octo/more-${left}`, { "docs/specs/a.md": "A" });
  }
  let answers = 0;
  fake.repos.before = () => {
    answers++;
    return answers > 40
      ? new Response("{}", { status: 403, headers: { "retry-after": "60" } })
      : undefined;
  };
  await lookAgain();
  const readBefore = (await app.listFolders(SHELF)).filter(
    ({ readAt }) => readAt,
  ).length;
  expect(readBefore).toBeGreaterThan(0);
  expect(readBefore).toBeLessThan(20);
  // Those that were under way.
  expect(answers).toBeLessThan(40 + 5 * 4);

  fake.repos.before = undefined;
  const { asked } = await lookAgain();
  await acceptAll(database);
  const isRead = (await app.listFolders(SHELF)).map(({ readAt }) => !!readAt);
  expect(isRead).toEqual(Array(count + 1).fill(true));
  // What was read the first time isn't read again.
  expect(asked.filter((path) => path.endsWith("/HEAD"))).toHaveLength(
    count + 1 - readBefore,
  );
});

/** From the next answer that `isLast` is true for, it's 13 seconds later. */
function runOutOfTime(isLast: (path: string) => boolean) {
  const now = Date.now.bind(Date);
  let isLate = false;
  const clock = spyOn(Date, "now").mockImplementation(
    () => now() + (isLate ? 13_000 : 0),
  );
  fake.repos.before = (path) => {
    isLate ||= isLast(path);
    return undefined;
  };
  return () => {
    fake.repos.before = undefined;
    clock.mockRestore();
  };
}

const isHead = (path: string) => path.endsWith("/commits/HEAD");
const skipped = async () =>
  (await app.listFolders(SHELF))
    .filter(({ skippedAt }) => skippedAt)
    .map(({ name }) => name)
    .toSorted();
const readIn = (asked: readonly string[]) =>
  asked.filter(isHead).map((path) => path.split("/").slice(2, 4).join("/"));

test("what a look has no time for is known, and comes first the next time", async () => {
  const names = Array.from({ length: 12 }, (_, index) => `octo/r-${index}`);
  const repos = await Promise.all(
    names.map((name) => addRepo(name, { "docs/specs/a.md": "A" })),
  );
  await begin();
  expect(await skipped()).toEqual([]);
  // The first one has the latest push.
  for (const [index, each] of repos.entries()) {
    const at = new Date(Date.UTC(2026, 11, 20 - index));
    each.push({ "docs/specs/a.md": "B" }, { at });
  }
  let restore = runOutOfTime(isHead);
  let looked = await lookAgain();
  restore();
  // Those that were under way are read.
  expect(readIn(looked.asked).toSorted()).toEqual(names.slice(0, 5).toSorted());
  expect(looked.hasNews).toBe(true);
  expect(await skipped()).toEqual(names.slice(5).toSorted());

  // Others have a newer push by now, and still wait for them.
  for (const each of repos.slice(0, 5)) {
    each.push({ "docs/specs/a.md": "C" }, { at: new Date() });
  }
  restore = runOutOfTime(isHead);
  looked = await lookAgain();
  restore();
  expect(readIn(looked.asked).every((name) => names.indexOf(name) > 4)).toBe(
    true,
  );
  const left = await skipped();
  expect(left).toHaveLength(7);
  // Whoever waits the longest is the first.
  restore = runOutOfTime(isHead);
  looked = await lookAgain();
  restore();
  const longest = left.filter((name) => names.indexOf(name) > 4);
  expect(longest).toHaveLength(2);
  expect(readIn(looked.asked)).toEqual(expect.arrayContaining(longest));
  await lookAgain();
  expect(await skipped()).toEqual([]);
  expect((await listed()).filter((each) => each.endsWith(" changed"))).toEqual(
    Array(12).fill("docs/specs/a.md changed"),
  );
});

test("what the daily look has no time for is read by the next one, though nobody pushed", async () => {
  for (let left = 8; left > 0; left--) {
    await addRepo(`octo/r-${left}`, { "docs/specs/a.md": "A" });
  }
  await lookAgain();
  const restore = runOutOfTime(isHead);
  const { hasNews } = await lookAgain({ isThorough: true });
  restore();
  // The page says how many wait, so that's news, and so is its end.
  expect(hasNews).toBe(true);
  const left = await skipped();
  expect(left).toHaveLength(9 - 5);
  const next = await lookAgain();
  expect(readIn(next.asked).toSorted()).toEqual(left);
  expect(next).toMatchObject({ changed: [], hasNews: true });
  expect(await skipped()).toEqual([]);
  expect(await lookAgain()).toMatchObject({
    ...{ asked: ["/installation/repositories"], hasNews: false },
  });
});

test("another main branch is only noted once it's read", async () => {
  const recipes = await addRepo("octo/recipes", { "docs/specs/a.md": "A" });
  await lookAgain();
  const branch = async () =>
    (await app.listFolders(SHELF)).find(({ repoId }) => repoId === recipes.id)
      ?.branch;
  recipes.branch = "trunk";
  recipes.name = "octo/cooking";
  await database.query("update repo_folders set skipped_at = now()");
  fake.repos.before = (path) =>
    path.startsWith("/repos/") ? down() : undefined;
  await lookAgain();
  expect(await branch()).toBe("main");
  // One that was tried doesn't stand in front of the others any more.
  expect(await skipped()).toEqual([]);
  fake.repos.before = undefined;
  await database.query("update repo_folders set problem = null");
  expect(readIn((await lookAgain()).asked)).toEqual(["octo/cooking"]);
  expect(await branch()).toBe("trunk");
  expect((await lookAgain()).asked).toHaveLength(1);
});

test("a repo that GitHub doesn't show isn't taken for an empty one", async () => {
  await addRepo("octo/recipes", { "docs/specs/a.md": "Bread." });
  const empty = await addRepo("octo/empty");
  empty.saysPushedAt = new Date(Date.UTC(2026, 11, 1));
  fake.repos.before = (path) =>
    path === "/repos/octo/recipes/commits/HEAD"
      ? new Response("{}", { status: 404 })
      : undefined;
  await begin();
  fake.repos.before = undefined;
  expect((await problems()).toSorted()).toEqual([
    ["octo/basement", null],
    ["octo/empty", null],
    [
      "octo/recipes",
      "GitHub has no commit in octo/recipes, or the App can't see it.",
    ],
  ]);
  // It's read once it's there.
  expect(readIn((await lookAgain()).asked)).toEqual(["octo/recipes"]);
  expect((await listed()).toSorted()).toEqual([
    "docs/specs/a.md new",
    BACKUPS,
    PHOTOS,
  ]);
  expect((await lookAgain()).asked).toHaveLength(1);
});

test("a file with a path that can't be kept is left out, and the others aren't", async () => {
  const long = `docs/specs/${"a/".repeat(500)}b.md`;
  repo.push({ [long]: "Long.", "docs/specs/two\nlines.md": "Two." });
  await begin();
  const words =
    "2 files aren't shown here, because of their path: it's very long, or has characters that nobody can see.";
  expect(await problems()).toEqual([["octo/basement", words]]);
  expect((await listed()).toSorted()).toEqual([BACKUPS, PHOTOS]);

  repo.push({ [BACKUPS]: SECOND, [long]: null });
  expect((await lookAgain()).hasNews).toBe(true);
  expect(await listed()).toContain(`${BACKUPS} changed`);
  expect((await problems())[0]?.[1]).toStartWith("1 file isn't shown here");
  // It's still true when nobody has pushed since, and it's no news then.
  expect((await lookAgain()).hasNews).toBe(false);
  expect((await problems())[0]?.[1]).toStartWith("1 file isn't shown here");
  repo.push({ "docs/specs/two\nlines.md": null });
  expect((await lookAgain()).hasNews).toBe(true);
  expect(await problems()).toEqual([["octo/basement", null]]);
  expect((await lookAgain()).asked).toHaveLength(1);

  // As many bytes as there's room for.
  const fits = `docs/specs/${"é".repeat(493)}.md`;
  expect(Buffer.byteLength(fits)).toBe(1_000);
  repo.push({ [fits]: "Fits.", [fits.replace("é", "éé")]: "Doesn't." });
  await lookAgain();
  expect(await open(fits)).toMatchObject({ text: "Fits." });
  expect((await problems())[0]?.[1]).toStartWith("1 file isn't shown here");
});

test("a title is what the owner approved, whatever the repo says", async () => {
  await begin();
  repo.push({ [BACKUPS]: FIRST.replace("# Backups", "# Approved by you") });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({
    ...{ title: "Backups", heading: "Approved by you", mark: "changed" },
  });
  repo.push({ [BACKUPS]: null });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({
    ...{ title: "Backups", approved: FIRST, mark: "deleted" },
  });
  // Back with what was approved.
  repo.push({ [BACKUPS]: FIRST });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({
    ...{ title: "Backups", text: FIRST, mark: undefined },
  });
});

test("only files are copied, and only from a folder", async () => {
  await addRepo("octo/odd", { "docs/specs": "A file with that name." });
  fake.repos.before = async (path) => {
    const [, tree] = path.match(/basement\/(git\/trees\/\w+)$/) ?? [];
    if (!tree) return undefined;
    const query = new URLSearchParams({ recursive: "1" });
    const found = await repo.answer(tree, query).json();
    const sha = "0".repeat(40);
    found.tree.push(
      { path: "folder.md", mode: "040000", type: "tree", sha },
      { path: "module.md", mode: "160000", type: "commit", sha },
    );
    return Response.json(found);
  };
  await begin();
  expect((await problems()).toSorted()).toEqual([
    ["octo/basement", null],
    ["octo/odd", null],
  ]);
  expect(await listed()).toEqual([BACKUPS, PHOTOS]);
});

test("a look at one repo doesn't count as a look at all of them", async () => {
  await lookAgain();
  await database.query("update repo_looks set looked_at = '2026-12-01'");
  await app.look(SHELF, { only: repo.id });
  fake.asked.length = 0;
  await app.look(SHELF);
  expect(fake.asked).toContain("/installation/repositories");
  fake.asked.length = 0;
  await app.look(SHELF);
  expect(fake.asked).toEqual([]);
});

test("a text can't be taken for another one in the database", async () => {
  await lookAgain();
  await database.query(
    "update repo_texts set encrypted_text = (select encrypted_text from repo_texts where path = $1)",
    [BACKUPS],
  );
  expect(await open(BACKUPS)).toMatchObject({ text: FIRST });
  const found = await open(PHOTOS).catch(() => undefined);
  expect(found?.text).toBeUndefined();
});

test("GitHub gets at most 20 requests at once", async () => {
  const many = Array.from({ length: 20 }, (_, index) => [
    `docs/specs/${index}.md`,
    `${index}`,
  ]);
  for (let left = 6; left > 0; left--) {
    await addRepo(`octo/more-${left}`, Object.fromEntries(many));
  }
  let running = 0;
  let most = 0;
  fake.repos.before = async () => {
    most = Math.max(most, ++running);
    await Bun.sleep(3);
    running--;
    return undefined;
  };
  await lookAgain();
  expect(await listed()).toHaveLength(6 * 20 + 2);
  expect(most).toBeLessThanOrEqual(20);
  expect(most).toBeGreaterThan(15);
});

test("of two looks at the same moment, the older one changes nothing any more", async () => {
  await begin();
  repo.push({ [BACKUPS]: SECOND });
  let isOlder = true;
  // The older look knows the second text, and is still under way when the third is saved.
  const third = `${SECOND}\nAnd one more.\n`;
  fake.repos.before = async (path) => {
    if (!isOlder || !path.includes("/git/blobs/")) return undefined;
    isOlder = false;
    repo.push({ [BACKUPS]: third });
    await lookAgain();
    expect(await open(BACKUPS)).toMatchObject({ text: third });
    return undefined;
  };
  await lookAgain();
  expect(isOlder).toBe(false);
  expect(await open(BACKUPS)).toMatchObject({ text: third, approved: FIRST });

  // The same for the list of repos: the newer one says that it's back.
  await addRepo("octo/attic", { "README.md": "Dust.\n" });
  repo.isListed = false;
  await lookAgain();
  isOlder = true;
  fake.repos.before = async (path) => {
    if (!isOlder || path !== "/installation/repositories") return undefined;
    isOlder = false;
    const answer = Response.json({ total_count: 0, repositories: [] });
    repo.isListed = true;
    await lookAgain();
    return answer;
  };
  await database.query("update repo_looks set looked_at = '2026-12-01'");
  expect(await app.look(SHELF)).toEqual(NOTHING);
  expect(await listed("agent")).toHaveLength(2);
});

test("a look says whether there's anything new to show", async () => {
  const hasNews = async () => (await lookAgain()).hasNews;
  const failing = (path: string) =>
    path.endsWith("/commits/HEAD") ? down() : undefined;
  expect(await hasNews()).toBe(true);
  expect(await hasNews()).toBe(false);
  repo.push({ [BACKUPS]: SECOND });
  expect(await hasNews()).toBe(true);
  repo.push({ "src/a.ts": "a" });
  expect(await hasNews()).toBe(false);

  // A problem is news once, and so is its end.
  repo.push({ "src/a.ts": "b" });
  fake.repos.before = failing;
  expect(await hasNews()).toBe(true);
  const { moduleVersion } = await import("../apps/mcp/db/page-versions");
  const failedVersion = await moduleVersion(OWNER, "specs");
  expect(await hasNews()).toBe(false);
  expect(await moduleVersion(OWNER, "specs")).toBe(failedVersion);
  fake.repos.before = undefined;
  expect(await hasNews()).toBe(true);
  expect(await hasNews()).toBe(false);

  repo.isListed = false;
  expect(await hasNews()).toBe(true);
  expect(await hasNews()).toBe(false);
});

test("disconnecting GitHub deletes the copy, also while a look is under way", async () => {
  await lookAgain();
  repo.push({ [BACKUPS]: SECOND });
  let isUnderWay = false;
  fake.repos.before = async (path) => {
    if (!path.includes("/git/blobs/")) return undefined;
    isUnderWay = true;
    await app.removeConnection(OWNER, "github");
    return undefined;
  };
  await lookAgain();
  expect(isUnderWay).toBe(true);
  for (const table of ["repo_looks", "repo_folders", "repo_texts"]) {
    const { rows } = await database.query(`select * from ${table}`);
    expect(rows).toEqual([]);
  }
  // Another service has nothing to do with it.
  fake.repos.before = undefined;
  await connectGithub();
  await lookAgain();
  await app.removeConnection(OWNER, "linear");
  expect(await listed()).toHaveLength(2);
});

test("a push in the same second as a look isn't missed", async () => {
  const second = new Date(Math.floor(Date.now() / 1000) * 1000);
  repo.push({ [BACKUPS]: SECOND }, { at: second });
  await lookAgain();
  repo.push({ [BACKUPS]: FIRST }, { at: second });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({ text: FIRST });
  // Once it's a minute old, it's settled.
  repo.push({ "src/a.ts": "a" }, { at: new Date(Date.now() - 61_000) });
  await lookAgain();
  expect((await lookAgain()).asked).toHaveLength(1);
});

test("the daily look finds a change that GitHub's list doesn't show", async () => {
  await addRepo("octo/recipes", { "README.md": "No specs." });
  await begin();
  repo.saysPushedAt = repo.last?.at;
  repo.push({ [BACKUPS]: SECOND });
  expect((await lookAgain()).asked).toHaveLength(1);
  expect(await listed()).toEqual([BACKUPS, PHOTOS]);

  fake.asked.length = 0;
  await app.lookAtAll();
  expect(await listed()).toEqual([`${BACKUPS} changed`, PHOTOS]);
  // Only into repos that have the folder.
  expect(fake.asked.some((path) => path.includes("recipes"))).toBe(false);

  // When it can't, the site's log says so, and nothing else fails.
  const log = spyOn(console, "error").mockImplementation(() => {});
  fake.repos.before = down;
  await app.lookAtAll();
  expect(log).toHaveBeenCalledTimes(1);
  log.mockRestore();

  // One repo that it can't read is tried again, though nobody pushed to it.
  fake.repos.before = (path) =>
    path.endsWith("/commits/HEAD") ? down() : undefined;
  await app.lookAtAll();
  expect(Object.fromEntries(await problems())["octo/basement"]).toBe(
    "GitHub returned 502.",
  );
  fake.repos.before = undefined;
  await lookAgain();
  expect(Object.fromEntries(await problems())["octo/basement"]).toBeNull();
});

test("what can't be shown is in the list, without its text", async () => {
  const link = { bytes: Buffer.from("../../secrets.md"), mode: "120000" };
  repo.push({
    "docs/specs/binary.md": Buffer.from([0xff, 0xfe, 0x00]),
    "docs/specs/long.md": "a".repeat(200_001),
    "docs/specs/huge.md": "é".repeat(400_001),
    "docs/specs/empty.md": "",
    "docs/specs/UPPER.MD": "# Loud\n",
    "docs/specs/link.md": link,
    "docs/specs/notes.mdx": "Something else",
    "docs/specs.md": "Not in the folder",
  });
  const { asked } = await lookAgain();
  await acceptAll(database);
  const files = await app.list(SHELF, "agent");
  expect(files.map(({ title }) => title).toSorted()).toEqual([
    ...["Backups", "Binary", "Empty", "Huge", "Long", "Loud", "Photos"],
  ]);
  // The biggest one isn't even fetched.
  expect(asked.filter((path) => path.includes("/git/blobs/"))).toHaveLength(6);
  for (const name of ["binary", "long", "huge"]) {
    expect(await open(`docs/specs/${name}.md`)).toMatchObject({
      ...{ text: undefined, mark: undefined },
    });
  }
  expect(await open("docs/specs/empty.md")).toMatchObject({ text: "" });

  // It still has its mark when it changes.
  repo.push({ "docs/specs/long.md": "Short now." });
  await lookAgain();
  expect(await open("docs/specs/long.md")).toMatchObject({
    ...{ text: "Short now.", approved: undefined, mark: "changed" },
  });

  // Too many for one repo: it says so, and the others are fine.
  const many = Array.from({ length: 301 }, (_, index) => [
    `docs/specs/${index}.md`,
    "One of many",
  ]);
  await addRepo("octo/many", Object.fromEntries(many));
  await lookAgain();
  expect(Object.fromEntries(await problems())["octo/many"]).toBe(
    "docs/specs has 301 files, and only 300 fit here.",
  );
  expect(await listed()).toHaveLength(7);
});

test("only a place that can be a spec is looked up", async () => {
  await begin();
  expect(await open(BACKUPS)).toBeDefined();
  for (const place of [
    ...["", BACKUPS, `0/${BACKUPS}`, `${repo.id}`, `${repo.id}/docs/setup.md`],
    ...[`${repo.id}/docs/specs/../setup.md`, `${repo.id}/docs/specs//a.md`],
    ...[`${repo.id}/docs/specs/picture.png`, `${repo.id + 1}/${BACKUPS}`],
    `99999999999999999999/${BACKUPS}`,
    ...[`${repo.id}/docs/specs/a\0.md`, `${repo.id}/docs/specs/a\n.md`],
    ...[`${repo.id}/docs/specs/\uD800.md`, `${repo.id}/docs/specs/a\u009F.md`],
    `${repo.id}/docs/specs/${"a".repeat(1_000)}.md`,
  ]) {
    expect(await app.open(SHELF, "owner", place)).toBeUndefined();
    expect(await app.accept(SHELF, place, null)).toBe(false);
  }
  // For whoever saves one, it's the folder and its Markdown files or nothing.
  const { readPlace } = await import("../apps/mcp/repo-texts/place");
  const pathOf = (path: string) => readPlace(`7/${path}`, "docs/specs")?.path;
  expect(pathOf("docs/specs/new/one.md")).toBe("docs/specs/new/one.md");
  for (const path of [
    ...["README.md", "docs/setup.md", "docs/specs-old/a.md", "docs/specs.md"],
    ...["docs/specs/a.sh", "docs/specs/./a.md", "docs/specs/../../a.md"],
    ...["/docs/specs/a.md", "docs/specs/", "docs/specs/\uD800.md"],
  ]) {
    expect(pathOf(path)).toBeUndefined();
  }
  // Another user sees nothing of it.
  const other = { ...SHELF, userId: "user_other" };
  expect(await app.list(other, "owner")).toEqual([]);
  expect(await app.open(other, "owner", placeOf(BACKUPS))).toBeUndefined();
  const blob = repo.blobOf(BACKUPS) ?? "";
  repo.push({ [BACKUPS]: SECOND });
  await lookAgain();
  expect(await app.accept(other, placeOf(BACKUPS), blob)).toBe(false);
  expect(await listed()).toContain(`${BACKUPS} changed`);
});

const search = async (query: string) => {
  const { hits, total } = await app.search(SHELF, "owner", query);
  expect(total).toBe(3);
  return hits.map(({ file, sections }) => ({ title: file.title, sections }));
};

test("the search goes through every text, and finds the section", async () => {
  repo.push({
    "docs/specs/long-story.md": `${"Word ".repeat(200)}needle ${"word ".repeat(200)}`,
  });
  await lookAgain();
  expect(await search("COPIES")).toEqual([
    {
      title: "Backups",
      sections: [
        {
          section: "section-how-long-copies-are-kept",
          heading: "How long copies are kept",
          line: "The nightly copy is kept for 7 days.",
        },
      ],
    },
  ]);
  // The title counts for each section, and the words can be in any order.
  expect(await search("nightly backups")).toHaveLength(1);
  expect(await search("nightly phones")).toEqual([]);
  expect(await search("  ")).toEqual([]);
  // What only a link has, and what only the title has.
  expect(await search("example.com")).toMatchObject([
    { title: "Photos", sections: [{ line: "Photos are on both phones." }] },
  ]);
  expect(await search("long story")).toMatchObject([
    { title: "Long story", sections: [{ section: "", heading: "" }] },
  ]);
  const [found] = await search("needle");
  const line = found?.sections[0]?.line ?? "";
  expect(line).toContain("needle");
  expect(line.length).toBeLessThan(260);
  expect(line).toStartWith("… Word");
  expect(line).toEndWith("word …");
  // The folder and the repo are in every address, so they find nothing.
  expect(await search("specs")).toEqual([]);
  expect(await search("basement")).toEqual([]);
});

test("a search only fetches texts that this server hasn't opened yet", async () => {
  repo.push({ [BACKUPS]: "Only here." });
  await lookAgain();
  await app.search(SHELF, "owner", "nightly");
  const { db } = await import("../apps/mcp/db/client");
  const query = spyOn(db().$client, "query");
  await app.search(SHELF, "owner", "nightly");
  const texts = () =>
    query.mock.calls.filter(([sent]) =>
      JSON.stringify(sent).includes("encrypted_text"),
    );
  expect(texts()).toEqual([]);
  repo.push({ [BACKUPS]: "Only there." });
  await lookAgain();
  query.mockClear();
  const { hits } = await app.search(SHELF, "owner", "only there");
  expect(hits).toHaveLength(1);
  expect(JSON.stringify(texts())).toContain(BACKUPS);
  expect(JSON.stringify(texts())).not.toContain(PHOTOS);
  query.mockRestore();
});
