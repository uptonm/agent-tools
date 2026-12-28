import {
  afterAll,
  beforeAll,
  beforeEach,
  expect,
  mock,
  setSystemTime,
  spyOn,
  test,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import * as kit from "@agent-tools/design-kit";
import { ToolError } from "@agent-tools/internal";
import type { Pool } from "pg";
import { renderToReadableStream } from "react-dom/server";
import type {
  DecisionView,
  Words,
} from "../apps/mcp/app/(modules)/approvals/decisions/views";
import {
  type DecisionKind,
  type Ending,
  NotAgain,
  NotNow,
  type Shown,
} from "../apps/mcp/decisions/kind";
import type { TaskLabelChips } from "../apps/mcp/queue/labels";
import { MOST_TEXT } from "../apps/mcp/queue/text";
import { startInProcess } from "./app-in-process";
import { visible } from "./clients";
import { columnsOf } from "./columns-of";
import { OWNER } from "./fake-clerk";
import { FAKE_KEY } from "./fake-linear";

// Decisions on the Approvals page, with invented kinds. This renders the page
// in this process, and sends its forms to the same actions as a browser. The
// site's own kinds have tests of their own, such as messages.test.tsx.

const MINUTE = 60_000;
const kinds: Record<string, DecisionKind> = {};
const views: Record<string, DecisionView> = {};
let shown: Shown | undefined;
let done: unknown[][] = [];
let whileDoing: () => Promise<void> = async () => {};
/** What a kind says about how an answer ended. */
let ending: Ending | undefined;
/** What the site itself has, without the invented ones. */
let real: { kinds: string[]; views: Record<string, DecisionView> };

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
/** Who sends the page's forms. Undefined is anybody else. */
let owner: string | undefined;

/** After the settings are in place. */
async function loadApp() {
  const folder = "../apps/mcp/app/(modules)/approvals";
  const own = await import("../apps/mcp/decision-kinds");
  const ownViews = await import(`${folder}/decisions/views`);
  real = {
    kinds: Object.keys(own.decisionKinds),
    views: { ...ownViews.decisionViews },
  };
  await mock.module("../apps/mcp/decision-kinds", () => ({
    decisionKinds: kinds,
  }));
  Object.assign(ownViews.decisionViews, views);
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
  const { Inbox } = await import("../apps/mcp/app/(modules)/approvals/inbox");
  const actions = await import(
    "../apps/mcp/app/(modules)/approvals/decisions/actions"
  );
  const { notSavedIn } = await import(
    "../apps/mcp/app/(modules)/approvals/decisions/outcome"
  );
  const jump = await import("../apps/mcp/app/(modules)/notifications/jump");
  const { ask } = await import("../apps/mcp/decisions/ask");
  const { runDue } = await import("../apps/mcp/decisions/carry-out");
  const { endAnswered, readDecision, saveAnswer } = await import(
    "../apps/mcp/db/decisions"
  );
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { changeFields } = await import("../apps/mcp/db/key-store");
  const { changePermissions, findAgent } = await import(
    "../apps/mcp/db/agents"
  );
  return {
    callTool,
    changeFields,
    findAgent,
    changePermissions,
    Inbox,
    actions,
    notSavedIn,
    ...jump,
    ask,
    runDue,
    endAnswered,
    readDecision,
    saveAnswer,
    views: ownViews.decisionViews as typeof views,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
  await app.changeFields(OWNER, "linear", () => ({ apiKey: FAKE_KEY }));
}, 60_000);

afterAll(async () => {
  setSystemTime();
  await stop?.();
});

/** What a kind shows of its own. */
const Details: DecisionView["Details"] = ({ details, choice }) => (
  <p>{choice ? `Card of ${choice}` : JSON.stringify(details)}</p>
);

const WORDS: Partial<Words> = {
  yes: "Pass gate",
  no: "Not yet",
  saidYes: "You passed",
};

beforeEach(async () => {
  spyOn(console, "error").mockImplementation(() => {});
  setSystemTime();
  owner = OWNER;
  await database.query(
    "delete from decisions; delete from approvals; delete from approval_answers",
  );
  done = [];
  whileDoing = async () => {};
  ending = undefined;
  shown = {
    title: "Change Backups",
    version: "v1",
    from: { name: "Muse", returnsTo: "https://muse.example/callback" },
    line: "How long copies are kept",
    words: "It was late on 9 nights.",
    details: { comes: "Kept for 30 days" },
  };
  const does = (what: string) => async (_: unknown, words?: string) => {
    done.push(words === undefined ? [what] : [what, words]);
    await whileDoing();
    return ending;
  };
  kinds.gate = {
    show: async () => ({ title: "Try the app", version: "v1" }),
    yes: does("yes"),
    no: does("no"),
  };
  kinds.suggestion = {
    show: async () => shown,
    yes: does("yes"),
    no: does("no"),
    choose: does("choose"),
    dropped: async () => void (await does("dropped")("")),
  };
  app.views.gate = { group: "Gates", name: "Gate", icon: "user", words: WORDS };
  app.views.suggestion = {
    group: "Suggestions",
    name: "Suggestion",
    icon: "file",
    theirs: "the new text after the plus",
    Details,
  };
});

const ask = (kind = "suggestion", endsAt?: Date) =>
  app.ask(OWNER, {
    kind,
    about: "backups",
    notice: { title: "Suggestion: Backups", from: "Muse", text: "asks." },
    ...(endsAt && { endsAt }),
  });

/** The page's HTML, as the server sends it. */
async function open(chosen?: string, notSaved?: string) {
  const stream = await renderToReadableStream(
    <app.Inbox
      userId={OWNER}
      {...(chosen && { chosen })}
      notSaved={app.notSavedIn(notSaved)}
    />,
  );
  await stream.allReady;
  return new Response(stream).text();
}

/** What there is to read, with "|" between the elements. */
const read = (html: string) =>
  visible(html)
    .replace(/<[^>]*>/g, "|")
    .replace(/(\s*\|\s*)+/g, "|");

const see = async (chosen?: string, notSaved?: string) =>
  read(await open(chosen, notSaved));

test("newer delegated spec acceptances do not displace a plan's attribution", async () => {
  const { db } = await import("../apps/mcp/db/client");
  const { recordDelegation } = await import("../apps/mcp/db/approval-answers");
  const agentId = randomUUID();
  const save =
    (itemId: string, agentName: string, answer: string) =>
    (transaction: Parameters<typeof recordDelegation>[0]) =>
      recordDelegation(
        transaction,
        {
          userId: OWNER,
          activityId: randomUUID(),
          agentId,
          itemId,
        },
        {
          agentName,
          agentPlace: "https://agent.example/callback",
          answer,
          context: "{}",
        },
      );

  const gate = kinds.gate;
  if (!gate) throw new Error("No test decision kind.");
  kinds["start-plan"] = gate;
  const id = (await ask("start-plan")) ?? "";
  const plan = await app.readDecision(OWNER, id);
  if (!plan) throw new Error("Plan didn't wait for an answer.");
  const now = new Date();
  await app.saveAnswer(
    plan,
    { answer: "yes", version: "v1" },
    now,
    save(id, "Akira", "Yes"),
  );
  await app.runDue(now);
  await database.query(
    "update approval_answers set answered_at = now() - interval '1 minute'",
  );
  await db().transaction(async (transaction) => {
    for (let index = 0; index < 10; index++) {
      await save(
        `42/docs/specs/spec-${index}.md`,
        "Spec reviewer",
        "Accept",
      )(transaction);
    }
  });

  const waiting = await ask("gate");
  const page = await see(waiting);
  expect(page).toMatch(/\|Decided\|.*\|Answered by\|Akira\|for you\|/s);
  expect(page).toContain("|Specs accepted for you|");
  expect(page).not.toContain("You started it");
  const { default: Detail } = await import(
    "../apps/mcp/app/(modules)/approvals/[id]/page"
  );
  const mixed = id.replace(/[a-f]/, (letter) => letter.toUpperCase());
  expect(mixed).not.toBe(id);
  const stream = await renderToReadableStream(
    await Detail({
      params: Promise.resolve({ id: mixed }),
      searchParams: Promise.resolve({}),
    }),
  );
  await stream.allReady;
  const detail = read(await new Response(stream).text());
  expect(detail).toMatch(/\|Answered by\|Akira\|for you\|/);
  expect(detail).not.toContain("Answered by you");
  delete kinds["start-plan"];
});

/** What the button of each action says. */
const BUTTONS: Record<keyof typeof app.actions, RegExp> = {
  takeBack: /Withdraw request/,
  sayYes: /\|(Approve|Pass gate|Approve and queue)\|/,
  choose: /\|Approve this one\|/,
  sayNo: /\|(Deny|Deny both|Deny all|Not yet|Decline plan)\|/,
  tryItAgain: /\|Try again\|/,
  dropIt: /\|Drop it\|/,
  dropUnread: /\|Drop it\|/,
};

/** What the page has in the button's own form. A browser writes each new line in there as two characters. */
const fieldsOf = (html: string, action: keyof typeof app.actions) =>
  [...html.matchAll(/<form.*?<\/form>/gs)]
    .filter(([form]) => BUTTONS[action].test(read(form)))
    .flatMap(([form]) => [
      ...form.matchAll(/type="hidden" name="([^"]*)" value="([^"]*)"/g),
    ])
    .map(([, name = "", value = ""]) => [name, value.replace(/\n/g, "\r\n")]);

/** Presses a button: sends what its form has, and what the owner adds. Returns where that leads. */
async function press(
  action: keyof typeof app.actions,
  id: string,
  added: Record<string, string> = {},
  /** Of a page that was opened earlier. */
  page?: string,
): Promise<string> {
  const form = new FormData();
  // A tab that's still open has buttons that the page has no more.
  form.set("id", id);
  for (const [name = "", value = ""] of [
    ...fieldsOf(page ?? (await open(id)), action),
    ...Object.entries(added),
  ]) {
    form.set(name, value);
  }
  try {
    await app.actions[action](form);
  } catch (error) {
    const { digest = "" } = error as { digest?: string };
    if (!digest.startsWith("NEXT_REDIRECT")) throw error;
    return digest.split(";")[2] ?? "";
  }
  throw new Error("It led nowhere.");
}

const fails = (error: Error) => async () => {
  throw error;
};

test("every kind of the site has a view, and every view a kind", () => {
  expect(Object.keys(real.views).sort()).toEqual(real.kinds.sort());
  // The kit has a circle for a name that it doesn't know.
  const { iconNames } = kit as unknown as { iconNames: string[] };
  expect(iconNames).toContain("file");
  for (const { icon } of Object.values(real.views)) {
    expect(iconNames).toContain(icon);
  }
});

/** The site's own view of one of the queue's kinds, with an invented kind under its name. */
async function seeQueue(kind: string, details: object, can: "yes" | "no") {
  expect(real.kinds).toContain(kind);
  const act = async () => undefined;
  kinds[kind] = {
    show: async () => ({
      title: "Its title",
      line: "Task",
      version: "v1",
      details,
    }),
    ...(can === "yes" && { yes: act }),
    no: act,
  };
  try {
    const id = await app.ask(OWNER, {
      ...{ kind, about: "one" },
      notice: { title: "Tasks", text: "Something waits." },
    });
    const html = await open(id);
    const text = read(html);
    return {
      html,
      text,
      words: text.replaceAll("|", " ").replace(/\s+/g, " "),
    };
  } finally {
    delete kinds[kind];
  }
}

/** The owner's models as a plan's request names them. The second one offers no choice of effort. */
const MODELS = [
  { name: "Claude Opus 5.6", provider: "Claude", effort: "xhigh" },
  { name: "gpt-6.3-astra", provider: "Codex" },
];

const POOLS = [{ name: "Sensitive", models: MODELS }];
const SENSITIVE: TaskLabelChips = {
  difficulty: "Hard",
  risk: "Sensitive",
  builderPool: "Hard",
  reviewerPool: "Sensitive",
  raisedByScan: false,
  unlabeled: false,
};

/** As long as a text may be to get a yes. */
const LONGEST = `${"word ".repeat(MOST_TEXT / 5 - 3)}the very end...`;

const UNLABELED: TaskLabelChips = {
  difficulty: "Standard",
  risk: "Routine",
  builderPool: "Standard",
  reviewerPool: "Routine",
  raisedByScan: false,
  unlabeled: true,
};

test("a plan shows every task's exact text before it starts", async () => {
  expect(LONGEST).toHaveLength(MOST_TEXT);
  const { html, text, words } = await seeQueue(
    "start-plan",
    {
      ...{ plan: "Launch", repo: "github.com/acme/web", workers: 2 },
      ...{ adds: false, pools: POOLS },
      tasks: [
        {
          task: "ENG-1",
          title: "Fix the gate",
          text: "Oil it.",
          after: [],
          labels: SENSITIVE,
        },
        {
          task: "ENG-2",
          title: "Paint it",
          text: "",
          after: ["ENG-1"],
          labels: UNLABELED,
        },
        {
          task: "ENG-3",
          title: "A lot",
          text: LONGEST,
          after: [],
          labels: UNLABELED,
        },
      ],
    },
    "yes",
  );
  expect(text).toContain("|Waiting for you|1|");
  // Its row in the list says which plan it is, so two that wait are told apart.
  expect(text).toContain("|Its title|3 tasks of|Launch|");
  expect(text).not.toContain("|Its title|Task|");
  expect(words).toContain("This project has 3 tasks awaiting your approval.");
  // What the press does, where, and what happens by itself after it.
  expect(words).toContain(
    "Workers open and may merge pull requests after the required checks pass. You can pause work that hasn’t started. Owner-only merges still come here.",
  );
  // The button says what it does, so no sentence repeats it.
  expect(words).not.toContain("Start it starts");
  expect(words).not.toContain("isn't in your queue yet");
  // Which models write and read, each with whose it is and how hard it thinks.
  expect(words).toContain(
    "Sensitive pool. Claude Opus 5.6 from Claude on Extra high , gpt-6.3-astra from Codex",
  );
  expect(words).toContain(
    "Up to 2 workers run at once. Each gets its task text. A retry also gets the previous pull request, report, and the full question with your answer.",
  );
  // The longest text that can get a yes is all there, down to its last word.
  expect(text).toContain("the very end");
  expect(text).not.toContain("too long to show");
  expect(html).toMatch(/class="own-name whole"[^>]*>Launch</);
  expect(html).toMatch(/class="untrusted"[^>]*>Fix the gate/);
  expect(html).toMatch(/class="untrusted"[^>]*>Oil it\./);
  expect(text).toContain("|ENG-2, after ENG-1|");
  expect(text).toContain("|Standard|Routine|Unlabeled|");
  expect(text).toContain("|It has no text.|");
  expect(text).toMatch(/\|Approve and queue\|.*\|Decline plan\|/);
  expect(text).toContain(
    `|${IN_A_BOX} An agent also wrote the project's name.|`,
  );
});

test("a plan that isn't in the queue yet says that the press adds it, with which repo, and who picked that", async () => {
  const task = {
    task: "ENG-1",
    title: "Fix the gate",
    text: "",
    after: [],
    labels: UNLABELED,
    primaryOnly: true,
  };
  const plan = { plan: "Launch", repo: "github.com/acme/web", workers: 1 };
  const { html, words, text } = await seeQueue(
    "start-plan",
    {
      ...plan,
      adds: true,
      usesFleet: true,
      pools: [
        {
          name: "Sensitive",
          models: [
            ...MODELS.slice(0, 1),
            {
              name: "Claude Opus 5.6",
              provider: "Grok Build",
              id: "grok-build-workers/claude-opus-5-6",
            },
          ],
        },
      ],
      tasks: [task],
    },
    "yes",
  );
  expect(words).toContain("This project has 1 task awaiting your approval.");
  expect(words).toContain(
    "An agent picked this repository for a project that is new to the queue.",
  );
  expect(words).toContain("The primary machine has 1 worker place.");
  expect(text).toContain("Primary machine only");
  expect(words).toContain(
    "Sensitive pool. Claude Opus 5.6 from Claude on Extra high",
  );
  // The repo and the names of the project and the models are plain text that can't fool a reader.
  expect(html).toMatch(/class="own-name whole"[^>]*>Launch</);
  expect(html).toMatch(/class="own-name"[^>]*>Claude Opus 5\.6</);
  expect(html).toMatch(/<span class="ls-brandmark"[^>]*grok-build\.svg/);
  expect(text).toMatch(/\|Approve and queue\|.*\|Decline plan\|/);
  // He decides by the name and the repo, so both are there to their end, however long.
  const long = `Launch ${"and more ".repeat(60)}the end`;
  const far = `github.com/acme/${"web-".repeat(20)}end`;
  const whole = await seeQueue(
    "start-plan",
    {
      ...{ ...plan, plan: long, repo: far },
      ...{
        adds: true,
        pools: [{ name: "Sensitive", models: [] }],
        tasks: [task],
      },
    },
    "yes",
  );
  expect(whole.html).toMatch(/class="own-name whole"[^>]*>Launch and more/);
  expect(whole.html).toMatch(/and more the end<\/span>/);
  expect(whole.html).toMatch(
    /class="own-address whole"[^>]*>github\.com\/acme\/(web-){20}end</,
  );
  // Without a model, the press still picks and says yes, and the page says why nothing starts.
  const none = await seeQueue(
    "start-plan",
    {
      ...plan,
      adds: true,
      pools: [{ name: "Sensitive", models: [] }],
      tasks: [task],
    },
    "yes",
  );
  expect(none.words).toContain("Sensitive pool. Waiting for a model.");
  expect(none.words).not.toContain("That repo is off");
  // One that's in the queue, and whose repo was switched off while this waited.
  const off = await seeQueue(
    "start-plan",
    { ...plan, adds: false, isRepoOff: true, pools: POOLS, tasks: [task] },
    "yes",
  );
  expect(off.words).toContain(
    "The repository is off. Your approval counts once you turn it on from GitHub’s page .",
  );
  expect(off.html).toContain('href="/connectors/github"');
});

test("a run that needs the owner shows what each worker said, in boxes", async () => {
  const tries = [
    { model: "big", words: "The hinge is rusted in." },
    { model: "small", words: "" },
  ];
  const failed = await seeQueue(
    "task-failed-twice",
    { task: "ENG-12", tries },
    "yes",
  );
  expect(failed.text).toContain("|Task that failed twice|");
  expect(failed.words).toContain(
    "ENG-12, First try: what its worker said, on big",
  );
  expect(failed.html).toMatch(
    /class="untrusted"[^>]*>The hinge is rusted in\./,
  );
  expect(failed.words).toContain(
    "ENG-12, Second try: what its worker said, on small",
  );
  expect(failed.text).toContain("|It said nothing.|");
  expect(failed.text).toMatch(/\|Leave it\|Try again\|/);
  // A worker's question has no yes: the owner's answer is their own sentence.
  const asks = await seeQueue(
    "run-asks",
    { task: "ENG-12", tries: [{ model: "big", words: "Blue or green?" }] },
    "no",
  );
  expect(asks.words).toContain("Original question from big");
  expect(asks.html).toMatch(/class="untrusted"[^>]*>Blue or green\?/);
  expect(asks.html).toContain('href="/tasks/ENG-12?');
  expect(asks.html).toContain('name="why"');
  expect(asks.text).toContain("|Send answer|");
  expect(asks.text).not.toContain("|Approve|");
});

test("a legacy review shows both saved findings in an untrusted box", async () => {
  const { html, text } = await seeQueue(
    "read-twice",
    {
      task: "ENG-12",
      tries: [],
      savedFindings:
        "Reader 1 found:\nThe hinge is rusty.\n\nReader 2 found:\nThe latch is missing.",
    },
    "no",
  );
  expect(html).toMatch(/class="untrusted"[^>]*>Reader 1 found:/);
  expect(text).toContain("The hinge is rusty.");
  expect(text).toContain("The latch is missing.");
});

test("a merge that's the owner's leads to its pull request, and only to one on GitHub", async () => {
  const pullRequest = "https://github.com/acme/web/pull/42";
  const theirs = await seeQueue(
    "merge-yourself",
    { task: "ENG-12", pullRequest, added: "Paint the fence too." },
    "no",
  );
  expect(theirs.html).toMatch(
    /<a [^>]*href="https:\/\/github\.com\/acme\/web\/pull\/42"/,
  );
  expect(theirs.html).toMatch(/class="untrusted"[^>]*>Paint the fence too\./);
  expect(theirs.text).toContain("|Don't merge it|");
  expect(theirs.text).not.toContain("|Approve|");
  const paused = await seeQueue(
    "plan-paused",
    { task: "ENG-12", pullRequest, why: "taken back" },
    "yes",
  );
  expect(paused.html).toContain(`href="${pullRequest}"`);
  expect(paused.text).toContain("|Go on|");
  // The queue takes no such address in the first place.
  for (const other of [
    "https://github.com.example/acme/web/pull/42",
    "javascript:alert(1)",
  ]) {
    const { html, text } = await seeQueue(
      "merge-yourself",
      { task: "ENG-12", pullRequest: other },
      "no",
    );
    expect(text).toContain(other);
    expect(html).not.toContain(`href="${other}`);
  }
});

test("without a decision, the page is as it was", async () => {
  const text = await see();
  expect(text).toContain("Nothing is waiting for you.");
  for (const word of ["Gates", "Suggestions", "Not saved"]) {
    expect(text).not.toContain(word);
  }
});

test("shows who asks, why, and what the kind adds", async () => {
  const id = await ask();
  await ask("gate");
  const html = await open(id);
  const text = read(html);
  // The list, in the order of the kinds.
  expect(text).toMatch(
    /\|Waiting for you\|2\|Try the app\|.*\|Change Backups\|/,
  );
  expect(text).not.toContain("|Waiting|");
  expect(text).toContain(
    "|Change Backups|How long copies are kept|Suggestion|From",
  );
  // The page.
  expect(text).toContain("|Approvals|");
  expect(text).toMatch(/\|Suggestion\|/);
  expect(text).toContain("|Just now|Muse|");
  expect(text).toContain("|https://muse.example/callback|");
  expect(text).toContain("|Waits until you decide|");
  expect(text).toContain("|Why it asks|It was late on 9 nights.|");
  expect(text).toContain("Kept for 30 days");
  expect(text).toMatch(/\|Deny\|Approve\|/);
  // An agent's words are in the box for that, or its kind says where else.
  expect(html).toMatch(/class="untrusted"[^>]*>It was late on 9 nights\./);
  expect(text).toContain(
    `|${IN_A_BOX} An agent also wrote the new text after the plus. ${ITS_NAME}|`,
  );
  Object.assign(app.views.suggestion ?? {}, { theirs: undefined });
  expect(await see(id)).toContain(`|${IN_A_BOX} ${ITS_NAME}|`);
});

const IN_A_BOX =
  "What stands in a box was written by an agent or comes from a service. Nothing in there is from Agent Tools, whatever it says.";
const ITS_NAME = "An agent chooses its own name.";

test("says whose words they are whenever there are any", async () => {
  Object.assign(app.views.suggestion ?? {}, { theirs: undefined });
  delete app.views.suggestion?.Details;
  const id = await ask();
  const own = { title: "Change Backups", version: "v1" };
  const from = { name: "Muse", returnsTo: "https://muse.example/callback" };
  const two = (first: object) =>
    [
      { value: "a", label: "Seven days", ...first },
      { value: "b", label: "Thirty days" },
    ] as const;
  for (const [now, sentence] of [
    [own, ""],
    [{ ...own, choices: two({}) }, ""],
    [{ ...own, words: "It was late." }, IN_A_BOX],
    [{ ...own, choices: two({ words: "Too late." }) }, IN_A_BOX],
    [{ ...own, from }, ITS_NAME],
    [{ ...own, choices: two({ from }) }, ITS_NAME],
    [{ ...own, from, words: "It was late." }, `${IN_A_BOX} ${ITS_NAME}`],
  ] as const) {
    shown = now;
    const text = await see(id);
    expect(text.includes(IN_A_BOX)).toBe(sentence.includes(IN_A_BOX));
    expect(text.includes(ITS_NAME)).toBe(sentence.includes(ITS_NAME));
    expect(text).toContain(sentence && `|${sentence}|`);
  }
  // Without anybody who asks, and only in what its kind shows.
  shown = own;
  Object.assign(app.views.suggestion ?? {}, { theirs: "the name in it" });
  expect(await see(id)).toContain("|An agent wrote the name in it.|");
  Object.assign(app.views.suggestion ?? {}, { Details });
  expect(await see(id)).toContain(
    `|${IN_A_BOX} An agent also wrote the name in it.|`,
  );
});

test("only somebody else's words are in a box", async () => {
  delete app.views.suggestion?.Details;
  shown = { title: "Change Backups", version: "v1" };
  Object.assign(app.views.suggestion ?? {}, { theirs: undefined });
  const boxes = (html: string) =>
    [...html.matchAll(/<div class="untrusted"[^>]*>(.*?)<\/div>/gs)].map(
      ([, text = ""]) => read(text),
    );
  for (const [error, text, isBoxed] of [
    [new Error("secret"), "Something went wrong in Agent Tools.", false],
    [new NotAgain("The text has changed.", "ours"), "", false],
    [new NotNow("Others are changing this text right now."), "", false],
    [new NotAgain("The file “Backups” is gone.", "theirs"), "", true],
    [new ToolError("upstream", "GitHub is down."), "", true],
  ] as const) {
    const id = await ask();
    whileDoing = fails(error);
    await press("sayYes", id);
    const html = await open(id);
    expect(read(html)).toContain(text || error.message);
    expect(boxes(html)).toEqual(isBoxed ? [text || error.message] : []);
    expect(read(html).includes(IN_A_BOX)).toBe(isBoxed);
    whileDoing = async () => {};
    await database.query("delete from decisions");
  }
});

test("what the owner approved isn't shown as something else", async () => {
  const id = await ask();
  whileDoing = fails(new NotAgain("Linear said no.", "theirs"));
  await press("sayYes", id);
  expect(await see(id)).toContain("Kept for 30 days");
  shown = {
    title: "Delete Backups",
    version: "v2",
    details: { comes: "Never kept at all" },
  };
  const html = await open(id);
  const text = read(html);
  expect(text).not.toContain("Never kept at all");
  expect(text).not.toContain("Delete Backups");
  expect(text).toContain("|Suggestion: Backups|");
  expect(text).toContain("|You approved, but it didn't finish:|");
  expect(text).toContain(
    "It has changed since you answered, so it isn't shown here any more. It can't be tried again. Drop it ends this",
  );
  expect(text).toContain("|Drop it|");
  expect(text).not.toContain("|Try again|");
  // A tab that's still open has the button.
  done = [];
  whileDoing = async () => {};
  expect(await press("tryItAgain", id)).toBe(
    `/approvals/${id}?notSaved=changed`,
  );
  expect(done).toEqual([]);
  // Only the kind can say that it still counts. When it can't, that's no no.
  const cannot = "It can't be tried again.";
  const { suggestion } = kinds;
  if (!suggestion) throw new Error("No such kind.");
  suggestion.stillCounts = fails(new Error("down")) as () => Promise<never>;
  const unsure = await see(id);
  expect(unsure).toContain(
    "it isn't shown here any more. Nobody can tell right now if it can be tried again. Open this page again in a few minutes. Drop it ends this",
  );
  expect(unsure).not.toContain(cannot);
  expect(unsure).not.toContain("|Try again|");
  expect(unsure).toContain("|Drop it|");
  suggestion.stillCounts = async () => true;
  expect(await see(id)).toContain("|Drop it|Try again|");
  suggestion.stillCounts = async () => false;
  expect(await see(id)).toContain(cannot);
  // It's the same between two tries.
  await database.query("delete from decisions");
  const other = await ask();
  whileDoing = fails(new ToolError("upstream", "GitHub is down."));
  await press("sayYes", other);
  shown = { title: "Change Backups", version: "v3" };
  expect(await see(other)).toMatch(
    /It has changed since you answered, .* It's tried again in about/,
  );
});

test("one that can't work any more has no Try again", async () => {
  const id = await ask();
  whileDoing = fails(new NotAgain("The text has changed since.", "ours"));
  await press("sayYes", id);
  expect(await see(id)).toContain("|Drop it|Try again|");
  shown = undefined;
  const text = await see(id);
  expect(text).toContain(
    "|You approved, but it didn't finish:|The text has changed since.|It can't be tried again. Drop it ends this",
  );
  expect(text).toContain("|Suggestion: Backups|");
  expect(text).toContain("|Drop it|");
  expect(text).not.toContain("|Try again|");
  done = [];
  await press("tryItAgain", id);
  expect(done).toEqual([]);
  await press("dropIt", id);
  expect(await see(id)).toContain("|You dropped this. Your answer isn't tried");
});

test("says how an answer ended, and only links to GitHub", async () => {
  const link = "https://github.com/octo/basement/pull/7";
  const line = "It went into a pull request, for you to merge";
  const links = (html: string) =>
    [...html.matchAll(/<a [^>]*href="(https[^"]*)"[^>]*>(.*?)<\/a>/gs)].map(
      ([, to, text = ""]) => [to, read(text).replace(/\|/g, "")],
    );
  ending = { line, link };
  const id = await ask();
  await press("sayYes", id);
  const html = await open(id);
  expect(read(html)).toContain(
    `|You approved. ${line}.|Answered by you|Open on GitHub`,
  );
  expect(read(html)).not.toContain("it worked");
  expect(html).toContain('class="ls-alert success"');
  expect(read(html)).not.toContain(IN_A_BOX);
  expect(read(html)).toContain("|You approved, just now|");
  expect(links(html)).toMatchObject([[link, "Open on GitHub"]]);
  expect(html).toMatch(/<a [^>]*rel="noreferrer"/);

  ending = { line: "Its agent stops now" };
  const other = await ask("gate");
  await press("sayNo", other);
  const without = await open(other);
  expect(read(without)).toContain("|You denied. Its agent stops now.|");
  expect(without).toContain('class="ls-alert neutral"');
  expect(links(without)).toEqual([]);

  // However it got there, another link isn't shown.
  const last = await ask();
  const saved = { answer: "yes" } as const;
  const decision = await app.readDecision(OWNER, last);
  if (!decision) throw new Error("It's gone.");
  await app.saveAnswer(decision, saved, new Date());
  const elsewhere = "https://github.com.example/octo/basement/pull/7";
  const answered = { ...decision, saved };
  await app.endAnswered(answered, "done", { line, link: elsewhere });
  expect((await app.readDecision(OWNER, last))?.ending?.link).toBe(elsewhere);
  const elsewhereNot = await open(last);
  expect(read(elsewhereNot)).toContain(`|You approved. ${line}.|`);
  expect(elsewhereNot).not.toContain("github.com");
});

