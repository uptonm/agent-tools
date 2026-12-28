import { randomUUID } from "node:crypto";
import { seal } from "@agent-tools/internal";
import { REVIEW_SENT_BACK } from "../../../apps/mcp/queue/routing";
import {
  MERGE_YOURSELF,
  PLAN_PAUSED,
  READ_TWICE,
  RUN_ASKS,
  WORKER_UPDATE,
} from "../../../apps/mcp/queue/runs";
import { foundByEach, stamp } from "../../../apps/mcp/queue/text";
import { OWNER } from "../../../tests/fake-clerk";
import { ENVIRONMENT } from "../../../tests/fake-t3-code-data";
import { ASSISTANT, ago, insert, type Place, id as sampleId } from "./data";

/** An invented commit. */
const COMMIT = "4be1d0c27f6a95e83b21c04d7a9f5e6832d1b0ca";
export const GROK_OPUS = "grok-build/claude-opus-5-6";
export const BUILD_MACHINE = {
  environmentId: sampleId(93),
  label: "Build workstation",
};
export const DEV_MACHINE = {
  environmentId: sampleId(94),
  label: "Development VM",
};

/** An issue that the owner said yes to, and that has had a run. */
export interface Started {
  /** Linear's ID, and its name. */
  id: string;
  name: string;
  /** Which text the yes is for. */
  version: string;
}

interface Run {
  id: string;
  /** Linear's ID, and its name. */
  issueId: string;
  task: string;
  version: string;
  state: string;
  asked: string;
  [column: string]: unknown;
}

/**
 * What the queue asks the owner on the way to a merge: a pull request that two
 * readers didn't find right, a plan that's paused after a merge, and a merge
 * that's theirs. No runner has ever seen these runs, so they're only rows.
 */
