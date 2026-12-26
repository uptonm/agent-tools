import { afterEach, expect, test } from "bun:test";
import { t3CodeWorkers } from "@agent-tools/t3-code/workers";
import { NotSure, type Workers } from "../apps/mcp/workers/workers";
import { startFakeT3Code, T3_CODE_ADDRESS } from "./fake-t3-code";
import { type Now, pretendWorkers } from "./pretend-workers";

/**
 * What every kind of workers has to do, whatever runs them. The same tests go
 * through T3 Code and through the pretend ones, so the queue can be tested
 * against those, and another kind only has to pass this.
 */

interface Kind {
  readonly workers: Workers;
  /** The texts that each worker got, the first one from its start. */
  texts(): string[][];
  set(run: string, now: Now): void;
  /** It isn't there any more. */
  remove(run: string): void;
  /** Does what it's asked, and then nobody hears of it. */
  loseAnswers(does: boolean): void;
  stop(): unknown;
}

function pretend(): Kind {
  const { state, workers, set } = pretendWorkers();
  return {
    ...{ workers, set },
    texts: () =>
      [...state.runs.values()].map(({ job, written }) => [
        job.text,
        ...written,
      ]),
    remove: (run) => void state.runs.delete(run),
    loseAnswers(does) {
      state.losesAnswers = does;
    },
    stop() {},
  };
}

function t3Code(): Kind {
  const fake = startFakeT3Code();
  const { state } = fake;
  const before = state.threads.length;
  const values = { address: T3_CODE_ADDRESS, accessToken: fake.signIn() };
  const threadOf = (run: string) => {
    const found = state.threads.find(({ id }) => run.endsWith(`/${id}`));
    if (!found) throw new Error("There's no such thread.");
    return found;
  };
  const STATUS = {
    ...{ works: "running", asks: "running", done: "completed" },
    ...{ failed: "failed", stopped: "interrupted", gone: "" },
    "out-of-usage": "failed",
  };
  return {
    workers: t3CodeWorkers({
      userId: "user_owner",
      keys: { read: async () => values },
    }),
    texts: () =>
      state.threads
        .slice(before)
        .map(({ items }) =>
          items
            .filter(({ type }) => type === "user_message")
            .map(({ text }) => text),
        ),
    set(run, { state, lastMessage, backAt }) {
      const thread = threadOf(run);
      const turn = thread.runs.at(-1) ?? "run-1";
      thread.status = STATUS[state];
      thread.pendingRequests = state === "asks" ? 1 : 0;
      thread.items = thread.items.filter(
        ({ type }) => type !== "system_notice",
      );
      if (lastMessage) {
        thread.items.push({
          type: "assistant_message",
          text: lastMessage,
          run: turn,
        });
      }
      if (state === "out-of-usage") {
        const at = new Date((backAt?.getTime() ?? 0) - 2 * 60 * 60_000);
        const rest = backAt ? " in 2h" : "";
        const text = `Claude usage limit reached. This turn is paused until the 5-hour limit resets${rest}.`;
        thread.items.push({
          ...{ type: "system_notice", text, at: at.toISOString() },
          run: turn,
        });
      }
    },
    remove: (run) =>
      void state.threads.splice(state.threads.indexOf(threadOf(run)), 1),
    loseAnswers(does) {
      state.losesAnswers = does;
    },
    async stop() {
      expect(fake.elsewhere).toEqual([]);
      await fake.stop();
    },
  };
}

let kind: Kind | undefined;
afterEach(() => kind?.stop());

const both = test.each([
  ["T3 Code", t3Code],
  ["pretend workers", pretend],
] as const);

const TEXT = "UPT-7: Fix the typo\n\nIt says “teh”.";

async function jobFor({ models }: Workers, requestId = "start-1") {
  const [model] = await models();
  return { requestId, text: TEXT, model: model?.id ?? "" };
}

both("%s: a start gives one worker, however often it's sent", async (_, of) => {
  kind = of();
  const { workers } = kind;
  const job = await jobFor(workers);
  const run = await workers.start(job);
  expect(await workers.start(job)).toBe(run);
  expect(kind.texts()).toEqual([[TEXT]]);

  const other = await workers.start({ ...job, requestId: "start-2" });
  expect(other).not.toBe(run);
  expect(kind.texts()).toEqual([[TEXT], [TEXT]]);
});