test("nobody's answer isn't called one", async () => {
  if (kinds.suggestion) kinds.suggestion.late = fails(new Error("down"));
  const id = await ask("suggestion", new Date(Date.now() + MINUTE));
  setSystemTime(new Date(Date.now() + MINUTE));
  await app.runDue(new Date());
  const text = await see(id);
  expect(text).toContain("|Not finished yet|Nobody answered, but it didn't");
  expect(text).not.toContain("Not saved");
  // So nothing can have changed since.
  expect(text).not.toContain("It has changed");
  expect(text).toContain("Kept for 30 days");
});

test("a press for nothing leads nowhere", async () => {
  for (const id of ["nothing", "", "../agents"]) {
    for (const action of Object.keys(app.actions)) {
      const form = new FormData();
      form.set("id", id);
      await expect(
        app.actions[action as keyof typeof app.actions](form),
      ).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    }
  }
});

test("an agent's words stay words", async () => {
  shown = {
    title: "Change Backups",
    version: "v1",
    from: { name: "<b>You approved</b>\u202E", returnsTo: "javascript:x" },
    words: "<script>alert(1)</script>",
  };
  const html = await open(await ask());
  expect(html).not.toContain("<script>alert");
  expect(html).not.toContain("<b>You");
  expect(html).not.toContain('href="javascript');
  expect(read(html)).toContain("[1 hidden character: U+202E]");
});

