import { expect, spyOn, test } from "bun:test";
import { type TaskListIssue, taskIssues } from "@agent-tools/linear/tasks";
import type { ComponentProps } from "react";
import { renderToReadableStream } from "react-dom/server";
import { likelyRepo } from "../apps/mcp/app/(modules)/tasks/likely-repo";
import {
  shortcutsOf,
  taskCursors,
} from "../apps/mcp/app/(modules)/tasks/task-list";
import { type Presses, TasksView } from "../apps/mcp/app/(modules)/tasks/view";
import type { Overview, TaskLine } from "../apps/mcp/queue/overview";
import { visible } from "./clients";
import { FAKE_KEY } from "./fake-linear";
import {
  issues,
  labels,
  makeIssue,
  projects,
  states,
  teams,
} from "./fake-linear-data";

// The words of the Tasks page, for a queue that's invented here. What the
// overview finds in Linear and the database is in `queue.test.ts`.

const line = (number: number, title: string, is: TaskLine["is"]): TaskLine => ({
  issueId: `linear-id-${number}`,
  ...{ task: `ENG-${number}`, title, is, after: [], isApproved: true },
  url: `https://linear.app/example/issue/ENG-${number}`,
  queueOrder: number,
});

const LAUNCH = { id: "p1", name: "Launch", repo: "github.com/acme/web" };
/** Its repo is on, as it is unless the owner switched it off. */
const isRepoOff = false;

const EMPTY: Overview = {
  settings: {
    ...{ workers: 2, models: [], efforts: {}, projects: [] },
    ...{ toldLowAt: null, restsSince: null },
  },
  isPaused: false,
  pickupHasMore: false,
  finishedUnavailable: false,
  heldPlans: new Set(),
  plans: [],
  models: [
    {
      ...{ id: "big", name: "The big one", provider: "Acme" },
      efforts: ["low", "high", "xhigh"],
    },
    // The same name, from another one that runs it.
    { id: "2/big", name: "The big one", provider: "Ajax", efforts: ["low"] },
    { id: "small", name: "The small one", provider: "Acme", efforts: [] },
  ],
  projects: [{ id: "p1", name: "Launch" }],
  runs: [],
  out: new Map(),
  done: new Map(),
  finished: [],
};

const IN_USE: Overview = {
  ...EMPTY,
  settings: { ...EMPTY.settings, models: ["big"], projects: [LAUNCH] },
  plans: [
    {
      ...{ ...LAUNCH, isRepoOff },
      tasks: [
        line(1, "Fix the gate", "works"),
        line(2, "Paint the fence", "asks"),
        line(3, "Sweep the yard", "in line"),
        { ...line(4, "Oil the hinge", "blocked"), after: ["ENG-3"] },
        line(5, "<b>Came later</b>", "no yes"),
        line(6, "Came later too", "no yes"),
        line(7, "Clean the shed", "merging"),
        line(8, "Mend the roof", "failed twice"),
        line(9, "Change the checks", "your merge"),
      ],
    },
  ],
  runs: [
    {
      ...{ id: "00000000-0000-4000-8000-000000000001", task: "ENG-1" },
      ...{ state: "works", isReader: false, model: "big", since: new Date() },
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      task: "ENG-2",
      state: "asks",
      isReader: false,
      model: "big",
      since: new Date(),
    },
    {
      ...{ id: "00000000-0000-4000-8000-000000000007", task: "ENG-7" },
      ...{ state: "merging", isReader: false, model: "big", since: new Date() },
    },
    {
      ...{ id: "00000000-0000-4000-8000-000000000003", task: "ENG-3" },
      ...{ state: "merged", isReader: false, model: "big", since: new Date() },
    },
    {
      ...{ id: "00000000-0000-4000-8000-000000000009", task: "ENG-9" },
      ...{ state: "your merge", isReader: false, model: "big" },
      since: new Date(),
    },
  ],
};

const press = async () => {};
const PRESSES: Presses = {
  ...{ lookAtPlan: press, stop: press, setWorkers: press },
  ...{ pickProject: press, unpickProject: press },
  ...{ addModel: press, moveModel: press, setEffort: press },
  removeModel: press,
};

async function see(
  overview: Overview,
  notSaved = false,
  view?: Pick<
    ComponentProps<typeof TasksView>,
    | "filter"
    | "find"
    | "list"
    | "after"
    | "showNow"
    | "press"
    | "searchShortened"
    | "cursorInvalid"
    | "listUnavailable"
  >,
) {
  const stream = await renderToReadableStream(
    <TasksView
      overview={overview}
      press={PRESSES}
      notSaved={notSaved}
      {...view}
    />,
  );
  await stream.allReady;
  const html = visible(await new Response(stream).text());
  // What there is to read, with "|" between the elements.
  const text = html.replace(/<[^>]*>/g, "|").replace(/(\s*\|\s*)+/g, "|");
  return { html, text };
}

test("an empty queue says what to do first and the Now switch has no waiting count", async () => {
  const { html, text } = await see(EMPTY);
  expect(text).toContain("Nothing waits for you");
  expect(text).toContain("No plan yet");
  expect(text).toContain("None yet. Nothing starts without one.");
  expect(text).toContain("Add a project");
  expect(html).toMatch(/href="\/tasks\?view=now"[^>]*>Now\s*<\/a>/);
});

