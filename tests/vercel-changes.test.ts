import { afterEach, beforeEach, expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { vercel } from "@agent-tools/vercel";
import {
  FAKE_ENV_VALUE,
  FAKE_INSTALLATION,
  FAKE_VERCEL_APP,
  FAKE_VERCEL_TEAM,
  FAKE_VERCEL_TOKEN,
  FOR_ALL_VARIABLES,
  ON_ANOTHER_TEAM,
  WITHOUT_DOMAINS,
} from "./fake-vercel";
import { failNextChange, made, type VercelChange } from "./fake-vercel-changes";

/** Everything that changes something on Vercel, against a stand-in. */

const byHand = { token: FAKE_VERCEL_TOKEN, team: FAKE_VERCEL_TEAM };
const installed = (installationId: string = FAKE_INSTALLATION) => {
  const { clientId, clientSecret } = FAKE_VERCEL_APP;
  return { installationId, teamId: "team_1", clientId, clientSecret };
};

const context = (saved: object = installed()): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ ...saved }) },
  ownHosts: async () => ["tools.example.com", "clerk.example.com"],
});

const changes = vercel.tools.filter(({ effect }) => effect !== "read");

/** What tools and refusals say in one test. No value of a variable may be in it. */
const said: string[] = [];
const NEW_VALUE = "a-new-secret-value";

beforeEach(() => {
  made.length = 0;
  said.length = 0;
});
afterEach(() => {
  for (const secret of [FAKE_ENV_VALUE, NEW_VALUE]) {
    expect(said.join("\n")).not.toContain(secret);
  }
});

async function run(name: string, input: object, using = context()) {
  const tool = vercel.tools.find((each) => each.name === `vercel_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  try {
    const answer = await tool.run(input, using);
    said.push(JSON.stringify(answer));
    // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
    return answer as any;
  } catch (error) {
    // biome-ignore lint/suspicious/noExplicitAny: only a ToolError has these.
    const { code, message, preview } = error as any;
    said.push(`${code} ${message} ${preview}`);
    throw error;
  }
}

const failureOf = (running: Promise<unknown>) =>
  running.then(
    () => undefined,
    (reason) => reason,
  );

/** What a call without a yes says. It must change nothing. */
async function previewOf(
  name: string,
  input: object,
  using = context(),
): Promise<string[]> {
  const error = await failureOf(run(name, input, using));
  expect(error).toMatchObject({ code: "confirmation_required" });
  expect(made).toEqual([]);
  return error.preview.split("\n");
}

/** Makes the change. Returns the tool's answer, and what Vercel was asked to do. */
async function change(name: string, input: object, using = context()) {
  made.length = 0;
  const answer = await run(name, { ...input, confirm: true }, using);
  const [only, ...others] = made;
  expect(others).toEqual([]);
  made.length = 0;
  return { answer, asked: only };
}

const asked = (method: string, path: string, body?: unknown): VercelChange => ({
  method,
  path,
  body,
});

/** With and without a yes, the refusal is the same, and nothing changes. */
async function errorOf(name: string, input: object, using = context()) {
  const [first, second] = [
    await failureOf(run(name, input, using)),
    await failureOf(run(name, { ...input, confirm: true }, using)),
  ].map((error) => `${error?.code}: ${error?.message}`);
  expect(second).toBe(`${first}`);
  expect(made).toEqual([]);
  return first;
}

/** One call of each that would go through. */
const ONE_OF_EACH: Record<string, Record<string, unknown>> = {
  redeploy: { deployment: "dpl_live" },
  promote_deployment: { deployment: "dpl_before" },
  roll_back: { deployment: "dpl_before" },
  cancel_deployment: { deployment: "dpl_building" },
  delete_deployment: { deployment: "dpl_before" },
  create_project: { name: "blog" },
  update_project: { project: "shop", name: "store" },
  pause_project: { project: "shop" },
  unpause_project: { project: "closed" },
  delete_project: { project: "shop" },
  set_env_var: {
    ...{ project: "shop", name: "NEW_KEY", value: NEW_VALUE },
    environments: "production",
  },
  delete_env_var: { project: "shop", id: "env_key" },
  add_domain: { project: "shop", domain: "more.example.com" },
  verify_domain: { project: "shop", domain: "new.example.com" },
  remove_domain: { project: "shop", domain: "beta.example.com" },
};

const LIVE =
  'Live now: dpl_live, from commit sha-live "Change live" on main, made 2026-06-30T00:00:00.000Z.';
const BEFORE =
  'dpl_before, from commit sha-before "Change before" on main, made 2026-06-29T00:00:00.000Z.';
const PREVIEW =
  'dpl_preview, from commit sha-preview "Change preview" on main, made 2026-06-30T00:00:00.000Z.';

test("every change shows first what it would do", async () => {
  expect(changes.map(({ name }) => name).toSorted()).toEqual(
    Object.keys(ONE_OF_EACH)
      .map((name) => `vercel_${name}`)
      .toSorted(),
  );
  for (const tool of changes) {
    expect(tool).toMatchObject({ hasPreview: true });
  }
  for (const [name, input] of Object.entries(ONE_OF_EACH)) {
    const [first = ""] = await previewOf(name, input);
    expect(first).toStartWith("This ");
    expect((await change(name, input)).asked).toBeDefined();
  }
});

const ONLY_OWN =
  "Vercel lets Agent Tools change only the environment variables that it made itself.";
const MAY_BE_THERE =
  "Vercel may not show Agent Tools every variable, so it may be there already. Vercel then refuses.";

test("list_env_vars shows names and never a value", async () => {
  const { variables, ...rest } = await run("list_env_vars", {
    project: "shop",
  });
  const note = `${ONLY_OWN} It may leave out others here, so one that isn't listed can still be there.`;
  expect(rest).toEqual({ hiddenCount: 0, hasMore: false, note });
  expect(variables).toHaveLength(7);
  expect(variables[0]).toEqual({
    ...{ id: "env_key", name: "API_KEY", type: "sensitive" },
    environments: ["production", "preview"],
    ...{ customEnvironmentIds: [], gitBranch: null },
    ...{ madeBy: "agent-tools", canChange: true },
    createdAt: "2026-06-29T00:00:00.000Z",
    updatedAt: "2026-06-30T00:00:00.000Z",
  });
  expect(variables[2]).toMatchObject({
    ...{ madeBy: "integration", canChange: false },
  });
  expect(variables[3]).toMatchObject({ madeBy: "person", canChange: false });
  expect(variables[6]).toMatchObject({ madeBy: "vercel", canChange: false });
  expect(variables[4]).toMatchObject({ environments: ["preview"] });
  expect(variables[5]).toMatchObject({
    ...{ environments: [], customEnvironmentIds: ["env_team"] },
  });

  // The two other forms of Vercel's answer.
  expect(await run("list_env_vars", { project: "manual" })).toEqual({
    ...{ variables: [], hiddenCount: 2, hasMore: false, note },
  });
  expect(await run("list_env_vars", { project: "site" })).toMatchObject({
    ...{ variables: [{ name: "API_SECRET" }], hiddenCount: 0, hasMore: false },
  });
});

