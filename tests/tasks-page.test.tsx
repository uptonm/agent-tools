import { expect, spyOn, test } from "bun:test";
import { type TaskListIssue, taskIssues } from "@agent-tools/linear/tasks";
import type { ComponentProps } from "react";
import { renderToReadableStream } from "react-dom/server";
import { QueueSettings } from "../apps/mcp/app/(modules)/tasks/settings/settings";
import {
  conditionsOf,
  defaultAddress,
  filterQuery,
} from "../apps/mcp/app/(modules)/tasks/task-filters";
import {
  shortcutsOf,
  TaskModel,
  taskCursors,
} from "../apps/mcp/app/(modules)/tasks/task-list";
import { type Presses, TasksView } from "../apps/mcp/app/(modules)/tasks/view";
import type { Overview, TaskLine } from "../apps/mcp/queue/overview";
import { DEFAULT_POOLS } from "../apps/mcp/queue/pools";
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
import { SONNET } from "./pretend-workers";

// The words of the Tasks page, for a queue that's invented here. What the
// overview finds in Linear and the database is in `queue.test.ts`.

const line = (number: number, title: string, is: TaskLine["is"]): TaskLine => ({
  issueId: `linear-id-${number}`,
  ...{ task: `ENG-${number}`, title, is, after: [], isApproved: true },
  url: `https://linear.app/example/issue/ENG-${number}`,
  queueOrder: number,
  kind: "Task",
  labels: {
    difficulty: "Standard",
    risk: "Sensitive",
    builderPool: "Standard",
    reviewerPool: "Sensitive",
    unlabeled: true,
    raisedByScan: true,
  },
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
  finishedUnavailable: false,
  heldPlans: new Set(),
  cordonedMachines: [],
  capacityByMachine: [],
  plans: [],
  models: [],
  selection: { available: [], out: new Map(), usage: [], now: new Date() },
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
  lookAtPlan: press,
  stop: press,
  unpickProject: press,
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
    | "extra"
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
  expect(html).toContain('aria-label="Now"');
  expect(html).toContain('data-expanded="false"');
  expect(text).toContain("Ask an agent to start a plan.");
  expect(text).not.toContain("At once");
});

test("a Now deep link opens the disclosure and keeps the filtered list visible", async () => {
  const { html } = await see(IN_USE, false, {
    filter: "ideas",
    find: "release notes",
    after: { search: "250" },
    showNow: true,
  });
  expect(html).toContain('data-expanded="true"');
  expect(html).toContain('aria-label="Tasks list"');
  expect(html).not.toContain('aria-label="Tasks or Now"');
  expect(html).toContain('aria-label="Remove Status includes Ideas"');
  expect(html).toContain('aria-label="Remove release notes"');
  expect(html).toContain('aria-label="Save current filters as default"');
  expect(html).toContain('role="combobox"');
  expect(html).not.toContain('aria-label="Which tasks"');
});

test("Tasks names the cordoned worker machines when work has to wait", async () => {
  const { html, text } = await see({
    ...IN_USE,
    cordonedMachines: ["Boris", "Laptop"],
  });
  expect(text).toContain(
    "Queued work waits while worker machines are cordoned",
  );
  expect(text).toContain("Boris");
  expect(text).toContain("Laptop");
  expect(html).toContain('href="/machines"');
});

test("a cordon that only blocks one task appears on that task", async () => {
  const { text } = await see({
    ...EMPTY,
    plans: [
      {
        ...LAUNCH,
        isRepoOff,
        tasks: [
          { ...line(1, "Fix repo A", "cordoned"), cordonedMachines: ["Boris"] },
          line(2, "Fix repo B", "works"),
        ],
      },
    ],
  });
  expect(text).toContain("Waits for an eligible machine");
  expect(text).toContain("Cordoned");
  expect(text).toContain("Boris");
  expect(text).toContain("Building");
});

test("a temporarily unavailable worker leaves its place free and shows a retry", async () => {
  const { text } = await see({
    ...EMPTY,
    runs: [
      {
        id: "run",
        task: "ENG-1",
        state: "retrying",
        isReader: false,
        model: "Claude",
        since: new Date(),
      },
    ],
    plans: [
      {
        ...LAUNCH,
        isRepoOff,
        tasks: [line(1, "Fix repo A", "retrying")],
      },
    ],
  });
  expect(text).toContain("Waits to retry its worker");
  expect(text).toContain("0 of 2 workers busy, 0 in line");
  expect(text).not.toContain("Cordoned");
});