test("a queue in use: what runs, what waits for the owner, and one button for a plan's yes", async () => {
  const { text, html } = await see(IN_USE);
  // A task that failed twice is the owner's too, and so is a merge that only they can make.
  // A run that waits for its merge takes no worker's place.
  expect(text).toContain("5 tasks wait for you");
  expect(text).toContain("|Needs your merge|");
  // The merge and failed task have links to Approvals, as does the panel.
  expect(text).toContain("|Read it|");
  expect(text).toContain("|Failed twice. Try again or leave it.|");
  expect(html.split('href="/approvals"')).toHaveLength(7);
  expect(html).toMatch(
    /href="\/tasks\?view=now"[^>]*>Now [\s\S]*?5 waiting<\/span><\/a>/,
  );
  const attention = section(html, "Does anything need you");
  expect(attention).toContain("2 tasks to review");
  expect(attention).toContain("Look at 2 tasks and start");
  expect(attention).toContain(">Answer</a>");
  expect(attention).toContain(">Read it</a>");
  expect(text).toContain(
    "1 of 2 workers busy, 0 in line, 2 in review and checks, 1 waiting for your merge",
  );
  expect(text).toContain("|Failed twice|");
  // It can wait for good, with a wrong number for one. So it has a Stop too.
  expect(html).toContain('value="00000000-0000-4000-8000-000000000007"');
  // Not once it's merged: it's on the main branch, and the queue watches it to its end.
  expect(text).toContain("|Main branch checks|");
  expect(html).not.toContain('value="00000000-0000-4000-8000-000000000003"');
  const [checks] =
    html.match(
      /<section aria-label="Review and checks"[^>]*>[\s\S]*?<\/section>/,
    ) ?? [];
  expect(checks).toContain('href="https://linear.app/example/issue/ENG-7"');
  expect(checks).toContain('href="https://linear.app/example/issue/ENG-3"');
  for (const words of [
    "Building",
    "Waits for your answer",
    "In line",
    "Waits for ENG-3",
    "Waits for your yes",
    "Look at 2 tasks and start",
    "Stop",
  ]) {
    expect(text).toContain(words);
  }
  // A title is Linear's, and stays text.
  expect(html).not.toContain("<b>Came later</b>");
  expect(text).toContain("&lt;b&gt;Came later&lt;/b&gt;");
  // The run's own ID is in the form, and nothing of the runner's is on the page.
  expect(html).toContain('value="00000000-0000-4000-8000-000000000001"');
});

test("Now routes a plan-only wait to the same plan review form from every filter", async () => {
  const plan = {
    ...LAUNCH,
    isRepoOff,
    tasks: [line(5, "Needs approval", "no yes")],
  };
  const unused = {
    ...LAUNCH,
    id: "p2",
    name: "No tasks to review",
    isRepoOff,
    tasks: [],
  };
  const overview = { ...EMPTY, plans: [plan, unused] };
  const { html } = await see(overview, false, {
    filter: "done",
    showNow: true,
  });
  expect(html).toMatch(
    /href="\/tasks\?show=done&view=now"[^>]*>Now [\s\S]*?1 waiting<\/span><\/a>/,
  );
  const attention = section(html, "Does anything need you");
  expect(attention).toContain("1 task waits for you");
  expect(attention).toContain("Launch");
  expect(attention).not.toContain(unused.name);
  expect(attention).toMatch(
    /<form[^>]*><input type="hidden" name="plan" value="p1"\/>[\s\S]*?>Look at 1 task and start<\/button><\/form>/,
  );
  expect(attention).not.toContain('href="/approvals"');
  const noActions = await see(overview, false, { press: undefined });
  expect(section(noActions.html, "Does anything need you")).toContain(
    "1 task to review",
  );
  expect(section(noActions.html, "Does anything need you")).not.toContain(
    "<form",
  );
});

test("each model says whose it is, and how hard it thinks", async () => {
  const models = ["big", "2/big", "small", "gone"];
  const withEfforts = (efforts: Record<string, string>) =>
    see({ ...EMPTY, settings: { ...EMPTY.settings, models, efforts } });
  const { text } = await withEfforts({});
  // Two of them have one name, so whose it is stands below it. High, until the owner picks something else.
  expect(text).toContain("|1|The big one|Acme|Writes|High|");
  // It has no "high", so it starts with its own default, and the list shows that.
  expect(text).toContain("|2|The big one|Ajax|Reads|Its own default|");
  // The third has no choice, and T3 Code doesn't have the last one any more.
  expect(text).toContain("|3|The small one|Acme|Next in line|4|gone|Next");
  const { text: later } = await withEfforts({ big: "xhigh", "2/big": "low" });
  expect(later).toContain("|The big one|Acme|Writes|Extra high|");
  expect(later).toContain("|The big one|Ajax|Reads|Low|");
});

test("each model says what it does right now, as the queue picks them", async () => {
  const marks = async (models: string[], out: string[] = []) => {
    const { text } = await see({
      ...EMPTY,
      settings: { ...EMPTY.settings, models },
      out: new Map(out.map((model) => [model, new Date(Date.now() + 1e7)])),
    });
    const all = "Writes and reads|Writes|Reads|Next in line|Out of usage";
    return [...(text.match(new RegExp(all, "g")) ?? [])];
  };
  expect(await marks(["big", "2/big", "small"])).toEqual([
    ...["Writes", "Reads", "Next in line"],
  ]);
  // The only one does both.
  expect(await marks(["big"])).toEqual(["Writes and reads"]);
  // One that's out of usage is passed over, and the next ones move up.
  expect(await marks(["big", "2/big", "small"], ["big"])).toEqual([
    ...["Out of usage", "Writes", "Reads"],
  ]);
  expect(await marks(["big", "2/big"], ["big"])).toEqual([
    ...["Out of usage", "Writes and reads"],
  ]);
  expect(await marks(["big", "2/big"], ["big", "2/big"])).toEqual([
    ...["Out of usage", "Out of usage"],
  ]);
});