test("whoever may change everybody's variables gets no such note", async () => {
  for (const saved of [byHand, installed(FOR_ALL_VARIABLES)]) {
    const input = { project: "shop" };
    const answer = await run("list_env_vars", input, context(saved));
    expect(answer.note).toBeUndefined();
    const open = answer.variables.filter(
      ({ canChange }: { canChange: boolean }) => !canChange,
    );
    expect(open).toMatchObject([{ name: "VERCEL_URL", madeBy: "vercel" }]);
    const own = { ...input, id: "env_name" };
    expect(await change("delete_env_var", own, context(saved))).toMatchObject({
      answer: { deleted: "NEXT_PUBLIC_NAME" },
    });
  }
  expect(
    await vercel.status(context(installed(FOR_ALL_VARIABLES))),
  ).toMatchObject({ warning: null });
});

test("redeploy builds for the same environment as before", async () => {
  const live = { deployment: "https://live.vercel.app/some/page" };
  expect(await previewOf("redeploy", live)).toEqual([
    `This builds a deployment of the project shop again, for production: ${LIVE.replace("Live now: ", "")}`,
    "When the build succeeds, it goes live at shop.example.com.",
    LIVE,
  ]);
  const body = { name: "shop", project: "prj_shop" };
  const path = "/v13/deployments?forceNew=1";
  expect(await change("redeploy", live)).toEqual({
    answer: {
      ...{ id: "dpl_again", project: "shop", url: "again.vercel.app" },
      ...{ state: "queued", environment: "production" },
    },
    asked: asked("POST", path, {
      ...{ ...body, deploymentId: "dpl_live", target: "production" },
    }),
  });

  const preview = { deployment: "dpl_preview" };
  expect(await previewOf("redeploy", preview)).toEqual([
    `This builds a deployment of the project shop again, for preview: ${PREVIEW}`,
    "What's live now stays as it is.",
  ]);
  expect((await change("redeploy", preview)).asked?.body).toEqual({
    ...{ ...body, deploymentId: "dpl_preview" },
  });
  const staging = await change("redeploy", { deployment: "dpl_staging" });
  expect(staging.asked?.body).toMatchObject({ target: "staging" });
  const own = await change("redeploy", { deployment: "dpl_team" });
  expect(own.answer.environment).toBe("qa");
  expect(own.asked?.body).toEqual({
    ...{ ...body, deploymentId: "dpl_team" },
    customEnvironmentSlugOrId: "env_team",
  });
});