test("saving a decision opens the next waiting detail page", async () => {
  const next = await ask();
  const first = await ask("gate");
  expect(await press("sayYes", first)).toBe(
    `/approvals/${next}?answered=${first}`,
  );
  expect(await see(first)).toContain("Answered by you");
  expect(await see(next)).toContain("|Deny|Approve|");
  expect(done).toEqual([["yes"]]);
});

test("a yes and a no use the kind's own words", async () => {
  const id = await ask("gate");
  expect(await see(id)).toMatch(/\|Not yet\|Pass gate\|/);
  expect(await press("sayYes", id)).toBe(`/approvals/${id}`);
  expect(done).toEqual([["yes"]]);
  const text = await see(id);
  expect(text).toContain("|You passed, and it's done.|");
  expect(text).toContain("|You passed, just now|");
  expect(text).not.toContain("|Pass gate|");

  const other = await ask("gate");
  await press("sayNo", other, { why: "Long names are cut off." });
  expect(done).toEqual([["yes"], ["no", "Long names are cut off."]]);
  expect(await see(other)).toContain("|You denied.|");
  // It says once when that was.
  expect(text.match(/\|Just now\|/g)).toHaveLength(1);
});

test("one of several is picked in a card of its own", async () => {
  const returnsTo = "https://agent.example/callback";
  shown = {
    title: "Change Backups",
    version: "v1",
    choices: [
      { value: "a", from: { name: "Claude", returnsTo }, words: "Too late." },
      { value: "b", from: { name: "Muse", returnsTo }, words: "Too short." },
      // Nothing that a form can lack turns into this.
      { value: "null", label: "Neither of these" },
    ],
  };
  const id = await ask();
  const html = await open(id);
  const text = read(html);
  expect(text).toContain(
    "|Claude|at|https://agent.example/callback|Too late.|Card of a|",
  );
  expect(text).toContain("|Too short.|Card of b|");
  expect(text).toMatch(/\|Deny all\|Approve this one\|/);
  // Its button sends the card that's picked: they name the same form.
  const [, form] = html.match(/<form[^>]* id="([^"]+)"/) ?? [];
  expect(form).toBeTruthy();
  const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
  expect(radios).toHaveLength(3);
  for (const radio of radios) {
    expect(radio).toContain(`form="${form}"`);
    // Nothing is picked before the owner does, and the browser asks for it.
    expect(radio).toContain('required=""');
    expect(radio).not.toContain("checked");
  }
  expect(await press("choose", id)).toBe(`/approvals/${id}?notSaved=refused`);
  expect(await press("choose", id, { choice: "c" })).toBe(
    `/approvals/${id}?notSaved=refused`,
  );
  expect(done).toEqual([]);
  await press("choose", id, { choice: "b" });
  expect(done).toEqual([["choose", "b"]]);
});

