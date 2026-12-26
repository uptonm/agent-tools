import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { github } from "@agent-tools/github";
import { z } from "zod";
import { createAppClient } from "../packages/github/client";
import { readRelease } from "../packages/github/operations/release-files";
import { rerouteGithub } from "./fake-github";
import {
  HIDDEN_REPO,
  installedRepos,
  OWN_PUBLIC_REPO,
  PUBLIC_REPO,
  REPO,
  repo as widgets,
} from "./fake-github-data";
import { PERMISSIONS, startFakeGithub } from "./fake-github-server";
import { GITHUB_CHANGES, GITHUB_LOOKS } from "./github-cases";

/**
 * The owner picks the repos that Agent Tools gets to. The fake is as strict as
 * GitHub: a token only gets to the repos that it was asked for, one without a
 * list gets to all of them, and every token reads what's public. So the repo
 * that's off here is a public one: GitHub itself would show it.
 */

const OFF = OWN_PUBLIC_REPO;
const idOf = (name: string) =>
  installedRepos.find(({ full_name }) => full_name === name)?.id ?? 0;

const fake = startFakeGithub();
const { app, pem } = fake.register({ permissions: PERMISSIONS });
app.isInstalled = true;
const credential = { appId: String(app.id), privateKey: pem };
const installationId = String(app.id * 10);

let undo: () => void;
beforeAll(() => {
  undo = rerouteGithub(fake.url);
});
afterAll(async () => {
  undo();
  await fake.stop();
});
beforeEach(() => {
  for (const list of [
    ...[fake.asked, fake.made, fake.given],
    ...[fake.givenFor, fake.givenTo, fake.givenForAll],
  ]) {
    list.length = 0;
  }
});

interface Saved {
  on: readonly number[];
  defaultRepo?: string;
}
const ONE_ON: Saved = { on: [widgets.id], defaultRepo: REPO };

const contextOf = ({ on, defaultRepo }: Saved) => ({
  userId: "user_owner",
  keys: {
    read: async () => ({
      ...{ ...credential, installationId, reposOn: on.join(",") },
      ...(defaultRepo && { defaultRepo }),
    }),
  },
});

