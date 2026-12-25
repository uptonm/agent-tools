import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { type ToolContext, ToolError } from "@agent-tools/internal";
import { t3Code } from "@agent-tools/t3-code";
import {
  type Level,
  NotSure,
  t3CodeChoices,
  t3CodeFindStarted,
  t3CodeLink,
  t3CodeMachine,
  t3CodeResult,
  t3CodeSend,
  t3CodeSignInId,
  t3CodeStart,
  t3CodeStop,
  t3CodeThread,
} from "@agent-tools/t3-code/threads";
import { z } from "zod";

/**
 * Tries the adapter for T3 Code once with a real one. The user approves a
 * sign-in for it, and then it does everything that the adapter can, in one
 * thread and with harmless texts. No test runs this with a real T3 Code, and
 * nobody does without the user.
 *
 *   bun tests/try-t3-code.ts
 *
 * It takes two lines: T3 Code's address, and then the address that the browser
 * was sent to once the user had approved. The sign-in is only in this
 * process's memory. It's ended at T3 Code whatever goes wrong before, and
 * also when this is told to stop. What this says never has the sign-in in it,
 * or anything out of T3 Code but the new thread's link.
 */

export const TITLE = "Agent Tools test, you can delete it";
/** The smallest one that T3 Code has for Claude. */
const MODEL = "claude-haiku-5-5";
/** What the user is asked to pick: the least that can start a thread. */
const LEVEL: Level = "approval-required";

export const FIRST_TEXT =
  "This is a test of how Agent Tools starts a thread. Don't use any tools, and don't read, change or run anything. Answer with this one word: ready";
export const DATA_TEXT =
  'That worked. Now the same with data. Don\'t read, change or run anything. Hand back the word "ready" and the number 7.';
export const LONG_TEXT =
  "This is the last part. Don't use any tools, and don't read, change or run anything. Write the numbers from 1 to 500 in words, one on each line, and leave none out. You'll be stopped in the middle, and that's part of the test.";
export const DATA = z.strictObject({ word: z.string(), number: z.number() });

/** The version that the fake in the tests copies. */
const COPIED = "0.1.17";
const LOOK_EVERY_MS = 2_000;
const MOST_LOOKS = 90;
/** Long enough to be in the middle of the long answer. */
const BEFORE_STOP_MS = 5_000;
const MOST_MS_TO_APPROVE = 30 * 60_000;
const MOST_MS = 10 * 60_000;
const TRIES_TO_END = 5;

export interface Surroundings {
  say(line: string): void;
  /** The next line that the user sent. */
  hear(): Promise<string>;
  wait(ms: number): Promise<unknown>;
  /** Tells it to stop early. It still cleans up then. */
  readonly signal: AbortSignal;
}

/** Something isn't as it should be, in our own words. */
class Failed extends Error {}

/** Nothing that came from outside. */
function reasonOf(error: unknown): string {
  if (error instanceof Failed || error instanceof ToolError) {
    return error.message;
  }
  const kind = error instanceof Error ? error.name : typeof error;
  return kind === "AbortError" || kind === "TimeoutError"
    ? "It was told to stop, or took too long."
    : `Something went wrong that nobody thought of (${kind}).`;
}

function signInOfT3Code() {
  const { connection } = t3Code;
  if (connection?.kind === "oauth") return connection;
  throw new Failed("The adapter has no sign-in.");
}

/** The code in the address that the browser was sent to. Undefined when it's another address. */
function codeIn(sent: string, redirectUri: string, state: string) {
  const url = URL.parse(sent.trim());
  if (!url || url.origin + url.pathname !== redirectUri) return undefined;
  const { searchParams } = url;
  if (searchParams.get("state") !== state) return undefined;
  if (searchParams.has("error")) {
    throw new Failed("It wasn't approved in T3 Code. Nothing was started.");
  }
  const code = searchParams.get("code");
  return code
    ? { code, issuer: searchParams.get("iss") ?? undefined }
    : undefined;
}

