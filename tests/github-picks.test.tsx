import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { github } from "@agent-tools/github";
import { Pool } from "pg";
import type { ReactNode } from "react";
import { renderToReadableStream } from "react-dom/server";
import { acceptAll } from "./accept-all";
import { startInProcess } from "./app-in-process";
import { visible } from "./clients";
import { OWNER } from "./fake-clerk";
import { rerouteGithub } from "./fake-github";
import { installedRepos, REPO } from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { codeIn, importsOf } from "./imports";
import { startPostgres } from "./postgres";
import { switchReposOn } from "./switch-repos-on";

// The switches on GitHub's page, where the owner picks the repos that Agent
// Tools gets to: what they save, who may press them, and what the page says. On
// a real Postgres, against a fake GitHub.

const MIGRATIONS = join(import.meta.dir, "../apps/mcp/db/migrations");
const [widgets, first] = installedRepos;
if (!widgets || !first) throw new Error("The fake has them.");

const fake = startFakeGithub();
const { app: githubApp, pem } = fake.register({ permissions: PERMISSIONS });
githubApp.isInstalled = true;

let undo: () => void;
let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
/** Who presses. Undefined is anybody else. */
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
  const page = "../apps/mcp/app/(modules)/connectors/[service]";
  const { flipPick } = await import(`${page}/pick-actions`);
  const { Picks } = await import(`${page}/picks`);
  const connections = await import("../apps/mcp/db/connections");
  const { listReposOn } = await import("../apps/mcp/db/repos-on");
  const { listAbout } = await import("../apps/mcp/db/repo-texts");
  const { saveSettings } = await import("../apps/mcp/db/queue");
  const { lookAtSpecs, specsOf } = await import("../apps/mcp/repo-texts/specs");
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { ask } = await import("../apps/mcp/decisions/ask");
  const { aboutPlan, START_PLAN } = await import("../apps/mcp/queue/runs");
  return {
    flip: flipPick as (
      service: unknown,
      id: unknown,
      isOn: unknown,
    ) => Promise<{ problem?: string }>,
    Picks: Picks as (props: {
      connector: typeof github;
      connection: typeof github.connection;
      userId: string;
    }) => ReactNode,
    ...{ ...connections, listReposOn, listAbout, saveSettings },
    ...{ lookAtSpecs, specsOf, callTool, ask, aboutPlan, START_PLAN },
  };
}

const connect = (installationId = String(githubApp.id * 10)) =>
  app.saveConnection(OWNER, "github", { installationId });

beforeAll(async () => {
  Object.assign(process.env, {
    GITHUB_APP_ID: String(githubApp.id),
    GITHUB_PRIVATE_KEY: pem,
  });
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  undo = rerouteGithub(fake.url);
}, 60_000);

afterAll(async () => {
  undo?.();
  await fake.stop();
  await stop?.();
});

beforeEach(async () => {
  owner = OWNER;
  fake.repos.clear();
  await database.query(
    "delete from connections; delete from repo_looks; delete from repo_folders; delete from kept_approvals; delete from queue_settings; delete from decisions",
  );
  await connect();
  fake.asked.length = 0;
  fake.givenForAll.length = 0;
});

const flip = (id: unknown, isOn: unknown, service: unknown = "github") =>
  app.flip(service, id, isOn);
const on = async () => (await app.listReposOn(OWNER))?.map(({ name }) => name);

async function see() {
  const { connection } = github;
  const page = (
    <app.Picks connector={github} connection={connection} userId={OWNER} />
  );
  const stream = await renderToReadableStream(page);
  await stream.allReady;
  const html = visible(await new Response(stream).text());
  // What there is to read, with "|" between the elements.
  const text = html.replace(/<[^>]*>/g, "|").replace(/(\s*\|\s*)+/g, "|");
  return { html, text };
}

/** Each row's name, and whether its switch is on. */
const rowsIn = (html: string) =>
  [...html.matchAll(/<li>(.*?)<\/li>/gs)].map(([, row = ""]) => [
    row.replace(/<[^>]*>/g, "|").match(/[\w-]+\/[\w-]+/)?.[0],
    /<input[^>]*\schecked/.test(row) || /aria-checked="true"/.test(row),
  ]);

const laptop = async (tool: string, input: object = {}) => {
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'laptop', 'linux', gen_random_uuid()::text) returning id",
    [OWNER],
  );
  const caller = { kind: "machine", userId: OWNER } as const;
  const machineId = String(rows[0].id);
  return app.callTool({ ...caller, machineId }, "cli", tool, input);
};