async function call(name: string, input: object, saved = ONE_ON) {
  const tool = github.tools.find((each) => each.name === `github_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  const sent = tool.effect === "read" ? input : { ...input, confirm: true };
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return ((await tool.run(sent, contextOf(saved))) as any).content;
}

const errorOf = (...of: Parameters<typeof call>) =>
  call(...of).then(
    () => undefined,
    (error) => `${error?.code}: ${error?.message}`,
  );

const WHERE = "The owner does that on the Connectors page, under GitHub.";
const off = (repo: string) =>
  `not_allowed: ${repo} isn't switched on for Agent Tools. ${WHERE}`;

/** Every tool that's about one repo, with a good call. */
const IN_ONE_REPO: [name: string, input: object][] = [
  ["get_repo", {}],
  ...GITHUB_LOOKS.map(([name, input]): [string, object] => [name, input]),
  ...GITHUB_CHANGES.map(([name, input]): [string, object] => [name, input]),
];
/** The only one that isn't. */
const LIST = "list_repos";

/** The inputs that take a link, which says by itself which repo it's in. */
const LINKS = { pr: "pull", issue: "issues", item: "issues" } as const;

/** The same call in another repo: by its name, and by a link where the tool takes one. */
function callsIn(repo: string, input: object): object[] {
  const linked = Object.entries(LINKS).flatMap(([key, kind]) => {
    const { [key]: number } = input as Record<string, string>;
    if (!number) return [];
    const link = `https://github.com/${repo}/${kind}/${number}`;
    return [{ ...input, [key]: link }];
  });
  return [{ ...input, repo }, ...linked];
}

/** What GitHub was asked about what's in a repo. Whether there's one isn't in it. */
const askedIn = (repo: string) =>
  fake.asked.filter((path) => path.startsWith(`/repos/${repo}/`));

test("the list of tools here is all of GitHub's", () => {
  const names = [LIST, ...IN_ONE_REPO.map(([name]) => name)];
  expect(names.map((name) => `github_${name}`).toSorted()).toEqual(
    github.tools.map(({ name }) => name).toSorted(),
  );
  // And every input that could name a repo is known here.
  const inputs = github.tools.flatMap(({ inputSchema }) =>
    Object.keys(
      (inputSchema as { properties?: object }).properties ?? {},
    ).filter((key) => key === "repo" || key in LINKS),
  );
  expect(new Set(inputs)).toEqual(new Set(["repo", ...Object.keys(LINKS)]));
});

test.each(IN_ONE_REPO)(
  "%s refuses a repo that's off, by its name and by a link",
  async (name, input) => {
    for (const each of callsIn(OFF, input)) {
      expect(await errorOf(name, each)).toBe(off(OFF));
    }
    // Capitals don't get past it, and one that isn't there sounds the same.
    for (const repo of [OFF.toUpperCase(), HIDDEN_REPO, "octo/nope"]) {
      expect(await errorOf(name, { ...input, repo })).toBe(off(repo));
    }
    expect(fake.made).toEqual([]);
    expect(askedIn(OFF)).toEqual([]);
    expect(fake.asked).not.toContain("/graphql");
    expect(fake.asked).not.toContain("/search/code");
    expect(fake.givenTo).toEqual(fake.givenTo.map(() => [widgets.id]));
  },
);

test("the same calls work in a repo that's on, so it was the list that refused them", async () => {
  const both = { on: [widgets.id, idOf(OFF)], defaultRepo: REPO };
  for (const [name, input] of IN_ONE_REPO) {
    expect([name, await errorOf(name, { ...input, repo: OFF }, both)]).toEqual([
      name,
      undefined,
    ]);
  }
  expect(fake.made.length).toBeGreaterThan(0);
});

test.each(IN_ONE_REPO.filter(([name]) => name !== "search_code"))(
  "%s says so when the default repo is off",
  async (name, input) => {
    const saved = { on: [widgets.id], defaultRepo: OFF };
    expect(await errorOf(name, input, saved)).toBe(
      `${off(OFF)} It's the default repo there, which is used when no repo is given.`,
    );
    expect(fake.made).toEqual([]);
    expect(askedIn(OFF)).toEqual([]);
  },
);

test("somebody else's public repo can be read, and never changed", async () => {
  for (const [name, input] of [
    ["get_repo", {}] as const,
    ...GITHUB_LOOKS.map(([name, input]) => [name, input] as const),
  ]) {
    const error = await errorOf(name, { ...input, repo: PUBLIC_REPO });
    expect([name, error]).toEqual([name, undefined]);
  }
  for (const [name, input] of GITHUB_CHANGES) {
    const error = await errorOf(name, { ...input, repo: PUBLIC_REPO });
    expect(error).toStartWith("not_allowed: Agent Tools can't change the ");
    expect(error).toEndWith(
      `It only changes the repos that are switched on. ${WHERE}`,
    );
  }
  expect(fake.made).toEqual([]);
});

test("the list of repos and the search leave out what's off", async () => {
  const { repos } = await call(LIST, {});
  expect(repos).toMatchObject([{ nameWithOwner: REPO }]);

  const { matches, note } = await call("search_code", { query: "a" });
  expect(new Set(matches.map((match: { repo: string }) => match.repo))).toEqual(
    new Set([REPO, PUBLIC_REPO]),
  );
  expect(note).toContain("that aren't switched on for Agent Tools");
  // GitHub takes the name of a repo in the words of the search too.
  for (const query of [
    `a repo:${OFF}`,
    `a repo:${REPO} repo:${OFF}`,
    `repo:"${OFF}" a`,
    `a (REPO:${OFF})`,
  ]) {
    fake.asked.length = 0;
    expect(await errorOf("search_code", { query })).toBe(off(OFF));
    expect(fake.asked).not.toContain("/search/code");
  }
});

test("with nothing on, every tool refuses and GitHub is asked for no key", async () => {
  for (const [name, input] of [[LIST, {}] as const, ...IN_ONE_REPO]) {
    const said = await errorOf(name, input, { on: [], defaultRepo: REPO });
    expect([name, said]).toEqual([
      name,
      `not_allowed: No repo is switched on for Agent Tools, so nothing on GitHub can be read or changed. ${WHERE}`,
    ]);
  }
  expect(fake.asked).toEqual([]);
  const status = await github.status(contextOf({ on: [] }));
  expect(status).toMatchObject({ account: "octo", repos: "None on" });
  expect(fake.given).toEqual([]);
});

test("no key is ever asked for without a list of repos, except for the owner's page", async () => {
  const on = [widgets.id, idOf(OFF)];
  for (const [name, input] of [[LIST, {}] as const, ...IN_ONE_REPO]) {
    await call(name, { ...input }, { on, defaultRepo: REPO });
  }
  await github.status(contextOf({ on }));
  expect(fake.given.length).toBeGreaterThan(IN_ONE_REPO.length);
  expect(fake.givenForAll).toEqual([]);
  // Each has the repo that it's for, or all that are on to look at them.
  expect(fake.givenTo).toHaveLength(fake.given.length);
  for (const [index, ids] of fake.givenTo.entries()) {
    const permissions = Object.values(fake.given[index] ?? {});
    const isOne = JSON.stringify(ids) === JSON.stringify([widgets.id]);
    expect(isOne || !permissions.includes("write")).toBe(true);
    expect(isOne || JSON.stringify(ids) === JSON.stringify(on)).toBe(true);
  }

  // The page where the owner picks them reads names, and nothing in a repo.
  const { connection } = github;
  if (connection?.kind !== "installed" || !connection.picks) {
    throw new Error("GitHub has nothing to pick.");
  }
  const all = await connection.picks.list(credential, { installationId });
  expect(all).toHaveLength(installedRepos.length);
  expect(fake.givenForAll).toEqual([{ metadata: "read" }]);
});

test("the CLI's releases have a key for their own repo, whatever is on", async () => {
  fake.publishCli({ tag: "v1.0.0", files: [] });
  await readRelease(credential, "uptonm/agent-tools");
  expect(fake.givenFor).toEqual([["agent-tools"]]);
  expect(fake.given).toEqual([{ contents: "read" }]);
  expect(fake.givenForAll).toEqual([]);
});

test("a key without a list is refused before GitHub is asked", async () => {
  const client = createAppClient(credential);
  const permissions = { contents: "read" };
  for (const ask of [
    // @ts-expect-error The types say so too.
    () => client.createToken(installationId, { permissions }),
    () =>
      client.createToken(installationId, {
        permissions,
        // @ts-expect-error
        repository_ids: [],
      }),
    () =>
      // @ts-expect-error
      client.createToken(installationId, { permissions, repositories: [] }),
    // @ts-expect-error
    () => client.createTokenToLook(installationId, []),
  ]) {
    await expect(ask()).rejects.toMatchObject({
      code: "not_allowed",
      message: expect.stringContaining("No repo is switched on"),
    });
  }
  expect(fake.asked).toEqual([]);
});

test("a repo that the App can't see any more doesn't take the others along", async () => {
  const GONE = 9999;
  const on = [widgets.id, GONE, idOf(OFF)];
  const { repos } = await call(LIST, {}, { on });
  expect(repos).toHaveLength(2);
  expect(await errorOf("list_prs", { repo: REPO }, { on })).toBeUndefined();
  const change = { title: "A", repo: REPO };
  expect(await errorOf("create_issue", change, { on })).toBeUndefined();
  expect(fake.givenForAll).toEqual([]);
  expect(fake.givenTo.flat()).not.toContain(GONE);

  const only = { on: [GONE], defaultRepo: REPO };
  expect(await errorOf("get_repo", {}, only)).toBe(
    "unauthorized: The GitHub App can't see the repo any more. The owner adds it back at https://github.com/settings/installations.",
  );
  expect(fake.givenForAll).toEqual([]);
});

test("with very many that are gone, it stops asking and says where to switch them off", async () => {
  const gone = Array.from({ length: 300 }, (_, index) => 5000 + index);
  const on = [widgets.id, ...gone];
  const said = await errorOf("get_repo", {}, { on, defaultRepo: REPO });
  expect(said).toStartWith("unauthorized: GitHub gives the App no key for ");
  expect(said).toContain("switches them off there");
  expect(fake.asked.length).toBeLessThan(70);
  expect(fake.givenForAll).toEqual([]);
});

test("GitHub's answer with more repos than were asked for isn't used", async () => {
  const real = globalThis.fetch;
  const more = async (...sent: Parameters<typeof fetch>) => {
    const response = await real(...sent);
    if (!String(sent[0]).endsWith("/access_tokens")) return response;
    const token = z
      .record(z.string(), z.unknown())
      .parse(await response.json());
    const repositories = [widgets, { id: 1, full_name: OFF }];
    return Response.json({ ...token, repositories }, { status: 201 });
  };
  globalThis.fetch = Object.assign(more, real);
  try {
    expect(await errorOf("get_repo", {})).toBe(
      "upstream: GitHub gave a key for more repos than were asked for, so it isn't used.",
    );
  } finally {
    globalThis.fetch = real;
  }
});

test("a repo that got another name is still the one that's on", async () => {
  const { full_name } = widgets;
  widgets.full_name = "octo/gadgets";
  const listed = installedRepos.find(({ id }) => id === widgets.id);
  if (listed) listed.full_name = "octo/gadgets";
  try {
    // GitHub leads from the old name to the new one, and this fake doesn't.
    expect(await call("get_repo", { repo: "octo/gadgets" })).toMatchObject({
      nameWithOwner: "octo/gadgets",
    });
    // Another repo with its old name isn't on.
    const saved = { on: [widgets.id] };
    expect(await errorOf("get_repo", { repo: REPO }, saved)).toBe(off(REPO));
  } finally {
    widgets.full_name = full_name;
    if (listed) listed.full_name = full_name;
  }
});
