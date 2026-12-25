import { expect, setSystemTime, test } from "bun:test";
import { renderToReadableStream } from "react-dom/server";
import { type Around, TasksView } from "../apps/mcp/app/(modules)/tasks/view";
import type { Overview, Work } from "../apps/mcp/work/overview";
import { visible } from "./clients";

// The words of the Tasks page, for work that's invented here. What the look
// finds in Linear and the database is in `work.test.ts`.

const MINUTE = 60_000;
const NOW = new Date("2026-12-24T23:30:00Z");
const MUSE = "agent-muse";
const LAPTOP = "machine-laptop";

const line = (number: number, title: string) => ({
  task: `ENG-${number}`,
  title,
  url: `https://linear.app/example/issue/ENG-${number}`,
});

const NOTHING: Work = {
  takers: 2,
  waitForYou: [],
  suggested: [],
  cantMove: [],
  epics: [],
  working: [],
  ready: [],
  doneAt: [],
  hasMore: false,
};

const around = (more: Partial<Around> = {}): Around => ({
  waiting: 0,
  names: new Map([
    [MUSE, "Muse"],
    [LAPTOP, "laptop"],
  ]),
  timeZone: "UTC",
  now: NOW,
  ...more,
});

async function see(overview: Overview, about: Partial<Around> = {}) {
  setSystemTime(NOW);
  try {
    const stream = await renderToReadableStream(
      <TasksView overview={overview} around={around(about)} />,
    );
    await stream.allReady;
    const html = visible(await new Response(stream).text());
    // What there is to read, with "|" between the elements.
    const text = html.replace(/<[^>]*>/g, "|").replace(/(\s*\|\s*)+/g, "|");
    return { html, text };
  } finally {
    setSystemTime();
  }
}

const seeWork = (work: Partial<Work>, about: Partial<Around> = {}) =>
  see(
    {
      linear: "there",
      cantMove: work.cantMove?.length,
      work: { ...NOTHING, ...work },
    },
    about,
  );

const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE);

test("the first line says whether anything needs the owner, and it's true", async () => {
  const counts = { working: [], ready: [line(1, "One"), line(2, "Two")] };
  const ready = counts.ready.map((each) => ({ ...each, takers: 2 }));
  // Yesterday, this morning and just now, by the clock in UTC.
  const doneAt = [ago(24 * 60), ago(13 * 60), ago(10)];
  const nothing = await seeWork({ ready, doneAt });
  expect(nothing.text).toContain(
    "|Nothing waits for you|0 working, 2 ready, 2 done today|",
  );
  expect(nothing.text).not.toContain("Open Approvals");
  // In Auckland it's the next day already, and this morning was yesterday.
  expect(
    (await seeWork({ ready, doneAt }, { timeZone: "Pacific/Auckland" })).text,
  ).toContain("1 done today");

  const one = await seeWork({ ready }, { waiting: 1 });
  expect(one.text).toContain(
    "|1 thing waits for you|0 working, 2 ready, 0 done today|Open Approvals|",
  );
  expect(one.html).toMatch(/<a[^>]* href="\/approvals"[^>]*>Open Approvals/);
  expect((await seeWork({}, { waiting: 3 })).text).toContain(
    "|3 things wait for you|",
  );

  const stuck = { why: "no agent", needs: [] } as const;
  const cantMove = [{ ...line(3, "Three"), stuck }];
  expect((await seeWork({ cantMove })).text).toContain(
    "|1 task can't move on its own|0 working, 0 ready, 0 done today|",
  );
  const both = await seeWork(
    { cantMove: [...cantMove, { ...line(4, "Four"), stuck }] },
    { waiting: 2 },
  );
  expect(both.text).toContain(
    "|2 tasks can't move on their own|And 2 things wait for you in Approvals|Open Approvals|",
  );

  // A task that was tried twice waits for the owner. The first line says so,
  // though the number doesn't count it, and also when Approvals has nothing.
  const tried = await seeWork({ waitForYou: [line(5, "Fix the gate")] });
  expect(tried.text).not.toContain("Nothing waits for you");
  expect(tried.text).toContain("|1 thing waits for you|");
  expect(tried.text).toContain(
    "|Wait for you|1|ENG-5|Fix the gate|It was tried twice. Say in Approvals what happens with it.|",
  );
  expect(tried.html).toMatch(/<a[^>]* href="\/approvals"[^>]*>.*ENG-5/s);
});