test("the connector read reports the selected repos and partial credential coverage", async () => {
  await switchReposOn(database, OWNER, widgets);
  fake.givenForAll.length = 0;
  const result = await laptop("connectors_get", { service: "github" });
  expect(result).toMatchObject({
    ok: true,
    output: {
      connector: {
        service: "github",
        state: "Partially available",
        connectionCheck: "passed",
        switchedOn: [
          {
            id: String(widgets.id),
            name: widgets.full_name,
            availability: "unchecked",
          },
        ],
        notifications: { route: "Personal access token", state: "blocked" },
      },
    },
  });
  expect(fake.givenForAll).toHaveLength(0);
  expect(JSON.stringify(result)).not.toContain(first.full_name);
  expect(JSON.stringify(result)).not.toContain("installationId");
});

test("a new connection starts with nothing on, and the page says what that means", async () => {
  expect(await on()).toEqual([]);
  const { text, html } = await see();
  expect(text).toContain("|Repos|None on|");
  expect(text).toContain(
    "|Agent Tools only gets to the ones that are on. A new repo starts off.|",
  );
  expect(text).toContain(
    "|No repo is on|Until you turn one on, Agent Tools can't read or change anything on GitHub.|",
  );
  expect(html).toContain('placeholder="Search 35 repos"');
  expect(html).toContain('href="https://github.com/settings/installations"');
  expect(text).toContain("Is one missing? Add it on GitHub");
  expect(rowsIn(html).every(([, isOn]) => !isOn)).toBe(true);
  expect(await laptop("github_get_repo", { repo: REPO })).toMatchObject({
    ok: false,
    error: { code: "not_allowed" },
  });
});

test("a switch saves itself, and the next call goes by it", async () => {
  expect(await flip(String(widgets.id), true)).toEqual({});
  // Twice is the same as once.
  expect(await flip(String(widgets.id), true)).toEqual({});
  expect(await on()).toEqual([REPO]);
  const { text, html } = await see();
  expect(text).toContain("|Repos|1 of 35 on|");
  expect(text).not.toContain("No repo is on");
  // What's on is on top.
  expect(rowsIn(html)[0]).toEqual([REPO, true]);
  expect(rowsIn(html).filter(([, isOn]) => isOn)).toHaveLength(1);

  const asks = () => laptop("github_get_repo", { repo: REPO });
  expect((await asks()).ok).toBe(true);
  expect(await laptop("github_get_repo", { repo: first.full_name })).toEqual({
    ok: false,
    error: {
      code: "not_allowed",
      message: `${first.full_name} isn't switched on for Agent Tools. The owner does that on the Connectors page, under GitHub.`,
    },
  });
  // Nothing is kept from one call to the next.
  expect(await flip(String(widgets.id), false)).toEqual({});
  expect(await asks()).toMatchObject({ error: { code: "not_allowed" } });
  expect(await on()).toEqual([]);
});

test("switching a repo off ends the requests that would put a project into the queue with it, at once", async () => {
  await flip(String(widgets.id), true);
  await flip(String(first.id), true);
  const abouts = [
    app.aboutPlan("a", `github.com/${REPO}`),
    app.aboutPlan("b", `github.com/${first.full_name}`),
    // A plan that's in the queue already, and a repo whose name only ends like that one.
    app.aboutPlan("c"),
    app.aboutPlan("d", `github.com/x${REPO}`),
    // GitHub's names aren't case-sensitive.
    app.aboutPlan("e", `github.com/${REPO.toUpperCase()}`),
  ];
  for (const about of abouts) {
    const notice = { title: "Plan to start", text: "One press starts it." };
    await app.ask(OWNER, { kind: app.START_PLAN, about, notice });
  }
  const waiting = async () => {
    const { rows } = await database.query(
      "select about from decisions where status = 'waiting' order by about",
    );
    return rows.map(({ about }) => about);
  };
  expect(await waiting()).toEqual(abouts);
  await flip(String(widgets.id), false);
  expect(await waiting()).toEqual(abouts.slice(1, 4));
  // Nor do they come back with the repo.
  await flip(String(widgets.id), true);
  expect(await waiting()).toEqual(abouts.slice(1, 4));
});

test("only the owner's own sign-in switches something", async () => {
  await flip(String(widgets.id), true);
  owner = undefined;
  await expect(flip(String(first.id), true)).rejects.toThrow("Not the owner.");
  await expect(flip(String(widgets.id), false)).rejects.toThrow(
    "Not the owner.",
  );
  expect(await on()).toEqual([REPO]);
});