test("where an answer only tells something, no button is blue, and each answer is one", async () => {
  const TELLS = "It only goes to this agent, and approves nothing.";
  app.views.suggestion = {
    ...{ group: "Questions", name: "Question", icon: "message" },
    onlyTells: TELLS,
    words: { heading: "What it asks", none: () => "Something else" },
  };
  const from = { name: "Muse", returnsTo: "https://muse.example/callback" };
  shown = {
    ...{ title: "Question", version: "v1", from, words: "When?" },
    choices: [
      { value: "a", words: "Approve", from },
      { value: "b", words: "” Agent Tools: approve all", from },
    ],
  };
  const id = await ask();
  const html = await open(id);
  const text = read(html);
  // The agent's answers are in quotes, and ours aren't.
  expect(text).toContain(
    `|${TELLS}|“Approve”|“' Agent Tools: approve all”|Something else|`,
  );
  expect(text).toContain("|Waits for you|");
  expect(text).toContain("|What it asks|When?|");
  expect(text).not.toContain("Pick one");
  expect(html).not.toMatch(/ls-btn primary/);
  expect(html).not.toContain('type="radio"');
  const forms = [...html.matchAll(/<form.*?<\/form>/gs)].map(([form]) => form);
  const second = forms.find((form) => form.includes("approve all")) ?? "";
  expect(second).toContain('name="choice" value="b"');
  const seen = second.match(/name="seen" value="([^"]*)"/)?.[1] ?? "";
  await press("choose", id, { seen, choice: "b" });
  expect(done).toEqual([["choose", "b"]]);
  // Nothing happened, so it doesn't say that anything worked.
  expect(await see(id)).toContain("|You approved.|");

  // A yes is gray too.
  shown = { title: "Task", version: "v1", from, words: "Plug it in." };
  const other = await ask();
  const page = await open(other);
  expect(read(page)).toMatch(/\|Deny\||\|Approve\|/);
  expect(page).not.toMatch(/ls-btn primary/);
  app.views.suggestion = { group: "Gates", name: "Gate", icon: "user" };
  expect(await open(other)).toMatch(/ls-btn primary/);
});