both(
  "%s: says when an answer got lost, and finds the worker again",
  async (_, of) => {
    kind = of();
    const { workers } = kind;
    const job = await jobFor(workers);
    kind.loseAnswers(true);
    await expect(workers.start(job)).rejects.toBeInstanceOf(NotSure);
    kind.loseAnswers(false);
    const run = await workers.start(job);
    expect(kind.texts()).toHaveLength(1);

    kind.loseAnswers(true);
    await expect(workers.write(run, "And the footer?")).rejects.toBeInstanceOf(
      NotSure,
    );
    await expect(workers.stop(run)).rejects.toBeInstanceOf(NotSure);
    kind.loseAnswers(false);
    // Looking says what came of it.
    expect(await workers.look(run)).toHaveProperty("state", "stopped");
  },
);

both(
  "%s: a start with a model that isn't there makes no worker",
  async (_, of) => {
    kind = of();
    const { workers } = kind;
    const start = workers.start({ ...(await jobFor(workers)), model: "none" });
    const error = await start.catch((thrown) => thrown);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(NotSure);
    expect(kind.texts()).toEqual([]);
  },
);

both(
  "%s: says whose each model is, and how hard it can think",
  async (_, of) => {
    kind = of();
    const models = await kind.workers.models();
    expect(models.length).toBeGreaterThan(0);
    for (const model of models) {
      expect(model).toEqual({
        ...{ id: expect.any(String), name: expect.any(String) },
        ...{ provider: expect.any(String), efforts: expect.any(Array) },
      });
    }
  },
);

both("%s: says how a worker is doing", async (runner, of) => {
  kind = of();
  const { workers } = kind;
  const run = await workers.start(await jobFor(workers));
  const { link, ...now } = await workers.look(run);
  const turn = runner === "T3 Code" ? now.turn : undefined;
  if (runner === "T3 Code") expect(turn).toEqual(expect.any(String));
  expect(now).toEqual({ state: "works", ...(turn && { turn }) });
  expect(link).toStartWith("https://");

  const said = { lastMessage: "Fixed. The pull request is open." };
  const states: Now[] = [
    { state: "asks", ...said },
    { state: "done", ...said },
    { state: "failed", ...said },
    { state: "stopped", ...said },
    { state: "out-of-usage", ...said },
    { state: "out-of-usage", ...said, backAt: new Date("2026-12-25T03:00Z") },
  ];
  for (const expected of states) {
    kind.set(run, expected);
    const metadata = turn
      ? {
          messageTurn: turn,
          ...(expected.state !== "asks" &&
            expected.state !== "out-of-usage" && { turn }),
          ...(expected.state === "done" && {
            earlierMessages: [said.lastMessage],
          }),
        }
      : {};
    expect(await workers.look(run)).toEqual({ ...expected, ...metadata, link });
  }
});

both(
  "%s: a worker that has ended goes on when it's written to",
  async (_, of) => {
    kind = of();
    const { workers } = kind;
    const run = await workers.start(await jobFor(workers));
    for (const state of ["done", "out-of-usage", "stopped"] as const) {
      kind.set(run, { state });
      const turn = await workers.write(run, `After ${state}.`);
      expect(await workers.look(run)).toMatchObject({ state: "works", turn });
    }
    expect(kind.texts()).toEqual([
      [TEXT, "After done.", "After out-of-usage.", "After stopped."],
    ]);
  },
);

both("%s: stops a worker, and stopping again does no harm", async (_, of) => {
  kind = of();
  const { workers } = kind;
  const run = await workers.start(await jobFor(workers));
  await workers.stop(run);
  await workers.stop(run);
  expect(await workers.look(run)).toHaveProperty("state", "stopped");
  // One that was done stays done.
  kind.set(run, { state: "done" });
  await workers.stop(run);
  expect(await workers.look(run)).toHaveProperty("state", "done");
});

both("%s: says when a worker is gone", async (_, of) => {
  kind = of();
  const { workers } = kind;
  const run = await workers.start(await jobFor(workers));
  kind.remove(run);
  expect(await workers.look(run)).toEqual({
    ...{ state: "gone", link: expect.any(String) },
  });
  await workers.stop(run);
  const error = await workers.write(run, "Hello?").catch((thrown) => thrown);
  expect(error).toBeInstanceOf(Error);
  expect(error).not.toBeInstanceOf(NotSure);
});
