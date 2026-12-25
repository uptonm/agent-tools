import { afterEach, beforeEach, expect, test } from "bun:test";
import { addedText } from "@agent-tools/t3-code/threads";
import { type Access, startFakeT3Code, T3_CODE_ADDRESS } from "./fake-t3-code";
import { ENVIRONMENT, THREADS } from "./fake-t3-code-data";
import {
  DATA,
  DATA_TEXT,
  FIRST_TEXT,
  LONG_TEXT,
  TITLE,
  tryT3Code,
} from "./try-t3-code";

/** The try with a real T3 Code, here with the fake one: what it starts, and that it always ends the sign-in. */

const ENDED =
  "Works: the sign-in has ended, and T3 Code doesn't take it any more";
const MAY_STILL_WORK =
  "THE SIGN-IN MAY STILL WORK. End it in T3 Code: Settings, Sharing & access, Agent Tools.";

let fake: ReturnType<typeof startFakeT3Code>;
beforeEach(() => {
  fake = startFakeT3Code();
});
afterEach(async () => {
  expect(fake.elsewhere).toEqual([]);
  await fake.stop();
});

const newThreads = () => fake.state.threads.slice(THREADS.length);
const usedFor = (tool: string) =>
  fake.state.used.filter((used) => used.tool === tool);

/** What the agent does while the try waits: all but the end of the long answer. */
function answerThreads() {
  for (const thread of newThreads()) {
    const { text } =
      thread.items.findLast(({ type }) => type === "user_message") ?? {};
    if (thread.status !== "running" || text === LONG_TEXT) continue;
    if (text === DATA_TEXT) thread.output = { word: "ready", number: 7 };
    thread.items.push({ type: "assistant_message", text: "Ready." });
    thread.status = "completed";
  }
}

interface Way {
  access?: Access;
  /** What the user sends before the right address. */
  first?: (back: URL) => string[];
  /** Runs each time that the try waits, in place of the agent. */
  whileWaiting?: (stop: () => void) => void;
}

async function run({ access, first, whileWaiting = answerThreads }: Way = {}) {
  const said: string[] = [];
  const stop = new AbortController();
  /** Everything that must never be said. */
  const secrets: string[] = [];
  let sent: string[] | undefined;
  const isFine = await tryT3Code({
    say: (line) => said.push(line),
    async hear() {
      if (said.length === 1) return T3_CODE_ADDRESS;
      const page = said.join("\n").match(/https:\S+authorize\S+/)?.[0] ?? "";
      if (!sent) {
        const back = fake.approve(new URL(page), access ?? "approval-required");
        secrets.push(back.searchParams.get("code") ?? "");
        sent = [...(first?.(back) ?? []), back.href];
      }
      return sent.shift() ?? "";
    },
    async wait() {
      secrets.push(...fake.state.sessions.keys());
      whileWaiting(() => stop.abort());
    },
    signal: stop.signal,
  });
  const all = said.join("\n");
  for (const secret of [...secrets, ...fake.state.sessions.keys()]) {
    expect(all).not.toContain(secret);
  }
  for (const { title } of THREADS) expect(all).not.toContain(title);
  return { isFine, said: said.slice(3), stop };
}

test("does everything once, in one thread, and ends the sign-in", async () => {
  const { isFine, said } = await run();
  const [thread, ...others] = newThreads();
  expect(others).toEqual([]);
  expect(said).toEqual([
    "Works: signing in, and reading the machine and its models",
    "Works: T3 Code refuses a thread with Full access",
    `The thread: https://app.t3.codes/threads/${ENVIRONMENT}/${encodeURIComponent(thread?.id ?? "")}`,
    "Works: one thread, though the start was sent twice",
    "Works: reading how it's doing, and its last words",
    "Works: writing to it once, and getting data back",
    "Works: stopping it in the middle of an answer",
    ENDED,
  ]);
  expect(isFine).toBe(true);
  expect(fake.state.sessions.size).toBe(0);
  expect(thread).toMatchObject({
    ...{ title: TITLE, level: "approval-required", status: "interrupted" },
    model: "claude-haiku-5-5",
  });
  const asked = thread?.items.filter(({ type }) => type === "user_message");
  expect(asked?.map(({ text }) => text)).toEqual([
    ...[FIRST_TEXT, DATA_TEXT, LONG_TEXT],
  ]);
});

