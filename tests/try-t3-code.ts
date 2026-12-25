import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { type ToolContext, ToolError } from "@agent-tools/internal";
import { t3Code } from "@agent-tools/t3-code";
import { t3CodeWorkers } from "@agent-tools/t3-code/workers";
import { type Job, NotSure, type Workers } from "../apps/mcp/workers/workers";

/**
 * Tries the adapter for T3 Code once with a real one. The user approves a
 * sign-in for it, and then it starts two workers with harmless texts, writes to
 * one and stops it. A third one looks for our CLI from Codex. No test runs this
 * with a real T3 Code, and nobody does without the user.
 *
 *   bun tests/try-t3-code.ts
 *
 * It takes two lines: T3 Code's address, and then the address that the browser
 * was sent to once the user had approved. The sign-in is only in this
 * process's memory. It's ended at T3 Code whatever goes wrong before, and
 * also when this is told to stop. What this says never has the sign-in in it,
 * or anything out of T3 Code but the new threads' links.
 */

export const TITLE = "Agent Tools test, you can delete it";
/** The smallest one that T3 Code has for Claude. */
const MODEL = "claudeAgent/claude-haiku-5-5";
/** What the user is asked to pick: the least that can start a thread. */
const PICK = "Supervised";
const REPO = "github.com/uptonm/agent-tools";

/** The first line is the thread's name. */
export const FIRST_TEXT = `${TITLE}

This is a test of how Agent Tools starts a thread. Don't use any tools, and don't read, change or run anything. Answer with this one word: ready`;
export const SECOND_TEXT =
  "That worked. Answer once more, with this one word: again";
export const LONG_TEXT =
  "This is the last part. Don't use any tools, and don't read, change or run anything. Write the numbers from 1 to 500 in words, one on each line, and leave none out. You'll be stopped in the middle, and that's part of the test.";

export const CODEX_TEXT = `${TITLE}

This is a test of whether you find the command of Agent Tools. Run this one command and nothing else: command -v agent-tools
Then answer with only the line that it printed. If it printed nothing, answer with this one word: missing`;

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
  readonly runs: Set<string>;
  /** Starts that nobody knows the end of. */
  readonly unsure: Set<Job>;
}

