import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { seal, unseal } from "@agent-tools/internal";
import { Pool } from "pg";
import type { PlanIssue } from "../apps/mcp/queue/linear";
import { textFor } from "../apps/mcp/queue/text";
import { createClients } from "./clients";
import { OWNER } from "./fake-clerk";
import { changed, commits, prs } from "./fake-github-data";
import { PERMISSIONS } from "./fake-github-server";
import { issues, projects } from "./fake-linear-data";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { type LocalStack, startLocalStack } from "./local-stack";
import { switchAllOn } from "./switch-repos-on";

// A worker reports with the CLI on its machine, and its text gives it the
// whole command. So the commands in that text are run here as they stand, with
// the compiled CLI against the production build of the site.

const [launch] = projects;
const task = issues.find(({ project }) => project?.id === launch?.id);
if (!launch || !task) throw new Error("The fake has these.");
const PICKED = {
  id: launch.id,
  name: "Launch",
  repo: "github.com/octo/widgets",
};
const RUN = randomUUID();
const label = (what: string) => `${OWNER}/run/${RUN}/${what}`;

let stack: LocalStack;
let database: Pool;
let machine: Awaited<
  ReturnType<Awaited<ReturnType<typeof createClients>>["createSignedInMachine"]>
>;
let key: Buffer;
let text: string;

beforeAll(async () => {
  stack = await startLocalStack();
  // A report with a pull request asks GitHub where that goes.
  const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
  app.isInstalled = true;
  const github = { appId: String(app.id), privateKey: pem };
  await stack.deploy({ linear: LINEAR_APP, github });
  const clients = await createClients(stack);
  database = new Pool({ connectionString: stack.databaseUrl });
  const browser = clients.createBrowser(OWNER);
  await clients.pressConnect(browser, "GitHub");
  await switchAllOn(database, OWNER);
  await clients.connectLinear(browser);
  machine = await clients.createSignedInMachine();
  key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  // A run that works, as the queue would have saved it.
  const issue = { ...task, description: "Oil it." } as unknown as PlanIssue;
  text = textFor(issue, PICKED, RUN, undefined, undefined);
  await database.query(
    "insert into queue_settings (user_id, workers, models, projects) values ($1, 2, '[]', $2)",
    [OWNER, JSON.stringify([PICKED])],
  );
  await database.query(
    "insert into tasks (user_id, issue_id, version, plan, approved_at) values ($1, $2, 'v', $3, now())",
    [OWNER, task.id, launch.id],
  );
  await database.query(
    `insert into runs (id, user_id, issue_id, task, plan, attempt, model, worker_run, state, encrypted_text, version, started_at)
     values ($1, $2, $3, $4, $5, 1, 'big', 'there', 'works', $6, 'v', now())`,
    [
      ...[RUN, OWNER, task.id, task.identifier, launch.id],
      seal(key, label("text"), text),
    ],
  );
}, 180_000);

afterAll(async () => {
  await database?.end();
  await stack?.stop();
}, 20_000);

/** The command that the worker's text gives for this, as a shell would split it. */
function commandFor(what: string): string[] {
  const line = text.split("\n").find((each) => each.startsWith(`${what}: `));
  const [, command = ""] = line?.split(": agent-tools ") ?? [];
  return Array.from(command.matchAll(/"([^"]*)"|(\S+)/g), (part) =>
    (part[1] ?? part[2] ?? "").replace("NUMBER", "4"),
  );
}

async function row() {
  const { rows } = await database.query(
    "select state, pull_request, encrypted_question, encrypted_report from runs where id = $1",
    [RUN],
  );
  return rows[0];
}

/** Runs it with these words piped in, and puts the run back to work. */
async function say(what: string, words: string) {
  const argv = commandFor(what);
  expect(argv.slice(0, 4)).toEqual([
    ...["tasks", what.startsWith("Work") ? "add-task" : "report"],
    ...["--run", RUN],
  ]);
  const { stdout, stderr, exitCode } = await machine.runWithInput(
    words,
    ...argv,
  );
  if (exitCode !== 0) throw new Error(stderr || stdout);
  const after = await row();
  await database.query(
    "update runs set state = 'works', ended_at = null where id = $1",
    [RUN],
  );
  return { said: JSON.parse(stdout), ...after };
}

test("the commands in a worker's text are the CLI's own, with words on several lines", async () => {
  const words = 'Blue or green?\n\nThe "old" one was:\n  - red\n';
  const asked = await say("You need the owner's answer", words);
  expect(asked.state).toBe("asks");
  expect(unseal(key, label("question"), asked.encrypted_question)).toBe(
    words.trim(),
  );

  const added = await say(
    "Work that belongs to this plan and not to this task",
    "Oil the hinge.\n\nWith the good oil.",
  );
  expect(added.said).toMatchObject({
    next: "It waits for the owner's yes.",
  });
  const made = await machine.run(
    ...["linear", "get-issue", "--issue", added.said.task],
  );
  expect(JSON.parse(made.stdout).issue).toMatchObject({
    ...{
      title: "A FEW WORDS",
      description: expect.stringContaining(
        "Oil the hinge.\n\nWith the good oil.",
      ),
    },
  });

  const failed = await say("It can't be done", "It's welded shut.\nReally.");
  expect(failed.state).toBe("failed");
  expect(unseal(key, label("report"), failed.encrypted_report)).toBe(
    "It's welded shut.\nReally.",
  );

  const pr = prs.find(({ number }) => number === 4);
  if (!pr) throw new Error("The fake has a pull request.");
  const head = pr.headRefOid;
  commits[head] = { checks: ["SUCCESS"] };
  changed[head] = [{ filename: "hinge.ts" }];
  const ready = await say("Done", "Oiled it.\n\nTwice.");
  expect(ready).toMatchObject({
    state: "works",
    pull_request: `https://${PICKED.repo}/pull/4`,
  });
  expect(JSON.stringify(ready.said)).toContain("merge your own pull request");
  Object.assign(pr, { state: "MERGED", mergeCommit: { oid: "9".repeat(40) } });
  const merged = await say("Done", "Merged it.");
  expect(merged.state).toBe("merged");
  expect(JSON.stringify(merged.said)).toContain(
    "watching the main branch checks",
  );
}, 60_000);
