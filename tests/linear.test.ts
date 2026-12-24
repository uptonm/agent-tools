import { expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { linear } from "@agent-tools/linear";
import { FAKE_KEY } from "./fake-linear";
import { issues, projects } from "./fake-linear-data";

const context = (fields: Record<string, string> = {}): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ apiKey: FAKE_KEY, ...fields }) },
});

function call(name: string, input: object = {}, fields = {}) {
  const tool = linear.tools.find((each) => each.name === `linear_${name}`);
  if (!tool) throw new Error(`No tool ${name}.`);
  // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
  return tool.run(input, context(fields)) as Promise<any>;
}

const identifiersIn = (output: { issues: { identifier: string }[] }) =>
  output.issues.map(({ identifier }) => identifier);

async function errorOf(running: Promise<unknown>) {
  const error = await running.then(
    () => undefined,
    (reason) => reason,
  );
  return { code: error?.code, message: error?.message };
}

test("each tool says what it does to the world", () => {
  const namesWith = (effect: string) =>
    linear.tools
      .filter((tool) => tool.effect === effect)
      .map(({ name }) => name);
  expect(linear.tools).toHaveLength(13);
  expect(namesWith("write")).toEqual([
    "linear_create_issue",
    "linear_comment_on_issue",
  ]);
  expect(namesWith("destructive")).toEqual([
    "linear_update_issue",
    "linear_update_project",
  ]);
});

test("list_issues filters by team, state, assignee and project", async () => {
  const list = async (input: object, fields = {}) =>
    identifiersIn(await call("list_issues", input, fields));

  expect(await list({ team: "ops" })).toEqual(["OPS-1"]);
  expect(await list({ team: "Engineering", state: "todo" })).toEqual([
    "ENG-15",
  ]);
  // Without a team, a state's name counts in every team.
  expect(await list({ state: "In Progress" })).toEqual(["ENG-12", "OPS-1"]);
  expect(await list({ assignee: "sam.one@example.com" })).toEqual(["OPS-1"]);
  expect(await list({ assignee: "me", project: "launch" })).toEqual(["ENG-12"]);

  // The default team counts only when no team is given.
  expect(await list({}, { defaultTeam: "OPS" })).toEqual(["OPS-1"]);
  expect(await list({ team: "ENG", limit: 1 }, { defaultTeam: "OPS" })).toEqual(
    ["ENG-18"],
  );
});

test("search_issues and get_issue find an issue", async () => {
  const found = await call("search_issues", { query: "clerk" });
  expect(found).toMatchObject({
    issues: [
      {
        identifier: "ENG-15",
        state: { name: "Todo", type: "unstarted" },
        assignee: "Ada",
        priorityLabel: "Medium",
      },
    ],
    hasMore: false,
  });
  expect(await call("search_issues", { query: "clerk", team: "OPS" })).toEqual({
    issues: [],
    hasMore: false,
  });

  // Linear can send what it has along with what went wrong.
  const { warnings } = await call("search_issues", { query: "partly" });
  expect(warnings).toEqual(["Search is behind"]);

  const { issue } = await call("get_issue", { issue: "eng-12" });
  expect(issue).toMatchObject({
    identifier: "ENG-12",
    team: { key: "ENG", name: "Engineering" },
    project: "Launch",
    labels: ["bug"],
    inverseRelations: [{ type: "blocks" }, { type: "blocks" }],
    commentCount: 0,
  });
});

test("list_my_issues leaves out closed issues, and can sort by what's next", async () => {
  const recent = await call("list_my_issues");
  expect(identifiersIn(recent)).toEqual(["ENG-18", "ENG-15", "ENG-12"]);
  expect(recent.issues[0]).toMatchObject({
    state: "Backlog",
    stateType: "backlog",
    dueDate: null,
  });

  const next = await call("list_my_issues", { order: "actionable", limit: 1 });
  expect(identifiersIn(next)).toEqual(["ENG-12"]);
  expect(next.hasMore).toBe(true);

  const done = await call("list_my_issues", { state: "done" });
  expect(identifiersIn(done)).toEqual(["ENG-9"]);
});