async function tryEverything(
  context: ToolContext,
  { runs, unsure }: Started,
  { say, wait, signal }: Surroundings,
) {
  const workers: Workers = t3CodeWorkers(context);
  const works = (what: string) => {
    say(`Works: ${what}`);
    signal.throwIfAborted();
  };

  const status = await t3Code.status(context);
  if (status.version !== COPIED) {
    say("Look out: this T3 Code has another version than the tests copy.");
  }
  if (status["highest access"] !== PICK) {
    throw new Failed(
      `${status["highest access"]} was picked in T3 Code, and not ${PICK}. Nothing was started.`,
    );
  }
  if (!(await workers.models()).some(({ id }) => id === MODEL)) {
    throw new Failed(`T3 Code can't use ${MODEL} now. Nothing was started.`);
  }
  works("signing in, and reading the machine and its models");

  async function start(job: Job) {
    unsure.add(job);
    try {
      const run = await workers.start(job);
      runs.add(run);
      unsure.delete(job);
      return run;
    } catch (error) {
      if (!(error instanceof NotSure)) unsure.delete(job);
      throw error;
    }
  }
  /** Looks until it doesn't work any more, or until the user has answered it too. */
  async function end(run: string, isAnswered = false) {
    for (let looks = 0; looks < MOST_LOOKS; looks++) {
      const now = await workers.look(run);
      const goesOn = now.state === "asks" && isAnswered;
      if (now.state !== "works" && !goesOn) return now;
      await wait(LOOK_EVERY_MS);
      signal.throwIfAborted();
    }
    throw new Failed("The answer took too long.");
  }
  async function says(run: string, word: string) {
    const { state, lastMessage = "" } = await end(run);
    if (state !== "done") {
      throw new Failed(`The thread should be done, and it's "${state}".`);
    }
    if (lastMessage.replace(/\W/g, "").toLowerCase() !== word) {
      throw new Failed(`Its last message isn't the word "${word}".`);
    }
  }

  const job = { requestId: randomUUID(), text: FIRST_TEXT, model: MODEL };
  const run = await start(job);
  say(`The thread: ${(await workers.look(run)).link}`);
  if ((await start(job)) !== run) {
    throw new Failed("The same start, sent twice, isn't one thread.");
  }
  works("one thread, though the start was sent twice");
  await says(run, "ready");
  works("seeing that it's done, and its last message");

  await workers.write(run, SECOND_TEXT);
  await says(run, "again");
  works("writing to it");

  await workers.write(run, LONG_TEXT);
  await wait(BEFORE_STOP_MS);
  await workers.stop(run);
  const { state } = await end(run);
  if (state !== "stopped") {
    throw new Failed(`The thread should be stopped, and it's "${state}".`);
  }
  works("stopping it in the middle of an answer");

  const requestId = randomUUID();
  const inRepo = await start({ ...job, requestId, repo: REPO });
  say(`The thread in a repo: ${(await workers.look(inRepo)).link}`);
  await says(inRepo, "ready");
  works("starting one in a repo");

  /** Says whether a worker in Codex finds our CLI. That's no part of the adapter, so the try can't fail by it. */
  async function lookInCodex() {
    const models = await workers.models();
    const model = models.find(({ id }) => id.startsWith("codex/"))?.id;
    if (!model) throw new Failed("T3 Code can't use Codex now.");
    const requestId = randomUUID();
    const run = await start({ requestId, text: CODEX_TEXT, model, repo: REPO });
    say(`The thread in Codex: ${(await workers.look(run)).link}`);
    let now = await end(run);
    if (now.state === "asks") {
      say("It asks first. Approve there, if it's only: command -v agent-tools");
      now = await end(run, true);
    }
    if (now.state !== "done") {
      throw new Failed(`The thread should be done, and it's "${now.state}".`);
    }
    const isFound = /^`?\/\S+\/agent-tools`?$/.test(
      now.lastMessage?.trim() ?? "",
    );
    say(
      isFound
        ? "Works: Codex finds agent-tools"
        : "Look out: Codex didn't find agent-tools. Its thread says more.",
    );
  }
  await lookInCodex().catch((error) => {
    signal.throwIfAborted();
    say(
      `Look out: nobody knows whether Codex finds agent-tools. ${reasonOf(error)}`,
    );
  });
}

/** Stops what may still run. Says whether it's sure. */
async function stopAll(
  context: ToolContext,
  { runs, unsure }: Started,
): Promise<boolean> {
  const workers: Workers = t3CodeWorkers(context);
  let isSure = true;
  const sure = async (step: Promise<unknown>) => {
    await step.catch(() => {
      isSure = false;
    });
  };
  for (const job of unsure) {
    // The same start again gives the thread that it made, or makes it now.
    await sure(workers.start(job).then((run) => runs.add(run)));
  }
  for (const run of runs) await sure(workers.stop(run));
  return isSure;
}

/** T3 Code says yes to ending any sign-in, so this asks for something with it. */
const hasEnded = (context: ToolContext) =>
  t3Code.status(context).then(
    () => false,
    (error) => error instanceof ToolError && error.code === "unauthorized",
  );

const within = (surroundings: Surroundings, ms: number): Surroundings => ({
  ...surroundings,
  signal: AbortSignal.any([surroundings.signal, AbortSignal.timeout(ms)]),
});

/** Returns whether all of it worked, and nothing is left but the threads. */
export async function tryT3Code(surroundings: Surroundings): Promise<boolean> {
  const { say, wait } = surroundings;
  const started: Started = { runs: new Set(), unsure: new Set() };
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