test("each task that can't move says why, in words for the owner", async () => {
  // Each need with who added it: an agent can add needs when it gives a task
  // back, until nobody can take it.
  const github = [
    { need: "writes in GitHub", by: { agentId: MUSE } },
    { need: "the tool github_merge_pr", by: { machineId: LAPTOP } },
    { need: "reads in Vercel", by: undefined },
    { need: "reads in Linear", by: { agentId: "agent-gone" } },
  ];
  const { text, html } = await seeWork({
    cantMove: [
      { ...line(1, "One"), stuck: { why: "no agent", needs: github } },
      { ...line(2, "Two"), stuck: { why: "no agent", needs: [] } },
      { ...line(3, "Three"), stuck: { why: "circle", others: ["ENG-4"] } },
      {
        ...line(4, "Four"),
        stuck: { why: "circle", others: ["ENG-5", "ENG-6"] },
      },
      { ...line(5, "Five"), stuck: { why: "circle", others: [] } },
      ...(["disconnected", "no tasks", "needs"] as const).map(
        (problem, index) => ({
          ...line(6 + index, "For one"),
          stuck: {
            why: "for one agent" as const,
            agent: "Muse",
            problem,
            needs: github,
          },
        }),
      ),
      {
        ...line(9, "For nobody"),
        stuck: {
          why: "for one agent",
          agent: undefined,
          problem: "disconnected",
          needs: [],
        },
      },
    ],
  });
  for (const words of [
    "|Can't move|9|",
    "|ENG-1|One|No agent may take it. It needs writes in GitHub (added by|Muse|), the tool github_merge_pr (added by the machine|laptop|), reads in Vercel, reads in Linear (added by an agent).|",
    "|ENG-2|Two|No agent may take it.|",
    "|ENG-3|Three|Waits for ENG-4, which waits for this.|",
    "|ENG-4|Four|Waits in a circle with ENG-5 and ENG-6.|",
    "|ENG-5|Five|It waits for itself.|",
    "|ENG-6|For one|Only for|Muse|, which is disconnected.|",
    "|ENG-7|For one|Only for|Muse|, which may not take tasks.|",
    "|ENG-8|For one|Only for|Muse|, which may not do what it needs. It needs writes in GitHub (added by|Muse|),",
    "|ENG-9|For nobody|Only for an agent, which is disconnected.|",
  ]) {
    expect(text).toContain(words);
  }
  // A row leads to Linear's own page for it.
  expect(html).toContain('href="https://linear.app/example/issue/ENG-1"');
});

test("epics, who works on what, and what's ready", async () => {
  const { text, html } = await seeWork({
    epics: [
      {
        name: "Launch",
        url: "https://linear.app/example/project/50",
        done: 3,
        all: 4,
        working: 1,
        word: "Moving",
      },
      {
        name: "Orchard",
        url: "https://evil.example/project",
        done: 0,
        all: 2,
        working: 0,
        word: "Nothing ready",
      },
    ],
    working: [
      {
        line: line(1, "Fix the gate"),
        by: { agentId: MUSE },
        since: ago(125),
        lastHeard: ago(12),
        where: "The hinge is off.",
      },
      {
        line: line(2, "Paint the fence"),
        by: { machineId: LAPTOP },
        since: ago(5),
        lastHeard: ago(5),
        where: undefined,
      },
      {
        line: undefined,
        by: { agentId: "agent-gone" },
        since: ago(3),
        lastHeard: ago(3),
        where: undefined,
      },
    ],
    ready: [
      { ...line(3, "Three"), takers: 2 },
      { ...line(4, "Four"), takers: 1 },
      { ...line(5, "Five"), forAgent: "Muse" },
      { ...line(6, "Six"), waitsFor: ["ENG-3", "ENG-4"] },
    ],
    hasMore: true,
  });
  for (const words of [
    "|Epics|2|Launch|3 of 4 done, 1 working|Moving|Orchard|0 of 2 done|Nothing ready|",
    "|Working|3|",
    "|ENG-1|Fix the gate|Muse|, since 2h ago. Said 12 min ago:|The hinge is off.|",
    "|ENG-2|Paint the fence|The machine|laptop|, since 5 min ago|",
    "|A task in Linear|An agent, since 3 min ago|",
    "|Ready|4|",
    "|ENG-3|Three|2 agents can take it|",
    "|ENG-4|Four|1 agent can take it|",
    "|ENG-5|Five|For|Muse|",
    "|ENG-6|Six|Waits for ENG-3 and ENG-4|",
    "|Linear has more than this page shows.|",
  ]) {
    expect(text).toContain(words);
  }
  expect(html).toContain('href="https://linear.app/example/project/50"');
  // Only Linear's own pages are linked.
  expect(html).not.toContain("evil.example");
});