test("get_summary shows blockers, the active cycle and projects at risk", async () => {
  const summary = await call("get_summary", { team: "ENG" });
  expect(summary).toMatchObject({
    team: { key: "ENG" },
    myActiveIssues: [{ identifier: "ENG-12" }, { identifier: "ENG-15" }],
    // ENG-21 also blocks it, but was closed as a duplicate.
    blockedIssues: [
      { identifier: "ENG-12", blockedBy: [{ identifier: "ENG-20" }] },
    ],
    activeCycle: { number: 2 },
    // Archive is off track too, but completed.
    projectsAtRisk: [{ name: "Launch", health: "atRisk" }],
  });
  expect(summary.blockedIssues[0].blockedBy).toHaveLength(1);
  expect(summary.projectsAtRisk).toHaveLength(1);
  expect(await call("get_summary")).toMatchObject({
    team: null,
    activeCycle: null,
  });
});

test("the project, cycle and team lists", async () => {
  const names = (output: { projects: { name: string }[] }) =>
    output.projects.map(({ name }) => name);
  expect(names(await call("list_projects"))).toHaveLength(4);
  expect(names(await call("list_projects", { state: "started" }))).toEqual([
    "Launch",
  ]);
  const { project } = await call("get_project", { project: "launch" });
  expect(project).toMatchObject({
    state: "started",
    status: "In Progress",
    lead: "Ada",
    teams: [{ key: "ENG" }],
    milestones: [{ name: "Beta" }],
  });

  const cycles = async (input: object) =>
    (await call("list_cycles", input)).cycles.map(
      (cycle: { number: number; active: boolean }) => [
        cycle.number,
        cycle.active,
      ],
    );
  expect(await cycles({ team: "ENG" })).toEqual([
    [1, false],
    [2, true],
  ]);
  expect(await cycles({ team: "ENG", active: true })).toEqual([[2, true]]);
  expect(await cycles({ active: true })).toEqual([[2, true]]);
  expect(await cycles({ team: "OPS", active: true })).toEqual([]);

  const { teams } = await call("list_teams");
  expect(teams).toHaveLength(3);
});

test("create, update and comment on an issue", async () => {
  const created = await call("create_issue", {
    title: "New",
    team: "ENG",
    description: "Why",
    project: "Launch",
    assignee: "me",
    priority: "urgent",
    state: "Todo",
    confirm: true,
  });
  const ref = created.issue.identifier;
  const read = async () => (await call("get_issue", { issue: ref })).issue;
  expect(created.team).toEqual({ key: "ENG", name: "Engineering" });
  expect(await read()).toMatchObject({
    title: "New",
    description: "Why",
    project: "Launch",
    assignee: "Ada",
    priority: 1,
    state: { name: "Todo" },
  });

  // "none" is Linear's 0, which must not be taken for "not given".
  const { changed } = await call("update_issue", {
    issue: ref,
    priority: "none",
    state: "Done",
    confirm: true,
  });
  expect(changed).toEqual({ priority: 0, stateId: expect.any(String) });
  expect(await read()).toMatchObject({
    title: "New",
    description: "Why",
    priority: 0,
    state: { name: "Done" },
  });

  const commented = await call("comment_on_issue", {
    issue: ref,
    body: "Shipped",
    confirm: true,
  });
  expect(commented.issue).toEqual({ identifier: ref });
  expect((await read()).commentCount).toBe(1);
});

test("update a project", async () => {
  await call("update_project", {
    project: "Launch",
    description: "New words",
    state: "paused",
    targetDate: "2027-01-31",
    confirm: true,
  });
  const { project } = await call("get_project", { project: "Launch" });
  expect(project).toMatchObject({
    name: "Launch",
    description: "New words",
    status: "On Hold",
    targetDate: "2027-01-31",
  });
});

const NEW_ISSUE = { title: "Never", team: "ENG", confirm: true };