test("redeploy takes a preview live when asked to, and says so", async () => {
  const input = { deployment: "dpl_preview", forProduction: true };
  expect(await previewOf("redeploy", input)).toEqual([
    `This builds a deployment of the project shop again, for production: ${PREVIEW}`,
    "When the build succeeds, it goes live at shop.example.com.",
    LIVE,
  ]);
  const { answer, asked } = await change("redeploy", input);
  expect(answer.environment).toBe("production");
  expect(asked?.body).toMatchObject({ target: "production" });

  expect(await previewOf("redeploy", { deployment: "dpl_manual" })).toEqual([
    "This builds a deployment of the project manual again, for production: dpl_manual, made 2026-06-30T00:00:00.000Z.",
    "It doesn't go live by itself: the project waits until somebody promotes it.",
    "Live now: dpl_manual, made 2026-06-30T00:00:00.000Z.",
  ]);
});

test("promote_deployment and roll_back show what's live and what would be", async () => {
  const input = { deployment: "dpl_before" };
  const text = [
    `This takes another deployment of the project shop live, at shop.example.com: ${BEFORE}`,
    LIVE,
  ];
  const answer = {
    ...{ project: "shop", deployment: "dpl_before", before: "dpl_live" },
  };
  expect(await previewOf("promote_deployment", input)).toEqual(text);
  expect(await change("promote_deployment", input)).toEqual({
    answer,
    asked: asked("POST", "/v10/projects/prj_shop/promote/dpl_before", {}),
  });
  expect(await previewOf("roll_back", input)).toEqual([
    ...text,
    "After that, new builds don't go live by themselves until one is promoted.",
  ]);
  expect(await change("roll_back", input)).toEqual({
    answer,
    asked: asked("POST", "/v1/projects/prj_shop/rollback/dpl_before", {}),
  });

  for (const name of ["promote_deployment", "roll_back"]) {
    expect(await errorOf(name, { deployment: "dpl_preview" })).toBe(
      "invalid_input: dpl_preview wasn't built for production. To take it live, build it again with vercel_redeploy and forProduction.",
    );
    expect(await errorOf(name, { deployment: "dpl_broken" })).toBe(
      "invalid_input: dpl_broken can't go live: its state is error.",
    );
    expect(await errorOf(name, { deployment: "dpl_nobody" })).toBe(
      "not_found: Vercel: Deployment not found.",
    );
  }
});

test("cancel_deployment stops only what is being built", async () => {
  const input = { deployment: "dpl_building" };
  expect(await previewOf("cancel_deployment", input)).toEqual([
    'This stops a build of the project shop, for preview: dpl_building, from commit sha-building "Change building" on main, made 2026-06-30T00:00:00.000Z.',
  ]);
  expect(await change("cancel_deployment", input)).toEqual({
    answer: { project: "shop", id: "dpl_building", state: "canceled" },
    asked: asked("PATCH", "/v12/deployments/dpl_building/cancel"),
  });
  expect(await errorOf("cancel_deployment", { deployment: "dpl_live" })).toBe(
    "invalid_input: dpl_live isn't being built any more: its state is ready.",
  );
});

test("delete_deployment refuses the one that's live", async () => {
  const input = { deployment: "dpl_before" };
  expect(await previewOf("delete_deployment", input)).toEqual([
    `This deletes a deployment of the project shop: ${BEFORE} It can't be undone, and nobody can roll back to it any more.`,
    LIVE,
  ]);
  expect(await change("delete_deployment", input)).toEqual({
    answer: { project: "shop", deleted: "dpl_before" },
    asked: asked("DELETE", "/v13/deployments/dpl_before"),
  });
  expect(await errorOf("delete_deployment", { deployment: "dpl_live" })).toBe(
    "invalid_input: dpl_live is live in the project shop. Take another one live first.",
  );
});