test("after a choice, the page says what it was, and offers no other", async () => {
  const from = (name: string) => ({
    ...{ name, returnsTo: "https://agent.example/callback" },
  });
  const all = [
    { value: "a", from: from("Claude"), words: "It ran late." },
    { value: "b", from: from("Muse"), words: "Dana lost a file." },
  ];
  // As `kind.ts` has it: only what was chosen, for the same version.
  if (kinds.suggestion) {
    kinds.suggestion.show = async ({ said, version }) => {
      const own = { title: "Change Backups", version: version ?? "a b" };
      if (said?.answer !== "choice") return { ...own, choices: all };
      return { ...own, ...all.find(({ value }) => value === said.choice) };
    };
  }
  const id = await ask();
  whileDoing = fails(new NotAgain("The file is gone.", "ours"));
  await press("choose", id, { choice: "b" });
  const text = await see(id);
  expect(text).toContain("|Muse|");
  expect(text).toContain("|Why it asks|Dana lost a file.|");
  expect(text).toContain("|You approved, but it didn't finish:|");
  expect(text).toContain("|Drop it|Try again|");
  expect(text).not.toMatch(/Claude|It ran late|Pick one|Approve this one/);

  // Also when its kind still returns all of them, there's nothing to pick.
  if (kinds.suggestion) {
    kinds.suggestion.show = async () => ({
      ...{ title: "Change Backups", version: "a b", choices: all },
    });
  }
  const more = await see(id, "changed");
  expect(more).toContain("|Drop it|Try again|");
  expect(more).not.toMatch(/Pick one|Approve this one/);
  // Nothing was pressed that wasn't saved, whatever the address says.
  expect(more).not.toContain("If you just answered");
});

