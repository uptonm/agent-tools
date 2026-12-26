import { expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { linear } from "@agent-tools/linear";
import { taskIssues } from "@agent-tools/linear/tasks";
import { FAKE_KEY } from "./fake-linear";
import {
  ANSWER_ON_SPARE,
  COMMENT_BY_SAM,
  COMMENT_ON_SPARE,
  documents,
  issues,
  labels,
  makeIssue,
  projects,
} from "./fake-linear-data";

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

test("exact Tasks lookup excludes archived and trashed numbers", async () => {
  const archived = makeIssue({ number: 8011, title: "Archived" });
  archived.archivedAt = new Date(0).toISOString();
  const trashed = makeIssue({ number: 8012, title: "Trashed" });
  trashed.trashed = true;
  issues.push(archived, trashed);
  try {
    for (const issue of [archived, trashed]) {
      const result = await taskIssues(context(), {
        find: issue.identifier,
        queuedIds: [issue.id],
      });
      expect(result.exactIssueId).toBe(issue.id);
      expect(identifiersIn(result)).not.toContain(issue.identifier);
    }
  } finally {
    issues.splice(-2);
  }
});

test("queue issues and ancestors are loaded beyond the 50-ID batch with all their labels", async () => {
  const [label] = labels;
  if (!label) throw new Error("Missing a test label");
  const queued = Array.from({ length: 51 }, (_, index) =>
    makeIssue({ number: 13000 + index, title: `Queued ${index}` }),
  );
  const latest = queued.at(-1);
  if (!latest) throw new Error("Missing the last task");
  const parent = makeIssue({
    number: 13051,
    title: "Ancestor outside the window",
  });
  latest.parent = parent;
  latest.labels.nodes = [
    ...Array.from({ length: 50 }, (_, index) => ({
      ...label,
      name: `Label ${index}`,
    })),
    { ...label, name: "Idea" },
  ];
  const newer = Array.from({ length: 1000 }, (_, index) =>
    makeIssue({ number: 13100 + index, title: "Newer" }),
  );
  issues.unshift(...newer, ...queued, parent);
  try {
    const page = await taskIssues(context(), {
      find: "",
      queuedIds: [...queued.map(({ id }) => id), latest.id],
    });
    expect(page.incomplete).toBe(false);
    expect(page.issues.filter(({ id }) => id === latest.id)).toMatchObject([
      {
        parentId: parent.id,
        labels: expect.arrayContaining([{ name: "Idea", parent: null }]),
      },
    ]);
    expect(page.issues.filter(({ id }) => id === parent.id)).toHaveLength(1);
    expect(identifiersIn(page)).toEqual(
      expect.arrayContaining(queued.map(({ identifier }) => identifier)),
    );
  } finally {
    issues.splice(0, newer.length + queued.length + 1);
  }
});

test("the Tasks list finds older queued issues, parents and workspace search hits", async () => {
  const [project] = projects;
  const [label] = labels;
  if (!project || !label) throw new Error("Missing Linear test data");
  const parent = makeIssue({ number: 8001, project, title: "Older epic" });
  const child = makeIssue({ number: 8002, project, title: "Recent child" });
  const queued = makeIssue({
    number: 8003,
    project,
    title: "Older queued child",
  });
  const unqueued = makeIssue({
    number: 8004,
    title: "Fix an old sundial with gpt-6",
  });
  child.parent = parent;
  queued.parent = parent;
  queued.labels.nodes = [
    { ...label, name: "Sensitive" },
    { ...label, name: "Hard", parent: { name: "Difficulty" } },
  ];
  const newer = Array.from({ length: 1000 }, (_, index) =>
    makeIssue({
      number: 8100 + index,
      title: index === 0 ? "Recent gpt-6 task" : "Recent unrelated task",
    }),
  );
  issues.unshift(child, ...newer, parent, queued, unqueued);
  try {
    const browse = await taskIssues(context(), {
      find: "",
      queuedIds: [queued.id],
    });
    expect(browse).toMatchObject({ hasMore: true, incomplete: false });
    expect(
      browse.issues.filter(({ id }) =>
        [parent.id, child.id, queued.id].includes(id),
      ),
    ).toMatchObject([
      { id: parent.id, identifier: parent.identifier },
      { id: child.id, parentId: parent.id },
      {
        id: queued.id,
        parentId: parent.id,
        labels: [
          { name: "Sensitive", parent: null },
          { name: "Hard", parent: { name: "Difficulty" } },
        ],
      },
    ]);
    expect(identifiersIn(browse)).not.toContain(unqueued.identifier);
    expect(browse.next?.open).toBe("1000");
    const olderPage = await taskIssues(context(), {
      find: "",
      queuedIds: [queued.id],
      after: browse.next,
    });
    expect(identifiersIn(olderPage)).toContain(unqueued.identifier);
    expect(identifiersIn(olderPage)).not.toContain(child.identifier);
    expect(olderPage.next?.open).toBeUndefined();
    for (const find of [unqueued.identifier.toLowerCase(), "old sundial"]) {
      const result = await taskIssues(context(), { find, queuedIds: [] });
      expect(identifiersIn(result)).toContain(unqueued.identifier);
      expect(result.incomplete).toBe(false);
    }
    const exact = await taskIssues(context(), {
      find: unqueued.identifier.toLowerCase(),
      queuedIds: [],
    });
    expect(exact.exactIssueId).toBe(unqueued.id);
    const model = await taskIssues(context(), { find: "gpt-6", queuedIds: [] });
    expect(model.exactIssueId).toBeUndefined();
    expect(model.issues.map(({ title }) => title)).toEqual(
      expect.arrayContaining([unqueued.title, "Recent gpt-6 task"]),
    );
  } finally {
    issues.splice(0, newer.length + 4);
  }
});

test("a visible child of an archived issue does not make the Tasks list incomplete", async () => {
  const parent = makeIssue({ number: 9200, title: "Archived parent" });
  const child = makeIssue({ number: 9201, title: "Visible child" });
  parent.archivedAt = "2026-04-01T00:00:00.000Z";
  child.parent = parent;
  issues.unshift(parent, child);
  try {
    const result = await taskIssues(context(), { find: "", queuedIds: [] });
    expect(result.incomplete).toBe(false);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ id: child.id, parentId: parent.id }),
    );
    expect(identifiersIn(result)).not.toContain(parent.identifier);
  } finally {
    issues.splice(0, 2);
  }
});

