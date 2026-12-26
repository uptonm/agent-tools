import { expect, test } from "bun:test";
import { renderToReadableStream } from "react-dom/server";
import { type Presses, TasksView } from "../apps/mcp/app/(modules)/tasks/view";
import type { Overview, TaskLine } from "../apps/mcp/queue/overview";
import { DEFAULT_POOLS } from "../apps/mcp/queue/pools";
import { visible } from "./clients";
import { SONNET } from "./pretend-workers";

// The words of the Tasks page, for a queue that's invented here. What the
// overview finds in Linear and the database is in `queue.test.ts`.

const line = (number: number, title: string, is: TaskLine["is"]): TaskLine => ({
  ...{ task: `ENG-${number}`, title, is, after: [], isApproved: true },
  url: `https://linear.app/example/issue/ENG-${number}`,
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
  cordonedMachines: [],
  capacityByMachine: [],
  plans: [],
  models: [],
  runs: [],
  out: new Map(),
  remaining: new Map(),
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
  unpickProject: press,
  activatePools: press,
  editPool: async () => null,
};

async function see(overview: Overview, notSaved = false) {
  const stream = await renderToReadableStream(
    <TasksView overview={overview} press={PRESSES} notSaved={notSaved} />,
  );
  await stream.allReady;
  const html = visible(await new Response(stream).text());
  // What there is to read, with "|" between the elements.
  const text = html.replace(/<[^>]*>/g, "|").replace(/(\s*\|\s*)+/g, "|");
  return { html, text };
}

test("an empty queue says what to do first", async () => {
  const { text } = await see(EMPTY);
  expect(text).toContain("Nothing waits for you");
  expect(text).toContain("No plan yet");
  expect(text).toContain("Ask an agent to start a plan.");
  expect(text).toContain("Queue settings");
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
  expect(text).toContain("Waits for an eligible machine. Cordoned");
  expect(text).toContain("Boris");
  expect(text).toContain("A worker is on it");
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
  expect(text).toContain("0 of 2 workers busy, 1 in line");
  expect(text).not.toContain("Cordoned");
});

test("a queue in use: what runs, what waits for the owner, and one button for a plan's yes", async () => {
  const { text, html } = await see(IN_USE);
  expect(text).toContain("Task|Standard|Sensitive|Unlabeled|Raised by scan");
  expect(html).toContain('<span class="ls-badge warning">Sensitive</span>');
  // A task that failed twice is the owner's too, and so is a merge that only they can make.
  // A run that waits for its merge takes no worker's place.
  expect(text).toContain("5 tasks wait for you");
  expect(text).toContain("Only you can merge it. Its link is in Approvals");
  // Its row leads there, and so does the button of the first line.
  expect(html.split('href="/approvals"')).toHaveLength(3);
  expect(text).toContain(
    "1 of 2 workers busy, 2 in line, 1 waiting for a merge",
  );
  expect(text).toContain("Failed twice. Try again or leave it, in Approvals");
  // It can wait for good, with a wrong number for one. So it has a Stop too.
  expect(html).toContain('value="00000000-0000-4000-8000-000000000007"');
  // Not once it's merged: it's on the main branch, and the queue watches it to its end.
  expect(text).toContain("Merged. Waits for the checks on the main branch");
  expect(html).not.toContain('value="00000000-0000-4000-8000-000000000003"');
  for (const words of [
    "A worker is on it",
    "Its worker waits for your answer",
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

test("Queue settings shows all five seeded orders, providers and efforts without live data", async () => {
  const { text, html } = await see(EMPTY);
  expect(html).toMatch(/<h2>Queue settings<\/h2>/);
  expect(text).toContain("Use these pools");
  expect(
    [...html.matchAll(/<h[34][^>]*>([^<]*)<\/h[34]>/g)].map(
      ([, title]) => title,
    ),
  ).toEqual([
    "At once",
    "Builders",
    "Light",
    "Standard",
    "Hard",
    "Reviewers",
    "Routine",
    "Sensitive",
  ]);
  expect(text).toContain("|1|Haiku|Claude|Low|");
  expect(text).toContain("|2|Grok 4.7|xAI|Low|");
  expect(text).toContain("|3|Gemini Neon|Antigravity|Low|");
  expect(text).toContain("|2|GPT-6.2 Sol|Codex|Medium|");
  expect(text).toContain("|4|Gemini Neon|Antigravity|High|");
  expect(text).toContain("|3|Fable 5.2|Claude|High|");
  expect(text).not.toContain("% left");
  expect(text).not.toContain("|Projects|");
  expect(text).not.toContain("|Add a project|");
});

test("saved orders and efforts appear with live headroom and exhausted models", async () => {
  const standard = DEFAULT_POOLS.Standard.toReversed().map((entry) =>
    entry.model === SONNET ? { ...entry, effort: "xhigh" } : entry,
  );
  const { text, html } = await see({
    ...EMPTY,
    settings: {
      ...EMPTY.settings,
      pools: { ...DEFAULT_POOLS, Standard: standard },
    },
    models: [
      {
        id: SONNET,
        name: "Sonnet 5.6",
        provider: "Claude",
        efforts: ["medium", "xhigh"],
      },
    ],
    remaining: new Map([
      ["claude", 32],
      ["codex", 0],
    ]),
    out: new Map([[SONNET, new Date(Date.now() + 1e7)]]),
  });
  expect(text).not.toContain("Use these pools");
  expect(text).toContain("|1|Gemini Neon|Antigravity|Medium|");
  expect(text).toContain(
    "|4|Sonnet 5.6|Claude|· 32% left|Out of usage|Extra high|",
  );
  expect(text).toContain("|GPT-6.2 Sol|Codex|· 0% left|");
  expect(html).toMatch(
    /aria-label="Move Gemini Neon \(Antigravity\) up"[^>]*disabled/,
  );
  expect(html).toMatch(
    /aria-label="Move Sonnet 5\.6 \(Claude\) down"[^>]*disabled/,
  );
  expect(html).toContain(`data-model="${SONNET}"`);
  expect(html).toContain('aria-label="Remove Sonnet 5.6 (Claude)"');
});

test("a finished plan stays below the plans in one quiet line, with how many tasks were done and a link to Linear", async () => {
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
  const { text, html } = await see({ ...IN_USE, finished });
  expect(text).toContain(
    "|&lt;b&gt;First tasks&lt;/b&gt;|.|3 tasks done, 3h ago|",
  );
  expect(text).toContain("|One more|.|1 task done, 2d ago|");
  expect(html).toContain('href="https://linear.app/example/project/2"');
  expect(html).not.toContain("evil.example");
  expect(html).not.toContain("<b>First tasks</b>");
  // Below the plans, and above what the owner sets.
  const places = ["Look at 2 tasks and start", "First tasks", "At once"];
  expect(places.map((words) => text.indexOf(words))).toEqual(
    places.map((words) => text.indexOf(words)).toSorted((a, b) => a - b),
  );
  // Without one, there's no such list. An empty queue still has the line of a plan that's finished.
  expect((await see(IN_USE)).html).not.toContain("Finished plans");
  expect((await see({ ...EMPTY, finished })).text).toContain("3 tasks done");
});

test("paused, unreadable and not saved each say so", async () => {
  const paused = await see({ ...IN_USE, isPaused: true });
  expect(paused.text).toContain(
    "Paused. Nothing starts until your agents go on",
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
    "The queue starts no work in github.com/acme/web until you turn that repo on. A worker that's on a task goes on, and its pull request waits.",
  );
  expect(off.html).toContain('href="/connectors/github"');
  // The tasks are still there, and there's nothing to start.
  expect(off.text).toContain("|Fix the gate|");
  expect(off.text).not.toContain("and start");
  const { text } = await see(IN_USE);
  expect(text).toContain("and start");
  expect(text).not.toContain("repo is off");
});