export async function addRuns(
  place: Place,
  plan: string,
  issues: readonly Started[],
  /** Linear's ID of a project that's finished and not in the queue. */
  finished: string,
  completed: Pick<Started, "id" | "name">,
) {
  const { database, stack } = place;
  const { rows } = await database.query(
    "select 1 from information_schema.columns where table_schema = 'public' and table_name = 'runs' and column_name = 'reads'",
  );
  // A version from before the second reader has none of these questions.
  if (rows.length === 0) return;
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");

  const add = async ({ asked, question, report, text, ...run }: Run) => {
    const sealed = (what: string, words: unknown) =>
      typeof words === "string"
        ? seal(key, `${OWNER}/run/${run.id}/${what}`, words)
        : null;
    const { issueId, id, reads, ...rest } = run;
    await insert(place, "runs", [
      {
        ...{ user_id: OWNER, plan, attempt: 1, model: "opus" },
        ...{ id, issue_id: issueId, reads: reads as string | undefined },
        worker_run: randomUUID(),
        encrypted_text: sealed("text", text ?? run.task),
        encrypted_question: sealed("question", question),
        encrypted_report: sealed("report", report),
        ...{ created_at: ago(asked), started_at: ago(asked) },
        ...(rest as Record<string, string>),
      },
    ]);
  };

  /** Puts one of them in front of the owner, or leaves its example receipt. */
  const ask = async (
    kind: string,
    about: string,
    title: string,
    receipt?: Record<string, unknown>,
  ) => {
    const id = randomUUID();
    const label = `${OWNER}/decision/${id}/${kind}/${about}/title`;
    await insert(place, "decisions", [
      {
        ...{ id, user_id: OWNER, kind, about, status: "waiting" },
        encrypted_title: seal(key, label, title),
        ...{ created_at: ago("5 minutes"), changed_at: ago("5 minutes") },
        ...(receipt && {
          status: "done",
          answer: "no",
          encrypted_words: seal(
            key,
            label.replace(/title$/u, "words"),
            "Keep the old address as a redirect.",
          ),
          encrypted_version: seal(
            key,
            label.replace(/title$/u, "version"),
            "sample-answer",
          ),
          encrypted_context: seal(
            key,
            label.replace(/title$/u, "context"),
            JSON.stringify(receipt),
          ),
        }),
      },
    ]);
  };

  const [pictures, search, checks, browser, links, helpRedirect] = issues;
  if (!pictures || !search || !checks || !browser || !links || !helpRedirect)
    throw new Error("Six issues, please.");
  const about = ({ id: issueId, name: task, version }: Started) => ({
    ...{ id: randomUUID(), issueId, task, version },
  });
  await insert(
    place,
    "tasks",
    issues.map(({ id, version }) => ({
      ...{ user_id: OWNER, issue_id: id, version, plan },
      // Match the millisecond precision of the queue’s approval timestamp.
      approved_at: new Date(Date.now() - 6 * 60 * 60 * 1000),
    })),
  );
  const pull = (number: number) => `https://github.com/acme/web/pull/${number}`;

  const read = about(pictures);
  const wrongs = [
    "The start page still loads the big pictures on phones: `srcset` is only set for the first one.",
    "All of them have a `srcset` now, but two pictures lost their description for screen readers.",
  ];
  await add({
    ...{ ...read, state: "asks", asked: "3 hours", pull_request: pull(41) },
    model: "claudeAgent/claude-sonnet-5-6",
    routing: {
      difficulty: "Standard",
      risk: "Routine",
      raisedByScan: false,
      choice: {
        pool: "Standard",
        model: "claudeAgent/claude-sonnet-5-6",
        effort: "medium",
        family: "claude",
        reason: "order",
      },
    },
    last_words: READ_TWICE,
    question: foundByEach(wrongs.map((report) => ({ report }))),
  });
  for (const [index, report] of wrongs.entries()) {
    await add({
      ...{ ...about(pictures), state: "failed", reads: read.id, report },
      ...{ model: "codex/gpt-6.2-sol", commit: COMMIT, pull_request: pull(41) },
      routing: {
        difficulty: "Standard",
        risk: "Routine",
        raisedByScan: false,
        choice: {
          pool: "Routine",
          model: "codex/gpt-6.2-sol",
          effort: "medium",
          family: "codex",
          reason: "headroom",
        },
      },
      asked: `${2 - index} hours`,
      ended_at: ago(`${110 - index * 60} minutes`),
      told_at: ago(`${110 - index * 60} minutes`),
      last_words: REVIEW_SENT_BACK,
    });
  }
  await ask(READ_TWICE, read.id, `${read.task} was read twice`);

  const merged = about(search);
  await add({
    ...{ ...merged, state: "failed", asked: "5 hours", commit: COMMIT },
    ...{ pull_request: pull(38), stops: "taken back" },
    ended_at: ago("30 minutes"),
  });
  await ask(PLAN_PAUSED, merged.id, `${merged.task}: the checks failed`);

  const theirs = about(checks);
  await add({
    ...{ ...theirs, state: "merging", asked: "50 minutes", commit: COMMIT },
    pull_request: pull(42),
    ...{ last_words: stamp(MERGE_YOURSELF, COMMIT), heard_at: ago("1 minute") },
  });
  await ask(MERGE_YOURSELF, theirs.id, `${theirs.task}: yours to merge`);

  const author = about(browser);
  const browserTask = {
    difficulty: "Hard",
    risk: "Routine",
    raisedByScan: false,
  };
  await add({
    ...author,
    state: "read",
    asked: "20 minutes",
    model: GROK_OPUS,
    routing: {
      ...browserTask,
      choice: {
        pool: "Hard",
        model: GROK_OPUS,
        family: "claude",
        effort: "medium",
        reason: "headroom",
      },
    },
    commit: COMMIT,
    pull_request: pull(43),
  });
  await add({
    ...about(browser),
    state: "works",
    worker_run: `${BUILD_MACHINE.environmentId}/sample-reader`,
    text: `${browser.name} Check browser support`,
    reads: author.id,
    model: "codex/gpt-6.2-sol",
    routing: {
      ...browserTask,
      choice: {
        pool: "Routine",
        model: "codex/gpt-6.2-sol",
        family: "codex",
        effort: "medium",
        reason: "headroom",
      },
    },
    asked: "5 minutes",
    commit: COMMIT,
    pull_request: pull(43),
  });

  const watched = about(links);
  const progress =
    "The pull request is open. T3 Code will wake me when the checks finish.";
  const { rowCount } = await database.query(
    "select 1 from information_schema.columns where table_name = 'decisions' and column_name = 'encrypted_context'",
  );
  if (rowCount) {
    const question = [
      "Should the old help page redirect or stay online for a week?",
      "The new help page is ready. Old links still lead there from onboarding emails. I recommend a redirect so readers reach the current guide. We can remove the redirect if we need to restore the old page.",
      "Options:\n- Keep the old address as a redirect.\n- Keep both pages for one week.",
    ].join("\n\n");
    const example = about(helpRedirect);
    const model = "grokBuild/claude-opus";
    const taskText = `${example.task} Move help links to the new guide.`;
    await add({
      ...example,
      state: "asks",
      worker_run: `${ENVIRONMENT}/sample-question`,
      asked: "8 minutes",
      model,
      question,
      text: taskText,
      last_words: RUN_ASKS,
    });
    const questionTitle = `${example.task} waits for your answer`;
    await ask(RUN_ASKS, example.id, questionTitle);
    await ask(RUN_ASKS, example.id, questionTitle, {
      title: questionTitle,
      version: "sample-answer",
      details: {
        task: example.task,
        taskText,
        tries: [{ model, words: question }],
      },
    });
    const version = stamp(watched.id, "sample-watch");
    await add({
      ...watched,
      state: "works",
      agent_id: ASSISTANT,
      worker_run: `${ENVIRONMENT}/three`,
      model: GROK_OPUS,
      text: `${watched.task} Check onboarding links`,
      asked: "20 minutes",
      report: progress,
      worker_turn: { kind: "watching", id: "sample-watch" },
    });
    const id = randomUUID();
    const label = `${OWNER}/decision/${id}/${WORKER_UPDATE}/${watched.id}`;
    const title = `${watched.task} worker update`;
    await insert(place, "decisions", [
      {
        id,
        user_id: OWNER,
        kind: WORKER_UPDATE,
        about: watched.id,
        status: "recorded",
        encrypted_title: seal(key, `${label}/title`, title),
        encrypted_context: seal(
          key,
          `${label}/context`,
          JSON.stringify({
            title,
            version,
            details: {
              task: watched.task,
              tries: [{ model: "opus", words: progress }],
            },
          }),
        ),
        created_at: ago("10 minutes"),
        changed_at: ago("10 minutes"),
      },
    ]);
  } else {
    await add({
      ...watched,
      state: "asks",
      asked: "20 minutes",
      question: progress,
    });
    await ask(RUN_ASKS, watched.id, `Question: ${watched.task}`);
  }

  // What the card "Queue" says about a model and a plan: the first model ran
  // out of usage on a task, and the next one finished it. Linear has that
  // issue as done, so only its runs are here.
  const done = {
    ...{ issueId: completed.id, task: completed.name, version: "done" },
    pull_request: pull(36),
  };
  await add({
    ...{ ...done, id: randomUUID(), state: "stopped", asked: "2 hours" },
    worker_run: `${DEV_MACHINE.environmentId}/sample-phone-first`,
    model: "claudeAgent/claude-opus-5-6",
    ended_at: ago("100 minutes"),
    // In the afternoon of the day that the pictures show.
    model_back_at: ago("-4 hours 40 minutes"),
  });
  await add({
    ...{ ...done, id: randomUUID(), state: "done", asked: "100 minutes" },
    worker_run: `${BUILD_MACHINE.environmentId}/sample-phone-retry`,
    ...{ attempt: 2, model: GROK_OPUS, commit: COMMIT },
    ended_at: ago("40 minutes"),
  });

  // A plan that's finished and has left the queue. Linear has no open issue
  // of it, so only its runs are here, and Tasks shows it in one line.
  for (const [index, ended] of ["47 hours", "23 hours", "5 hours"].entries()) {
    await add({
      ...{ id: randomUUID(), issueId: randomUUID(), task: `ENG-${90 + index}` },
      ...{ version: "done", state: "done", asked: "3 days", plan: finished },
      ...{ commit: COMMIT, pull_request: pull(30 + index) },
      ended_at: ago(ended),
    });
  }
}