test("create_project says what a connected repo means", async () => {
  expect(await previewOf("create_project", { name: "blog" })).toEqual([
    "This adds the project blog to the team on Vercel.",
    "It's empty, and connected to no repo.",
  ]);
  const input = {
    ...{ name: "blog", repo: "example/blog", framework: "astro" },
    buildCommand: "bun run build",
  };
  expect(await previewOf("create_project", input)).toEqual([
    "This adds the project blog to the team on Vercel.",
    '- framework: "astro"',
    '- build command: "bun run build"',
    "It's connected to example/blog on GitHub. From then on, Vercel builds every push there, and what's on the production branch goes live.",
  ]);
  const { answer, asked: request } = await change("create_project", input);
  expect(answer).toEqual({
    ...{ id: "prj_blog", name: "blog", framework: "astro" },
    repo: "github:example/blog",
    updatedAt: "2026-06-30T00:00:00.000Z",
  });
  expect(request).toEqual(
    asked("POST", "/v11/projects", {
      ...{ name: "blog", framework: "astro", buildCommand: "bun run build" },
      gitRepository: { type: "github", repo: "example/blog" },
    }),
  );

  expect(await errorOf("create_project", { name: "shop" })).toBe(
    "invalid_input: There is a project shop already.",
  );
  expect(await errorOf("create_project", { name: "My Shop" })).toStartWith(
    "invalid_input: ✖ Must have only lowercase letters",
  );
  const other = { name: "blog", repo: "elsewhere/blog", confirm: true };
  expect(await failureOf(run("create_project", other))).toMatchObject({
    code: "invalid_input",
    message: "Vercel: Install the GitHub integration first.",
  });
});

test("update_project shows each setting as it is and as it would be", async () => {
  const input = {
    ...{ project: "shop", name: "store", buildCommand: "" },
    ...{ rootDirectory: "apps/shop", nodeVersion: "24.x" },
  };
  expect(await previewOf("update_project", input)).toEqual([
    "This changes the project shop:",
    '- name from "shop" to "store"',
    '- build command from "bun run build" to Vercel\'s own choice',
    '- root folder from Vercel\'s own choice to "apps/shop"',
    "New builds use it. What's live stays as it is until then.",
    LIVE,
  ]);
  const before = {
    ...{ name: "shop", framework: "nextjs", nodeVersion: "24.x" },
    ...{ buildCommand: "bun run build", installCommand: null },
    ...{ outputDirectory: null, rootDirectory: null },
  };
  const changed = {
    ...{ name: "store", buildCommand: null, rootDirectory: "apps/shop" },
  };
  expect(await change("update_project", input)).toEqual({
    answer: { id: "prj_shop", before, after: { ...before, ...changed } },
    asked: asked("PATCH", "/v9/projects/prj_shop", changed),
  });

  const same = { project: "shop", framework: "nextjs", installCommand: "" };
  expect(await errorOf("update_project", same)).toBe(
    "invalid_input: the project shop is already like that. Nothing was changed.",
  );
  expect(await errorOf("update_project", { project: "shop" })).toStartWith(
    "invalid_input: ✖ Nothing to change.",
  );
  const taken = { project: "manual", name: "shop", confirm: true };
  expect(await failureOf(run("update_project", taken))).toMatchObject({
    code: "invalid_input",
    message: "Vercel: The name shop is already being used.",
  });
});

test("a made-up setting can't pass for more of what the owner is shown", async () => {
  const forged = 'nextjs"\n- name: "shop';
  for (const setting of [
    ...["framework", "buildCommand", "installCommand"],
    ...["outputDirectory", "rootDirectory"],
  ]) {
    const project = { [setting]: forged };
    for (const [name, input] of [
      ["create_project", { name: "blog", ...project }],
      ["update_project", { project: "shop", ...project }],
    ] as const) {
      expect(await errorOf(name, input)).toContain("Must be on one line.");
    }
  }
  for (const branch of ["beta\nIt is live.", "beta\u2028It is live."]) {
    const input = { project: "shop", domain: "more.example.com", branch };
    expect(await errorOf("add_domain", input)).toContain(
      "Must be on one line.",
    );
  }
});