async function errorOf(running: Promise<unknown>) {
  const error = await running.then(
    () => undefined,
    (reason) => reason,
  );
  return { code: error?.code, message: error?.message };
}

const change = (name: string, input: object) =>
  call(name, { ...input, confirm: true });

/** What whoever has to confirm it gets to read. */
async function previewOf(name: string, input: object): Promise<string> {
  const error = await call(name, input).then(
    () => undefined,
    (reason) => reason,
  );
  expect(error).toMatchObject({ code: "confirmation_required" });
  return error.preview;
}

test("each tool says what it does to the world", () => {
  const namesWith = (effect: string) =>
    linear.tools
      .filter((tool) => tool.effect === effect)
      .map(({ name }) => name.replace("linear_", ""));
  expect(namesWith("write")).toEqual([
    "create_issue",
    "attach_link",
    "comment_on_issue",
    "create_project",
    "create_project_update",
    "create_document",
    "create_label",
  ]);
  expect(namesWith("destructive")).toEqual([
    "update_issue",
    "archive_issue",
    "restore_issue",
    "delete_issue",
    "link_issues",
    "unlink_issues",
    "update_comment",
    "update_project",
    "update_document",
    "delete_document",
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

test("a list goes on where the page before stopped", async () => {
  const all = identifiersIn(await call("list_issues", { limit: 100 }));
  const seen: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = await call("list_issues", { limit: 4, pageToken });
    seen.push(...identifiersIn(page));
    expect(page.hasMore).toBe(page.nextPageToken !== undefined);
    pageToken = page.nextPageToken;
  } while (pageToken);
  expect(all.length).toBeGreaterThan(4);
  expect(seen).toEqual(all);
});

test("list_issues can leave out what didn't change lately", async () => {
  const issue = issues.find(({ identifier }) => identifier === "ENG-9");
  if (!issue) throw new Error("No ENG-9.");
  const before = issue.updatedAt;
  issue.updatedAt = "2026-05-02T10:00:00.000Z";
  const since = async (updatedSince: string) =>
    identifiersIn(await call("list_issues", { updatedSince }));
  expect(await since("2026-05-02")).toEqual(["ENG-9"]);
  expect(await since("2026-05-02T05:59:00-04:00")).toEqual(["ENG-9"]);
  expect(await since("2026-05-02T06:01:00-04:00")).toEqual([]);
  issue.updatedAt = before;
});

test("an issue's history says who changed what", async () => {
  const { issue, history } = await call("list_issue_history", {
    issue: "ENG-12",
  });
  expect(issue).toMatchObject({ identifier: "ENG-12", createdBy: "Ada" });
  expect(history).toEqual([
    {
      at: "2026-02-03T00:00:00.000Z",
      by: "Ada",
      changed: [
        { field: "priority", from: "none", to: "high" },
        { field: "assignee", from: "Sam", to: null },
      ],
      addedLabels: ["bug"],
      descriptionChanged: true,
    },
    {
      at: "2026-02-03T00:00:00.000Z",
      by: "GitHub",
      changed: [{ field: "state", from: "Todo", to: "In Progress" }],
      relations: ["is now blocked by ENG-20"],
    },
    {
      at: "2026-02-03T00:00:00.000Z",
      by: "Ada",
      changed: [],
      note: "Something that this tool doesn't show.",
    },
  ]);
  const last = await call("list_issue_history", { issue: "ENG-12", limit: 1 });
  expect(last.history).toHaveLength(1);
  expect(last.hasMore).toBe(true);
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

const readIssue = async (issue: string) =>
  (await call("get_issue", { issue })).issue;

test("an update changes and clears what was asked, and shows it first", async () => {
  const changes = {
    issue: "ENG-32",
    title: "Spare too",
    state: "Todo",
    priority: "high",
    addLabels: "feature, api",
    removeLabels: "BUG",
    estimate: 3,
    project: "Launch",
    cycle: "active",
    parent: "ENG-31",
    dueDate: "2027-01-31",
    assignee: "me",
  };
  expect(await previewOf("update_issue", changes)).toBe(
    [
      'ENG-32 "Spare two" (Backlog)',
      'Title: "Spare two" becomes "Spare too"',
      'State: "Backlog" becomes "Todo"',
      'Priority: "none" becomes "high"',
      'Assignee: none becomes "Ada"',
      'Labels: "bug" becomes "feature, api"',
      "Estimate: none becomes 3",
      'Project: none becomes "Launch"',
      'Cycle: none becomes "2"',
      'Parent: none becomes "ENG-31 Spare one"',
      'Due date: none becomes "2027-01-31"',
    ].join("\n"),
  );
  await change("update_issue", changes);
  expect(await readIssue("ENG-32")).toMatchObject({
    title: "Spare too",
    labels: ["feature", "api"],
    estimate: 3,
    project: "Launch",
    cycle: { number: 2 },
    parent: { identifier: "ENG-31" },
    dueDate: "2027-01-31",
    assignee: "Ada",
  });

  const clear = "assignee,estimate, project,cycle,parent,dueDate";
  await change("update_issue", { issue: "ENG-32", clear });
  const cleared = await readIssue("ENG-32");
  expect(cleared).toMatchObject({
    title: "Spare too",
    labels: ["feature", "api"],
    estimate: null,
    cycle: null,
    parent: null,
    dueDate: null,
    assignee: null,
  });
  expect(cleared.project).toBeUndefined();

  const same = { issue: "ENG-32", title: "Spare too" };
  expect(await previewOf("update_issue", same)).toContain("already like that");
  const words = { issue: "ENG-31", description: "New words\nin two lines" };
  expect(await previewOf("update_issue", words)).toContain(
    "Description now:\nOld words\nDescription then:\nNew words\nin two lines",
  );
});

test("a new issue can start with everything", async () => {
  const { issue } = await change("create_issue", {
    title: "Everything",
    team: "ENG",
    labels: "bug,feature",
    estimate: 0,
    cycle: "2",
    parent: "eng-31",
    dueDate: "2027-02-01",
  });
  expect(await readIssue(issue.identifier)).toMatchObject({
    labels: ["bug", "feature"],
    estimate: 0,
    cycle: { number: 2 },
    parent: { identifier: "ENG-31" },
    dueDate: "2027-02-01",
  });
});

test("comments can be read, answered and changed", async () => {
  const issue = "ENG-31";
  const { comments } = await call("list_comments", { issue });
  expect(comments.map(({ author }: { author: string }) => author)).toEqual([
    "Sam",
    "Ada",
    "Ada",
  ]);
  expect(comments[1]).toMatchObject({
    id: ANSWER_ON_SPARE,
    body: "Yes",
    replyTo: COMMENT_ON_SPARE,
  });

  // An answer to an answer goes under the comment at the top.
  const answer = { issue, body: "Really", replyTo: ANSWER_ON_SPARE };
  const { comment } = await change("comment_on_issue", answer);
  const latest = await call("list_comments", { issue, limit: 1 });
  expect(latest).toMatchObject({
    comments: [{ id: comment.id, replyTo: COMMENT_ON_SPARE }],
    hasMore: true,
  });
  expect(
    await errorOf(change("comment_on_issue", { ...answer, issue: "ENG-32" })),
  ).toEqual({ code: "not_found", message: "ENG-32 has no such comment." });

  const edit = { comment: comment.id, body: "Not really" };
  expect(await previewOf("update_comment", edit)).toBe(
    'A comment on ENG-31 "Spare one".\nText: "Really" becomes "Not really"',
  );
  await change("update_comment", edit);
  expect(await call("list_comments", { issue, limit: 1 })).toMatchObject({
    comments: [{ body: "Not really" }],
  });
  const theirs = { comment: COMMENT_BY_SAM, body: "Never" };
  expect(await errorOf(change("update_comment", theirs))).toEqual({
    code: "invalid_input",
    message: "Sam wrote that comment. Only its author can change it.",
  });
});

test("archiving, restoring and deleting take the sub-issues along, and say so", async () => {
  const issue = "ENG-31";
  const listed = async (input = {}) =>
    identifiersIn(await call("list_issues", { limit: 100, ...input })).filter(
      (each) => ["ENG-31", "ENG-33"].includes(each),
    );
  expect(await listed()).toEqual(["ENG-31", "ENG-33"]);
  expect(await previewOf("archive_issue", { issue })).toStartWith(
    'Would archive ENG-31 "Spare one" (Backlog), with its sub-issues: ENG-33 Spare child.',
  );
  await change("archive_issue", { issue });
  expect(await listed()).toEqual([]);
  expect(await listed({ archived: true })).toEqual(["ENG-31", "ENG-33"]);
  expect(await previewOf("restore_issue", { issue })).toContain(
    "It's archived now.",
  );
  await change("restore_issue", { issue });
  expect(await listed()).toEqual(["ENG-31", "ENG-33"]);

  expect(await previewOf("delete_issue", { issue })).toContain("for 30 days");
  await change("delete_issue", { issue });
  expect(await listed({ archived: true })).toEqual([]);
  expect(await previewOf("restore_issue", { issue })).toContain(
    "It's in the trash now.",
  );
  await change("restore_issue", { issue });
  expect(await listed()).toEqual(["ENG-31", "ENG-33"]);
});

test("links between issues, in both directions", async () => {
  const pair = { issue: "ENG-32", relatedIssue: "ENG-33" };
  await change("link_issues", { ...pair, relation: "is-blocked-by" });
  expect((await readIssue("ENG-33")).relations).toMatchObject([
    { type: "blocks", issue: { identifier: "ENG-32" } },
  ]);

  const duplicate = { ...pair, relation: "duplicates" };
  const preview = await previewOf("link_issues", duplicate);
  expect(preview).toStartWith("Would say that ENG-32 is a duplicate of ENG-33");
  expect(preview).toContain("Now: ENG-33 blocks ENG-32.");
  expect(preview).toContain("Linear closes ENG-32 as a duplicate.");

  expect(await previewOf("unlink_issues", pair)).toStartWith(
    "Would no longer say that ENG-33 blocks ENG-32:",
  );
  expect(await change("unlink_issues", pair)).toEqual({
    removed: ["ENG-33 blocks ENG-32"],
  });
  expect((await readIssue("ENG-33")).relations).toEqual([]);
  expect((await errorOf(change("unlink_issues", pair))).message).toBe(
    "ENG-32 and ENG-33 aren't linked.",
  );
  const itself = { issue: "ENG-32", relatedIssue: "ENG-32" };
  expect(
    (await errorOf(change("link_issues", { ...itself, relation: "blocks" })))
      .message,
  ).toBe("Those are the same issue.");
});

test("a link on an issue", async () => {
  const link = { issue: "ENG-32", url: "https://example.com/plan" };
  expect(await previewOf("attach_link", link)).toContain(link.url);
  expect(await change("attach_link", { ...link, title: "Plan" })).toMatchObject(
    {
      issue: { identifier: "ENG-32" },
      link: { title: "Plan", url: link.url },
    },
  );
  const wrong = { ...link, url: "file:///etc/passwd" };
  expect((await errorOf(change("attach_link", wrong))).code).toBe(
    "invalid_input",
  );
});

test("labels, states and people can be found without knowing a name", async () => {
  const labelsOf = async (input: object) =>
    (await call("list_labels", input)).labels.map(
      ({ name, team }: { name: string; team: string | null }) =>
        team ? `${name} (${team})` : name,
    );
  expect(await labelsOf({ team: "OPS" })).toEqual([
    "bug",
    "on-call (OPS)",
    "docs",
    "Area",
    "api",
  ]);
  const { label } = await change("create_label", { name: "new", team: "OPS" });
  expect(label.name).toBe("new");
  expect(await labelsOf({ team: "OPS" })).toContain("new (OPS)");
  const { label: group } = await change("create_label", {
    name: "Build effort",
    team: "OPS",
    isGroup: true,
  });
  await change("create_label", {
    name: "Large",
    team: "OPS",
    parentId: group.id,
  });
  expect((await call("list_labels", { team: "OPS" })).labels).toContainEqual(
    expect.objectContaining({
      name: "Large",
      group: "Build effort",
      isGroup: false,
    }),
  );

  const { issueStates, projectStates } = await call("list_states", {
    team: "OPS",
  });
  expect(issueStates).toHaveLength(3);
  expect(issueStates[0]).toMatchObject({ name: "In Progress", team: "OPS" });
  expect(projectStates[0]).toMatchObject({ name: "In Progress" });

  const { people } = await call("list_people");
  expect(people[0]).toMatchObject({ email: "ada@example.com", isMe: true });
});

test("a project is made, changed and reported on", async () => {
  const { project } = await change("create_project", {
    name: "Garden",
    team: "OPS",
    description: "Green",
    overview: "Much more",
    lead: "me",
    state: "on hold",
    startDate: "2027-01-01",
  });
  expect(project.name).toBe("Garden");
  const read = async () =>
    (await call("get_project", { project: "Garden" })).project;
  expect(await read()).toMatchObject({
    lead: "Ada",
    status: "On Hold",
    overview: "Much more",
    teams: [{ key: "OPS" }],
  });
  const changes = { project: "Garden", clear: "lead,startDate" };
  expect(await previewOf("update_project", changes)).toBe(
    'The project "Garden" (On Hold)\nLead: "Ada" becomes none\nStart date: "2027-01-01" becomes none',
  );
  await change("update_project", changes);
  expect(await read()).toMatchObject({ lead: null, startDate: null });

  const report = { project: "Garden", body: "Slow", health: "atRisk" };
  expect(await previewOf("create_project_update", report)).toContain(
    "Its health is not set now, and atRisk then.",
  );
  await change("create_project_update", report);
  expect(await read()).toMatchObject({ health: "atRisk" });
  expect(
    await call("list_project_updates", { project: "Garden" }),
  ).toMatchObject({ updates: [{ body: "Slow", author: "Ada" }] });
});

test("documents are found, written, changed and deleted", async () => {
  const listed = async (input = {}) =>
    (await call("list_documents", input)).documents.map(
      ({ title }: { title: string }) => title,
    );
  expect(await listed()).toEqual(["Runbook", "Notes", "notes", "Steady"]);
  expect(await listed({ project: "Launch" })).toEqual(["Runbook"]);
  expect(await listed({ query: "NOTE" })).toEqual(["Notes", "notes"]);
  const { document } = await call("get_document", { document: "runbook" });
  expect(document).toMatchObject({
    content: "First, breathe.",
    project: "Launch",
  });

  await change("create_document", {
    title: "Checklist",
    content: "One",
    issue: "ENG-32",
  });
  const edit = { document: "Checklist", content: "One\nTwo" };
  expect(await previewOf("update_document", edit)).toBe(
    'The document "Checklist" of ENG-32\nText now:\nOne\nText then:\nOne\nTwo',
  );
  await change("update_document", edit);
  expect(
    await previewOf("delete_document", { document: "Checklist" }),
  ).toEndWith('The document "Checklist" of ENG-32\nOne\nTwo');
  await change("delete_document", { document: "Checklist" });
  expect(await listed()).toEqual(["Runbook", "Notes", "notes", "Steady"]);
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
  ["list_issues", { updatedSince: "today" }, "invalid_input", "updatedSince"],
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
    "update_issue",
    { issue: "ENG-12", dueDate: "2027-01-01", clear: "dueDate", confirm: true },
    "invalid_input",
    "not both",
  ],
  [
    "update_issue",
    { issue: "ENG-12", clear: "title", confirm: true },
    "invalid_input",
    "dueDate",
  ],
  [
    "update_issue",
    { issue: "ENG-12", addLabels: "docs", confirm: true },
    "ambiguous",
    "docs (whole workspace",
  ],
  // Another team's, and a group.
  [
    "update_issue",
    { issue: "ENG-12", addLabels: "on-call", confirm: true },
    "not_found",
    "on-call",
  ],
  [
    "update_issue",
    { issue: "ENG-12", addLabels: "Area", confirm: true },
    "not_found",
    "Area",
  ],
  [
    "update_issue",
    { issue: "ENG-12", cycle: "7", confirm: true },
    "not_found",
    "cycle in the issue's team",
  ],
  [
    "create_issue",
    { ...NEW_ISSUE, team: "OPS", cycle: "active" },
    "not_found",
    "no active cycle",
  ],
  ["get_document", { document: "NOTES" }, "ambiguous", "Notes ("],
  [
    "create_document",
    { title: "Never", project: "Launch", team: "ENG", confirm: true },
    "invalid_input",
    "one of project, issue or team",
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
  const before = JSON.stringify([issues, projects, documents]);
  const error = await errorOf(call(name, input));
  expect(error).toEqual({ code, message: expect.stringContaining(message) });
  expect(JSON.stringify([issues, projects, documents])).toBe(before);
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
