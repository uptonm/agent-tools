import { expect, test } from "bun:test";
import { renderToReadableStream } from "react-dom/server";
import { type Presses, TasksView } from "../apps/mcp/app/(modules)/tasks/view";
import type { Overview, TaskLine } from "../apps/mcp/queue/overview";
import { visible } from "./clients";

// The words of the Tasks page, for a queue that's invented here. What the
// overview finds in Linear and the database is in `queue.test.ts`.

const line = (number: number, title: string, is: TaskLine["is"]): TaskLine => ({
  ...{ task: `ENG-${number}`, title, is, after: [], isApproved: true },
  url: `https://linear.app/example/issue/ENG-${number}`,
});

const LAUNCH = { id: "p1", name: "Launch", repo: "github.com/acme/web" };

const EMPTY: Overview = {
  settings: {
    ...{ workers: 2, models: [], efforts: {}, projects: [] },
    ...{ toldLowAt: null, restsSince: null },
  },
  isPaused: false,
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
};

const IN_USE: Overview = {
  ...EMPTY,
  settings: { ...EMPTY.settings, models: ["big"], projects: [LAUNCH] },
  plans: [
    {
      ...LAUNCH,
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
  ...{ pickProject: press, unpickProject: press },
  ...{ addModel: press, moveModel: press, setEffort: press },
  removeModel: press,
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
  expect(text).toContain("None yet. Nothing starts without one.");
  expect(text).toContain("Add a project");
});

test("a queue in use: what runs, what waits for the owner, and one button for a plan's yes", async () => {
  const { text, html } = await see(IN_USE);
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

test("each model says whose it is, and how hard it thinks", async () => {
  const models = ["big", "2/big", "small", "gone"];
  const withEfforts = (efforts: Record<string, string>) =>
    see({ ...EMPTY, settings: { ...EMPTY.settings, models, efforts } });
  const { text, html } = await withEfforts({});
  // Two of them have one name, and the third has no choice. T3 Code doesn't have the last one any more.
  expect(text).toContain("|1.|The big one (Acme)|Effort|Low|High|Extra high|");
  expect(text).toContain("|2.|The big one (Ajax)|Effort|Its own default|Low|");
  expect(text).toContain("|3.|The small one (Acme)|Remove|4.|gone|Remove|");
  // High, until the owner picks something else.
  const picked = /<option value="([^"]*)" selected=""/g;
  const all = (html: string) => [...html.matchAll(picked)].map(([, is]) => is);
  expect(all(html)).toEqual(["2", "high", ""]);
  const { html: later } = await withEfforts({ big: "xhigh", "2/big": "low" });
  expect(all(later)).toEqual(["2", "xhigh", "low"]);
});

test("a model that can be added says whose it is", async () => {
  const { text } = await see(EMPTY);
  expect(text).toContain("The big one (Acme)|The big one (Ajax)|");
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