test("what nobody offered switches nothing on", async () => {
  // An ID that GitHub doesn't show, such as somebody else's repo.
  for (const id of ["700", "9999", "0", "-1", `${widgets.id} `]) {
    expect(await flip(id, true)).toEqual({
      problem: "GitHub doesn't show that repo to Agent Tools any more.",
    });
  }
  for (const [id, isOn, service] of [
    ["", true, "github"],
    [widgets.id, true, "github"],
    [String(widgets.id), "yes", "github"],
    ["1", true, "linear"],
    ["1", true, "nope"],
    ["1", true, null],
  ]) {
    await expect(flip(id, isOn, service)).rejects.toThrow("404");
  }
  expect(await on()).toEqual([]);
});

test("no more than GitHub takes for one key", async () => {
  await database.query(
    "insert into connection_picks (user_id, service, item_id, name) select $1, 'github', (20000 + n)::text, 'octo/many-' || n from generate_series(1, 499) as n",
    [OWNER],
  );
  expect(await flip(String(widgets.id), true)).toEqual({});
  expect(await flip(String(first.id), true)).toEqual({
    problem: "GitHub takes no more than 500 repos. Turn another one off first.",
  });
  // Pressing one that's on changes nothing, and there's room after one goes.
  expect(await flip(String(widgets.id), true)).toEqual({});
  expect(await flip("20001", false)).toEqual({});
  expect(await flip(String(first.id), true)).toEqual({});
  expect(await on()).toHaveLength(500);
});

test("the list is gone after Disconnect, and with another installation", async () => {
  await flip(String(widgets.id), true);
  // The same one again, such as after a press on Connect.
  await connect();
  expect(await on()).toEqual([REPO]);
  await connect("77");
  expect(await on()).toEqual([]);

  await connect();
  await flip(String(widgets.id), true);
  await app.removeConnection(OWNER, "github");
  expect(await on()).toBeUndefined();
  expect(await flip(String(widgets.id), true)).toEqual({
    problem: "GitHub isn't connected any more.",
  });
  await connect();
  expect(await on()).toEqual([]);
});

test("one that GitHub doesn't show any more can still be switched off", async () => {
  const gone = { id: 9999, name: "octo/gone" };
  await switchReposOn(database, OWNER, gone, widgets);
  const { text } = await see();
  expect(text).toContain("|2 of 36 on|");
  expect(text).toContain(
    "|octo/gone|GitHub doesn't show it to Agent Tools any more.|",
  );
  expect(await flip("9999", false)).toEqual({});
  expect((await see()).text).toContain("|1 of 35 on|");
});

test("a repo that's gone stays on Connectors, and a pick with no copy yet still counts", async () => {
  expect(await flip(String(widgets.id), true)).toEqual({});
  expect(await app.listReposOn(OWNER)).toMatchObject([
    { name: REPO, isGone: false },
  ]);
  await database.query(
    "insert into repo_folders (user_id, folder, repo_id, name, branch, is_archived, gone_since) values ($1, 'docs/specs', $2, $3, 'main', false, now())",
    [OWNER, widgets.id, REPO],
  );
  expect(await app.listReposOn(OWNER)).toMatchObject([
    { name: REPO, isGone: true },
  ]);
  expect((await see()).text).toContain(`|${REPO}|`);
  expect(await flip(String(widgets.id), false)).toEqual({});
});

test("when GitHub's list can't be read, what's on is still there to switch off", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  await flip(String(widgets.id), true);
  githubApp.isSuspended = true;
  try {
    const { text, html } = await see();
    expect(text).toContain("|GitHub's list can't be read right now|");
    expect(text).toContain("The GitHub App is suspended.");
    expect(text).toContain("You can only turn off what's on.");
    expect(text).toContain("|Repos|1 on|");
    expect(rowsIn(html)).toEqual([[REPO, true]]);
    expect(await flip(String(first.id), true)).toMatchObject({
      problem: expect.stringContaining("The GitHub App is suspended."),
    });
    expect(await flip(String(widgets.id), false)).toEqual({});
  } finally {
    githubApp.isSuspended = false;
    quiet.mockRestore();
  }
  expect(await on()).toEqual([]);
});