test("a project is paused, taken back online and deleted", async () => {
  const shop = { project: "shop" };
  expect(await previewOf("pause_project", shop)).toEqual([
    "This takes the project shop offline. Nobody can open shop.example.com until it's unpaused, and new builds don't go live by themselves.",
    LIVE,
  ]);
  expect(await change("pause_project", shop)).toEqual({
    answer: { project: "shop", isPaused: true },
    asked: asked("POST", "/v1/projects/prj_shop/pause", {}),
  });
  const closed = { project: "closed" };
  expect(await previewOf("unpause_project", closed)).toEqual([
    "This takes the project closed back online, at its vercel.app address. New builds for production go live by themselves again.",
    "Nothing is live now.",
  ]);
  expect(await change("unpause_project", closed)).toEqual({
    answer: { project: "closed", isPaused: false },
    asked: asked("POST", "/v1/projects/prj_closed/unpause", {}),
  });
  expect(await errorOf("pause_project", closed)).toBe(
    "invalid_input: the project closed is paused already.",
  );
  expect(await errorOf("unpause_project", { project: "manual" })).toBe(
    "invalid_input: the project manual isn't paused.",
  );

  expect(await previewOf("delete_project", shop)).toEqual([
    "This deletes the project shop, with all its deployments, settings and environment variables. It can't be undone.",
    "These addresses stop working: shop.example.com, old.example.com, beta.example.com, new.example.com, wrong.example.com.",
    "The code in github:example/shop stays.",
    LIVE,
  ]);
  expect(await change("delete_project", shop)).toEqual({
    answer: { deleted: "shop", id: "prj_shop" },
    asked: asked("DELETE", "/v9/projects/prj_shop"),
  });
  expect(await previewOf("delete_project", closed)).toEqual([
    "This deletes the project closed, with all its deployments, settings and environment variables. It can't be undone.",
    "It isn't connected to a repo.",
    "Nothing is live now.",
  ]);
});

test("set_env_var adds a variable that nobody can read again", async () => {
  const input = {
    ...{ project: "shop", name: "NEW_KEY", value: NEW_VALUE },
    environments: "production, preview",
  };
  const NEXT = "The site only notices with its next deployment.";
  const adding = [
    "This adds the environment variable NEW_KEY to the project shop, for production, preview.",
    "It's a sensitive one: nobody can read its value on Vercel afterwards.",
  ];
  expect(await previewOf("set_env_var", input)).toEqual([
    ...adding,
    MAY_BE_THERE,
    "It will belong to Agent Tools. If you remove Agent Tools on Vercel, Vercel may delete it.",
    NEXT,
  ]);
  const token = context(byHand);
  expect(await previewOf("set_env_var", input, token)).toEqual([
    ...adding,
    NEXT,
  ]);
  const target = ["production", "preview"];
  expect(await change("set_env_var", input)).toEqual({
    answer: {
      ...{ project: "shop", id: "env_new", name: "NEW_KEY" },
      ...{ environments: target, isSensitive: true },
    },
    asked: asked("POST", "/v10/projects/prj_shop/env", {
      ...{ key: "NEW_KEY", value: NEW_VALUE, type: "sensitive", target },
    }),
  });

  // Preserve the default for development and accept write-only variables when requested.
  const local = { ...input, environments: "development" };
  expect((await previewOf("set_env_var", local))[1]).toBe(
    "Whoever may see the project's variables on Vercel can read its value.",
  );
  const { asked: request } = await change("set_env_var", local);
  expect(request?.body).toMatchObject({ type: "encrypted" });
  const all = {
    ...input,
    environments: "production,preview,development",
    sensitive: true,
  };
  expect((await change("set_env_var", all)).asked?.body).toMatchObject({
    type: "sensitive",
    target: ["production", "preview", "development"],
  });
  const plain = await change("set_env_var", { ...input, sensitive: false });
  expect(plain.asked?.body).toMatchObject({ type: "encrypted" });

  expect(
    await previewOf("set_env_var", { ...input, project: "manual" }, token),
  ).toContain(MAY_BE_THERE);
});