test("its texts are the ones that the user was shown", () => {
  expect({ TITLE, FIRST_TEXT, DATA_TEXT, LONG_TEXT }).toMatchInlineSnapshot(`
    {
      "DATA_TEXT": "That worked. Now the same with data. Don't read, change or run anything. Hand back the word "ready" and the number 7.",
      "FIRST_TEXT": "This is a test of how Agent Tools starts a thread. Don't use any tools, and don't read, change or run anything. Answer with this one word: ready",
      "LONG_TEXT": "This is the last part. Don't use any tools, and don't read, change or run anything. Write the numbers from 1 to 500 in words, one on each line, and leave none out. You'll be stopped in the middle, and that's part of the test.",
      "TITLE": "Agent Tools test, you can delete it",
    }
  `);
  expect(addedText(DATA)).toMatchInlineSnapshot(`
    "A program reads the result of this turn, not a person.
    When the work is done, call the \`t3_submit_output\` tool once with \`json\` set to JSON text matching this JSON Schema:
    {"type":"object","properties":{"word":{"type":"string"},"number":{"type":"number"}},"required":["word","number"],"additionalProperties":false}
    If you could not finish, still submit, with the fields that say so. A rejected submission names what did not fit: correct it and submit again."
  `);
});

test("starts nothing when more or less than Supervised was picked", async () => {
  for (const access of ["read-only", "auto", "full-access"] as const) {
    const { isFine, said } = await run({ access });
    expect(isFine).toBe(false);
    expect(said.join("\n")).toMatch(/Read only was picked|More than Superv/);
    expect(usedFor("t3_thread_launch")).toEqual([]);
    expect(fake.state.sessions.size).toBe(0);
  }
});

test("notices when T3 Code gives a thread Full access, and stops that one", async () => {
  fake.state.instead = (_, { headers }) => {
    if (headers.get("t3-mode-limit") === "full-access/default") {
      for (const session of fake.state.sessions.values()) {
        session.access = "full-access";
      }
    }
    return undefined;
  };
  const { isFine, said } = await run();
  expect(isFine).toBe(false);
  expect(said.slice(-2)).toEqual([
    "Failed: T3 Code gave a thread more than this sign-in may do.",
    ENDED,
  ]);
  expect(newThreads()).toHaveLength(1);
  expect(newThreads()[0]).toMatchObject({
    ...{ level: "full-access", status: "interrupted" },
  });
  expect(fake.state.sessions.size).toBe(0);
});

test("waits for the right address, and never repeats a wrong one", async () => {
  const changed = (back: URL, change: (url: URL) => void) => {
    const url = new URL(back);
    change(url);
    return url.href;
  };
  const { isFine, said } = await run({
    first: (back) => [
      "",
      "https://example.com/?code=1",
      changed(back, (url) => url.searchParams.set("state", "another")),
      // All of it is right, but for where it came to.
      changed(back, (url) => {
        url.port = "1";
      }),
      changed(back, (url) => {
        url.pathname = "/another";
      }),
    ],
  });
  expect(isFine).toBe(true);
  expect(said.slice(0, 5)).toEqual(
    Array.from(
      { length: 5 },
      () =>
        "That's another address. Send the one of the page that doesn't load.",
    ),
  );
});

test("ends without a sign-in when the user says no", async () => {
  const { isFine, said } = await run({
    first: (back) => {
      const no = new URL(back);
      no.searchParams.delete("code");
      no.searchParams.set("error", "access_denied");
      return [no.href];
    },
  });
  expect(isFine).toBe(false);
  expect(said).toEqual([
    "Failed: It wasn't approved in T3 Code. Nothing was started.",
  ]);
  expect(fake.state.asked).not.toContain("POST /mcp");
  expect(fake.state.asked).not.toContain("POST /oauth/mcp/token");
});

