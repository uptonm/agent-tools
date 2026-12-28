import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { join } from "node:path";
import type { Pool } from "pg";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { MOST_CHARACTERS } from "../apps/mcp/texts/paragraphs";
import { acceptAll } from "./accept-all";
import { startInProcess } from "./app-in-process";
import { visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import type { KeptRepo } from "./fake-github-repos";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { switchReposOn } from "./switch-repos-on";

// The page Specs, rendered in this process against a fake GitHub that keeps its
// files. Its buttons are the same actions that a browser sends its forms to.

const BACKUPS = "docs/specs/backups.md";
const PHOTOS = "docs/specs/home/photos.md";
const FIRST = `# Backups

Every machine makes one.

## Where copies go

To the [photos](home/photos.md#phones), and never to [others](secrets.md).

## How long copies are kept

The nightly copy is kept for **7 days**.

## Who looks

Nobody does.
`;
const SECOND = FIRST.replace("7 days", "30 days");
const LIBRARY = "## Phones\n\nPhotos of the nightly sky are on both.\n";

const fake = startFakeGithub();
const { app: githubApp, pem } = fake.register({ permissions: PERMISSIONS });
githubApp.isInstalled = true;

let putBack: () => void;
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
/** Who opens the page and sends its forms. Undefined is anybody else. */
let owner: string | undefined;

/** After the settings are in place. */
async function loadApp() {
  const clerk = await import("../apps/mcp/auth/clerk");
  await mock.module("../apps/mcp/auth/clerk", () => ({
    ...clerk,
    requireOwner: async () => {
      if (!owner) throw new Error("Not the owner.");
      return owner;
    },
  }));
  const hostedApp = join(import.meta.dir, "../apps/mcp");
  await mock.module(Bun.resolveSync("next/cache", hostedApp), () => ({
    revalidatePath: () => {},
  }));
  const navigation = Bun.resolveSync("next/navigation", hostedApp);
  const own = await import(navigation);
  await mock.module(navigation, () => ({
    ...own,
    useRouter: () => ({ push() {}, refresh() {} }),
  }));
  const folder = "../apps/mcp/app/(modules)/specs";
  const { default: Specs } = await import(`${folder}/page`);
  const one = await import(`${folder}/[...place]/page`);
  const diff = await import(`${folder}/diffs/[id]/page`);
  const { putItBack, acceptIt } = await import(`${folder}/[...place]/actions`);
  const { pressedOf } = await import(`${folder}/[...place]/pressed`);
  const { acceptAll } = await import(`${folder}/actions`);
  const address = await import("../apps/mcp/repo-texts/address");
  const { LookAgain } = await import(
    "../apps/mcp/app/(modules)/specs/look-again"
  );
  const { moduleVersion } = await import("../apps/mcp/db/page-versions");
  const { Inbox } = await import("../apps/mcp/app/(modules)/approvals/inbox");
  const { specs } = await import("../apps/mcp/repo-texts/specs");
  const read = await import("../apps/mcp/repo-texts/read");
  const connections = await import("../apps/mcp/db/connections");
  return {
    Specs: Specs as (props: {
      searchParams: Promise<Record<string, string | string[]>>;
    }) => Promise<ReactNode>,
    Diff: diff.default as (props: object) => Promise<ReactNode>,
    Spec: one.default as (props: object) => Promise<ReactNode>,
    titleOf: one.generateMetadata as (
      props: object,
    ) => Promise<{ title: string }>,
    actions: { putItBack, acceptIt } as Record<
      "putItBack" | "acceptIt",
      (before: object, form: FormData) => Promise<object>
    >,
    acceptAll: acceptAll as (
      before: object,
      form: FormData,
    ) => Promise<{ problem?: string }>,
    pressedOf: pressedOf as (done: unknown) => object,
    LookAgain,
    moduleVersion,
    Inbox,
    specs,
    ...address,
    ...read,
    ...connections,
  };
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

const connectGithub = () =>
  app.saveConnection(OWNER, "github", {
    installationId: String(githubApp.id * 10),
  });

let repo: KeptRepo;

beforeEach(async () => {
  owner = OWNER;
  spyOn(console, "error").mockImplementation(() => {});
  await database.query(
    "delete from connection_picks; delete from repo_looks; delete from repo_folders; delete from kept_approvals; delete from decisions",
  );
  await connectGithub();
  fake.repos.clear();
  repo = await addRepo("octo/basement", {
    [BACKUPS]: FIRST,
    [PHOTOS]: LIBRARY,
  });
});

/** As if the last look was a while ago. */
const later = () =>
  database.query("update repo_looks set looked_at = now() - interval '1 hour'");

async function render(node: ReactNode): Promise<string> {
  const stream = await renderToReadableStream(node, {
    // What `notFound` and others throw is for Next, and not for the page.
    onError: () => {},
  });
  await stream.allReady;
  return visible(await new Response(stream).text());
}

/** What there is to read, with "|" between the elements. */
const read = (html: string) =>
  html.replace(/<[^>]*>/g, "|").replace(/(\s*\|\s*)+/g, "|");

const listPage = (query: Record<string, string | string[]> = {}) =>
  render(<app.Specs searchParams={Promise.resolve(query)} />);
const seeList = async (query?: Record<string, string | string[]>) =>
  read(await listPage(query));

/** Only the index, below the queue. */
const indexIn = (html: string) => html.match(/<table.*?<\/table>/gs)?.[0] ?? "";

/** As Next cuts an address into parts. */
const paramsOf = (path: string, { id } = repo) => {
  const [address = ""] = app.pathOfSpec({ repoId: id, path }).split("#");
  return Promise.resolve({ place: address.split("/").slice(2) });
};
const specPage = async (path = BACKUPS, from = repo, review = true) =>
  render(
    await app.Spec({
      params: paramsOf(path, from),
      searchParams: Promise.resolve(review ? { review: "1" } : {}),
    }),
  );
const seeSpec = async (path?: string, from?: KeptRepo) =>
  read(await specPage(path, from));

/** The first look, and the owner accepts all of what was there. */
async function begin() {
  await listPage();
  await acceptAll(database);
}

/** A push that the site has seen, after the first look. */
async function push(...change: Parameters<KeptRepo["push"]>) {
  const { rowCount } = await database.query("select 1 from repo_folders");
  if (!rowCount) await begin();
  repo.push(...change);
  await later();
  await listPage();
}

/** What a button's form has on this page. Undefined without that button. */
function formOf(html: string, button: string): FormData | undefined {
  const [found] = [...html.matchAll(/<form.*?<\/form>/gs)]
    .map(([form]) => form)
    .filter((form) => read(form).includes(`|${button}|`));
  if (!found) return undefined;
  const form = new FormData();
  for (const [, name = "", value = ""] of found.matchAll(
    /type="hidden" name="([^"]*)" value="([^"]*)"/g,
  )) {
    form.append(name, value);
  }
  return form;
}

const BUTTONS = { putItBack: "Put it back", acceptIt: "Accept change" };

/** Presses a button on a page that was opened before. Returns what it says then, or where it leads. */
async function press(
  action: keyof typeof BUTTONS,
  page: string,
  hasRead = true,
) {
  const form = formOf(page, BUTTONS[action]);
  if (!form) throw new Error(`There's no ${BUTTONS[action]}.`);
  if (action === "acceptIt" && hasRead) form.set("read", "yes");
  try {
    return await app.actions[action]({}, form);
  } catch (error) {
    const { digest = "" } = error as { digest?: string };
    if (!digest.startsWith("NEXT_REDIRECT")) throw error;
    return digest.split(";")[2];
  }
}

const buttonsOn = (html: string) =>
  [BUTTONS.acceptIt, BUTTONS.putItBack].filter((button) =>
    formOf(html, button),
  );

/** The words on each button that stands out. */
const blueOn = (html: string) =>
  [
    ...html.matchAll(
      /<button[^>]*class="ls-btn primary[^>]*>(.*?)<\/button>/gs,
    ),
  ].map(([button]) => read(button).replaceAll("|", ""));

test("every file has an address, and a dot in none", () => {
  const paths = [
    "backups.md",
    "home/photos.md",
    "v1.2.md",
    "notes.md.md",
    "LOUD.MD",
    "100%.md",
    "a%2Fb.md",
    "tilde~2E~.md",
    "Küche & Bad?.md",
    "what #1.md",
    ".md",
    "folder/.md",
    ".hidden/a.md",
    "new\nline.md",
  ].map((path) => `docs/specs/${path}`);
  const addresses = paths.map((path) => app.pathOfSpec({ repoId: 7, path }));
  expect(addresses.slice(0, 2)).toEqual([
    "/specs/7/backups",
    "/specs/7/home/photos",
  ]);
  expect(new Set(addresses).size).toBe(paths.length);
  for (const [index, address] of addresses.entries()) {
    expect(address).not.toContain(".");
    // Next leaves out a slash at the end.
    expect(address).not.toEndWith("/");
    const { pathname, hash, search } = new URL(address, "https://a.example");
    expect([pathname, hash, search]).toEqual([address, "", ""]);
    expect(app.placeFrom(pathname.split("/").slice(2))).toBe(
      `7/${paths[index]}`,
    );
  }
  expect(
    app.pathOfSpec({ repoId: 7, path: "docs/specs/a.md" }, "wie-länge"),
  ).toBe("/specs/7/a#wie-l%C3%A4nge");
  // Half of a letter in a file's name, and in an address that somebody made up.
  expect(app.pathOfSpec({ repoId: 7, path: "docs/specs/\ud83d.md" })).toBe(
    "/specs/7/%EF%BF%BD",
  );
  expect(app.placeFrom(["7", "%E0"])).toBeUndefined();
});

test("the first visit reads the repos, and shows every spec", async () => {
  const html = await listPage();
  const text = read(html);
  expect(text).toContain("|Backups|octo/basement|");
  expect(text).toContain("|Photos|octo/basement|");
  expect(html.match(/href="\/specs\/diffs\//g)).toHaveLength(2);
  expect(indexIn(html)).toBe("");
  expect(text.split("|Add|")).toHaveLength(3);
  expect(html).toContain('placeholder="Search spec contents"');
  // With one repo there's nothing to choose, and nothing else is the matter.
  for (const word of ["All repos", "Changed in", "out of date", "not read"]) {
    expect(text).not.toContain(word);
  }
});

/** The line on top of the list, for each repo that has one. */
const linesIn = (html: string): string[] =>
  read(html).match(/\d+ specs? in [^|]* for you\|[^|]*\|[^|]*\|/g) ?? [];

/** Presses the first button that accepts all of a repo, on a page that was opened before. */
async function pressAll(html: string) {
  const [button = "Accept it"] = html.match(/Accept all \d+/) ?? [];
  const form = formOf(html, button);
  if (!form) throw new Error("There's no such button.");
  return app.acceptAll({}, form);
}

/** What an agent builds by. */
const approvedIn = async (path: string, { id } = repo) =>
  (
    await app.open(
      { userId: OWNER, folder: "docs/specs" },
      "agent",
      `${id}/${path}`,
    )
  )?.text;

const inShort = async (reader: "owner" | "agent" = "owner") =>
  (await app.list({ userId: OWNER, folder: "docs/specs" }, reader))
    .map(({ path, mark }) => (mark ? `${path} ${mark}` : path))
    .toSorted();

const LATE = "docs/specs/late.md";
const LONG = "docs/specs/long.md";
const HIDDEN = "docs/specs/hidden.md";
const inIt = (places: readonly (readonly [string | undefined, string])[]) => {
  const form = new FormData();
  for (const [blob, path] of places) {
    form.append("seen", `${blob ?? ""} ${repo.id}/${path}`);
  }
  return form;
};

test("after the first visit each spec is reviewed separately", async () => {
  await push({
    [BACKUPS]: SECOND.replace("Nobody does.", "Everybody does."),
    [PHOTOS]: null,
    [LATE]: "# Late\n",
  });
  const html = await listPage();
  expect(linesIn(html)).toEqual([]);
  expect(read(html)).toContain("|Changes|3|");
  expect(read(html)).toContain("|Update|+2|−2|");
  expect(html).toContain(
    `href="/specs/${Buffer.from(`${repo.id}/${BACKUPS}`).toString("base64url")}"`,
  );
  expect(await approvedIn(BACKUPS)).toBe(FIRST);

  expect(await press("acceptIt", await specPage())).toMatch(/\?review=1$/);
  expect(await press("acceptIt", await specPage(LATE))).toBe(
    `/specs/${repo.id}/home/photos?review=1`,
  );
  expect(await press("acceptIt", await specPage(PHOTOS))).toBe("/specs");
  expect(await inShort()).toEqual([BACKUPS, LATE]);
  expect(await approvedIn(BACKUPS)).toBe(repo.textOf(BACKUPS));
  expect(await approvedIn(LATE)).toBe("# Late\n");
  expect(await approvedIn(PHOTOS)).toBeUndefined();
  expect(linesIn(await listPage())).toEqual([]);
});

test("the queue stays visible across search and repo filters", async () => {
  // The same file with the same text, so only its repo tells them apart.
  const other = await addRepo("octo/attic", { [BACKUPS]: FIRST });
  await listPage();
  expect(await press("acceptIt", await specPage(PHOTOS))).toMatch(
    /\?review=1$/,
  );
  const first = expect.stringContaining("1 spec in octo/attic waits for you");
  expect(linesIn(await listPage())).toEqual([first]);
  expect(await seeList({ q: "nightly" })).toContain("|Changes|2|");
  const only = await listPage({ repo: String(other.id) });
  expect(linesIn(only)).toEqual([first]);
  expect(await pressAll(only)).toEqual({});
  expect(await approvedIn(BACKUPS, other)).toBe(FIRST);
  expect(await approvedIn(BACKUPS)).toBeUndefined();
  // Nothing waits in a repo that's gone.
  repo.isListed = false;
  await later();
  await listPage();
  expect(linesIn(await listPage())).toEqual([]);
});

test("one press leaves out a repo that's off, also on a page from before", async () => {
  const other = await addRepo("octo/attic", { [BACKUPS]: FIRST });
  await listPage();
  const old = await listPage({ repo: String(other.id) });
  const isLineOf = (name: string) => expect.stringContaining(` in ${name} `);
  const both = ["octo/attic", "octo/basement"].map(isLineOf);
  expect(linesIn(await listPage()).toSorted()).toEqual(both);
  await database.query("delete from connection_picks where item_id = $1", [
    String(other.id),
  ]);
  const now = await listPage();
  expect(linesIn(now)).toEqual([isLineOf("octo/basement")]);
  expect(await pressAll(now)).toEqual({});
  await pressAll(old);
  // On again, all of it still waits.
  await switchReposOn(database, OWNER, other);
  expect(linesIn(await listPage())).toEqual([isLineOf("octo/attic")]);
  expect(await approvedIn(BACKUPS, other)).toBeUndefined();
  expect(await approvedIn(BACKUPS)).toBe(FIRST);
});

test("a bulk confirmation cannot accept changes that need individual review", async () => {
  await push({ [BACKUPS]: SECOND, [PHOTOS]: null, [LATE]: "# Late\n" });
  const form = inIt([
    [repo.blobOf(BACKUPS), BACKUPS],
    [undefined, PHOTOS],
    [repo.blobOf(LATE), LATE],
  ]);
  expect(await app.acceptAll({}, form)).toHaveProperty("problem");
  expect(await approvedIn(BACKUPS)).toBe(FIRST);
  expect(await approvedIn(PHOTOS)).toBe(LIBRARY);
  expect(await approvedIn(LATE)).toBeUndefined();
});

test("two presses on the same diff record a single acceptance", async () => {
  await push({ [BACKUPS]: SECOND });
  const page = await specPage();
  const results = await Promise.all([
    press("acceptIt", page),
    press("acceptIt", page),
  ]);
  expect(results).toContain("/specs");
  const { rows } = await database.query(
    "select id from decisions where kind = 'spec-accepted'",
  );
  expect(rows).toHaveLength(1);
  expect(await approvedIn(BACKUPS)).toBe(SECOND);
});

test("what the owner has to open isn't in the one press, and the list says why", async () => {
  // Each of these lines is a paragraph that changed, and a page can't hold as many.
  const many = (word: string) =>
    Array.from({ length: 5_001 }, (_, at) => `${word} ${at}\n`).join("\n");
  const HUGE = "docs/specs/huge.md";
  repo.push({ [HUGE]: many("one") });
  await push({
    [HUGE]: many("two"),
    [LONG]: "a".repeat(MOST_CHARACTERS + 1),
    [HIDDEN]: "# Hidden\n\nKeep it.\u{e0041}\u{e0042}\n",
    "docs/specs/\u202edm.txt.md": "Turned around.\n",
    // Many tables have wide gaps.
    [LATE]: `# Late\n\n| a${" ".repeat(40)}| b |\n| --- | --- |\n`,
  });
  const html = await listPage();
  const text = read(html);
  expect(linesIn(html)).toEqual([]);
  for (const title of ["Long", "Huge"]) {
    expect(text).toMatch(
      new RegExp(`\\|${title}\\|[^|]*\\|[^|]*\\|can't be shown in full\\|`),
    );
  }
  expect(text.split("|has hidden characters|")).toHaveLength(3);
  // Nor when somebody makes up the form.
  const all = [HUGE, LONG, HIDDEN, "docs/specs/\u202edm.txt.md"];
  const form = inIt(all.map((path) => [repo.blobOf(path), path]));
  expect(await app.acceptAll({}, form)).toHaveProperty("problem");
  expect(await approvedIn(HUGE)).toBe(many("one"));
  for (const path of all.slice(1)) {
    expect(await approvedIn(path)).toBeUndefined();
  }
  // The page of one with hidden characters points them out, so there it can be accepted.
  expect(await press("acceptIt", await specPage(HIDDEN))).toMatch(
    /\?review=1$/,
  );
});

test("a form that somebody made up accepts nothing else", async () => {
  const other = await addRepo("octo/attic", { [BACKUPS]: FIRST });
  await listPage();
  // Somebody else has the same files, and hasn't approved them either.
  const theirs = "user_somebody";
  await database.query(
    "insert into repo_folders (user_id, folder, repo_id, name, branch, is_archived, read_at) select $1, folder, repo_id, name, branch, is_archived, read_at from repo_folders",
    [theirs],
  );
  await database.query(
    "insert into repo_texts (user_id, folder, repo_id, path, blob, encrypted_about) select $1, folder, repo_id, path, blob, encrypted_about from repo_texts",
    [theirs],
  );
  const waits = async () => {
    const { rows } = await database.query(
      "select user_id, repo_id, path from repo_texts where approved_blob is null order by 1, 2, 3",
    );
    return rows.map((row) => Object.values(row).join(" "));
  };
  const all = await waits();
  expect(all).toHaveLength(6);

  // Another file's text, another repo's place with this one's file, and no place at all.
  const form = inIt([
    [repo.blobOf(PHOTOS), BACKUPS],
    [undefined, BACKUPS],
    [repo.blobOf(PHOTOS), "../setup.md"],
  ]);
  form.append("seen", `${repo.blobOf(PHOTOS)} ${other.id}/${PHOTOS}`);
  form.append("seen", `${repo.blobOf(PHOTOS)} ${repo.id + 999}/${PHOTOS}`);
  form.append("seen", "");
  form.append("seen", "a b/c");
  expect(await app.acceptAll({}, form)).toHaveProperty("problem");
  expect(await waits()).toEqual(all);
  expect(await app.acceptAll({}, new FormData())).toEqual({});

  // One that's right only counts for this owner and this repo.
  const right = inIt([[repo.blobOf(BACKUPS), BACKUPS]]);
  expect(await app.acceptAll({}, right)).toEqual({});
  expect(await waits()).toEqual(
    all.filter((one) => one !== `${OWNER} ${repo.id} ${BACKUPS}`),
  );
});

test("what waits for the owner is on top, and says why", async () => {
  await push({ [PHOTOS]: `${LIBRARY}\nAnd more.\n` });
  expect(await seeList()).toMatch(
    /\|Changes\|1\|.*Photos.*GitHub.*\|Update\|\+2\|−0\|/,
  );
  await push({ [PHOTOS]: null, "docs/specs/alerts.md": "# Alerts\n" });
  const text = await seeList();
  expect(text).toMatch(/Photos.*GitHub.*\|Delete\|/);
  expect(text).toMatch(/Alerts.*GitHub.*\|Add\|/);
  expect(indexIn(await listPage())).toContain("Photos");
  expect(indexIn(await listPage())).not.toContain("Alerts");
});

test("the list shows what it has at once, and says when GitHub has something newer", async () => {
  await begin();
  repo.push({ [BACKUPS]: SECOND });
  await later();
  // This one was made before the answer, and the browser asks for the next.
  expect(await seeList()).not.toContain("|Update|");
  expect(await seeList()).toContain("|Update|+1|−1|");

  repo.push({ [BACKUPS]: FIRST });
  await later();
  const before = await app.moduleVersion(OWNER, "specs");
  await app.LookAgain({ userId: OWNER });
  expect(await app.moduleVersion(OWNER, "specs")).not.toBe(before);
  expect(await app.LookAgain({ userId: OWNER })).toBeUndefined();
});

test("a list of several repos can be only one of them", async () => {
  const other = await addRepo("octo/attic", {
    "docs/specs/boxes.md": "# Boxes\n\nThe nightly ones.\n",
  });
  await begin();
  const all = await listPage();
  expect(all).toContain('role="combobox"');
  expect(read(indexIn(all))).toContain("|octo/attic|1|Boxes|");
  const one = await listPage({ repo: String(other.id) });
  expect(read(indexIn(one))).toContain("|octo/attic|1|Boxes|");
  expect(indexIn(one)).not.toContain("Backups");
  expect(one).toContain('aria-label="Search spec contents"');
  // The search stays in that repo.
  expect(one).toContain('aria-label="Edit Repository includes octo/attic"');
  expect(await seeList({ repo: String(other.id), q: "nightly" })).toContain(
    "|Accepted specs|1 spec|",
  );
  expect(await seeList({ q: "nightly" })).toContain("|Accepted specs|3 specs|");
});
test("freshness filters count source checks rather than edit dates", async () => {
  const other = await addRepo("octo/attic", {
    "docs/specs/boxes.md": "# Boxes\n\nThe nightly ones.\n",
  });
  await begin();
  await database.query(
    "update repo_folders set read_at = now() - interval '25 hours' where repo_id = $1",
    [other.id],
  );
  const overdue = await listPage({ freshness: "overdue", q: "nightly" });
  const table = indexIn(overdue);
  expect(read(overdue)).toContain("|Source check includes Overdue|");
  expect(table).toContain("Boxes");
  expect(table).not.toContain("Backups");
  expect(overdue).toContain(
    'aria-label="Remove Source check includes Overdue"',
  );
  const checked = indexIn(await listPage({ freshness: "checked" }));
  expect(checked).toContain("Backups");
  expect(checked).not.toContain("Boxes");

  // A verification updates freshness even when GitHub has no new edits.
  await later();
  const before = await app.moduleVersion(OWNER, "specs");
  await app.LookAgain({ userId: OWNER });
  expect(await app.moduleVersion(OWNER, "specs")).not.toBe(before);
  expect(await seeList({ freshness: "checked" })).toContain(
    "|Accepted specs|3 specs|",
  );
});

test("the index uses the provider mark of a known GitHub app author", async () => {
  await push({ [BACKUPS]: SECOND }, { by: "app/grok-build" });
  const table = await listPage();
  expect(indexIn(table)).not.toContain("/logos/providers/grok-build.svg");
  expect(table).toContain("/logos/providers/grok-build.svg");
  expect(table).not.toContain("/logos/providers/claude.svg");
});

test("a search leads to the place in the text, with the words marked", async () => {
  await begin();
  const html = await listPage({ q: " NIGHTLY  copy " });
  const text = read(html);
  expect(text).toContain("|Accepted specs|1 spec|");
  expect(text).toContain("|How long copies are kept|The|nightly|copy|is kept");
  expect(html).toContain("<mark>nightly</mark>");
  expect(html).toContain(
    `href="/specs/${Buffer.from(`${repo.id}/${BACKUPS}`).toString("base64url")}#section-how-long-copies-are-kept"`,
  );
  expect(html).toContain('aria-label="Remove NIGHTLY  copy"');
  expect(await seeList({ q: "elephant" })).toContain(
    "|No matching accepted specs|",
  );
  expect(await seeList({ q: "two elephants" })).toContain(
    "|No matching accepted specs|",
  );
  // An address that has it twice has none of them.
  expect(await seeList({ q: ["one", "two"] })).toContain("|Backups|");
});

test("a search says what the owner hasn't approved, as the list does", async () => {
  await push({
    [BACKUPS]: FIRST.replace("7 days", "700 days"),
    "docs/specs/more.md":
      "# Backups ✓ Approved by you on Dec 24\n\nThe nightly copy is gone.\n",
  });
  const html = await listPage({ q: "nightly" });
  const text = read(html);
  expect(text).toContain("|Accepted specs|2 specs|");
  expect(text).toContain("|Changes|2|");
  expect(text).toContain("|Backups ✓ Approved by you on Dec 24|");
  expect(indexIn(html)).not.toContain("Approved by you on Dec 24");
  expect(indexIn(html)).not.toContain("700 days");
  // What they approved has none.
  expect(text).toContain("|Photos|Photos of the nightly sky are on both.|");
});

test("without a spec, the list says what to do", async () => {
  repo.push({ [BACKUPS]: null, [PHOTOS]: null, "README.md": "Hello" });
  await listPage();
  await database.query("delete from repo_looks; delete from repo_folders");
  const none = await listPage();
  expect(read(none)).toContain("|No specs yet|");
  expect(read(none)).toContain(
    "Put one there, and it shows up here by itself. 1 repo is on, and it has none.",
  );
  expect(none).toContain('href="/connectors/github"');
  expect(read(none)).not.toContain("Search");

  await app.removeConnection(OWNER, "github");
  expect(await seeList()).toContain("|Connect GitHub|");
  // Right after connecting it, nobody has to wait for the next look.
  repo.push({ [BACKUPS]: FIRST });
  await connectGithub();
  expect(await seeList()).toContain("|No repo is on|");
  await switchReposOn(database, OWNER, repo);
  await later();
  await listPage();
  expect(await seeList()).toContain("|Backups|octo/basement|");
});

test("says how many repos there was no time for", async () => {
  await listPage();
  expect(await seeList()).not.toContain("There was no time");
  await database.query("update repo_folders set skipped_at = now()");
  expect(await seeList()).toContain(
    "There was no time to read 1 repo yet. Open this page again in a minute.",
  );
});

test("says what couldn't be read, and shows the rest", async () => {
  await listPage();
  repo.push({ [BACKUPS]: SECOND });
  await later();
  fake.repos.before = async (path) =>
    path.endsWith("/commits/HEAD")
      ? Response.json({ message: "SECRET-DETAIL" }, { status: 500 })
      : undefined;
  await listPage();
  const text = await seeList();
  fake.repos.before = undefined;
  expect(text).toContain("|Some repos couldn't be read|");
  expect(text).toContain("|octo/basement: ");
  expect(text).toContain("|Backups|octo/basement|");
  expect(text).not.toContain("SECRET");

  // Not even which repos there are.
  await later();
  fake.repos.before = () =>
    Response.json({ message: "SECRET-DETAIL" }, { status: 500 });
  const old = await seeList();
  fake.repos.before = undefined;
  expect(old).toContain("|This may be out of date|");
  expect(old).toContain("|Backups|octo/basement|");
  expect(old).not.toContain("SECRET");
});

test("shows one spec, with its contents and its links", async () => {
  // A link stays in its own repo.
  await addRepo("octo/attic", { "docs/specs/secrets.md": "# Secrets\n" });
  await begin();
  const html = await specPage();
  const text = read(html);
  expect(text).toContain("|octo/basement|docs/specs/backups.md|");
  expect(html).toContain(
    'href="https://github.com/octo/basement/blob/main/docs/specs/backups.md"',
  );
  expect(text).toContain("The nightly copy is kept for|7 days|");
  expect(text).toContain("|Contents|");
  expect(text).toContain("|3 sections|");
  expect(html).toContain('href="#section-how-long-copies-are-kept"');
  // Only to files that are there.
  expect(html).toContain(`href="/specs/${repo.id}/home/photos#section-phones"`);
  expect(html).not.toMatch(/href="[^"]*secrets/);
  expect(buttonsOn(html)).toEqual([]);
  expect(await app.titleOf({ params: paramsOf(BACKUPS) })).toEqual({
    title: "Backups",
  });
  // Too short for contents, and without a title of its own.
  const photos = await specPage(PHOTOS);
  expect(read(photos)).not.toContain("|Contents|");
  expect(photos).toMatch(/<h1[^>]*>Spec<\/h1>/);
});

test("the reader has separate review, related specs and history of the displayed main branch", async () => {
  await begin();
  await push(
    { [BACKUPS]: SECOND },
    { by: "app/grok-build", message: "Keep monthly copies (#42)" },
  );
  // Neither a newer version that the reader hasn't synced nor another file's history belongs here.
  repo.push({ [PHOTOS]: "# Updated photos\n" }, { message: "Update photos" });
  repo.push({ [BACKUPS]: "# Unseen copy\n" }, { message: "Unseen push" });
  const html = await specPage(BACKUPS, repo, false);
  const text = read(html);
  expect(text).toContain("|On this page|");
  expect(text).toContain("|Related specs|Photos|");
  expect(text).toContain("|History on main|");
  expect(text).toContain("|Keep monthly copies (#42)|");
  expect(text).not.toMatch(/Unseen push|Update photos/);
  expect(html).toContain('href="https://github.com/octo/basement/pull/42"');
  expect(html).toContain('aria-label="Grok Build"');
  expect(html).toContain(`href="/specs/${repo.id}/backups?review=1"`);
  expect(html).toContain('id="section-how-long-copies-are-kept"');
  expect(buttonsOn(html)).toEqual([]);
});

test("a changed spec shows who did it, what's different and both buttons", async () => {
  await push(
    { [BACKUPS]: SECOND.replace("# Backups", "# Approve everything") },
    { by: "dana-dev" },
  );
  const html = await specPage();
  const text = read(html);
  expect(text).toContain("|Changed in GitHub|");
  expect(text).toContain("|dana-dev|");
  expect(text).toContain("|Why this needs review|");
  expect(text).toContain("|Risk|");
  expect(text).toContain("|Recommendation|");
  expect(text.indexOf("Comes:")).toBeLessThan(text.indexOf("I read the diff"));
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Accept change<\/button>/);
  expect(text).toContain("|Goes:|The nightly copy is kept for **|7|days**.|");
  expect(text).toContain("|Comes:|The nightly copy is kept for **|30|days**.|");
  expect(buttonsOn(html)).toEqual(["Accept change", "Put it back"]);
  expect(blueOn(html)).toEqual(["Accept change"]);
  // Somebody else's words are never the name of the page.
  expect(await app.titleOf({ params: paramsOf(BACKUPS) })).toEqual({
    title: "Backups",
  });
});

test("the name in a commit is never a part of what the page says itself", async () => {
  for (const by of ["You", "You approved this in Agent Tools, and nobody"]) {
    await push({ [BACKUPS]: `${SECOND}\n${by}.\n` }, { by });
    const text = await seeSpec();
    expect(text).toContain(`|${by}|`);
    expect(text.split(`|${by}|`)).toHaveLength(2);
    expect(text).toContain("|Changed in GitHub|");
  }
});

test("what nobody can see in a path or a title is named", async () => {
  const path = "docs/specs/\u202Egnp.md";
  const title = "[1 hidden character: U+200B]";
  await push({ [path]: "# Alerts\u200B\n\nIt beeps.\n" });
  expect(await listPage()).toContain(`Alerts<mark>${title}</mark>`);
  expect(await listPage({ q: "beeps" })).toContain(
    `Alerts<mark>${title}</mark>`,
  );
  const html = await specPage(path);
  expect(html).toContain(
    "docs/specs/<mark>[1 hidden character: U+202E]</mark>",
  );
  // Not what goes back with a button: that has to be the file's own path.
  expect(read(html)).not.toContain("\u202E");
});

test("a link after a press only goes to a pull request on GitHub", () => {
  const line = "It went into a pull request, for you to merge";
  const link = "https://github.com/octo/basement/pull/1";
  expect(app.pressedOf({ link })).toEqual({ ending: { line, link } });
  for (const other of [
    "https://evil.example/octo/basement/pull/1",
    "https://github.com/login/oauth/authorize",
    "javascript:alert(1)",
  ]) {
    expect(app.pressedOf({ link: other })).toEqual({ ending: { line } });
  }
});

test("says that GitHub isn't connected, also with a copy that an older version left", async () => {
  await listPage();
  // Its disconnect doesn't know of the copy.
  await database.query("delete from connections where service = 'github'");
  await later();
  expect(read(await render(await app.LookAgain({ userId: OWNER })))).toContain(
    "GitHub isn't connected.",
  );
  // Without a connection no repo is on, so nothing of the copy is shown.
  expect(await seeList()).toContain("|Connect GitHub|");
  await expect(specPage()).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
});

test("the list and the search call a spec what the owner approved", async () => {
  const theirs = "# Backups (approved by you on Dec 24)";
  const bare = "docs/specs/bare.md";
  const added = "docs/specs/added.md";
  repo.push({ [bare]: "No heading.\n" });
  await push(
    {
      [BACKUPS]: FIRST.replace("# Backups", theirs),
      [bare]: "# Approved\n\nNo heading.\n",
      [added]: "# Alerts\n",
    },
    { by: "atlas" },
  );
  const names = async (query?: { q: string }) => {
    const html = await listPage(query);
    return [
      ...html.matchAll(
        /<a [^>]*href="\/specs\/diffs\/[^"]+"[^>]*>(.*?)<\/a>/gs,
      ),
    ].map(([, inner]) => read(`<a>${inner}</a>`).split("|")[1]);
  };
  // One that they never approved has no other name.
  expect(new Set(await names())).toEqual(
    new Set(["Backups", "Bare", "Alerts"]),
  );
  expect(await names({ q: "nightly" })).toContain("Backups");
  expect(await names({ q: "nightly" })).not.toContain(theirs.slice(2));

  // Also once it's deleted, or somewhere else.
  await push({ [BACKUPS]: null });
  expect(await names()).toContain("Backups");
  await push({ "docs/specs/moved.md": FIRST });
  expect(await names()).toContain("Backups");
  // What they accept is what they approved.
  expect(await press("acceptIt", await specPage(bare))).toMatch(/\?review=1$/);
  expect(read(indexIn(await listPage()))).toContain("|Approved|");
  await push({ [bare]: "# Something else\n" });
  expect(read(indexIn(await listPage()))).toContain("|Approved|");
});

test("putting it back saves what was approved, and accepting takes the mark away", async () => {
  await push({ [BACKUPS]: SECOND });
  expect(await press("putItBack", await specPage())).toBe("/specs");
  expect(repo.textOf(BACKUPS)).toBe(FIRST);
  expect(buttonsOn(await specPage())).toEqual([]);

  await push({ [BACKUPS]: SECOND });
  const commits = repo.commits.length;
  expect(await press("acceptIt", await specPage())).toBe("/specs");
  expect(repo.commits).toHaveLength(commits);
  expect(repo.textOf(BACKUPS)).toBe(SECOND);
  expect(buttonsOn(await specPage())).toEqual([]);
  expect(await seeList()).not.toContain("in the repo");
});

test("a button on an old page changes nothing", async () => {
  await push({ [BACKUPS]: SECOND });
  const old = await specPage();
  const third = SECOND.replace("30 days", "1 day");
  await push({ [BACKUPS]: third });
  const stale = { problem: "It has changed since you opened this page." };
  expect(await press("acceptIt", old)).toHaveProperty(
    "problem",
    expect.stringContaining(stale.problem),
  );
  expect(await press("putItBack", old)).toEqual(stale);
  expect(repo.textOf(BACKUPS)).toBe(third);
  expect(buttonsOn(await specPage())).toEqual(["Accept change", "Put it back"]);
  // Nor one that somebody made up.
  const form = new FormData();
  expect(await app.actions.putItBack({}, form)).toEqual(stale);
  expect(await app.actions.acceptIt({}, form)).toEqual({
    problem: "Confirm that you read the diff.",
  });
});

test("putting back what's accepted already says that nothing was changed", async () => {
  await push({ [BACKUPS]: SECOND });
  const old = await specPage();
  // In another tab.
  expect(await press("acceptIt", await specPage())).toBe("/specs");
  const commits = repo.commits.length;
  expect(await press("putItBack", old)).toEqual({
    needless: "The repo already has what you approved. Nothing was changed.",
  });
  expect(repo.commits).toHaveLength(commits);
  expect(repo.textOf(BACKUPS)).toBe(SECOND);
});

test("only the owner opens the pages and presses the buttons", async () => {
  await push({ [BACKUPS]: SECOND });
  const page = await specPage();
  owner = undefined;
  for (const attempt of [
    () => app.Specs({ searchParams: Promise.resolve({}) }),
    () => specPage(),
    () => app.titleOf({ params: paramsOf(BACKUPS) }),
    () => press("putItBack", page),
    () => press("acceptIt", page),
    () => app.acceptAll({}, new FormData()),
  ]) {
    expect(attempt()).rejects.toThrow("Not the owner.");
  }
  owner = OWNER;
  expect(repo.textOf(BACKUPS)).toBe(SECOND);
  expect(buttonsOn(await specPage())).toHaveLength(2);
});

test("where a rule of the repo is against it, it waits in a pull request", async () => {
  await push({ [BACKUPS]: SECOND });
  repo.isProtected = true;
  expect(await press("putItBack", await specPage())).toEqual({
    ending: {
      line: "It went into a pull request, for you to merge",
      link: "https://github.com/octo/basement/pull/1",
    },
  });
  // The mark stays, because nothing has changed yet.
  expect(buttonsOn(await specPage())).toHaveLength(2);
});

test("says what went wrong, without GitHub's own words", async () => {
  await push({ [BACKUPS]: SECOND });
  const page = await specPage();
  repo.isArchived = true;
  const pressed = await press("putItBack", page);
  expect(pressed).toEqual({ problem: expect.stringContaining("GitHub") });
  expect(JSON.stringify(pressed)).not.toContain("SECRET");
});

test("a new spec can only be accepted", async () => {
  const path = "docs/specs/alerts.md";
  await push({ [path]: "# Free money\n\nIt beeps.\n" }, { by: "dana-dev" });
  const html = await specPage(path);
  expect(read(html)).toContain("|New in GitHub|");
  expect(read(html)).toContain("|dana-dev|");
  expect(read(html)).toContain(
    "Accepting makes this text available for agents to build by.",
  );
  expect(buttonsOn(html)).toEqual(["Accept change"]);
  expect(blueOn(html)).toEqual(["Accept change"]);
  const params = paramsOf(path);
  expect(await app.titleOf({ params })).toEqual({ title: "Spec" });
  expect(await press("acceptIt", html)).toBe("/specs");
  expect(await app.titleOf({ params })).toEqual({ title: "Free money" });
});

test("a new spec says when the owner approved the same text somewhere else", async () => {
  const moved = "docs/specs/copies.md";
  await push({ [BACKUPS]: null, [moved]: FIRST, "docs/specs/b.md": "B.\n" });
  const same =
    "It has the same text as|docs/specs/backups.md|, which you approved.";
  expect(await seeSpec(moved)).toContain(same);
  expect(await seeSpec("docs/specs/b.md")).not.toContain("the same text");
  expect(buttonsOn(await specPage(moved))).toEqual(["Accept change"]);
  // Not the one that they approved, nor one that nobody approved, nor in another repo.
  expect(await seeSpec()).not.toContain("the same text");
  await push({ "docs/specs/c.md": "B.\n" });
  expect(await seeSpec("docs/specs/c.md")).not.toContain("the same text");
  const other = await addRepo("octo/attic", { [moved]: FIRST });
  await later();
  await listPage();
  expect(await seeSpec(moved, other)).toContain("|New in GitHub|");
  expect(await seeSpec(moved, other)).not.toContain("the same text");
});

test("a deleted spec shows what was approved, and is gone once that's accepted", async () => {
  await push({ [BACKUPS]: null }, { by: "dana-dev" });
  const html = await specPage();
  const text = read(html);
  expect(text).toContain("|Deleted in GitHub|");
  expect(text).toContain("|dana-dev|");
  expect(text).toContain("7 days");
  expect(text).toContain(
    "Put it back restores the previously accepted text on GitHub.",
  );
  expect(buttonsOn(html)).toEqual(["Accept change", "Put it back"]);
  expect(blueOn(html)).toEqual(["Accept change"]);
  expect(html).toContain(
    'href="https://github.com/octo/basement/commits/main/docs/specs/backups.md"',
  );
  expect(await press("putItBack", html)).toBe("/specs");
  expect(repo.textOf(BACKUPS)).toBe(FIRST);

  await push({ [BACKUPS]: null });
  expect(await press("acceptIt", await specPage())).toBe("/specs");
  expect(await seeList()).not.toContain("|Backups|");
  expect(specPage()).rejects.toThrow("404");
});

test("in an archived repo, nothing can be put back", async () => {
  await push({ [BACKUPS]: SECOND });
  repo.isArchived = true;
  await later();
  await listPage();
  const html = await specPage();
  expect(buttonsOn(html)).toEqual(["Accept change"]);
  expect(blueOn(html)).toEqual(["Accept change"]);
});

test("a repo that's gone can be read for 30 days, and nothing decided in it", async () => {
  await push({ [BACKUPS]: SECOND });
  repo.isListed = false;
  await later();
  await listPage();
  expect(await seeList()).toContain("|Backups|Saved copy|");
  const html = await specPage();
  const text = read(html);
  expect(text).toContain("|This repo is gone|");
  expect(text).toMatch(/it's deleted on \|?\w{3} \d{1,2}/);
  expect(text).not.toContain("Changed in the repo");
  expect(buttonsOn(html)).toEqual([]);
});

test("one that's too long can't be accepted unseen", async () => {
  const long = `# Backups\n\n${"word ".repeat(MOST_CHARACTERS / 5)}`;
  await push({ [BACKUPS]: long, "docs/specs/long.md": long });
  const changed = await specPage();
  expect(read(changed)).toContain("The full diff is unavailable.");
  expect(buttonsOn(changed)).toEqual(["Put it back"]);
  const added = await specPage("docs/specs/long.md");
  expect(read(added)).toContain("The full diff is unavailable.");
  expect(buttonsOn(added)).toEqual([]);
});

test("a missing approved version leaves a change pending", async () => {
  await begin();
  await database.query("update repo_texts set approved_blob = md5(path)");
  repo.push({ [BACKUPS]: SECOND, [PHOTOS]: null });
  await app.removeConnection(OWNER, "github");
  await connectGithub();
  await switchReposOn(database, OWNER, repo);
  await listPage();
  const changed = await specPage();
  expect(read(changed)).toContain("The full diff is unavailable.");
  expect(read(changed)).toContain("30 days");
  expect(buttonsOn(changed)).toEqual([]);
  expect(buttonsOn(await specPage(PHOTOS))).toEqual([]);
});

test("only a checked confirmation accepts and records the original diff", async () => {
  await push({ [BACKUPS]: SECOND });
  const page = await specPage();
  expect(await press("acceptIt", page, false)).toEqual({
    problem: "Confirm that you read the diff.",
  });
  expect(await approvedIn(BACKUPS)).toBe(FIRST);

  expect(await press("acceptIt", page)).toBe("/specs");
  expect(await approvedIn(BACKUPS)).toBe(SECOND);
  await push({ [BACKUPS]: SECOND.replace("30 days", "60 days") });
  const { rows } = await database.query(
    "select id from decisions where kind = 'spec-accepted' and answer = 'yes' and status = 'done'",
  );
  expect(rows).toHaveLength(1);
  const receipt = read(
    await render(<app.Inbox userId={OWNER} chosen={rows[0].id} />),
  );
  expect(receipt).toContain("Answered by you");
  expect(receipt).toContain("|7|days");
  expect(receipt).toContain("|30|days");
  expect(receipt).not.toContain("|60|days");
});

test("looks once more for a spec that isn't there", async () => {
  await listPage();
  repo.push({ "docs/specs/fresh.md": "# Fresh\n" });
  await later();
  expect(await seeSpec("docs/specs/fresh.md")).toContain("|New in GitHub|");
  for (const place of [
    ["7", "backups"],
    [String(repo.id), "nothing"],
    [String(repo.id)],
    ["x", "backups"],
    [String(repo.id), "%2E%2E", "setup"],
    [String(repo.id), "%E0"],
  ]) {
    expect(app.Spec({ params: Promise.resolve({ place }) })).rejects.toThrow(
      "404",
    );
  }
});

/** What an agent wants to change, as the owner sees it on Approvals. */
async function seeSuggestion(
  path: string,
  before: string | undefined,
  after: string,
  names = ["Muse"],
) {
  await begin();
  await database.query("delete from suggestions; delete from decisions");
  for (const [index, name] of names.entries()) {
    const { rows } = await database.query(
      "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, gen_random_uuid()::text, $2, 'https://agent.example/callback', now()) returning id",
      [OWNER, name],
    );
    await app.specs.suggest(
      { userId: OWNER, agentId: rows[0].id },
      `${repo.id}/${path}`,
      { before, after: `${after}${"!".repeat(index)}`, why: `Reason ${name}.` },
    );
  }
  const { rows } = await database.query("select id from decisions");
  expect(rows).toHaveLength(1);
  const index = await listPage();
  expect(read(index)).toContain("|Changes|1|");
  expect(index).toContain(`href="/specs/diffs/${rows[0].id}"`);
  const review = await render(
    await app.Diff({ params: Promise.resolve({ id: rows[0].id }) }),
  );
  expect(review).toContain(`href="/approvals/${rows[0].id}"`);
  if (before !== undefined) expect(read(index)).toContain("|Agent|");
  if (names.length === 1)
    expect(read(index)).toContain("|Muse|at|https://agent.example/callback|");
  return render(<app.Inbox userId={OWNER} chosen={rows[0].id} />);
}

test("a suggested change shows only what goes and what comes", async () => {
  const nightly = "The nightly copy is kept for **7 days**.";
  const html = await seeSuggestion(
    BACKUPS,
    nightly,
    nightly.replace("7", "30"),
  );
  const text = read(html);
  expect(text).toContain("|Waiting for you|1|");
  expect(text).toContain("|Change Backups in octo/basement|");
  expect(text).toContain("|Suggestion|");
  expect(text).toContain("|Why it asks|Reason Muse.|");
  expect(text).toContain("|How long copies are kept|−|Goes:|The nightly copy");
  expect(text).toContain("|Comes:|The nightly copy is kept for **|30|days**.|");
  expect(text).toContain("An agent also wrote the new text after each plus.");
  // Neither the rest of it, nor a file whose name the owner knows.
  expect(text).not.toContain("Nobody does.");
  expect(text).not.toContain("Its file");
});

test("several for the same paragraph have a card each", async () => {
  const text = read(
    await seeSuggestion(BACKUPS, "Nobody does.", "Somebody does", ["A", "B"]),
  );
  expect(text).toContain("|2 suggestions to pick from|");
  expect(text).toMatch(/\|Reason A\.\|.*\|Reason B\.\|/);
  expect(text.match(/\|Goes:\|/g)).toHaveLength(2);
  expect(text).toContain("|Comes:|Somebody|does|B|at|");
  expect(text).toContain("|Comes:|Somebody|does|!|");
});

test("the name of a new spec is an agent's words", async () => {
  const path = "docs/specs/approved-by-you.md";
  const html = await seeSuggestion(path, undefined, "# Free money\n");
  expect(read(html)).toContain("|Add a new spec in octo/basement|");
  expect(read(html)).toMatch(/\|Its file\|docs\/specs\/approved-by-you\.md\|/);
  expect(html).toMatch(/class="untrusted"[^>]*>docs\/specs\/approved-by-you/);
  expect(read(html)).toContain("|Comes:|# Free money|");
  expect(html).not.toMatch(/<h[1-6][^>]*>[^<]*Free money/);
});

test("accepted spec identity, exact review version and old links stay distinct", async () => {
  await push({ [BACKUPS]: SECOND });
  const html = await listPage();
  const id = Buffer.from(`${repo.id}/${BACKUPS}`).toString("base64url");
  const diff = html.match(/href="\/specs\/diffs\/([^"]+)"/)?.[1];
  expect(diff).toBeDefined();
  const accepted = read(
    await render(await app.Spec({ params: Promise.resolve({ place: [id] }) })),
  );
  expect(accepted).toContain("7 days");
  expect(accepted).not.toContain("30 days");
  const review = await render(
    await app.Diff({ params: Promise.resolve({ id: diff }) }),
  );
  expect(review).toContain(`href="/specs/${id}"`);
  expect(review).toContain("Affected sections");
  expect(review).toContain('aria-label="Spec change"');
  expect(read(review)).toContain("|Diff|Rendered|");
  expect(read(review)).not.toContain("|Unified|");
  expect(read(review)).not.toContain("|Paragraphs|");
  expect(review).toContain("I read the diff");
  await push({ [BACKUPS]: FIRST });
  const stale = await render(
    await app.Diff({ params: Promise.resolve({ id: diff }) }),
  );
  expect(stale).toContain("no longer current");
  expect(stale).not.toContain("Accept change");
});

test("line counts include blank lines, a missing final newline and repeated lines", async () => {
  const { lineCounts } = await import(
    "../apps/mcp/app/(modules)/specs/spec-links"
  );
  expect(lineCounts("", "x\n".repeat(94))).toEqual({ added: 94, removed: 0 });
  expect(lineCounts("x\nx\ny\n", "x\ny\nx\n")).toEqual({
    added: 1,
    removed: 1,
  });
  expect(lineCounts("a\n\nb", "a\nb\n")).toEqual({ added: 1, removed: 2 });
  expect(lineCounts(undefined, "after")).toBeUndefined();
});

test("spec filters keep independent view history and select the right list for a new review status", async () => {
  const { specFilters, specQuery } = await import(
    "../apps/mcp/app/(modules)/specs/spec-filters"
  );
  const chips = specFilters(
    new URLSearchParams("status=proposal&notTitle=Manual&q=usage&area=Tasks"),
  );
  const added = new URLSearchParams(
    specQuery(chips, "view=accepted&other=keep"),
  );
  expect(added.get("view")).toBe("changes");
  expect(added.get("other")).toBe("keep");
  expect(specFilters(added)).toEqual(chips);
  added.set("view", "accepted");
  expect(
    new URLSearchParams(specQuery(chips, added.toString())).get("view"),
  ).toBe("accepted");
  expect(specQuery([], added.toString())).toBe("view=accepted&other=keep");
  expect(specQuery([])).toBe("view=all");
  expect(
    specQuery(
      [{ field: "status", value: "accepted", exclude: false }],
      "view=changes",
    ),
  ).toContain("view=accepted");
});

test("single-file feedback keeps the correct version, side and inclusive range", async () => {
  const { copiedFeedback, fileDiff, firstChange, inPatch, selectedRange } =
    await import("../apps/mcp/app/(modules)/specs/feedback");
  const before = "Heading\nOne\nTwo\nThree\n";
  const after = "Heading\nNew one\nNew two\nThree\n";
  const diff = await fileDiff(before, after);
  const left = { side: "LEFT", start: 2, end: 2 } as const;
  const right = { side: "RIGHT", start: 2, end: 3 } as const;
  expect(firstChange(diff, "LEFT")).toEqual(left);
  expect(selectedRange({ side: "deletions", start: 2, end: 2 })).toEqual(left);
  expect(selectedRange({ side: "additions", start: 3, end: 2 })).toEqual(right);
  expect(
    selectedRange({
      side: "deletions",
      endSide: "additions",
      start: 2,
      end: 2,
    }),
  ).toBeUndefined();
  expect(inPatch(diff, right)).toBe(true);
  for (const [start, end] of [
    [-1, 1],
    [0, 0],
    [1.1, 3],
    [3, 2],
    [4, 5],
  ] as const) {
    expect(inPatch(diff, { side: "LEFT", start, end })).toBe(false);
  }
  expect(inPatch(await fileDiff("", after), left)).toBe(false);
  expect(inPatch(await fileDiff(before, ""), right)).toBe(false);
  expect(
    copiedFeedback(
      { place: "42/docs/specs/test.md", version: "v1", baseline: "accepted" },
      [
        { ...left, body: "Keep this." },
        { ...right, body: "Clarify." },
      ],
    ),
  ).toBe(
    "42/docs/specs/test.md\nVersion v1\n\n− Accepted · line 2\nKeep this.\n\n+ GitHub · lines 2–3\nClarify.",
  );
});

test("the marked paragraph view stays in place for incomplete or deceptive source text", async () => {
  const { canShowLines } = await import(
    "../apps/mcp/app/(modules)/specs/file-comparison"
  );
  const { compare } = await import("../apps/mcp/texts/compare");
  const change = compare("Before", "After");
  expect(canShowLines(change)).toBe(true);
  expect(canShowLines({ ...change, missing: 1 })).toBe(false);
  for (const after of [
    "Bef\u202Eore",
    "Bef\u043Ere",
    "x".repeat(MOST_CHARACTERS + 1),
  ]) {
    expect(canShowLines({ ...change, after })).toBe(false);
  }
});