test("a model moves up and down by its ID, with buttons that say whose they are", async () => {
  const models = ["big", "2/big", "small"];
  const { html } = await see({
    ...EMPTY,
    settings: { ...EMPTY.settings, models },
  });
  const buttons = [...html.matchAll(/<button[^>]*aria-label="Move[^>]*>/g)];
  const about = buttons.map(([button]) => ({
    label: button.match(/aria-label="([^"]*)"/)?.[1],
    model: button.match(/data-model="([^"]*)"/)?.[1],
    to: button.match(/ value="([^"]*)"/)?.[1],
    isOff: button.includes(' disabled=""'),
  }));
  expect(about).toEqual([
    // The first one can't go up, and the last one can't go down.
    {
      label: "Move The big one (Acme) up",
      model: "big",
      to: "up",
      isOff: true,
    },
    {
      label: "Move The big one (Acme) down",
      model: "big",
      to: "down",
      isOff: false,
    },
    {
      label: "Move The big one (Ajax) up",
      model: "2/big",
      to: "up",
      isOff: false,
    },
    ...[
      { label: "Move The big one (Ajax) down", model: "2/big", to: "down" },
    ].map((button) => ({ ...button, isOff: false })),
    {
      label: "Move The small one (Acme) up",
      model: "small",
      to: "up",
      isOff: false,
    },
    ...[
      { label: "Move The small one (Acme) down", model: "small", to: "down" },
    ].map((button) => ({ ...button, isOff: true })),
  ]);
  // Two of them have one name, so a button says whose model it moves.
  // The form sends the model's ID, and never its place.
  for (const model of models) {
    expect(html).toContain(`name="model" value="${model}"`);
  }
  expect(html).not.toMatch(/name="(place|index|position)"/);
  // An ordered list, so a screen reader says how many there are.
  expect(html).toMatch(/<ol[^>]*>\s*<li>/);
  expect(html.match(/aria-label="Remove [^"]*"/g)).toEqual([
    'aria-label="Remove The big one (Acme)"',
    'aria-label="Remove The big one (Ajax)"',
    'aria-label="Remove The small one (Acme)"',
  ]);
});

test("every change saves itself, and the parts are below the card's title", async () => {
  const { text, html } = await see(IN_USE);
  expect(text).not.toContain("|Save|");
  expect(html).toMatch(/<h2>Queue<\/h2>/);
  const parts = [...html.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)];
  expect(parts.map(([, title]) => title)).toEqual([
    ...["Workers at once", "Models", "Projects"],
  ]);
  // What can be added stays closed until it's asked for.
  expect(text).not.toContain("Its repo");
});

test("a project says its repo and how far it is", async () => {
  const tasks = IN_USE.plans?.[0]?.tasks ?? [];
  const shown = async (open: readonly TaskLine[], done: number) => {
    const { text } = await see({
      ...IN_USE,
      plans: [{ ...LAUNCH, isRepoOff, tasks: open }],
      done: new Map([[LAUNCH.id, done]]),
    });
    return text.match(/Launch\|github\.com\/acme\/web\|([^|]*)\|/)?.[1];
  };
  expect(await shown(tasks, 0)).toBe("0 done by queue, 9 open queue tasks");
  expect(await shown(tasks, 3)).toBe("3 done by queue, 9 open queue tasks");
  expect(await shown([], 3)).toBe("3 done by queue, 0 open queue tasks");
  expect(await shown([], 0)).toBe("No tasks yet");
  // While Linear can't be read, nobody knows.
  const { text } = await see({ ...IN_USE, plans: undefined });
  expect(text.endsWith("|Launch|github.com/acme/web|")).toBe(true);
});

test("a finished plan appears in Done with how many tasks were done and a link to Linear", async () => {
  const HOUR = 3_600_000;
  const finished = [
    {
      ...{ id: "p2", name: "<b>First tasks</b>", tasks: 3 },
      url: "https://linear.app/example/project/2",
      doneAt: new Date(Date.now() - 3 * HOUR),
    },
    {
      // An address from a service could lead anywhere. Then it's the name alone.
      ...{
        id: "p3",
        name: "One more",
        url: "https://linear.app.evil.example/",
      },
      ...{ tasks: 1, doneAt: new Date(Date.now() - 50 * HOUR) },
    },
  ];
  const { text, html } = await see({ ...IN_USE, finished }, false, {
    filter: "done",
  });
  expect(text).toContain(
    "|&lt;b&gt;First tasks&lt;/b&gt;|.|3 tasks done, 3h ago|",
  );
  expect(text).toContain("|One more|.|1 task done, 2d ago|");
  expect(html).toContain('href="https://linear.app/example/project/2"');
  expect(html).not.toContain("evil.example");
  expect(html).not.toContain("<b>First tasks</b>");
  // Below the plans, and above what the owner sets.
  const places = ["No tasks here", "First tasks", "Workers at once"];
  expect(places.map((words) => text.indexOf(words))).toEqual(
    places.map((words) => text.indexOf(words)).toSorted((a, b) => a - b),
  );
  // Without one, there's no such list. An empty queue still has the line of a plan that's finished.
  expect((await see(IN_USE)).html).not.toContain("Finished plans");
  expect((await see({ ...IN_USE, finished })).text).not.toContain(
    "First tasks",
  );
  expect(
    (await see({ ...EMPTY, finished }, false, { filter: "done" })).text,
  ).toContain("3 tasks done");
});