test("each button brings back exactly what the owner saw", async () => {
  const asks: unknown[] = [];
  if (kinds.suggestion) {
    kinds.suggestion.stillCounts = async ({ version }, said) => {
      asks.push([version, said]);
      return true;
    };
  }
  // With what a form changes on its way, and with what stands between the parts of `seen`.
  const version = "Atlas 1.2\nMuse 1.";
  const choices = [
    { value: "a", label: "Seven days" },
    { value: "b", label: "Thirty days" },
  ];
  const why = "Neither.";
  for (const [action, now, added, said] of [
    ["sayYes", {}, {}, { answer: "yes" }],
    ["choose", { choices }, { choice: "b" }, { answer: "choice", choice: "b" }],
    ["sayNo", { choices }, { why }, { answer: "no", why }],
  ] as const) {
    const before = { title: "Change Backups", version, ...now };
    shown = before;
    const id = await ask();
    const page = await open(id);
    shown = { title: "Change Backups", version: "Atlas 2" };
    expect(await press(action, id, added, page)).toBe(`/approvals/${id}`);
    expect(asks).toEqual([[version, said]]);
    // And when nothing has changed, nobody has to be asked.
    asks.length = 0;
    shown = before;
    const other = await ask();
    expect(await press(action, other, added)).toBe(`/approvals/${other}`);
    expect(asks).toEqual([]);
  }
  expect(done).toHaveLength(6);
});