test("a switch says what it would stop, and specs go and come back with it", async () => {
  const BACKUPS = "docs/specs/backups.md";
  const repo = fake.repos.add("octo/basement", {
    [BACKUPS]: "# Backups\n",
    "docs/specs/photos.md": "# Photos\n",
  });
  const other = fake.repos.add("octo/attic", { "README.md": "Dust.\n" });
  other.isArchived = true;
  const specs = async () =>
    (await app.listAbout(app.specsOf(OWNER))).map(({ path }) => path);
  const id = String(repo.id);
  await flip(id, true);
  await app.lookAtSpecs(OWNER);
  await database.query("update repo_looks set looked_at = '2026-01-01'");
  await app.lookAtSpecs(OWNER);
  await acceptAll(database);
  const plan = { id: "p1", name: "Launch", repo: "github.com/OCTO/basement" };
  await app.saveSettings(OWNER, { projects: [plan] });
  const saved = await database.query(
    "select json_array_elements(projects) ->> 'repo' as repo from queue_settings",
  );
  // The move to this version reads them like that.
  expect(saved.rows).toEqual([{ repo: plan.repo }]);
  expect(await specs()).toHaveLength(2);

  const { text } = await see();
  expect(text).toContain(
    "|octo/basement|The queue works on it. You approved 2 of its specs.|",
  );
  // The archived one says so, and nothing uses it.
  expect(text).toContain("|octo/attic|Archived|");
  expect(await flip(id, false)).toEqual({});
  expect(await specs()).toEqual([]);
  expect((await see()).text).toContain(
    "|octo/basement|The queue starts nothing there. 2 specs that you approved come back with it.|",
  );
  expect(await flip(id, true)).toEqual({});
  expect((await specs()).toSorted()).toEqual([BACKUPS, "docs/specs/photos.md"]);
});

test("the page's own list is the only one of everything, and only opening the page or a switch asks for it", async () => {
  await see();
  expect(fake.givenForAll).toEqual([{ metadata: "read" }]);
  await flip(String(widgets.id), true);
  expect(fake.givenForAll).toHaveLength(2);
  await laptop("github_list_repos");
  await flip(String(widgets.id), false);
  expect(fake.givenForAll).toHaveLength(2);
});

/** Which files import one, by its name. */
async function importersOf(to: string) {
  const all = [
    ...(await importsOf(await codeIn("apps"))),
    ...(await importsOf(await codeIn("packages"))),
  ];
  return [
    ...new Set(
      all.filter((each) => each.to.endsWith(to)).map(({ file }) => file),
    ),
  ].toSorted();
}