test("stops the thread and ends the sign-in when a step fails", async () => {
  const ways: [string, () => void][] = [
    [
      'The thread should be done, and it\'s "failed".',
      () => {
        for (const thread of newThreads()) thread.status = "failed";
      },
    ],
    [
      'The thread should be done, and it\'s "asks".',
      () => {
        for (const thread of newThreads()) thread.pendingRequests = 1;
      },
    ],
    // It never gets anywhere.
    ["The answer took too long.", () => {}],
    [
      "The data didn't come back as it was asked for.",
      () => {
        answerThreads();
        for (const thread of newThreads()) thread.output = { word: "ready" };
      },
    ],
  ];
  for (const [reason, whileWaiting] of ways) {
    const { isFine, said } = await run({ whileWaiting });
    expect(isFine).toBe(false);
    expect(said.slice(-2)).toEqual([`Failed: ${reason}`, ENDED]);
    expect(newThreads().map(({ status }) => status)).not.toContain("running");
    expect(usedFor("t3_thread_interrupt")).not.toEqual([]);
    expect(fake.state.sessions.size).toBe(0);
    fake.state.threads.splice(THREADS.length);
    fake.state.used.length = 0;
  }
});

test("stops the thread and ends the sign-in when it's told to stop", async () => {
  const { isFine, said } = await run({ whileWaiting: (stop) => stop() });
  expect(isFine).toBe(false);
  expect(said.slice(-2)).toEqual([
    "Failed: It was told to stop, or took too long.",
    ENDED,
  ]);
  expect(newThreads().map(({ status }) => status)).toEqual(["interrupted"]);
  expect(fake.state.sessions.size).toBe(0);
});

test("finds and stops a thread whose start got lost, and starts no other", async () => {
  let starts = 0;
  fake.state.instead = (path, request) => {
    const isStart = request.headers.get("mcp-name") === "t3_thread_launch";
    // The first one is refused, for its Full access.
    fake.state.losesAnswers = path === "/mcp" && isStart && ++starts === 2;
    return undefined;
  };
  const { isFine, said } = await run();
  expect(isFine).toBe(false);
  expect(said.slice(-2)).toEqual([
    "Failed: T3 Code's answer got lost, so nobody knows whether this was done. Look in T3 Code before you try again.",
    ENDED,
  ]);
  expect(starts).toBe(2);
  expect(newThreads().map(({ status }) => status)).toEqual(["interrupted"]);
});

test("says so when it can't find out what was started", async () => {
  let starts = 0;
  fake.state.instead = (_, request) => {
    const isStart = request.headers.get("mcp-name") === "t3_thread_launch";
    if (!isStart || ++starts < 2) return undefined;
    return new Response("", { status: 502 });
  };
  const { isFine, said } = await run();
  expect(isFine).toBe(false);
  expect(said.slice(-2)).toEqual([
    `Nobody knows whether everything was stopped. Look in T3 Code for "${TITLE}".`,
    ENDED,
  ]);
});

test("tries again to end the sign-in, and says so when it still works", async () => {
  let refusals = 2;
  const loses = (path: string) =>
    path === "/oauth/mcp/revoke" && refusals-- > 0
      ? new Response("", { status: 502 })
      : undefined;
  fake.state.instead = loses;
  const ended = await run();
  expect(ended.isFine).toBe(true);
  expect(ended.said.at(-1)).toBe(ENDED);

  // T3 Code says yes, and does nothing.
  fake.state.instead = (path) =>
    path === "/oauth/mcp/revoke" ? new Response(null) : undefined;
  const works = await run();
  expect(works.isFine).toBe(false);
  expect(works.said.at(-1)).toBe(MAY_STILL_WORK);
});