test("set_env_var gives one that's there a new value, and only that", async () => {
  const input = {
    ...{ project: "shop", name: "API_KEY", value: NEW_VALUE },
    environments: "preview,production",
  };
  expect(await previewOf("set_env_var", input)).toEqual([
    "This gives the environment variable API_KEY of the project shop a new value, for production, preview. It was last changed 2026-06-30T00:00:00.000Z, and that value is gone after this.",
    "Agent Tools made it, so Vercel lets it change this one.",
    "The site only notices with its next deployment.",
  ]);
  expect(await change("set_env_var", input)).toMatchObject({
    answer: { id: "env_key", isSensitive: true },
    asked: asked("PATCH", "/v9/projects/prj_shop/env/env_key", {
      value: NEW_VALUE,
    }),
  });
  const database = {
    ...{ ...input, name: "DATABASE_URL", environments: "production" },
  };
  const token = context(byHand);
  expect((await previewOf("set_env_var", database, token))[1]).toBe(
    "An integration on Vercel made it, and may still rely on it.",
  );

  expect(
    await errorOf("set_env_var", { ...input, environments: "production" }),
  ).toBe(
    "invalid_input: API_KEY is there already for production, preview. Set it for exactly the same environments, or delete it first.",
  );
  const all = { ...database, environments: "production,preview,development" };
  expect(await errorOf("set_env_var", all, token)).toBe(
    "invalid_input: DATABASE_URL is there already for production, and another one for preview, development. Set it for exactly the same environments, or delete it first.",
  );
  expect(await errorOf("set_env_var", { ...input, sensitive: false })).toBe(
    "invalid_input: API_KEY is there already, and is sensitive. Leave that out to give it a new value, or delete it first.",
  );
  const own = { ...database, name: "VERCEL_URL" };
  expect(await errorOf("set_env_var", own)).toBe(
    "invalid_input: VERCEL_URL is one of Vercel's own. Change it on Vercel.",
  );
});

test("a variable that Agent Tools didn't make is refused before anybody has to approve it", async () => {
  const refusal = (name: string) =>
    `invalid_input: ${name} is there already, and Agent Tools didn't make it. ${ONLY_OWN} Change this one on Vercel.`;
  // Another integration's, and one that a person made.
  for (const [name, id, environments] of [
    ["DATABASE_URL", "env_db", "production"],
    ["NEXT_PUBLIC_NAME", "env_name", "preview"],
  ] as const) {
    const input = { project: "shop", name, value: NEW_VALUE, environments };
    expect(await errorOf("set_env_var", input)).toBe(refusal(name));
    const removal = { project: "shop", id };
    expect(await errorOf("delete_env_var", removal)).toBe(refusal(name));
  }
  // The same name counts somewhere else, so a new one can go next to it.
  const elsewhere = {
    ...{ project: "shop", name: "NEXT_PUBLIC_NAME", value: NEW_VALUE },
    environments: "production",
  };
  expect((await change("set_env_var", elsewhere)).asked?.method).toBe("POST");
});

test("a value stays out of Vercel's refusals too", async () => {
  const input = { project: "shop", value: NEW_VALUE, confirm: true };
  const messageOf = async (name: string) => {
    const all = { ...input, name, environments: "production" };
    return (await failureOf(run("set_env_var", all)))?.message;
  };
  expect(await messageOf("TWO_LINES")).toBe(
    "Vercel: The value [hidden] isn't valid.",
  );
  // Here, Vercel's answer is a yes that says no.
  expect(await messageOf("FAILS")).toBe("Vercel: Can't save [hidden].");
  // One that Vercel didn't show before.
  const taken = await messageOf("TAKEN");
  expect(taken).toStartWith(
    "Vercel refused this change: TAKEN already exists.",
  );
  expect(taken).toEndWith(ONLY_OWN);
  expect(await messageOf("NOT-A-NAME")).toContain("Must have only letters");
});

test("delete_env_var says which one it is", async () => {
  const input = { project: "shop", id: "env_key" };
  expect(await previewOf("delete_env_var", input)).toEqual([
    "This deletes the environment variable API_KEY of the project shop, for production, preview. It was last changed 2026-06-30T00:00:00.000Z. Its value can't be brought back.",
    "Agent Tools made it, so Vercel lets it change this one.",
    "The site only notices with its next deployment.",
  ]);
  expect(await change("delete_env_var", input)).toEqual({
    answer: {
      ...{ project: "shop", deleted: "API_KEY", id: "env_key" },
      environments: ["production", "preview"],
    },
    asked: asked("DELETE", "/v9/projects/prj_shop/env/env_key"),
  });
  const token = context(byHand);
  for (const [id, where] of [
    ["env_key_beta", "preview, only the branch beta"],
    ["env_qa", "1 of the team's own environments"],
  ] as const) {
    const other = { project: "shop", id };
    const [first] = await previewOf("delete_env_var", other, token);
    expect(first).toContain(` of the project shop, for ${where}. It was `);
  }
  expect(
    await errorOf("delete_env_var", { project: "shop", id: "env_nobody" }),
  ).toBe(
    "not_found: the project shop has no environment variable with the ID env_nobody, or Vercel doesn't show it to Agent Tools.",
  );
});