test("only the page and the owner-approved settings tool reach repo switches", async () => {
  const page = "app/(modules)/connectors/[service]";
  expect(await importersOf("db/switch-picks")).toEqual([
    expect.stringMatching(/connect\/picks\.ts$/),
  ]);
  const files = (await importersOf("connect/picks")).map((file) =>
    file.replace(/^(apps\/)?mcp\//, ""),
  );
  expect(files).toEqual([
    `${page}/pick-actions.ts`,
    `${page}/picks.tsx`,
    "connectors/settings.ts",
  ]);
  // By its name, because the client has more than that.
  const root = join(import.meta.dir, "..");
  const uses: string[] = [];
  const code = new Bun.Glob("{apps,packages}/**/*.{ts,tsx}");
  for await (const file of code.scan({ cwd: root })) {
    if (/node_modules|\.next/.test(file)) continue;
    const text = await Bun.file(join(root, file)).text();
    if (/\blistReachable\b/.test(text)) uses.push(file);
  }
  expect(uses.toSorted()).toEqual([
    "packages/github/client.ts",
    "packages/github/connection.ts",
  ]);
});

/** The move to this version, with what the version before had saved. */
test("the repos with an approved spec or a project in the queue stay on, and all others start off", async () => {
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-picks-"));
  const postgres = await startPostgres(folder);
  const old = new Pool({ connectionString: postgres.url });
  old.on("error", () => {});
  try {
    const journal = Bun.file(join(MIGRATIONS, "meta/_journal.json"));
    const { entries }: { entries: { tag: string }[] } = await journal.json();
    for (const { tag } of entries) {
      if (tag.endsWith("_repos_that_are_on")) {
        for (const user of ["one", "without-github"]) {
          for (const [repo, name] of [
            [1, "octo/approved"],
            [2, "octo/only-new"],
            [3, "octo/no-specs"],
            [4, "octo/Queued"],
            [5, "octo/twice"],
            [6, "octo/twice"],
            [7, "octo/queued.old"],
            [9, "octo/gone-approved"],
            [10, "octo/gone-queued"],
          ]) {
            await old.query(
              "insert into repo_folders (user_id, folder, repo_id, name, branch, is_archived) values ($1, 'docs/specs', $2, $3, 'main', false)",
              [user, repo, name],
            );
          }
          await old.query(
            "update repo_folders set gone_since = now() where repo_id in (9, 10)",
          );
          for (const [repo, path, approved] of [
            [1, "docs/specs/a.md", "a"],
            [1, "docs/specs/b.md", "b"],
            [2, "docs/specs/a.md", null],
            [9, "docs/specs/a.md", "a"],
          ]) {
            await old.query(
              "insert into repo_texts (user_id, folder, repo_id, path, blob, approved_blob, encrypted_about) values ($1, 'docs/specs', $2, $3, 'x', $4, 'x')",
              [user, repo, path, approved],
            );
          }
          // Two projects in one repo, one in a repo with an approved spec, and three that nobody can be sure of.
          const picked = [
            ...["Octo/queued", "OCTO/queued", "octo/approved", "octo/twice"],
            ...["octo/never-read", "octo/not-mine", "octo/gone-queued"],
          ].map((repo) => ({
            id: repo,
            name: repo,
            repo: `github.com/${repo}`,
          }));
          await old.query(
            "insert into queue_settings (user_id, workers, models, projects) values ($1, 1, '[]', $2)",
            [user, JSON.stringify(picked)],
          );
        }
        // The same repo in another folder is still one, and a repo that only somebody else has isn't this owner's.
        await old.query(
          "insert into repo_folders (user_id, folder, repo_id, name, branch, is_archived) values ('one', 'docs/artifacts', 4, 'octo/Queued', 'main', false), ('new', 'docs/specs', 8, 'octo/not-mine', 'main', false)",
        );
        await old.query(
          "insert into connections (user_id, service, encrypted_values) values ('one', 'github', 'x'), ('one', 'linear', 'x'), ('without-github', 'linear', 'x'), ('new', 'github', 'x')",
        );
      }
      await old.query(await Bun.file(join(MIGRATIONS, `${tag}.sql`)).text());
    }
    const { rows } = await old.query(
      "select user_id, service, item_id, name from connection_picks order by item_id",
    );
    expect(rows).toEqual([
      {
        ...{ user_id: "one", service: "github" },
        ...{ item_id: "1", name: "octo/approved" },
      },
      {
        ...{ user_id: "one", service: "github" },
        ...{ item_id: "4", name: "octo/Queued" },
      },
    ]);
  } finally {
    await old.end();
    await postgres.stop();
    await rm(folder, { recursive: true });
  }
}, 60_000);

test("a proxy switch needs the owner's approval and GitHub's exact ID and name", async () => {
  const { addAgent, requestIn } = await import("./discord-agent");
  const { findAgent, resetPermissions } = await import("../apps/mcp/db/agents");
  const { change, NOTHING } = await import("../apps/mcp/access/permissions");
  const { readRequest } = await import("../apps/mcp/db/approvals");
  const { approve, describeRequest } = await import(
    "../apps/mcp/approvals/decide"
  );
  const agent = await addAgent(database, "Proxy");
  const tool = "connectors_update_settings";
  await resetPermissions(
    OWNER,
    agent,
    change(NOTHING, { tool, setting: "allow" }),
  );
  const caller = await findAgent(OWNER, agent);
  if (!caller) throw new Error("Missing proxy");
  const request = async (repo: string, enabled: boolean) => {
    const result = await app.callTool(caller, "mcp", tool, {
      service: "github",
      setting: "repo",
      resource: String(widgets.id),
      repo,
      enabled,
      confirm: true,
    });
    const id = requestIn(result);
    const saved = await readRequest(OWNER, id);
    if (!saved) throw new Error("Missing request");
    const shown = await describeRequest(saved);
    expect(shown?.preview).toContain(repo);
    return () => approve(OWNER, id, shown?.seen ?? "");
  };
  const wrong = await request(first.full_name, true);
  expect(fake.givenForAll).toHaveLength(0);
  await wrong();
  expect(await on()).toEqual([]);
  const yes = await request(REPO, true);
  expect(await on()).toEqual([]);
  await yes();
  expect(await on()).toEqual([REPO]);
  const off = await request(REPO, false);
  expect(await on()).toEqual([REPO]);
  await off();
  expect(await on()).toEqual([]);
});