test.each([
  ["get_issue", { issue: "ENG-999" }, "not_found", "no such issue"],
  ["get_issue", { issue: "nonsense" }, "invalid_input", "ENG-123"],
  ["list_issues", { team: "NOPE" }, "not_found", "Use: ENG, OPS, OPX"],
  ["list_issues", { team: "operations" }, "ambiguous", "(OPS)"],
  ["list_issues", { state: "Nope" }, "not_found", "Backlog"],
  ["list_issues", { team: "OPS", state: "REVIEW" }, "ambiguous", "unstarted"],
  ["list_issues", { assignee: "sam" }, "ambiguous", "sam.two@example.com"],
  ["list_issues", { assignee: "nobody" }, "not_found", "nobody"],
  ["list_issues", { project: "Nope" }, "not_found", "Nope"],
  ["list_issues", { limit: 101 }, "invalid_input", "100"],
  // Linear says this in the body of a 400.
  ["search_issues", { query: "too much" }, "invalid_input", "too complex"],
  ["list_projects", { state: "nope" }, "invalid_input", "started"],
  ["get_project", { project: "TWIN" }, "ambiguous", "twin ("],
  [
    "create_issue",
    { ...NEW_ISSUE, confirm: false },
    "confirmation_required",
    'create issue "Never" in team "ENG"',
  ],
  ["create_issue", { ...NEW_ISSUE, team: undefined }, "invalid_input", "team"],
  ["create_issue", { ...NEW_ISSUE, team: "operations" }, "ambiguous", "(OPX)"],
  ["create_issue", { ...NEW_ISSUE, state: "Nope" }, "not_found", "Todo"],
  [
    "update_issue",
    { issue: "ENG-12", title: "Never" },
    "confirmation_required",
    "update issue ENG-12",
  ],
  [
    "update_issue",
    { issue: "ENG-12", confirm: true },
    "invalid_input",
    "Nothing to change",
  ],
  [
    "update_issue",
    { issue: "ENG-999", title: "Never", confirm: true },
    "not_found",
    "no such issue",
  ],
  [
    "update_issue",
    { issue: "ENG-12", state: "Nope", confirm: true },
    "not_found",
    "Todo",
  ],
  [
    "comment_on_issue",
    { issue: "ENG-12", body: "Never" },
    "confirmation_required",
    "comment on issue ENG-12",
  ],
  [
    "comment_on_issue",
    { issue: "ENG-999", body: "Never", confirm: true },
    "not_found",
    "no such issue",
  ],
  [
    "update_project",
    { project: "Launch", name: "Never" },
    "confirmation_required",
    'update project "Launch"',
  ],
  [
    "update_project",
    { project: "twin", name: "Never", confirm: true },
    "ambiguous",
    "Twin (",
  ],
  [
    "update_project",
    { project: "Launch", state: "started", confirm: true },
    "ambiguous",
    "In Review",
  ],
  [
    "update_project",
    { project: "Launch", targetDate: "soon", confirm: true },
    "invalid_input",
    "targetDate",
  ],
] as const)("%s %j is refused as %s", async (name, input, code, message) => {
  const before = JSON.stringify([issues, projects]);
  const error = await errorOf(call(name, input));
  expect(error).toEqual({ code, message: expect.stringContaining(message) });
  expect(JSON.stringify([issues, projects])).toBe(before);
});

test("the default team never decides where an issue is created", async () => {
  const input = { title: "Never", confirm: true };
  const { code } = await errorOf(
    call("create_issue", input, { defaultTeam: "ENG" }),
  );
  expect(code).toBe("invalid_input");
});

test("the status says who the key belongs to, or what's wrong", async () => {
  const status = (fields = {}) => linear.status(context(fields));
  expect(await status({ defaultTeam: "engineering" })).toEqual({
    user: "Ada Owner",
    email: "ada@example.com",
    organization: "Example",
    defaultTeam: "ENG",
  });
  const errorWith = async (fields: object) =>
    (await errorOf(Promise.resolve(status(fields)))).code;
  expect(await errorWith({ apiKey: "wrong" })).toBe("unauthorized");
  expect(await errorWith({ apiKey: "" })).toBe("missing_key");
  expect(await errorWith({ defaultTeam: "NOPE" })).toBe("not_found");
});