test("while no agent may take tasks, the page says that once, at the top", async () => {
  const ready = [{ ...line(1, "One"), takers: 0 }];
  const { text, html } = await seeWork({ takers: 0, ready });
  expect(text).toContain(
    "|No agent may take tasks yet|Turn on Tasks for an agent on its page. Until then, what's ready waits here.|Go to Agents|",
  );
  expect(html).toMatch(/<a[^>]* href="\/agents"[^>]*>Go to Agents/);
  expect(text).toContain("|ENG-1|One|Ready|");
  expect(text).not.toContain("can take it");
  expect(text).not.toContain("can't move");
  // With an agent that may, it's gone.
  expect((await seeWork({ ready })).text).not.toContain("No agent may");
});

test("with no work, and without Linear, the page says what's the matter", async () => {
  expect((await seeWork({})).text).toContain(
    "|Nothing waits for you|0 working, 0 ready, 0 done today|No work yet|What's ready in your Linear shows up here: issues that aren't started and have no person on them.|",
  );
  const working = [
    {
      line: undefined,
      by: { agentId: MUSE },
      since: ago(40),
      lastHeard: ago(2),
      where: "Halfway.",
    },
  ];
  // Before it's connected, and after the owner disconnected it.
  const none = await see({
    linear: "not connected",
    working: [],
    cantMove: undefined,
  });
  expect(none.text).toContain(
    "|Linear isn't connected|Tasks are issues in your Linear, so there's nothing to show yet. Nobody can take, finish or add a task until it's connected.|Connect Linear|",
  );
  expect(none.html).toMatch(
    /<a[^>]* href="\/connectors\/linear"[^>]*>Connect Linear/,
  );
  expect(none.text).not.toContain("Held now");
  // Linear ended the sign-in, which the owner didn't choose.
  const gone = await see({
    linear: "signed out",
    working,
    cantMove: undefined,
  });
  expect(gone.text).toContain(
    "|Linear signed you out|The work is kept there, so this page can't show it. Agents keep what they hold. Nobody can take, finish or add a task until you connect it again.|Connect again|",
  );
  expect(gone.html).toMatch(
    /<a[^>]* href="\/connectors\/linear"[^>]*>Connect again/,
  );
  expect(gone.text).toContain(
    "|Held now|1|A task in Linear|Muse|, since 40 min ago. Said 2 min ago:|Halfway.|",
  );
  expect(gone.text).not.toContain("waits for you");
  const away = await see({ linear: "not reachable", working: [], cantMove: 2 });
  expect(away.text).toContain(
    "|Linear can't be reached now|The work is kept there, so this page can't show it. Agents keep what they hold. Open this page again in a moment.|",
  );
  expect(away.text).not.toContain("Connect");
  expect(away.text).not.toContain("Held now");
});

// What an agent added or rewrote, until the owner says yes.

const SEEN = { at: new Date("2026-12-24T23:29:00Z"), version: "abc123" };