test("the repo that a project most likely belongs to is picked already", () => {
  const repos = ["acme/api", "acme/web", "acme/web-site", "other/tools"];
  expect(likelyRepo("Web", repos)).toBe("acme/web");
  // The longest name that fits, whatever the letters and signs between its words.
  expect(likelyRepo("Web Site: go live", repos)).toBe("acme/web-site");
  expect(likelyRepo("Agent Tools", ["u/agent-tools", "u/home"])).toBe(
    "u/agent-tools",
  );
  // None fits: the owner picks one, and no wrong one is picked for them.
  expect(likelyRepo("Launch", repos)).toBeUndefined();
  expect(likelyRepo("", repos)).toBeUndefined();
  // The only one is always it.
  expect(likelyRepo("Launch", ["acme/web"])).toBe("acme/web");
  expect(likelyRepo("Launch", [])).toBeUndefined();
});

test("paused, unreadable and not saved each say so", async () => {
  const paused = await see({ ...IN_USE, isPaused: true });
  expect(paused.text).toContain(
    "Paused. Nothing starts until your agents go on",
  );
  const unread = { ...IN_USE, plans: undefined, projects: undefined };
  const { text } = await see(unread, true);
  expect(text).toContain("Linear can't be read right now");
  expect(text).toContain("If you just pressed something, that didn't work");
});

test("a plan whose repo is off says what that means, and where to turn it on", async () => {
  const [plan] = IN_USE.plans ?? [];
  if (!plan) throw new Error("It has one.");
  const off = await see({ ...IN_USE, plans: [{ ...plan, isRepoOff: true }] });
  expect(off.text).toContain("|Its repo is off|");
  expect(off.text.replaceAll("|", " ")).toContain(
    "The queue starts and merges nothing in github.com/acme/web until you turn that repo on. A worker that's on a task goes on, and its pull request waits.",
  );
  expect(off.html).toContain('href="/connectors/github"');
  const attention = section(off.html, "Does anything need you");
  expect(attention).toMatch(/href="\/connectors\/github"[^>]*>Turn repo on/);
  expect(attention).toContain("2 tasks to review");
  // The tasks are still there, and there's nothing to start.
  expect(off.text).toContain("|Fix the gate|");
  expect(off.text).not.toContain("and start");
  const { text } = await see(IN_USE);
  expect(text).toContain("and start");
  expect(text).not.toContain("repo is off");
});

test("an exact issue search keeps hierarchy and skips similar numbers, titles and projects", async () => {
  const issue = (
    identifier: string,
    title: string,
    parentId?: string,
  ): TaskListIssue => ({
    id: identifier,
    identifier,
    title,
    url: `https://linear.app/example/issue/${identifier}`,
    project: { id: "other", name: "Project UPT-35" },
    parentId,
    priority: 0,
    state: "unstarted",
    closed: false,
    labels: [],
  });
  const target = issue("UPT-35", "Exact issue", "UPT-2");
  const others = [
    issue("UPT-2", "Parent epic"),
    issue("UPT-350", "Similar number"),
    issue("UPT-359", "Another similar number"),
    issue("UPT-21", "Mentions UPT-35 in the title"),
    issue("UPT-22", "Switch to gpt-6"),
    issue("UPT-23", "Child that does not match the search", target.id),
  ];
  const list = { hasMore: false, issues: [target, ...others] };
  const match = await see(EMPTY, false, {
    list: { ...list, exactIssueId: target.id },
    find: "uPt-35",
  });
  expect(match.text).toContain("|Parent epic|");
  expect(match.text).toContain("|Exact issue|");
  expect(match.text).toContain("|Open|1|Ideas|0|Done|0|All|1|");
  for (const unrelated of others.slice(1)) {
    expect(match.text).not.toContain(unrelated.title);
  }
  const missing = await see(EMPTY, false, {
    list: { ...list, issues: others, exactIssueId: null },
    find: "UPT-35",
  });
  expect(missing.text).toContain("No matching tasks");
  const text = await see(EMPTY, false, { list, find: "similar number" });
  expect(text.text).toContain("|Similar number|");
  expect(text.text).toContain("|Another similar number|");
  const model = await see(EMPTY, false, { list, find: "gpt-6" });
  expect(model.text).toContain("|Switch to gpt-6|");
  const fallback = await see(IN_USE, false, { find: "eng-5" });
  expect(fallback.text).toContain("|ENG-5|");
  const moved = await see(EMPTY, false, {
    list: {
      ...list,
      issues: [{ ...target, identifier: "OPS-88" }, ...others],
      exactIssueId: target.id,
    },
    find: "UPT-35",
  });
  expect(moved.text).toContain("|Parent epic|");
  expect(moved.text).toContain("|OPS-88|Exact issue|");
});

