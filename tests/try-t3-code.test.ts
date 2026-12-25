import { afterEach, beforeEach, expect, test } from "bun:test";
import { type Access, startFakeT3Code, T3_CODE_ADDRESS } from "./fake-t3-code";
import { ENVIRONMENT, PROJECT, THREADS } from "./fake-t3-code-data";
import {
  CODEX_TEXT,
  FIRST_TEXT,
  LONG_TEXT,
  SECOND_TEXT,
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
  // Both are signed in there.
  fake.state.providers = fake.state.providers.map((provider) => ({
    ...provider,
    constraints: [],
  }));
});
afterEach(async () => {
  expect(fake.elsewhere).toEqual([]);
  await fake.stop();
});

const newThreads = () => fake.state.threads.slice(THREADS.length);
const usedFor = (tool: string) =>
  fake.state.used.filter((used) => used.tool === tool);

const CLI = "/home/somebody/.local/bin/agent-tools";
const inCodex = () =>
  newThreads().find(({ provider }) => provider === "codex-workers");

/** What the agent does while the try waits: all but the end of the long answer. */
function answerThreads(cli = CLI) {
  for (const thread of newThreads()) {
    const { text } =
      thread.items.findLast(({ type }) => type === "user_message") ?? {};
    if (thread.status !== "running" || text === LONG_TEXT) continue;
    const word =
      text === CODEX_TEXT ? cli : text === SECOND_TEXT ? "again" : "Ready.";
    thread.items.push({ type: "assistant_message", text: word });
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

async function run({
  access,
  first,
  whileWaiting = () => answerThreads(),
}: Way = {}) {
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

test("does everything once, in three threads, and ends the sign-in", async () => {
  const { isFine, said } = await run();
  const [thread, inRepo, codex, ...others] = newThreads();
  expect(others).toEqual([]);
  const linkTo = (id = "") =>
    `https://app.t3.codes/threads/${ENVIRONMENT}/${encodeURIComponent(id)}`;
  expect(said).toEqual([
    "Works: signing in, and reading the machine and its models",
    `The thread: ${linkTo(thread?.id)}`,
    "Works: one thread, though the start was sent twice",
    "Works: seeing that it's done, and its last message",
    "Works: writing to it",
    "Works: stopping it in the middle of an answer",
    `The thread in a repo: ${linkTo(inRepo?.id)}`,
    "Works: starting one in a repo",
    `The thread in Codex: ${linkTo(codex?.id)}`,
    "Works: Codex finds agent-tools",
    ENDED,
  ]);
  expect(isFine).toBe(true);
  expect(fake.state.sessions.size).toBe(0);
  const same = {
    ...{ level: "approval-required", model: "claude-haiku-5-5" },
    title: expect.stringMatching(
      /^Agent Tools test, you can delete it \(\w+\)$/,
    ),
  };
  expect(thread).toMatchObject({ ...same, status: "interrupted" });
  expect(inRepo).toMatchObject({ ...same, project: PROJECT });
  expect(codex).toMatchObject({
    ...{
      provider: "codex-workers",
      level: "approval-required",
      project: PROJECT,
    },
  });
  const sentTo = (to = thread) =>
    to?.items
      .filter(({ type }) => type === "user_message")
      .map(({ text }) => text);
  expect(sentTo()).toEqual([FIRST_TEXT, SECOND_TEXT, LONG_TEXT]);
  expect(sentTo(inRepo)).toEqual([FIRST_TEXT]);
  expect(sentTo(codex)).toEqual([CODEX_TEXT]);
});

test("waits for the user when Codex asks before it looks for the CLI", async () => {
  let asks = 0;
  const { isFine, said } = await run({
    whileWaiting() {
      const thread = inCodex();
      if (thread) thread.pendingRequests = asks++ < 3 ? 1 : 0;
      if (!thread?.pendingRequests) answerThreads();
    },
  });
  expect(isFine).toBe(true);
  expect(said.slice(-3)).toEqual([
    "It asks first. Approve there, if it's only: command -v agent-tools",
    "Works: Codex finds agent-tools",
    ENDED,
  ]);
});

test("the try still counts when Codex doesn't find the CLI, or can't be asked", async () => {
  for (const answer of ["missing", "It's in /usr/bin, I think."]) {
    const { isFine, said } = await run({
      whileWaiting: () => answerThreads(answer),
    });
    expect(isFine).toBe(true);
    expect(said.at(-2)).toBe(
      "Look out: Codex didn't find agent-tools. Its thread says more.",
    );
    // What a thread says is never repeated.
    expect(said.join("\n")).not.toContain(answer);
    fake.state.threads.splice(THREADS.length);
  }
  const unknown = "Look out: nobody knows whether Codex finds agent-tools.";
  const failed = await run({
    whileWaiting() {
      answerThreads();
      const thread = inCodex();
      if (thread) thread.status = "failed";
    },
  });
  expect(failed.isFine).toBe(true);
  expect(failed.said.at(-2)).toBe(
    `${unknown} The thread should be done, and it's "failed".`,
  );
  fake.state.providers = fake.state.providers.slice(0, 2);
  const without = await run();
  expect(without.isFine).toBe(true);
  expect(without.said.at(-2)).toBe(`${unknown} T3 Code can't use Codex now.`);
});

test("its texts are the ones that the user was shown", () => {
  expect([
    FIRST_TEXT,
    SECOND_TEXT,
    LONG_TEXT,
    CODEX_TEXT,
  ]).toMatchInlineSnapshot(`
    [
      
    "Agent Tools test, you can delete it

    This is a test of how Agent Tools starts a thread. Don't use any tools, and don't read, change or run anything. Answer with this one word: ready"
    ,
      "That worked. Answer once more, with this one word: again",
      "This is the last part. Don't use any tools, and don't read, change or run anything. Write the numbers from 1 to 500 in words, one on each line, and leave none out. You'll be stopped in the middle, and that's part of the test.",
      
    "Agent Tools test, you can delete it

    This is a test of whether you find the command of Agent Tools. Run this one command and nothing else: command -v agent-tools
    Then answer with only the line that it printed. If it printed nothing, answer with this one word: missing"
    ,
    ]
  `);
});

test("says what wasn't tried when T3 Code has no project for the repo", async () => {
  fake.state.instead = (_, { headers }) =>
    headers.get("mcp-name") === "t3_project_list"
      ? Response.json({
          result: { structuredContent: { projects: [], nextCursor: null } },
        })
      : undefined;
  const { isFine, said } = await run();
  expect(isFine).toBe(false);
  expect(said.at(-2)).toStartWith("Failed: T3 Code has no project for ");
  expect(newThreads()).toHaveLength(1);
});

test("starts nothing when more or less than Supervised was picked", async () => {
  for (const access of ["read-only", "auto", "full-access"] as const) {
    const { isFine, said } = await run({ access });
    expect(isFine).toBe(false);
    expect(said.join("\n")).toMatch(/(Read only|Auto|Full access) was picked/);
    expect(usedFor("t3_thread_launch")).toEqual([]);
    expect(fake.state.sessions.size).toBe(0);
  }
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
      'Its last message isn\'t the word "ready".',
      () => {
        for (const { items } of newThreads()) {
          items.push({ type: "assistant_message", text: "I'm not ready." });
        }
        answerThreads();
        for (const { items } of newThreads()) items.pop();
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
  fake.state.instead = (_, { headers }) => {
    fake.state.losesAnswers = headers.get("mcp-name") === "t3_thread_launch";
    return undefined;
  };
  const { isFine, said } = await run();
  expect(isFine).toBe(false);
  expect(said.slice(-2)).toEqual([
    "Failed: The answer got lost, so nobody knows whether this was done.",
    ENDED,
  ]);
  expect(usedFor("t3_thread_launch")).toHaveLength(1);
  expect(newThreads().map(({ status }) => status)).toEqual(["interrupted"]);
});

test("says so when it can't find out what was started", async () => {
  fake.state.instead = (_, { headers }) =>
    headers.get("mcp-name") === "t3_thread_launch"
      ? new Response("", { status: 502 })
      : undefined;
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