test("add_domain says what the domain would show", async () => {
  const input = { project: "shop", domain: "More.example.com" };
  const now =
    "The project has these now: shop.example.com, old.example.com, beta.example.com, new.example.com, wrong.example.com.";
  const starts =
    "This adds the domain more.example.com to the project shop. Once its DNS leads to Vercel, ";
  expect(await previewOf("add_domain", input)).toEqual([
    `${starts}it shows what's in production.`,
    now,
  ]);
  const path = "/v10/projects/prj_shop/domains";
  expect(await change("add_domain", input)).toEqual({
    answer: {
      ...{ project: "shop", domain: "more.example.com" },
      ...{ verified: true, verification: [] },
    },
    asked: asked("POST", path, { name: "more.example.com" }),
  });

  const redirect = { ...input, redirectTo: "shop.example.com" };
  expect(await previewOf("add_domain", redirect)).toEqual([
    `${starts}it sends visitors on to shop.example.com.`,
    now,
  ]);
  expect((await change("add_domain", redirect)).asked?.body).toEqual({
    ...{ name: "more.example.com", redirect: "shop.example.com" },
    redirectStatusCode: 307,
  });
  const branch = { ...input, branch: "beta" };
  expect((await previewOf("add_domain", branch))[0]).toBe(
    `${starts}it shows the newest build of the branch beta.`,
  );
  expect((await change("add_domain", branch)).asked?.body).toEqual({
    ...{ name: "more.example.com", gitBranch: "beta" },
  });

  // Somebody still has to show whose domain it is.
  const other = { project: "manual", domain: "example.org" };
  expect((await change("add_domain", other)).answer).toEqual({
    ...{ project: "manual", domain: "example.org", verified: false },
    verification: [
      {
        ...{ type: "TXT", domain: "_vercel.example.org" },
        value: "vc-domain-verify=example.org,abc123",
      },
    ],
  });

  expect(await errorOf("add_domain", { ...redirect, branch: "beta" })).toBe(
    "invalid_input: A domain can't have both a redirect and a branch.",
  );
  const there = { project: "shop", domain: "old.example.com" };
  expect(await errorOf("add_domain", there)).toBe(
    "invalid_input: the project shop has the domain old.example.com already.",
  );
  for (const domain of ["https://example.com", "example", "a b.com"]) {
    expect(await errorOf("add_domain", { ...input, domain })).toStartWith(
      "invalid_input: ✖ Must be a domain",
    );
  }
  for (const [domain, error] of [
    [
      "www.example.com",
      "invalid_input: Vercel: The domain is already assigned to a project.",
    ],
    [
      "www.forbidden.example",
      "unauthorized: Vercel refused this change: You don't have access to the domain you are adding. If Agent Tools may not change that yet: on Vercel, under Integrations, check that it may reach this project, and that it has Read and write for Projects and Domains.",
    ],
  ] as const) {
    const { code, message } = await failureOf(
      run("add_domain", { ...input, domain, confirm: true }),
    );
    expect(`${code}: ${message}`).toBe(error);
  }
});

test("a domain is verified and taken away", async () => {
  const input = { project: "shop", domain: "new.example.com" };
  expect(await previewOf("verify_domain", input)).toEqual([
    "This asks Vercel to check the DNS record that shows whose domain new.example.com is. If it's right, the project shop gets the domain, and it goes live there.",
  ]);
  const path = "/v9/projects/prj_shop/domains";
  expect(await change("verify_domain", input)).toEqual({
    answer: { project: "shop", domain: "new.example.com", verified: true },
    asked: asked("POST", `${path}/new.example.com/verify`, {}),
  });
  const wrong = { ...input, domain: "wrong.example.com", confirm: true };
  expect(await failureOf(run("verify_domain", wrong))).toMatchObject({
    message: "Vercel: No TXT record for this domain.",
  });
  const shop = { ...input, domain: "shop.example.com" };
  expect(await errorOf("verify_domain", shop)).toBe(
    "invalid_input: shop.example.com is verified already.",
  );

  const STAYS = "Its DNS records stay as they are.";
  expect(await previewOf("remove_domain", shop)).toEqual([
    "This takes the domain shop.example.com away from the project shop. Now it shows what's in production.",
    "These send visitors there, and would lead nowhere: old.example.com.",
    STAYS,
  ]);
  expect(await change("remove_domain", shop)).toEqual({
    answer: { project: "shop", removed: "shop.example.com" },
    asked: asked("DELETE", `${path}/shop.example.com`, {
      removeRedirects: false,
    }),
  });
  for (const [domain, now] of [
    ["old", "sends visitors on to shop.example.com"],
    ["beta", "shows the branch beta"],
    ["new", "isn't verified yet"],
  ] as const) {
    const all = { project: "shop", domain: `${domain}.example.com` };
    expect(await previewOf("remove_domain", all)).toEqual([
      `This takes the domain ${domain}.example.com away from the project shop. Now it ${now}.`,
      STAYS,
    ]);
  }
  for (const name of ["verify_domain", "remove_domain"]) {
    const all = { project: "shop", domain: "www.example.com" };
    expect(await errorOf(name, all)).toBe(
      "not_found: the project shop doesn't have the domain www.example.com.",
    );
  }
});

