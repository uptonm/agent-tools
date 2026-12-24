import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import type { Pool } from "pg";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import type { KeptRepo } from "./fake-github-repos";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";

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
  return { look, ...read, lookAtAll, ...copies, ...connections };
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

const connectGithub = () =>
  app.saveConnection(OWNER, "github", {
    installationId: String(githubApp.id * 10),
  });

let repo: KeptRepo;

beforeEach(async () => {
  await database.query("delete from repo_looks; delete from repo_folders");
  await connectGithub();
  fake.repos.clear();
  githubApp.permissions = PERMISSIONS;
  repo = fake.repos.add("octo/basement", {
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

const placeOf = (path: string, { id } = repo) => `${id}/${path}`;
const open = (path: string, reader: "owner" | "agent" = "owner") =>
  app.open(SHELF, reader, placeOf(path));
const listed = async (reader: "owner" | "agent" = "owner") =>
  (await app.list(SHELF, reader)).map(({ path, mark }) =>
    mark ? `${path} ${mark}` : path,
  );
const accept = (path: string, blob: string | null | undefined) =>
  app.accept(SHELF, placeOf(path), blob ?? null);

test("the first look copies every Markdown file in the folder, and marks none", async () => {
  repo.push({ [BACKUPS]: SECOND }, { by: "dana-dev" });
  fake.repos.add("octo/recipes", { "README.md": "No specs here." });
  fake.repos.add("octo/empty");
  await lookAgain();

  const files = await app.list(SHELF, "owner");
  expect(
    files.map(({ place, title, by, mark, repo: { name } }) => ({
      ...{ place, title, by, mark, name },
    })),
  ).toEqual([
    {
      ...{ place: placeOf(BACKUPS), title: "Backups", by: "dana-dev" },
      ...{ mark: undefined, name: "octo/basement" },
    },
    {
      ...{ place: placeOf(PHOTOS), title: "Photos", by: "mona" },
      ...{ mark: undefined, name: "octo/basement" },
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
  expect(JSON.stringify(rows)).not.toMatch(/nightly|phones|Backups|dana/);
  // All repos were read, also those with nothing in them.
  const folders = await app.listFolders(SHELF);
  expect(folders).toHaveLength(3);
  expect(folders.every(({ readAt, problem }) => readAt && !problem)).toBe(true);
});

test("a look costs one request when nothing is new, and nothing at all within a minute", async () => {
  fake.repos.add("octo/recipes", { "docs/specs/a.md": "A" });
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
  await lookAgain();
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
  await lookAgain();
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
  // The owner still sees what they approved. An agent sees what's in the repo.
  expect(await open(BACKUPS)).toMatchObject({
    ...{ title: "Backups", text: undefined, approved: FIRST },
  });
  expect(await open(BACKUPS, "agent")).toBeUndefined();
  expect((await listed("agent")).toSorted()).toEqual([
    "docs/specs/alerts.md new",
    PHOTOS,
  ]);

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
});

test("a file that only moved stays the same spec", async () => {
  const moved = "docs/specs/home/copies.md";
  await lookAgain();
  repo.push({ [BACKUPS]: null, [moved]: FIRST }, { by: "dana-dev" });
  const { changed, asked } = await lookAgain();
  expect(await listed()).toEqual([moved, PHOTOS]);
  expect(await open(moved)).toMatchObject({
    ...{ title: "Backups", text: FIRST, by: "dana-dev", mark: undefined },
  });
  // Its text is here already. Whoever waits for the old path has to hear it.
  expect(asked.some((path) => path.includes("/git/blobs/"))).toBe(false);
  expect(changed.map(({ path }) => path).toSorted()).toEqual([BACKUPS, moved]);

  // One without a heading has its name from the file.
  const renamed = "docs/specs/photo-library.md";
  repo.push({ [PHOTOS]: null, [renamed]: LIBRARY });
  await lookAgain();
  expect(await open(renamed)).toMatchObject({ title: "Photo library" });

  // A mark moves along with what it's about.
  repo.push({ [moved]: SECOND });
  await lookAgain();
  repo.push({ [moved]: null, [BACKUPS]: SECOND });
  await lookAgain();
  expect(await open(BACKUPS)).toMatchObject({
    ...{ text: SECOND, approved: FIRST, mark: "changed" },
  });

  // Gone in one push, and back somewhere else in a later one.
  repo.push({ [renamed]: null });
  await lookAgain();
  expect(await listed()).toContain(`${renamed} deleted`);
  repo.push({ [PHOTOS]: LIBRARY });
  await lookAgain();
  expect(await open(PHOTOS)).toMatchObject({
    ...{ text: LIBRARY, approved: undefined, mark: undefined },
    title: "Photos",
  });
  expect(await listed()).toEqual([`${BACKUPS} changed`, PHOTOS]);

  // A second file with the same text is a new one.
  repo.push({ "docs/specs/twin.md": LIBRARY });
  await lookAgain();
  expect((await listed()).toSorted()).toEqual([
    `${BACKUPS} changed`,
    PHOTOS,
    "docs/specs/twin.md new",
  ]);
});

test("a repo with another name keeps everything, and so does one with another main branch", async () => {
  await lookAgain();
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

test("a repo that's gone is only for the owner, and is deleted after 30 days", async () => {
  fake.repos.add("octo/recipes", { "docs/specs/a.md": "Bread." });
  await lookAgain();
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
  await goneFor(31);
  await app.lookAtAll();
  expect(await listed()).toEqual(["docs/specs/a.md"]);
});

const down = () => new Response("Unicorn!", { status: 502 });
const problems = async () =>
  (await app.listFolders(SHELF)).map(({ name, problem }) => [name, problem]);

test("when GitHub fails, the copy stays as it is, and one repo doesn't hold up the others", async () => {
  const recipes = fake.repos.add("octo/recipes", {
    "docs/specs/a.md": "Bread.",
  });
  await lookAgain();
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
  await lookAgain();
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
    fake.repos.add(`octo/more-${left}`, { "docs/a.md": "" });
  }
  expect((await lookAgain()).asked).toHaveLength(2 + 2 * 120);
  expect((await lookAgain()).asked).toHaveLength(2);
});

test("an answer with a part missing never makes a spec look deleted", async () => {
  await lookAgain();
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
  ).toBe("GitHub doesn't show octo/basement.");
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
  const crowded = fake.repos.add("octo/crowded", {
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
  expect(await listed()).toContain("docs/specs/a.md");
});

test("after too many requests, a look asks for nothing more and goes on the next time", async () => {
  const count = 80;
  for (let left = count; left > 0; left--) {
    fake.repos.add(`octo/more-${left}`, { "docs/specs/a.md": "A" });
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
  const isRead = (await app.listFolders(SHELF)).map(({ readAt }) => !!readAt);
  expect(isRead).toEqual(Array(count + 1).fill(true));
  // What was read the first time isn't read again.
  expect(asked.filter((path) => path.endsWith("/HEAD"))).toHaveLength(
    count + 1 - readBefore,
  );
});

test("of two looks at the same moment, the older one changes nothing any more", async () => {
  await lookAgain();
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
  expect(await hasNews()).toBe(false);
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
  fake.repos.add("octo/recipes", { "README.md": "No specs." });
  await lookAgain();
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
  fake.repos.add("octo/many", Object.fromEntries(many));
  await lookAgain();
  expect(Object.fromEntries(await problems())["octo/many"]).toBe(
    "docs/specs has 301 files, and only 300 fit here.",
  );
  expect(await listed()).toHaveLength(7);
});

test("only a place that can be a spec is looked up", async () => {
  await lookAgain();
  expect(await open(BACKUPS)).toBeDefined();
  for (const place of [
    ...["", BACKUPS, `0/${BACKUPS}`, `${repo.id}`, `${repo.id}/docs/setup.md`],
    ...[`${repo.id}/docs/specs/../setup.md`, `${repo.id}/docs/specs//a.md`],
    ...[`${repo.id}/docs/specs/picture.png`, `${repo.id + 1}/${BACKUPS}`],
    `99999999999999999999/${BACKUPS}`,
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
    ...["/docs/specs/a.md", "docs/specs/"],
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