test("a missing issue number stays exact when the team has no issues on this page", async () => {
  const other = makeIssue({ number: 8100, title: "A newer engineering task" });
  const collision = makeIssue({
    number: 8101,
    title: "Check whether OPS-999 was closed",
  });
  const saved = issues.splice(0, issues.length, other, collision);
  try {
    for (const after of [undefined, { open: "1" }]) {
      const list = await readTaskPage(after, "ops-999");
      expect(list.issues.map(({ identifier }) => identifier)).toContain(
        collision.identifier,
      );
      expect(
        list.issues.every(({ identifier }) => identifier.startsWith("ENG-")),
      ).toBe(true);
      expect(list.exactIssueId).toBeNull();
      const view = await see(EMPTY, false, { list, after, find: "ops-999" });
      expect(view.text).toContain("No matching tasks");
      expect(view.text).not.toContain(collision.title);
    }
  } finally {
    issues.splice(0, issues.length, ...saved);
  }
});

test("an unavailable issue or team lookup only matches a full number from loaded tasks", async () => {
  const [, ops] = teams;
  const prefixMatch = makeIssue({
    number: 350,
    team: ops,
    title: "Similar number only",
  });
  const titleMatch = makeIssue({
    number: 8102,
    title: "Mention OPS-35 in the review",
  });
  const exactMatch = makeIssue({
    number: 35,
    team: ops,
    title: "Exact issue already on the page",
  });
  issues.unshift(prefixMatch, titleMatch);
  const answering = globalThis.fetch;
  let unavailable = "TaskListIssue";
  const fail = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(
      async (
        input: Parameters<typeof fetch>[0],
        init?: Parameters<typeof fetch>[1],
      ) => {
        const request = new Request(input, init);
        if (new URL(request.url).hostname === "api.linear.app") {
          const { query } = await request.clone().json();
          if (String(query).includes(`query ${unavailable}(`)) {
            return Response.json({
              data: null,
              errors: [{ message: "Lookup unavailable" }],
            });
          }
        }
        return answering(input, init);
      },
      answering,
    ),
  );
  try {
    for (const operation of ["TaskListIssue", "Teams"]) {
      unavailable = operation;
      const list = await readTaskPage(undefined, "OPS-35");
      expect(list.numberLookupUnavailable).toBe(true);
      expect(list.issues.map(({ id }) => id)).toEqual(
        expect.arrayContaining([prefixMatch.id, titleMatch.id]),
      );
      const view = await see(EMPTY, false, { list, find: "OPS-35" });
      expect(view.text).toContain("Issue number lookup unavailable");
      expect(view.text).toContain("No matching tasks on this page");
      expect(view.text).not.toContain(prefixMatch.title);
      expect(view.text).not.toContain(titleMatch.title);
    }

    issues.unshift(exactMatch);
    unavailable = "TaskListIssue";
    const list = await readTaskPage(undefined, "ops-35");
    const local = await see(EMPTY, false, { list, find: "ops-35" });
    expect(local.text).toContain(exactMatch.title);
    expect(local.text).not.toContain(prefixMatch.title);
    expect(local.text).not.toContain(titleMatch.title);
  } finally {
    fail.mockRestore();
    for (const item of [prefixMatch, titleMatch, exactMatch]) {
      const at = issues.indexOf(item);
      if (at >= 0) issues.splice(at, 1);
    }
  }
});

