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
  NotAgain,
  type Shown,
} from "../apps/mcp/decisions/kind";
import { startInProcess } from "./app-in-process";
import { visible } from "./clients";
import { OWNER } from "./fake-clerk";

// Decisions on the Approvals page. The site has no kind of them yet, so its
// build can't show one. This renders the page in this process, with invented
// ones, and sends its forms to the same actions as a browser.

const MINUTE = 60_000;
const kinds: Record<string, DecisionKind> = {};
const views: Record<string, DecisionView> = {};
let shown: Shown | undefined;
let done: unknown[][] = [];
let whileDoing: () => Promise<void> = async () => {};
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
  return {
    Inbox,
    actions,
    notSavedIn,
    ...jump,
    ask,
    runDue,
    views: ownViews.decisionViews as typeof views,
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  app = await loadApp();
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
  await database.query("delete from decisions");
  done = [];
  whileDoing = async () => {};
  shown = {
    title: "Change Backups",
    from: { name: "Muse", returnsTo: "https://muse.example/callback" },
    line: "How long copies are kept",
    words: "It was late on 9 nights.",
    details: { comes: "Kept for 30 days" },
  };
  const does = (what: string) => async (_: unknown, words?: string) => {
    done.push(words === undefined ? [what] : [what, words]);
    await whileDoing();
  };
  kinds.gate = {
    show: async () => ({ title: "Try the app" }),
    yes: does("yes"),
    no: does("no"),
  };
  kinds.suggestion = {
    show: async () => shown,
    yes: does("yes"),
    no: does("no"),
    choose: does("choose"),
    dropped: does("dropped"),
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

/** Presses a button: sends what the page has in its form, and what the owner adds. Returns where that leads. */
async function press(
  action: keyof typeof app.actions,
  id: string,
  added: Record<string, string> = {},
): Promise<string> {
  const html = await open(id);
  const form = new FormData();
  form.set("id", id);
  const [, seen] = html.match(/name="seen" value="([^"]*)"/) ?? [];
  if (seen) form.set("seen", seen);
  for (const [name, value] of Object.entries(added)) form.set(name, value);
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
  expect(text).toMatch(/\|Gates\|.*\|Try the app\|.*\|Suggestions\|/);
  expect(text).not.toContain("|Waiting|");
  expect(text).toContain("|Change Backups|How long copies are kept|From");
  // The page.
  expect(text).toContain("|Approvals|");
  expect(text).toMatch(/\|Suggestion\|/);
  expect(text).toContain("|Muse|Just now|");
  expect(text).toContain("|https://muse.example/callback|");
  expect(text).toContain("|Waits until you decide|");
  expect(text).toContain("|Why it asks|It was late on 9 nights.|");
  expect(text).toContain("Kept for 30 days");
  expect(text).toMatch(/\|Deny\|Approve\|/);
  // An agent's words are in the box for that, or its kind says where else.
  expect(html).toMatch(/class="untrusted"[^>]*>It was late on 9 nights\./);
  expect(text).toContain(
    "|An agent chooses its own name, and writes the new text after the plus and what stands in a box. Nothing",
  );
  Object.assign(app.views.suggestion ?? {}, { theirs: undefined });
  expect(await see(id)).toContain(
    "|An agent chooses its own name, and writes what stands in a box. Nothing",
  );
});

test("an agent's words stay words", async () => {
  shown = {
    title: "Change Backups",
    from: { name: "<b>You approved</b>\u202E", returnsTo: "javascript:x" },
    words: "<script>alert(1)</script>",
  };
  const html = await open(await ask());
  expect(html).not.toContain("<script>alert");
  expect(html).not.toContain("<b>You");
  expect(html).not.toContain('href="javascript');
  expect(read(html)).toContain("[1 hidden character: U+202E]");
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
    choices: [
      { value: "a", from: { name: "Claude", returnsTo }, words: "Too late." },
      { value: "b", from: { name: "Muse", returnsTo }, words: "Too short." },
    ],
  };
  const id = await ask();
  const html = await open(id);
  const text = read(html);
  expect(text).toContain(
    "|Claude|at|https://agent.example/callback|Too late.|Card of a|",
  );
  expect(text).toContain("|Too short.|Card of b|");
  expect(text).toMatch(/\|Deny both\|Approve this one\|/);
  // Its button sends the card that's picked: they name the same form.
  const [, form] = html.match(/<form[^>]* id="([^"]+)"/) ?? [];
  expect(form).toBeTruthy();
  const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
  expect(radios).toHaveLength(2);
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

test("says so when it changed since the owner opened it", async () => {
  const id = await ask();
  const to = await press("sayYes", id, { seen: "old" });
  expect(to).toBe(`/approvals/${id}?notSaved=changed`);
  expect(done).toEqual([]);
  const text = await see(id, "changed");
  expect(text).toContain("Nothing was saved, because this isn't what you saw");
  expect(text).toContain("|Approve|");
  expect(await see(id, "constructor")).not.toContain("Nothing was saved");
});

test("no button takes a press at once when the page opened by itself", async () => {
  const id = await ask();
  const stuck = await ask("gate");
  whileDoing = fails(new NotAgain("The task is gone."));
  await press("sayYes", stuck);
  const parts = async (chosen: string) =>
    (await open(chosen)).split(/<div class="[^"]*"[^>]* inert="">/);
  expect(await parts(id)).toHaveLength(1);
  app.noteJump();
  for (const chosen of [id, stuck]) {
    const [before = "", buttons = "", ...more] = await parts(chosen);
    expect(more).toEqual([]);
    const page = before.slice(before.indexOf("<article"));
    expect(page).not.toContain("<button");
    expect(read(buttons)).toMatch(/\|(Deny\|Approve|Drop it\|Try again)\|/);
  }
  app.endJump();
});

test("doesn't look done until it is", async () => {
  const id = await ask();
  whileDoing = fails(new ToolError("upstream", "GitHub is down."));
  await press("sayNo", id, { why: "Not now." });
  const text = await see(id);
  expect(text).toContain("|Not saved yet|");
  expect(text).toContain("|You denied, but it didn't work:|GitHub is down.|");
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
  expect(stuck).toContain("|Not saved|");
  expect(stuck).toMatch(/\|Drop it\|Try again\|/);

  await press("tryItAgain", id);
  expect(await see(id)).toContain("|Not saved yet|");
  whileDoing = fails(new NotAgain("The file is gone."));
  await app.runDue(new Date(now + 15 * MINUTE));
  expect(await see(id)).toContain("|The file is gone.|");
  // Dropping it isn't done either until its kind let go of it.
  whileDoing = fails(new ToolError("upstream", "GitHub is down."));
  await press("dropIt", id);
  const dropping = await see(id);
  expect(dropping).toContain("|Not dropped yet|");
  expect(dropping).toContain(
    "|You dropped this, but it didn't work:|GitHub is down.|",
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
  expect(text).toContain("|Its time ran out before you answered.|");
  expect(text).not.toMatch(/\|(Deny|Approve)\|/);
});

test("a long reason is folded, and the buttons say so", async () => {
  const words = "word ".repeat(400);
  const id = await ask();
  expect(await see(id)).not.toContain("Open it before you answer.");
  shown = { title: "Change Backups", words };
  expect(await see(id)).toContain("Open it before you answer.");
  shown = { title: "Change Backups", choices: [{ value: "a", words }] };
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