/** Lets the user approve, and returns the sign-in with the way to end it. */
async function signIn({ say, hear, signal }: Surroundings) {
  const hearInTime = () => {
    signal.throwIfAborted();
    const { promise, reject } = Promise.withResolvers<never>();
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
    return Promise.race([hear(), promise]);
  };
  const connection = signInOfT3Code();
  say("Send the address of T3 Code.");
  const address = (await hearInTime()).trim();
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  // Nothing listens there. The browser only shows the address, for the user to copy.
  const redirectUri = `http://127.0.0.1:${randomInt(20_000, 60_000)}/callback`;
  const client = { app: {}, settings: { address }, redirectUri };
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const page = await connection.signInPage(client, { state, challenge });
  say(`Pick Supervised and approve: ${page}`);
  say("Send the address of the page that doesn't load, within a minute.");
  let answer = codeIn(await hearInTime(), redirectUri, state);
  while (!answer) {
    say("That's another address. Send the one of the page that doesn't load.");
    answer = codeIn(await hearInTime(), redirectUri, state);
  }
  try {
    const tokens = await connection.exchange(client, { ...answer, verifier });
    const { accessToken } = tokens;
    const context: ToolContext = {
      userId: "try",
      keys: { read: async () => ({ address, accessToken }) },
    };
    return { context, end: () => connection.revoke(client, tokens) };
  } catch (error) {
    say(
      "If T3 Code lists Agent Tools under Settings, Sharing & access, end it there.",
    );
    throw error;
  }
}

/** What was started, to stop it at the end. */
interface Started {
  readonly threads: Set<string>;
  /** Request IDs of starts that nobody knows the end of. */
  readonly unsure: Set<string>;
}

async function tryEverything(
  context: ToolContext,
  { threads, unsure }: Started,
  { say, wait, signal }: Surroundings,
) {
  const signInId = await t3CodeSignInId(context);
  const works = (what: string) => {
    say(`Works: ${what}`);
    signal.throwIfAborted();
  };
  async function until<Found>(
    look: () => Promise<Found | undefined>,
    what: string,
  ): Promise<Found> {
    for (let looks = 0; looks < MOST_LOOKS; looks++) {
      const found = await look();
      if (found !== undefined) return found;
      await wait(LOOK_EVERY_MS);
      signal.throwIfAborted();
    }
    throw new Failed(`${what} took too long.`);
  }

  const machine = await t3CodeMachine(context);
  if (machine.version !== COPIED) {
    say("Look out: this T3 Code has another version than the tests copy.");
  }
  const { highestLevel, providers } = await t3CodeChoices(context, MODEL);
  if (highestLevel !== LEVEL) {
    throw new Failed(
      "More than Supervised was picked in T3 Code. Nothing was started.",
    );
  }
  const provider = providers.find(
    ({ isReady, models }) => isReady && models.some(({ id }) => id === MODEL),
  );
  if (!provider) {
    throw new Failed(`T3 Code can't use ${MODEL} now. Nothing was started.`);
  }
  works("signing in, and reading the machine and its models");

  async function start(requestId: string, level: Level) {
    unsure.add(requestId);
    try {
      const started = await t3CodeStart(context, {
        ...{ signInId, requestId, title: TITLE, text: FIRST_TEXT },
        choice: {
          provider: provider?.id ?? "",
          model: MODEL,
          options: [],
          level,
        },
      });
      threads.add(started.id);
      unsure.delete(requestId);
      return started;
    } catch (error) {
      if (!(error instanceof NotSure)) unsure.delete(requestId);
      throw error;
    }
  }

  const refusal = await start(randomUUID(), "full-access").then(
    () => new Failed("T3 Code gave a thread more than this sign-in may do."),
    (error: unknown) => error,
  );
  if (!(refusal instanceof ToolError && refusal.code === "not_allowed")) {
    throw refusal;
  }
  works("T3 Code refuses a thread with Full access");

  const requestId = randomUUID();
  const { id } = await start(requestId, LEVEL);
  say(`The thread: ${t3CodeLink(machine.id, id)}`);
  const again = await start(requestId, LEVEL);
  const found = await t3CodeFindStarted(context, { signInId, requestId });
  if (again.id !== id || found?.id !== id) {
    throw new Failed("The same start, sent twice, isn't one thread.");
  }
  works("one thread, though the start was sent twice");

  const read = () => t3CodeThread(context, id);
  /** Reads it once nothing runs in it any more. */
  const settled = () =>
    until(async () => {
      const thread = await read();
      const isBusy = thread.state === "works" || thread.state === "new";
      return isBusy ? undefined : thread;
    }, "The answer");
  async function done() {
    const thread = await settled();
    if (thread.state === "done") return thread;
    throw new Failed(`The thread should be done, and it's "${thread.state}".`);
  }

  const first = await done();
  const isAsAsked =
    first.level === LEVEL &&
    first.model === MODEL &&
    first.content.title === TITLE;
  if (!isAsAsked) {
    throw new Failed("The thread has another title, model or access.");
  }
  const words = first.content.lastWords?.text ?? "";
  if (!/^\W*ready\W*$/i.test(words)) {
    throw new Failed("The last words aren't the word that was asked for.");
  }
  works("reading how it's doing, and its last words");

  const message = {
    ...{ signInId, requestId: randomUUID(), threadId: id, level: LEVEL },
    ...({ text: DATA_TEXT, when: "next", result: DATA } as const),
  };
  const { run } = await t3CodeSend(context, message);
  if ((await t3CodeSend(context, message)).run !== run) {
    throw new Failed("The same message, sent twice, isn't one message.");
  }
  await done();
  const data = await t3CodeResult(context, { threadId: id, run }, DATA);
  if (data?.word !== "ready" || data.number !== 7) {
    throw new Failed("The data didn't come back as it was asked for.");
  }
  works("writing to it once, and getting data back");

  await t3CodeSend(context, {
    ...{ signInId, requestId: randomUUID(), threadId: id, level: LEVEL },
    ...{ text: LONG_TEXT, when: "now" },
  });
  await until(
    async () => (await read()).state === "works" || undefined,
    "The long answer",
  );
  await wait(BEFORE_STOP_MS);
  const stop = { requestId: randomUUID(), threadId: id };
  const { wasWorking } = await t3CodeStop(context, stop);
  if (!wasWorking) {
    throw new Failed("The long answer was done before it could be stopped.");
  }
  const { state } = await settled();
  if (state !== "stopped") {
    throw new Failed(`The thread should be stopped, and it's "${state}".`);
  }
  works("stopping it in the middle of an answer");
}