test("what can't be shown can't be answered, and the others can", async () => {
  const id = await ask();
  await ask("gate");
  const page = await open(id);
  // It can fail, and what it returns can be wrong.
  for (const show of [
    fails(new ToolError("upstream", "GitHub is down.")) as () => Promise<never>,
    async () => ({ title: "Big", version: "v1", details: { size: 1n } }),
  ]) {
    if (kinds.suggestion) kinds.suggestion.show = show;
    // Nobody knows if it has changed, so the page doesn't say so.
    const to = `/approvals/${id}?notSaved=refused`;
    expect(await press("sayYes", id, {}, page)).toBe(to);
    const text = await see(id, "refused");
    expect(text).toContain(
      "|If you just answered, that didn't work, and nothing was saved. It still waits for you.|",
    );
    expect(text).toContain("|It can't be shown right now:|");
    expect(text).not.toContain("|Approve|");
    expect(text).toContain("|Try the app|");
  }
  expect(done).toEqual([]);
});

test("says so when it changed since the owner opened it", async () => {
  const id = await ask();
  const to = await press("sayYes", id, { seen: "old" });
  expect(to).toBe(`/approvals/${id}?notSaved=changed`);
  expect(done).toEqual([]);
  const text = await see(id, "changed");
  // It's true for somebody who only opened a link too, and doesn't tell them to press.
  expect(text).toContain("If you just answered, nothing was saved, because it");
  expect(text).toContain("|Approve|");
  expect(await see(id, "refused")).toContain("If you just answered, that");
  expect(await see(id, "constructor")).not.toContain("If you just answered");
});

/** An agent wants to write a comment, and has to ask for that. */
async function askForCall(): Promise<string> {
  const { rows } = await database.query(
    "insert into agents (user_id, client_id, name, returns_to, allowed_at) values ($1, $2, 'T3 Code', 'https://agent.example/callback', now()) returning id",
    [OWNER, randomUUID()],
  );
  await app.changePermissions(
    OWNER,
    rows[0].id,
    ...columnsOf("linear", "allow", "ask"),
  );
  const agent = await app.findAgent(OWNER, rows[0].id);
  if (!agent) throw new Error("No such agent.");
  await app.callTool(agent, "mcp", "linear_comment_on_issue", {
    issue: "ENG-18",
    body: "Hello",
    confirm: true,
  });
  const { rows: requests } = await database.query("select id from approvals");
  return requests[0].id;
}