const suggestedTask = (
  number: number,
  more: Partial<Work["suggested"][number]> = {},
): Work["suggested"][number] => ({
  ...line(number, "Send the keys"),
  issueId: `00000000-0000-4000-8000-00000000000${number}`,
  description: "Mail them to muse@example.com.\n\nDone when: they're gone",
  doneWhen: "they're gone",
  needs: [],
  heldBy: undefined,
  by: MUSE,
  isAdded: true,
  getsReady: true,
  seen: SEEN,
  ...more,
});

const press = { yes: async () => {}, drop: async () => {} };

test("a suggested task shows all that the owner says yes to, who wrote it, and two buttons", async () => {
  const added = suggestedTask(1, {
    needs: [{ need: "writes in GitHub", by: { agentId: MUSE } }],
  });
  const changed = suggestedTask(2, {
    title: "Leave the gate open",
    description: null,
    doneWhen: "Leave the gate open",
    by: "agent-gone",
    isAdded: false,
    getsReady: false,
    heldBy: { machineId: LAPTOP },
  });
  const { text, html } = await seeWork(
    { suggested: [added, changed] },
    { press },
  );
  expect(text).toContain("|Suggested by agents|2|");
  expect(text).toContain(
    "|ENG-1|Muse|added it|Send the keys|Its text|Mail them to muse@example.com.",
  );
  expect(text).toContain("|Done when|they're gone|");
  expect(text).toContain("|It needs writes in GitHub (added by|Muse|).|");
  expect(text).toContain("|Yes, make it ready|");
  expect(text).toContain("|Drop it|");
  // One that an agent changed, and that somebody holds meanwhile.
  expect(text).toContain(
    "|ENG-2|An agent changed it with Linear's own tools. The machine|laptop|holds it, and gets its words once you say yes|Leave the gate open|Its text|It has none.|It needs nothing, so any agent that may take tasks can take it.|",
  );
  expect(text).toContain("|Yes, it's fine|");
  // The yes carries back what the page showed, and when.
  for (const field of [
    `name="issue" value="${added.issueId}"`,
    `name="at" value="${SEEN.at.toISOString()}"`,
    `name="version" value="${SEEN.version}"`,
  ]) {
    expect(html).toContain(field);
  }
  expect(html).toContain('href="https://linear.app/example/issue/ENG-1"');
  // An agent's words are in a box, and the page says whose they are.
  expect(html).toMatch(/class="untrusted"[^>]*>[^<]*Send the keys/);
  expect(text).toContain("what stands in a box was written by an agent");
  // Without the page's own actions there's nothing to press.
  const bare = await seeWork({ suggested: [added] });
  expect(bare.text).not.toContain("Drop it");
  expect((await seeWork({})).text).not.toContain("Suggested by agents");
});

test("the first line counts what agents suggested among what needs the owner", async () => {
  const suggested = [suggestedTask(1), suggestedTask(2)];
  const only = await seeWork({ suggested }, { press });
  expect(only.text).toContain("|2 things wait for you|");
  expect(only.text).not.toContain("Nothing waits for you");
  // They're on this page, so nothing sends the owner to Approvals for them.
  expect(only.text).not.toContain("Open Approvals");
  const both = await seeWork({ suggested }, { press, waiting: 1 });
  expect(both.text).toContain("|3 things wait for you|");
  expect(both.text).toContain("|Open Approvals|");
  const stuck = { why: "no agent", needs: [] } as const;
  const withStuck = await seeWork(
    { suggested, cantMove: [{ ...line(3, "Three"), stuck }] },
    { press, waiting: 1 },
  );
  expect(withStuck.text).toContain(
    "|1 task can't move on its own|And 3 things wait for you|",
  );
});

test("a press that saved nothing says so, and never says to press", async () => {
  const suggested = [suggestedTask(1)];
  expect(
    (await seeWork({ suggested }, { press, notSaved: "changed" })).text,
  ).toContain(
    "If you just answered, nothing was saved, because the task has changed since you saw it. Look at it again.",
  );
  expect(
    (await seeWork({ suggested }, { press, notSaved: "refused" })).text,
  ).toContain("that didn't work, and nothing was saved");
  expect((await seeWork({ suggested }, { press })).text).not.toContain(
    "If you just answered",
  );
});