/** Stops what may still run. Says whether it's sure. */
async function stopAll(
  context: ToolContext,
  { threads, unsure }: Started,
): Promise<boolean> {
  let isSure = true;
  for (const requestId of unsure) {
    try {
      const signInId = await t3CodeSignInId(context);
      const start = { signInId, requestId };
      const found = await t3CodeFindStarted(context, start);
      if (found) threads.add(found.id);
      else isSure = false;
    } catch {
      isSure = false;
    }
  }
  for (const threadId of threads) {
    try {
      await t3CodeStop(context, { requestId: randomUUID(), threadId });
    } catch {
      isSure = false;
    }
  }
  return isSure;
}

/** T3 Code says yes to ending any sign-in, so this asks for something with it. */
const hasEnded = (context: ToolContext) =>
  t3CodeMachine(context).then(
    () => false,
    (error) => error instanceof ToolError && error.code === "unauthorized",
  );

const within = (surroundings: Surroundings, ms: number): Surroundings => ({
  ...surroundings,
  signal: AbortSignal.any([surroundings.signal, AbortSignal.timeout(ms)]),
});

/** Returns whether all of it worked, and nothing is left but the thread. */
export async function tryT3Code(surroundings: Surroundings): Promise<boolean> {
  const { say, wait } = surroundings;
  const started: Started = { threads: new Set(), unsure: new Set() };
  let signedIn: Awaited<ReturnType<typeof signIn>>;
  try {
    signedIn = await signIn(within(surroundings, MOST_MS_TO_APPROVE));
  } catch (error) {
    say(`Failed: ${reasonOf(error)}`);
    return false;
  }
  const { context, end } = signedIn;
  let isFine = false;
  try {
    await tryEverything(context, started, within(surroundings, MOST_MS));
    isFine = true;
  } catch (error) {
    say(`Failed: ${reasonOf(error)}`);
  }
  // From here on nothing throws, and nothing looks at the signal.
  if (!(await stopAll(context, started))) {
    isFine = false;
    say(
      `Nobody knows whether everything was stopped. Look in T3 Code for "${TITLE}".`,
    );
  }
  for (let tries = 1; tries <= TRIES_TO_END; tries++) {
    await end().catch(() => {});
    if (await hasEnded(context)) {
      say("Works: the sign-in has ended, and T3 Code doesn't take it any more");
      return isFine;
    }
    await wait(tries * LOOK_EVERY_MS);
  }
  say(
    "THE SIGN-IN MAY STILL WORK. End it in T3 Code: Settings, Sharing & access, Agent Tools.",
  );
  return false;
}

if (import.meta.main) {
  const stop = new AbortController();
  for (const name of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(name, () => stop.abort());
  }
  const lines = console[Symbol.asyncIterator]();
  const isFine = await tryT3Code({
    say: (line) => console.log(line),
    hear: async () => {
      const { value, done } = await lines.next();
      if (done) throw new Failed("Nothing more was sent.");
      return value;
    },
    wait: Bun.sleep,
    signal: stop.signal,
  });
  process.exit(isFine ? 0 : 1);
}