test("a queue in use: what runs, what waits for the owner, and one button for a plan's yes", async () => {
  const { text, html } = await see(IN_USE);
  const taskList = section(html, "Tasks list");
  expect(taskList).not.toContain(">Unlabeled<");
  expect(taskList).not.toContain("done by queue");
  expect(taskList).not.toContain("open queue task");
  expect(taskList).not.toContain("Remove from the queue");
  expect(taskList).not.toContain("and start");
  for (const label of ["Standard difficulty", "Sensitive", "Raised by scan"]) {
    expect(taskList).toContain(`role="img" aria-label="${label}"`);
  }
  expect(taskList).not.toContain('class="ls-badge warning">Sensitive');
  // A task that failed twice is the owner's too, and so is a merge that only they can make.
  // A run that waits for its merge takes no worker's place.
  expect(text).toContain("5 tasks wait for you");
  expect(text).toContain("|Needs your merge|");
  // The merge and failed task have links to Approvals, as does the panel.
  expect(text).toContain("|Read it|");
  expect(text).toContain("|Failed twice. Try again or leave it.|");
  expect(html.split('href="/approvals"')).toHaveLength(6);
  expect(html).toMatch(/aria-label="Now 5 waiting"/);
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

test("the task row and queue show the recorded session in one tap", async () => {
  const href = "https://app.t3.codes/threads/sample-environment/sample-thread";
  const { html } = await see({
    ...IN_USE,
    runs: IN_USE.runs.map((run) => ({
      ...run,
      issueId: `linear-id-${run.task.split("-")[1]}`,
      sessionHref: run.task === "ENG-1" ? href : null,
    })),
  });
  const taskList = section(html, "Tasks list");
  expect(taskList).toContain(`href="${href}"`);
  expect(taskList).toContain("No session recorded");
  expect(section(html, "Builders")).toContain(`href="${href}"`);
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
  expect(html).toMatch(/aria-label="Now 1 waiting"/);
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

async function seeSettings(overview: Overview) {
  const change = async () => null;
  const stream = await renderToReadableStream(
    <QueueSettings
      overview={overview}
      press={{ setWorkers: change, activatePools: change, editPool: change }}
    />,
  );
  await stream.allReady;
  return visible(await new Response(stream).text());
}

test("Queue settings shows five tiers and opens only the Standard order by default", async () => {
  const html = await seeSettings(EMPTY);
  for (const tier of ["Light", "Standard", "Hard", "Routine", "Sensitive"]) {
    expect(html).toContain(`data-tier="${tier}"`);
  }
  expect(html).toContain('aria-label="Standard builders"');
  expect(html).not.toContain('aria-label="Light builders"');
  expect(html).toContain("Use these pools");
  expect(html).toContain("GPT-6.2 Sol");
  expect(html).toContain("Codex · Medium");
  expect(html).toContain("Grok Build · Medium");
  expect(html).toContain("/logos/providers/grok-build.svg");
  expect(html).toContain('href="/usage"');
});

test("Queue settings uses the live rule and previews reviews for the selected builder", async () => {
  const now = new Date("2026-12-26T12:00:00Z");
  const available = [
    {
      id: SONNET,
      name: "Sonnet 5.6",
      provider: "Claude",
      efforts: ["medium", "xhigh"],
    },
    {
      id: "codex/gpt-6.2-sol",
      name: "GPT-6.2 Sol",
      provider: "Codex",
      efforts: ["medium"],
    },
  ];
  const standard = DEFAULT_POOLS.Standard.map((entry) =>
    entry.model === SONNET ? { ...entry, effort: "xhigh" } : entry,
  );
  const overview = {
    ...EMPTY,
    settings: {
      ...EMPTY.settings,
      pools: { ...DEFAULT_POOLS, Standard: standard },
    },
    models: available,
    selection: {
      available,
      out: new Map<string, Date>(),
      now,
      usage: [
        {
          provider: "claude",
          checkedAt: now.toISOString(),
          windows: [
            {
              remainingPercent: 90,
              resetsAt: "2027-01-01T12:00:00Z",
              windowDurationMins: 7 * 1440,
            },
            {
              remainingPercent: 92,
              resetsAt: "2027-01-01T12:00:00Z",
              windowDurationMins: 7 * 1440,
            },
          ],
        },
        {
          provider: "codex",
          checkedAt: now.toISOString(),
          windows: [
            {
              remainingPercent: 40,
              resetsAt: "2026-12-27T12:00:00Z",
              windowDurationMins: 2 * 1440,
            },
          ],
        },
      ],
    },
  };
  const html = await seeSettings(overview);
  // The proposal would pick Sonnet, first in order and behind pace. The live
  // queue picks Sol (40% per day versus 15%), and excludes Sol from its review.
  expect(html).not.toContain("Use these pools");
  expect(html).toMatch(/data-tier="Standard"[^>]*data-goes-to="codex"/);
  expect(html).toMatch(/data-tier="Routine"[^>]*data-goes-to="claude"/);
  expect(html).toMatch(/GPT-6.2 Sol<\/span><span[^>]*>Next<\/span>/);
  expect(html).toContain(
    "Reviews assume the Standard model shown did the build",
  );
  expect(html).toContain("most usage left per day until reset");
  expect(html).toContain("A proposed change");
  expect(html).toContain("Claude · Extra high");
  expect(html).toContain("90% left");
  expect(html).toMatch(
    /data-provider="claude"[^>]*>[\s\S]*?Behind pace · 2 tiers/,
  );
  expect(html).toMatch(
    /data-provider="codex"[^>]*>[\s\S]*?Ahead of pace · 1 tier/,
  );
  expect(html).toContain("Usage unavailable");

  const exhausted = await seeSettings({
    ...overview,
    selection: {
      ...overview.selection,
      out: new Map([[SONNET, new Date(now.getTime() + 1e7)]]),
    },
  });
  expect(exhausted).toMatch(/Sonnet 5.6<\/span><span[^>]*>Waits<\/span>/);
  expect(exhausted).not.toMatch(/data-tier="Routine"[^>]*data-goes-to=/);

  const stale = await seeSettings({
    ...overview,
    selection: {
      ...overview.selection,
      now: new Date(now.getTime() + 31 * 60_000),
    },
  });
  expect(stale).toContain("Usage is out of date");
  expect(stale).not.toContain("90% left");
  expect(stale).not.toContain("40% left");
  expect(stale).not.toMatch(/data-tier="Standard"[^>]*data-goes-to=/);
});

test("Opus served by Grok Build uses the Grok Build mark in the diagram and task model", async () => {
  const opus = {
    id: "grok-build-workers/claude-opus-5-6",
    name: "Opus 5.6",
    provider: "Claude",
    efforts: ["medium"],
  };
  const sol = {
    id: "codex/gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    provider: "Codex",
    efforts: ["medium"],
  };
  const available = [opus, sol];
  const html = await seeSettings({
    ...EMPTY,
    settings: {
      ...EMPTY.settings,
      pools: {
        ...DEFAULT_POOLS,
        Hard: [{ model: opus.id, effort: "medium" }, ...DEFAULT_POOLS.Hard],
      },
    },
    models: available,
    selection: { ...EMPTY.selection, available },
  });
  expect(html.match(/data-tier="Hard"[\s\S]*?<\/button>/)?.[0]).toMatch(
    /data-goes-to="grok"[\s\S]*?\/logos\/providers\/grok-build.svg[\s\S]*?Opus 5.6/,
  );
  const queued = await see({
    ...EMPTY,
    models: available,
    plans: [
      {
        ...LAUNCH,
        isRepoOff,
        tasks: [
          {
            ...line(1, "Fix the gate", "works"),
            builder: {
              pool: "Hard",
              model: opus.id,
              family: "claude",
              effort: "medium",
              reason: "headroom",
            },
          },
        ],
      },
    ],
  });
  const list = section(queued.html, "Tasks list");
  expect(list).toContain("/logos/providers/grok-build.svg");
  expect(list).toContain(
    'aria-label="Hard builder · Grok Build · Opus 5.6 · most usage left per day until reset"',
  );
  expect(list).not.toContain("/logos/providers/claude.svg");
  // Both the active worker rows and the task detail steps render TaskModel.
  const stream = await renderToReadableStream(
    <TaskModel
      model="custom/claude-opus-5-6"
      offered={{ ...opus, providerDriver: "grokBuild" }}
    />,
  );
  const task = await new Response(stream).text();
  expect(task).toContain("/logos/providers/grok-build.svg");
  expect(task).toContain("Grok Build");
  expect(task).toContain("Opus 5.6");
  expect(task).not.toContain("/logos/providers/claude.svg");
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
  expect(text.indexOf("No tasks here")).toBeLessThan(
    text.indexOf("First tasks"),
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

test("paused, unreadable and not saved each say so", async () => {
  const paused = await see({ ...IN_USE, isPaused: true });
  expect(paused.text).toContain(
    "Queue paused. Resume agents and queue to start new work",
  );
  const unread = { ...IN_USE, plans: undefined };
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

test("project headings show progress and start collapsed when browsing tasks", async () => {
  for (const filter of ["open", "all"] as const) {
    const { html } = await see(IN_USE, false, { filter });
    const heading = html.match(
      /<details[^>]*><summary[^>]*data-project-header="true"[^>]*>.*?<\/summary>/s,
    )?.[0];
    expect(heading).toStartWith("<details>");
    expect(heading).toContain("0 of 9 loaded done");
  }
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
  expect(match.html).toMatch(
    /<details open=""><summary[^>]*data-project-header="true"/,
  );
  expect(match.html).toMatch(
    /<details open=""><summary[^>]*data-epic-header="true"/,
  );
  expect(match.text).toContain("|Parent epic|");
  expect(match.text).toContain("|Exact issue|");
  expect(match.text).toContain("|1 task|");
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
  expect(moved.text).toContain("|Exact issue|Epic|OPS-88|");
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
    expect(pageOne.text).toContain("|250 tasks|");
    expect(pageOne.text).toContain("|Counts show loaded tasks|");
    expect(pageOne.html).toContain('aria-label="All 250 shown"');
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
    expect(pageTwo.text).toContain("|2 tasks|");
    expect(pageTwo.text).toContain("|Counts show loaded tasks|");
    expect(pageTwo.html).toContain('aria-label="All 2 shown"');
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
  expect(html).toContain('aria-label="Now 2 known waiting"');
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
  expect(html).toContain('aria-label="Now 5 waiting"');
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
  expect(open.text).toContain("|An open child|Task|UPT-502|");
  expect(open.text).toContain("|1 of 2 done|");
  expect(open.html).toContain(
    'href="https://linear.app/example/issue/UPT-502"',
  );
  expect(open.html).toContain(
    'href="/tasks/UPT-502?list=%2Ftasks%3Ffind%3DUPT-502%23task-UPT-502"',
  );
  expect(open.html).toContain('id="task-UPT-502"');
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
  const { text, html } = await see(overview, false, {
    list: { hasMore: true, next: { open: "1000" }, issues: [recent] },
  });
  expect(html).toContain('aria-label="Open 1 shown"');
  expect(text).toContain("|Launch|Project|1 of 2 loaded done|");
  expect(text).toContain("|An older task still waiting|Task|ENG-500|");
  expect(text).toContain("|Look at 1 task and start|");
  expect(text).not.toContain("A completed sibling");

  const overlap = await see(overview, false, {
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
  expect(overlap.html).toContain('aria-label="Open 1 shown"');
  expect(overlap.text).toContain("|The latest title from Linear|Task|ENG-500|");
  expect(overlap.text).not.toContain("An older task still waiting");
});

test("Open omits picked projects with no matching tasks even on bare visits", async () => {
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
  const picked = { ...EMPTY, plans: [{ ...LAUNCH, isRepoOff, tasks: [] }] };
  const list = { hasMore: false, issues: [finished] };
  for (const extra of ["", "show=open"]) {
    const { text, html } = await see(picked, false, { list, extra });
    expect(text).toContain("|0 tasks|");
    expect(html).not.toContain("data-project-header");
    expect(text).not.toContain(finished.title);
  }
  const all = await see(picked, false, { list, filter: "all" });
  expect(all.html).toContain("data-project-header");
  expect(all.text).toContain(finished.title);
  const empty = await see(picked, false, {
    list: { ...list, issues: [] },
    filter: "all",
  });
  expect(empty.html).not.toContain("data-project-header");
  const nested = await see(picked, false, {
    list: {
      ...list,
      issues: [
        finished,
        {
          ...finished,
          id: "child",
          identifier: "ENG-502",
          parentId: finished.id,
          title: "Open child",
          closed: false,
          state: "unstarted",
        },
      ],
    },
  });
  expect(nested.html).toContain("data-project-header");
  expect(nested.html).toContain('aria-label="Open 1"');
  expect(nested.text).toContain("Open child");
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
    expect(first.text).toContain(
      "|Release epic|Epic|ENG-9300|1 of 1 loaded done|",
    );
    expect(first.html).toContain('aria-label="Open 1 shown"');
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
    expect(older.text).toContain(
      "|Release epic|Epic|ENG-9300|1 of 2 loaded done|",
    );
    expect(older.html).toMatch(/aria-label="Open \d+ shown"/);
    expect(older.text).toContain("|Open child|");
    expect(older.html).not.toContain("--done:");

    issues.splice(1, newerOpen.length);
    inserted -= newerOpen.length;
    const complete = await readTaskPage();
    const view = await see(EMPTY, false, {
      list: complete,
      find: project.name,
    });
    expect(view.text).toContain("|Release epic|Epic|ENG-9300|1 of 2 done|");
    expect(section(view.html, "Tasks list")).not.toContain(
      "Counts show loaded tasks",
    );
    expect(view.html).toContain("--done:50%");
    const search = await see(EMPTY, false, {
      list: { ...complete, hasMore: true, next: { search: "250" } },
      find: project.name,
    });
    expect(search.text).toContain("|Release epic|Epic|ENG-9300|1 of 2 done|");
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

test("the list keeps Answer and opens merge review through task detail", async () => {
  const { html } = await see(IN_USE);
  const list = section(html, "Tasks list");
  expect(list).toContain('aria-label="Answer for ENG-2"');
  expect(list).not.toContain("Read it");
  expect(list).toContain("/tasks/linear-id-9");
});

test("bare visits use only saved task filters and explicit links always win", () => {
  const bare = { search: "", hash: "" };
  const saved =
    "show=ideas&tag=Standard&notTag=Private&title=API&view=now&openAfter=old";
  expect(defaultAddress(bare, saved)).toBe(
    "/tasks?show=ideas&title=API&tag=Standard&notTag=Private",
  );
  expect(
    defaultAddress({ ...bare, search: "?show=open" }, saved),
  ).toBeUndefined();
  expect(defaultAddress({ ...bare, hash: "#task-1" }, saved)).toBeUndefined();
  expect(defaultAddress(bare, filterQuery([]))).toBe("/tasks?show=all");
  expect(conditionsOf(new URLSearchParams("show=all"))).toEqual([]);
  const chips = conditionsOf(
    new URLSearchParams(
      "notStatus=done&tag=One&tag=Two&notTitle=old&find=ENG-1",
    ),
  );
  const next = new URLSearchParams(
    filterQuery(chips, "view=now&other=x&other=y&searchAfter=old&tag=discard"),
  );
  expect(conditionsOf(next)).toEqual(chips);
  expect(next.getAll("other")).toEqual(["x", "y"]);
  expect(next.get("view")).toBe("now");
  expect(next.has("searchAfter")).toBe(false);
});
test("structured filters count matches and remove empty picked projects", async () => {
  const found = await see(IN_USE, false, { extra: "title=the&notTitle=gate" });
  expect(found.html).toContain("data-project-header");
  expect(found.html).toContain("Paint the fence");
  expect(found.html.split('aria-label="Tasks list"').at(-1)).not.toContain(
    "Fix the gate",
  );
  const empty = await see(IN_USE, false, { extra: "title=not-a-real-title" });
  expect(empty.html).not.toContain("data-project-header");
  expect(empty.text).toContain("No matching tasks");
});

test("worker marks use the host driver and remote marks require an approved HTTPS origin", async () => {
  const { agentProvider, taskModelProvider, providerOf } = await import(
    "../apps/mcp/design/worker-provider"
  );
  expect(
    agentProvider("https://agent.meta.ai/api/hatch/oauth/callback")?.mark,
  ).toBe("muse");
  expect(agentProvider("http://agent.meta.ai")).toBeUndefined();
  expect(agentProvider("https://agent.meta.ai.example")).toBeUndefined();
  expect(agentProvider("Muse")).toBeUndefined();
  for (const [name, mark] of [
    ["claudeCode", "claude"],
    ["codex-workers", "codex"],
    ["grokBuild", "grok-build"],
  ] as const) {
    expect(providerOf(name).mark).toBe(mark);
    expect(
      taskModelProvider("custom/claude", {
        provider: "Claude",
        providerDriver: name,
      }).mark,
    ).toBe(mark);
  }
});