test("the list links to the next Linear pages with intact cursors", async () => {
  const { html } = await see(EMPTY, false, {
    filter: "all",
    after: { closed: "original/closed" },
    list: {
      issues: [],
      hasMore: true,
      next: { open: "next+open=", closed: "next/closed" },
    },
  });
  const [href] =
    html.match(/(?<=href=")[^"]+(?="[^>]*>Older open tasks<\/a>)/) ?? [];
  if (!href) throw new Error("Missing the older open tasks link");
  const { searchParams } = new URL(
    href.replaceAll("&amp;", "&"),
    "https://example.test",
  );
  expect(searchParams.get("show")).toBe("all");
  expect(taskCursors(Object.fromEntries(searchParams))).toEqual({
    open: "next+open=",
    closed: "original/closed",
  });
  expect(html).toMatch(/href="\/tasks\?show=all"[^>]*>First page<\/a>/);
});

test("search paging beyond 250 reconciles filter counts with unique rendered results", async () => {
  const [backlog, , , done] = states;
  const [label, project] = [labels[0], projects[0]];
  if (!backlog || !done || !label || !project)
    throw new Error("Missing Linear test data");
  const find = "Boundary search";
  const context = makeIssue({
    number: 16000,
    title: "Epic for context",
    project,
  });
  const unrelatedChild = makeIssue({
    number: 16000 + 299,
    title: "Child of a matching search result",
    project,
  });
  const many = Array.from({ length: 251 }, (_, index) => {
    const item = makeIssue({
      number: 16001 + index,
      title: `${find} match ${index}`,
      state: index === 1 ? done : backlog,
      project,
    });
    item.parent = context;
    if (index === 1) item.labels.nodes = [{ ...label, name: "Idea" }];
    return item;
  });
  const elsewhere = {
    ...project,
    id: crypto.randomUUID(),
    name: `Other ${find}`,
  };
  const old = makeIssue({
    number: 16300,
    title: "Found from project name",
    project: elsewhere,
  });
  unrelatedChild.parent = many[0] ?? null;
  const unrelated = Array.from({ length: 1000 }, (_, index) =>
    makeIssue({ number: 16400 + index, title: "Unrelated search result" }),
  );
  issues.unshift(...many, unrelatedChild, ...unrelated, context, old);
  try {
    const first = await readTaskPage(undefined, find);
    expect(first.next?.search).toBe("250");
    const pageOne = await see(EMPTY, false, {
      filter: "all",
      find,
      list: first,
    });
    expect(pageOne.text).toContain(
      "|Open|249 shown|Ideas|1 shown|Done|1 shown|All|250 shown|",
    );
    expect(pageOne.text).toContain("Epic for context");
    expect(pageOne.text).not.toContain(unrelatedChild.title);
    expect(pageOne.text).not.toContain("Found from project name");
    const after = { search: first.next?.search };
    const rest = await readTaskPage(after, find);
    const pageTwo = await see(EMPTY, false, {
      filter: "all",
      find,
      list: rest,
      after,
    });
    expect(pageTwo.text).toContain(
      "|Open|2 shown|Ideas|0 shown|Done|0 shown|All|2 shown|",
    );
    expect(pageTwo.text).not.toContain("Boundary search match 0");
    expect(pageTwo.text).toContain("Boundary search match 250");
    expect(pageTwo.text).toContain("Found from project name");
    expect(pageTwo.html).toContain("searchAfter=250");
  } finally {
    issues.splice(0, many.length + unrelated.length + 3);
  }
});

test("overlong search and invalid page links show the actual query used", async () => {
  for (const openAfter of ["a".repeat(2049), ["one", "two"], ""]) {
    const parameters = shortcutsOf({ find: "x".repeat(121), openAfter });
    expect(parameters.find).toHaveLength(120);
    expect(parameters.after).toEqual({});
    const { text } = await see(EMPTY, false, parameters);
    expect(text).toContain("Search uses the first 120 characters");
    expect(text).toContain("This page link was invalid");
  }
});

test("unavailable plans and list keep known attention and don't report an empty queue", async () => {
  const { text, html } = await see(
    {
      ...IN_USE,
      plans: undefined,
      finishedUnavailable: true,
    },
    false,
    { filter: "all", listUnavailable: true },
  );
  expect(text).toContain("Plan tasks unavailable");
  expect(text).toContain("Tasks unavailable");
  expect(text).toContain("Next unavailable");
  expect(text).toContain("Finished plans could not be checked in Linear");
  expect(text).toContain("2 known");
  expect(text).not.toContain("Nothing waits for you");
  expect(section(html, "Does anything need you")).toContain(
    'href="/approvals"',
  );
});

test("Now reconciles distinct waiting issues, worker roles, checks and Next when paused", async () => {
  const tasks = [
    ...(IN_USE.plans?.[0]?.tasks ?? []),
    line(15, "A new task in line", "in line"),
  ];
  const { html, text } = await see({
    ...IN_USE,
    isPaused: true,
    plans: [{ ...LAUNCH, isRepoOff, tasks }],
    runs: [
      ...IN_USE.runs,
      {
        id: "moved",
        issueId: "linear-id-2",
        task: "OPS-2",
        state: "asks",
        model: "small",
        since: new Date(),
        isReader: true,
      },
      {
        id: "reader",
        issueId: "linear-id-7",
        task: "ENG-7",
        state: "works",
        model: "small",
        since: new Date(),
        isReader: true,
      },
    ],
  });
  expect(text).toContain("5 waiting");
  expect(text).toContain(
    "2 of 2 workers busy, 1 in line, 2 in review and checks, 1 waiting for your merge",
  );
  expect(section(html, "Builders")).toContain(
    'value="00000000-0000-4000-8000-000000000001"',
  );
  expect(section(html, "Reviewers")).toContain('value="reader"');
  expect(section(html, "Review and checks")).toContain(
    'value="00000000-0000-4000-8000-000000000007"',
  );
  expect(section(html, "Next")).toContain("When the queue resumes");
  expect(section(html, "Next")).toContain("A new task in line");
});

test("open and done keep the epic above the matching issues in a project outside the queue", async () => {
  const issue = (
    identifier: string,
    title: string,
    state: string,
    parentId?: string,
  ): TaskListIssue => ({
    id: identifier,
    identifier,
    title,
    state,
    parentId,
    project: { id: "other", name: "Outside the queue" },
    url: `https://linear.app/example/issue/${identifier}`,
    priority: 0,
    closed: state === "completed",
    labels: [],
  });
  const list = {
    hasMore: false,
    issues: [
      issue("UPT-500", "An epic that's already closed", "completed"),
      issue("UPT-502", "An open child", "unstarted", "UPT-500"),
      issue("UPT-503", "The finished child", "completed", "UPT-500"),
    ],
  };
  const open = await see(EMPTY, false, {
    list,
    filter: "open",
    find: "UPT-502",
  });
  expect(open.text).toContain("Outside the queue");
  expect(open.text).toContain("|Epic|UPT-500|");
  expect(open.text).toContain("|Task|UPT-502|An open child|");
  expect(open.text).toContain("|1 of 2 done|");
  expect(open.html).toContain(
    'href="https://linear.app/example/issue/UPT-502"',
  );
  expect(open.text).not.toContain("The finished child");
  const done = await see(EMPTY, false, { list, filter: "done" });
  expect(done.text).toContain("The finished child");
  expect(done.text).not.toContain("An open child");
});

test("Open keeps older plan issues and their start button when the workspace list is truncated", async () => {
  const older = line(500, "An older task still waiting", "no yes");
  const overview = {
    ...EMPTY,
    settings: { ...EMPTY.settings, projects: [LAUNCH] },
    plans: [{ ...LAUNCH, isRepoOff, tasks: [older] }],
  };
  const recent = {
    id: "closed",
    identifier: "ENG-501",
    title: "A completed sibling",
    url: "https://linear.app/example/issue/ENG-501",
    project: { id: LAUNCH.id, name: LAUNCH.name },
    parentId: undefined,
    priority: 0,
    state: "completed",
    closed: true,
    labels: [],
  };
  const { text } = await see(overview, false, {
    list: { hasMore: true, next: { open: "1000" }, issues: [recent] },
  });
  expect(text).toContain("|Open|1 shown|");
  expect(text).toContain("|Launch|1 of 2 loaded done|");
  expect(text).toContain("|ENG-500|An older task still waiting|");
  expect(text).toContain("|Look at 1 task and start|");
  expect(text).not.toContain("A completed sibling");

  const { text: overlap } = await see(overview, false, {
    list: {
      hasMore: true,
      next: { open: "1000" },
      issues: [
        recent,
        {
          ...recent,
          id: "open",
          identifier: older.task,
          title: "The latest title from Linear",
          url: older.url,
          state: "unstarted",
          closed: false,
        },
      ],
    },
  });
  expect(overlap).toContain("|Open|1 shown|");
  expect(overlap).toContain("|ENG-500|The latest title from Linear|");
  expect(overlap).not.toContain("An older task still waiting");
});

test("Open keeps the picked project when all its workspace issues are closed", async () => {
  const finished = {
    id: "finished",
    identifier: "ENG-501",
    title: "A completed issue in a picked project",
    url: "https://linear.app/example/issue/ENG-501",
    project: LAUNCH,
    parentId: undefined,
    priority: 0,
    state: "completed",
    closed: true,
    labels: [],
  };
  const { text } = await see(
    { ...EMPTY, plans: [{ ...LAUNCH, isRepoOff, tasks: [] }] },
    false,
    { list: { hasMore: false, issues: [finished] } },
  );
  expect(text).toContain("|Open|0|Ideas|0|Done|1|All|1|");
  expect(text).toContain("|Launch|1 of 1 done|It has no open queue tasks.|");
  expect(text).not.toContain(finished.title);
});

const readTaskPage = (
  after?: Parameters<typeof taskIssues>[1]["after"],
  find = "",
) =>
  taskIssues(
    {
      userId: "user_owner",
      keys: { read: async () => ({ apiKey: FAKE_KEY }) },
    },
    { find, queuedIds: [], after },
  );

test("epic progress is marked as partial on both pages past the 1,000-issue cutoff", async () => {
  const [project] = projects;
  const done = states.find(({ type }) => type === "completed");
  if (!project || !done) throw new Error("Missing Linear test data");
  const epic = makeIssue({ number: 9300, project, title: "Release epic" });
  const open = makeIssue({ number: 9301, project, title: "Open child" });
  const closed = makeIssue({
    number: 9302,
    project,
    state: done,
    title: "Older closed child",
  });
  open.parent = epic;
  closed.parent = epic;
  const newerClosed = Array.from({ length: 251 }, (_, index) =>
    makeIssue({
      number: 9500 + index,
      state: done,
      title: "Unrelated closed issue",
    }),
  );
  const newerOpen = Array.from({ length: 1000 }, (_, index) =>
    makeIssue({ number: 10000 + index, title: "Unrelated open issue" }),
  );
  const fixtures = [epic, ...newerOpen, open, ...newerClosed, closed];
  issues.unshift(...fixtures);
  let inserted = fixtures.length;
  try {
    const firstList = await readTaskPage();
    expect(firstList.next?.open).toBe("1000");
    const first = await see(EMPTY, false, {
      list: firstList,
      find: project.name,
    });
    expect(first.text).toContain("|Release epic|1 of 1 loaded done|");
    expect(first.text).toContain("|Open|1 shown|");
    expect(first.text).not.toContain("|Open child|");
    expect(first.html).not.toContain("--done:");

    const after = firstList.next;
    const olderList = await readTaskPage(after);
    expect(olderList.hasMore).toBe(false);
    const older = await see(EMPTY, false, {
      list: olderList,
      after,
      find: project.name,
    });
    expect(older.text).toContain("|Release epic|1 of 2 loaded done|");
    expect(older.text).toMatch(/\|Open\|\d+ shown\|/);
    expect(older.text).toContain("|Open child|");
    expect(older.html).not.toContain("--done:");

    issues.splice(1, newerOpen.length);
    inserted -= newerOpen.length;
    const complete = await readTaskPage();
    const view = await see(EMPTY, false, {
      list: complete,
      find: project.name,
    });
    expect(view.text).toContain("|Release epic|1 of 2 done|");
    expect(view.text).not.toContain(" shown");
    expect(view.html).toContain("--done:50%");
    const search = await see(EMPTY, false, {
      list: { ...complete, hasMore: true, next: { search: "250" } },
      find: project.name,
    });
    expect(search.text).toContain("|Release epic|1 of 2 done|");
    expect(search.html).toContain("--done:50%");
  } finally {
    issues.splice(0, inserted);
  }
});

test("Ideas can browse a completed idea beyond the recent closed-issue page", async () => {
  const [label] = labels;
  const done = states.find(({ type }) => type === "completed");
  if (!label || !done) throw new Error("Missing Linear test data");
  const idea = makeIssue({
    number: 12000,
    title: "Start a rooftop garden",
    state: done,
  });
  idea.labels.nodes = [{ ...label, name: "Idea" }];
  const newer = Array.from({ length: 1000 }, (_, index) =>
    makeIssue({
      number: 12100 + index,
      title: "Unrelated completed work",
      state: done,
    }),
  );
  issues.unshift(...newer, idea);
  try {
    const first = await readTaskPage();
    expect(first.next?.closed).toBe("1000");
    const initial = await see(EMPTY, false, { list: first, filter: "ideas" });
    expect(initial.html).toMatch(
      /href="\/tasks\?show=ideas&closedAfter=1000"[^>]*>Older closed tasks<\/a>/,
    );
    expect(initial.text).not.toContain(idea.title);
    const filtered = await see(EMPTY, false, {
      list: first,
      filter: "ideas",
      find: "rooftop garden",
    });
    expect(filtered.html).toMatch(
      /href="\/tasks\?show=ideas&find=rooftop\+garden&closedAfter=1000"[^>]*>Older closed tasks<\/a>/,
    );
    const after = first.next;
    const older = await see(EMPTY, false, {
      list: await readTaskPage(after),
      filter: "ideas",
      after,
    });
    expect(older.text).toContain(idea.title);
  } finally {
    issues.splice(0, newer.length + 1);
  }
});
test("Next follows the global queue order when the workspace list omits an older urgent issue", async () => {
  const other = { ...LAUNCH, id: "p2", name: "First listed project" };
  const recentLow = {
    ...line(601, "Recent low priority", "in line"),
    queueOrder: 1,
  };
  const olderUrgent = {
    ...line(602, "Older urgent task", "in line"),
    queueOrder: 0,
  };
  const overview = {
    ...EMPTY,
    plans: [
      { ...other, isRepoOff, tasks: [recentLow] },
      { ...LAUNCH, isRepoOff, tasks: [olderUrgent] },
    ],
  };
  const recent: TaskListIssue = {
    id: "recent",
    identifier: recentLow.task,
    title: recentLow.title,
    url: recentLow.url,
    project: other,
    parentId: undefined,
    priority: 4,
    state: "unstarted",
    closed: false,
    labels: [],
  };
  for (const list of [{ hasMore: true, issues: [recent] }, undefined]) {
    const { html } = await see(overview, false, { list });
    const next = section(html, "Next");
    expect(next.match(/ENG-60[12](?=<\/a>)/g)).toEqual(["ENG-602", "ENG-601"]);
  }
});

function section(html: string, label: string) {
  const [shown] =
    html.match(
      new RegExp(
        `<section[^>]* aria-label="${label}"[^>]*>[\\s\\S]*?</section>`,
      ),
    ) ?? [];
  if (!shown) throw new Error(`Missing ${label} section`);
  return shown;
}

test("Now distinguishes a reviewer who works or asks from the task's builder", async () => {
  const run = { task: "ENG-1", model: "big", since: new Date() };
  const overview: Overview = {
    ...IN_USE,
    plans: IN_USE.plans?.map((plan) => ({
      ...plan,
      tasks: plan.tasks.map((task) =>
        task.task === "ENG-2" ? { ...task, is: "read" } : task,
      ),
    })),
    runs: [
      { ...run, id: "author-one", state: "read", isReader: false },
      { ...run, id: "review-one", state: "works", isReader: true },
      {
        ...run,
        task: "ENG-2",
        id: "review-two",
        state: "asks",
        isReader: true,
      },
      {
        ...run,
        task: "ENG-3",
        id: "builder-three",
        state: "works",
        isReader: false,
      },
    ],
  };
  const { html } = await see(overview);
  const reviewers = section(html, "Reviewers");
  expect(reviewers).toContain('aria-label="Stop task for ENG-1"');
  expect(reviewers).toContain(">Stop task</button>");
  expect(reviewers).toContain('value="review-one"');
  expect(reviewers).not.toContain('value="author-one"');
  const checks = section(html, "Review and checks");
  expect(checks).toContain('aria-label="Stop task for ENG-1"');
  expect(checks).toContain('value="author-one"');
  const builders = section(html, "Builders");
  expect(builders).toContain('value="builder-three"');
  expect(builders).not.toContain('value="review-one"');
  const waiting = section(html, "Does anything need you");
  expect(waiting).toContain("Reviewer ·");
  expect(waiting).toMatch(/href="\/approvals"[^>]*>Answer/);
  expect(waiting).toContain('aria-label="Stop task for ENG-2"');
  expect(waiting).toContain(">Stop task</button>");
  expect(section(html, "Tasks list")).toContain(
    'aria-label="Answer for ENG-2"',
  );
});

test("Next skips an urgent task when a failed merge holds its plan", async () => {
  const { html } = await see({
    ...EMPTY,
    heldPlans: new Set([LAUNCH.id]),
    plans: [
      { ...LAUNCH, isRepoOff, tasks: [line(1, "Held urgent task", "in line")] },
      {
        ...LAUNCH,
        id: "p2",
        isRepoOff,
        tasks: [line(2, "Available lower-priority task", "in line")],
      },
    ],
  });
  const next = section(html, "Next");
  expect(next).toContain("Available lower-priority task");
  expect(next).not.toContain("Held urgent task");
});

test("the Tasks list itself offers approval links for questions and owner merges", async () => {
  const { html } = await see(IN_USE);
  const list = section(html, "Tasks list");
  for (const [task, action] of [
    ["ENG-2", "Answer"],
    ["ENG-9", "Read it"],
  ]) {
    expect(list).toMatch(
      new RegExp(
        `<a(?=[^>]*href="/approvals")(?=[^>]*aria-label="${action} for ${task}")[^>]*>${action}</a>`,
      ),
    );
  }
});