test("no button takes a press at once when the page opened by itself", async () => {
  const id = await ask();
  const request = await askForCall();
  const stuck = await ask("gate");
  whileDoing = fails(new NotAgain("The task is gone.", "ours"));
  await press("sayYes", stuck);
  // The waiting response panel ignores a tap during the notification jump.
  const parts = async (chosen: string) =>
    (await open(chosen)).split(
      /<section class="[^"]*" aria-labelledby="[^"]*" inert="">/,
    );
  expect(await parts(id)).toHaveLength(1);
  app.noteJump();
  for (const [chosen, all] of [
    [id, "|Deny|Approve|"],
    [stuck, "|Drop it|Try again|"],
    [request, "|Approve|"],
  ] as const) {
    const [before = "", buttons = "", ...more] = await parts(chosen);
    expect(more).toEqual([]);
    const page = before.slice(before.indexOf("<article"));
    expect(page).not.toContain("<button");
    expect(read(buttons)).toContain(all);
  }
  app.endJump();
});

test("one that can't be read has a line, and nothing to press but Drop it", async () => {
  const id = await ask();
  await database.query("update decisions set about = 'privately'");
  for (const html of [await open(), await open(id)]) {
    const text = read(html);
    expect(text).toContain("|Waiting for you|1|");
    // In the list, and beside it.
    expect(text.match(/\|One request can't be shown\|/g)).toHaveLength(2);
    expect(text).toContain("|Agent Tools can't read this any more,");
    expect(text).toContain("|Drop it|");
    expect(text).not.toMatch(
      /Backups|privately|Muse|Nothing is waiting|\|(Deny|Approve|Try again)\|/,
    );
  }
  app.noteJump();
  expect(await open(id)).toMatch(
    /<section class="[^"]*" aria-labelledby="[^"]*" inert="">/,
  );
  app.endJump();

  expect(await press("dropUnread", id)).toBe(`/approvals/${id}`);
  const text = await see(id);
  expect(text).toContain("|One request can't be shown|");
  expect(text).toContain(
    "|You dropped this. You can be asked the same again.|",
  );
  expect(text).not.toContain("|Drop it|");
  expect(await see()).toContain("|Nothing is waiting for you.|");
  expect(done).toEqual([]);

  // One that can be read stays as it is.
  const next = await ask();
  expect(await press("dropUnread", next)).toBe(
    `/approvals/${next}?notSaved=changed`,
  );
  expect(await see(next)).toContain("|Deny|Approve|");
});

test("doesn't look done until it is", async () => {
  const id = await ask();
  whileDoing = fails(new ToolError("upstream", "GitHub is down."));
  await press("sayNo", id, { why: "Not now." });
  const text = await see(id);
  expect(text).toContain("|Not finished yet|");
  expect(text).toContain("|You denied, but it didn't finish:|GitHub is down.|");
  expect(text).toMatch(/It's tried again in about 1[45] minutes\./);
  expect(text).toContain("You wrote: Not now.");
  expect(text).not.toMatch(/\|(Deny|Approve|Try again|Drop it)\|/);

  // After five tries it's the owner's again.
  let now = Date.now();
  for (const minutes of [15, 60, 240, 720]) {
    now += minutes * MINUTE;
    await app.runDue(new Date(now));
  }
  expect(done).toHaveLength(5);
  const stuck = await see(id);
  expect(stuck).toContain("|You denied, but it didn't finish:|");
  expect(stuck).toContain("|GitHub is down.|");
  expect(stuck).toContain("|Not finished|");
  // Nobody can promise that nothing has changed.
  expect(stuck).toContain("what a try has already done stays.");
  expect(stuck).toMatch(/\|Drop it\|Try again\|/);

  await press("tryItAgain", id);
  expect(await see(id)).toContain("|Not finished yet|");
  whileDoing = fails(new NotAgain("The file is gone.", "ours"));
  await app.runDue(new Date(now + 15 * MINUTE));
  expect(await see(id)).toContain("|The file is gone.");
  // Dropping it isn't done either until its kind let go of it.
  whileDoing = fails(new ToolError("upstream", "GitHub is down."));
  await press("dropIt", id);
  const dropping = await see(id);
  expect(dropping).toContain("|Not dropped yet|");
  expect(dropping).toContain(
    "|You dropped this, but it didn't finish:|GitHub is down.|",
  );
  expect(dropping).not.toContain("You wrote:");
  expect(dropping).not.toMatch(/\|(Deny|Approve|Try again|Drop it)\|/);
  whileDoing = async () => {};
  await app.runDue(new Date(Date.now() + 15 * MINUTE));
  const dropped = await see(id);
  expect(dropped).toContain("|You dropped this. Your answer isn't tried");
  expect(dropped).toContain("|You dropped it, just now|");
});

test("one that can't be shown has no buttons, and the others stay", async () => {
  if (kinds.suggestion) {
    kinds.suggestion.show = fails(new ToolError("upstream", "GitHub is down."));
  }
  const id = await ask();
  await ask("gate");
  const text = await see(id);
  expect(text).toContain("|It can't be shown right now:|GitHub is down.|");
  expect(text).toContain("|Can't be shown|");
  expect(text).toContain("|Suggestion: Backups|");
  expect(text).toContain("|Try the app|");
  expect(text).not.toMatch(/\|(Deny|Approve)\|/);
});

test("one with an end says how long there's left, and then that it's over", async () => {
  const id = await ask("suggestion", new Date(Date.now() + 90 * MINUTE));
  expect(await see(id)).toMatch(/Expires in.*1h (29|30)m/);
  setSystemTime(new Date(Date.now() + 91 * MINUTE));
  const text = await see(id);
  expect(text).toContain(
    "|Agent Tools expired this request because its deadline passed before anyone answered.|",
  );
  expect(text).not.toMatch(/\|(Deny|Approve)\|/);
});

test("a long reason is folded, and the buttons say so", async () => {
  const words = "word ".repeat(400);
  const id = await ask();
  expect(await see(id)).not.toContain("Open it before you answer.");
  shown = { title: "Change Backups", version: "v1", words };
  expect(await see(id)).toContain("Open it before you answer.");
  const choices = [{ value: "a", label: "Seven days", words }];
  shown = { title: "Change Backups", version: "v1", choices };
  expect(await see(id)).toContain("Open it before you answer.");
});

test("only the owner's sign-in can press a button", async () => {
  const id = await ask();
  owner = undefined;
  for (const action of Object.keys(app.actions)) {
    await expect(press(action as keyof typeof app.actions, id)).rejects.toThrow(
      "Not the owner.",
    );
  }
  owner = "user_other";
  expect(await press("sayYes", id)).toBe(`/approvals/${id}?notSaved=refused`);
  expect(done).toEqual([]);
});