/** The same calls, on the project that Agent Tools runs in. */
const onOwnProject = Object.entries(ONE_OF_EACH)
  .filter(([name]) => name !== "create_project")
  .map(([name, input]) => {
    const where = input.project
      ? { project: "agent-tools" }
      : { deployment: "dpl_own" };
    return [name, { ...input, ...where }] as const;
  });

test("nothing changes in the project that Agent Tools runs in", async () => {
  for (const [name, input] of onOwnProject) {
    expect([name, await errorOf(name, input)]).toEqual([
      name,
      "invalid_input: Agent Tools itself runs in this project, so it changes nothing there. If you mean to, do it on Vercel.",
    ]);
  }
  for (const [domain, host] of [
    ["clerk.example.com", "clerk.example.com"],
    ["*.example.com", "tools.example.com"],
  ]) {
    expect(await errorOf("add_domain", { project: "shop", domain })).toBe(
      `invalid_input: Agent Tools itself needs ${host}. If you mean to use it for something else, do it on Vercel.`,
    );
  }
});

test("nothing changes when nobody knows which project that is", async () => {
  const { ownHosts: _, ...unknown } = context();
  const failing = {
    ...unknown,
    ownHosts: async () => {
      throw new Error("The database is down.");
    },
  };
  for (const [name, input] of onOwnProject) {
    expect(await errorOf(name, input, unknown)).toBe(
      "internal: Vercel can only be changed through the hosted app, which knows the project that it runs in itself.",
    );
    expect(await errorOf(name, input, failing)).toContain(
      "The database is down.",
    );
  }
});

test("a change that the integration may not make says what's missing", async () => {
  const limited = context(installed(WITHOUT_DOMAINS));
  const { variables } = await run(
    "list_env_vars",
    { project: "shop" },
    limited,
  );
  expect(variables).toHaveLength(7);
  for (const [name, needs] of [
    ["redeploy", "Deployments"],
    ["set_env_var", `Project Environment Variables. ${ONLY_OWN.slice(0, -1)}`],
  ] as const) {
    const input = { ...ONE_OF_EACH[name], confirm: true };
    expect(await failureOf(run(name, input, limited))).toMatchObject({
      code: "unauthorized",
      message: `Vercel refused this change: Not authorized. If Agent Tools may not change that yet: on Vercel, under Integrations, check that it may reach this project, and that it has Read and write for ${needs}.`,
    });
  }
  expect(made).toEqual([]);
});

test("the tools work with an access token too", async () => {
  const input = { project: "shop", confirm: true };
  expect(await run("pause_project", input, context(byHand))).toEqual({
    ...{ project: "shop", isPaused: true },
  });
  made.length = 0;
  const wrong = context({ ...byHand, team: "somebody-else" });
  expect(await errorOf("pause_project", input, wrong)).toBe(
    "unauthorized: api.vercel.com rejected the key.",
  );
});

test("a change is sent once, also when Vercel doesn't answer", async () => {
  for (const [how, message] of [
    [502, "api.vercel.com returned 502."],
    ["no answer", "api.vercel.com did not answer."],
  ] as const) {
    made.length = 0;
    failNextChange(how);
    const input = { ...ONE_OF_EACH.redeploy, confirm: true };
    expect(await failureOf(run("redeploy", input))).toMatchObject({
      code: "upstream",
      message: `${message} The change may have been saved, so check before trying again.`,
    });
    expect(made).toHaveLength(1);
  }
});

test("a name can't lead to another address", async () => {
  for (const name of [".", ".."]) {
    for (const [tool, input] of onOwnProject) {
      const ref = "deployment" in input ? "deployment" : "project";
      expect(await errorOf(tool, { ...input, [ref]: name })).toBe(
        `invalid_input: "${name}" is not a valid ID.`,
      );
    }
  }
});

test("another team's installation can't reach this one's projects", async () => {
  const other = context(installed(ON_ANOTHER_TEAM));
  expect(await errorOf("delete_project", { project: "shop" }, other)).toContain(
    "unauthorized: Vercel doesn't let Agent Tools see that.",
  );
});
