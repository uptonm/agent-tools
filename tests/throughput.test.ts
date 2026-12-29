import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SQL } from "bun";
import { githubEvidence } from "../scripts/throughput/github";
import { assemble } from "../scripts/throughput/index";
import { queueEvidence } from "../scripts/throughput/queue";
import { type Evidence, throughput } from "../scripts/throughput/report";
import { startInProcess } from "./app-in-process";

const start = Date.parse("2026-12-28T00:00:00Z");
const minute = 60_000;
const at = (minutes: number) => start + minutes * minute;
const iso = (minutes: number) => new Date(at(minutes)).toISOString();
const head = "a".repeat(40);
const merge = "b".repeat(40);
const main = "c".repeat(40);
const repo = "example/synthetic";
const number = 3;

const fixture: Evidence = {
  tasks: [
    {
      id: "approval-1",
      task: "EX-1",
      approved: at(0),
      queued: at(0),
      pickup: at(12),
      firstPush: at(15),
      active: false,
      pulls: [
        {
          number,
          opened: at(16),
          head,
          merged: at(53),
          mergeSha: merge,
          deployed: at(61),
          updates: [at(28)],
          conflicts: [{ at: at(26), cause: "Migration overlap" }],
          ci: [
            {
              id: "1/1",
              target: "PR",
              sha: head,
              queued: at(16),
              started: at(17),
              ended: at(25),
              outcome: "failure",
              causes: ["check (1) / Run tests"],
            },
            {
              id: "1/2",
              target: "PR",
              sha: head,
              queued: at(16),
              retry: true,
              started: at(45),
              ended: at(52),
              outcome: "success",
              causes: [],
            },
            {
              id: "2/1",
              target: "main",
              sha: merge,
              queued: at(53),
              started: at(54),
              ended: at(61),
              outcome: "success",
              causes: [],
            },
          ],
        },
      ],
    },
    {
      id: "approval-2",
      task: "EX-2",
      approved: at(0),
      queued: at(0),
      active: true,
      pulls: [],
    },
    {
      id: "approval-3",
      task: "EX-3",
      approved: at(-2880),
      queued: at(-2880),
      active: false,
      pulls: [],
    },
  ],
  waits: [
    { kind: "Question", start: at(18), end: at(33) },
    { kind: "Tool approval", start: at(55) },
  ],
  pressure: [
    { kind: "Machine", at: at(5), blocked: 3 },
    { kind: "Model", at: at(5), blocked: 0 },
    { kind: "Disk", at: at(5), blocked: 2 },
  ],
};

test("day and week reconcile approvals independently of deploys, and show the waits in numbers", () => {
  const day = throughput(fixture, at(120), 1);
  expect(day.gaps).toEqual([]);
  expect(day.approved).toBe(2);
  expect(day.observedDeliveries).toBe(1);
  expect(day.deliveriesPerHour).toBe(1 / 24);
  expect(day.slowest).toMatchObject({
    stage: "Green",
    elapsed: { medianMs: 36 * minute, p90Ms: 36 * minute },
  });
  expect(day.oldest).toMatchObject({
    stage: "Pickup",
    waitingAge: { medianMs: 120 * minute },
  });
  expect(day.ci[0]).toMatchObject({
    successful: 1,
    unsuccessful: 1,
    pending: 0,
    queue: { samples: 1 },
    running: { samples: 2, medianMs: 7.5 * minute, p90Ms: 8 * minute },
    topCauses: [["check (1) / Run tests", 1]],
  });
  expect(day.topConflictCauses).toEqual([["Migration overlap", 1]]);
  expect(day.mergeMainIn).toBe(1);
  expect(day.redToNextAttempt.medianMs).toBe(20 * minute);
  expect(day.waits[0]?.resolvedWait.medianMs).toBe(15 * minute);
  expect(day.waits[1]?.openAge.medianMs).toBe(65 * minute);
  expect(day.pressure.map(({ blockedSamples }) => blockedSamples)).toEqual([
    1, 0, 1,
  ]);
  const week = throughput(fixture, at(120), 7);
  expect(week.approved).toBe(3);
  expect(week.deliveriesPerHour).toBe(1 / 168);
  for (const report of [day, week])
    for (const row of report.funnel) {
      expect(row.observed + row.waiting + row.missing + row.unreached).toBe(
        report.approved,
      );
    }
});

test("a duplicated approval or PR cannot increase delivery counts", () => {
  const task = fixture.tasks[0];
  if (!task) throw new Error("Missing fixture");
  const report = throughput(
    { ...fixture, tasks: [task, task, { ...task, id: "dup", task: "EX-4" }] },
    at(120),
    1,
  );
  expect(report.observedDeliveries).toBe(1);
  expect(report.gaps).toContain("Duplicate approval approval-1");
  expect(report.gaps).toContain("PR #3 is attributed more than once");
});

test("deliberately remove observed stages and activate strict failure in the normal command", async () => {
  const [task, ...others] = structuredClone(fixture.tasks);
  const pr = task?.pulls[0];
  if (!task || !pr) throw new Error("Missing fixture");
  delete task.queued;
  delete task.pickup;
  delete task.firstPush;
  delete pr.deployed;
  const broken = { ...fixture, tasks: [task, ...others] };
  const report = throughput(broken, at(120), 1);
  expect(report.gaps.join("\n")).toContain("missing Queued");
  expect(report.gaps.join("\n")).toContain("missing Pickup");
  expect(report.gaps.join("\n")).toContain("missing First push");
  expect(report.gaps.join("\n")).toContain("without deployment evidence");
  expect(report.observedDeliveries).toBe(0);
  expect(report.funnel[2]).toMatchObject({
    observed: 0,
    missing: 1,
    elapsed: { medianMs: null },
  });
  const folder = await mkdtemp(join(tmpdir(), "throughput-"));
  const file = join(folder, "evidence.json");
  await Bun.write(file, JSON.stringify(broken));
  const command = Bun.spawnSync([
    process.execPath,
    "scripts/throughput/index.ts",
    "--day",
    "--strict",
    "--fixture",
    file,
    "--until",
    iso(120),
  ]);
  expect(command.exitCode).toBe(2);
  expect(command.stdout.toString()).toContain("missing First push");
});

test("join the GitHub responses by PR and exact merge SHA, retaining failed attempts", async () => {
  const pr = {
    number,
    created_at: iso(16),
    updated_at: iso(53),
    closed_at: iso(53),
    merged_at: iso(53),
    merge_commit_sha: merge,
    head: { ref: "tasks/ex-1", sha: head, repo: { full_name: repo } },
    base: { ref: "main", sha: main, repo: { full_name: repo } },
  };
  const workflow = {
    id: 1,
    run_attempt: 2,
    head_sha: head,
    head_branch: "tasks/ex-1",
    event: "pull_request",
    created_at: iso(16),
    run_started_at: iso(45),
    updated_at: iso(52),
    conclusion: "success",
    head_repository: { full_name: repo },
    pull_requests: [{ number }],
  };
  const landed = {
    ...workflow,
    id: 2,
    run_attempt: 1,
    head_sha: merge,
    head_branch: "main",
    event: "push",
    created_at: iso(53),
    run_started_at: iso(54),
    updated_at: iso(62),
    pull_requests: [],
  };
  const prefix = `repos/${repo}/`;
  const requested: string[] = [];
  const github = await githubEvidence(
    async (path) => {
      const url = path.slice(prefix.length).split("&per_page")[0] ?? "";
      requested.push(url);
      if (url.startsWith("events?"))
        return [
          {
            type: "PushEvent",
            created_at: iso(15),
            payload: { ref: "refs/heads/tasks/ex-1", before: "0".repeat(40) },
          },
          {
            type: "PushEvent",
            created_at: iso(5),
            payload: { ref: "refs/heads/tasks/ex-1", before: main },
          },
        ];
      if (url.startsWith("pulls?")) return [pr];
      if (url === "pulls/3") return pr;
      if (url.startsWith("pulls/3/commits?"))
        return [
          {
            parents: [{ sha: head }, { sha: main }],
            commit: { committer: { date: iso(28) } },
          },
        ];
      if (url.includes("runs?event=pull_request"))
        return { total_count: 1, workflow_runs: [workflow] };
      if (url.includes("runs?event=schedule"))
        return {
          total_count: 1,
          workflow_runs: [
            {
              ...landed,
              id: 5,
              event: "schedule",
              path: ".github/workflows/train.yml",
              head_sha: head,
            },
          ],
        };
      if (url.includes("runs?event=workflow_dispatch"))
        return { total_count: 0, workflow_runs: [] };
      if (url.includes("runs?event=push"))
        return {
          total_count: 2,
          workflow_runs: [landed, { ...landed, id: 4, head_sha: main }],
        };
      if (url === "actions/runs/1/attempts/1")
        return {
          ...workflow,
          run_attempt: 1,
          run_started_at: iso(17),
          updated_at: iso(25),
          conclusion: "failure",
        };
      if (url.startsWith("actions/runs/1/attempts/1/jobs?"))
        return {
          jobs: [
            {
              name: "check (1)",
              conclusion: "failure",
              completed_at: iso(25),
              steps: [{ name: "Run tests", conclusion: "failure" }],
            },
          ],
        };
      if (url.startsWith("actions/runs/1/attempts/2/jobs?"))
        return {
          jobs: [
            { name: "check (1)", conclusion: "success", completed_at: iso(52) },
          ],
        };
      if (url.startsWith("actions/runs/2/attempts/1/jobs?"))
        return {
          jobs: [
            { name: "check", conclusion: "success", completed_at: iso(61) },
          ],
        };
      if (url.startsWith("actions/runs/5/attempts/1/jobs?"))
        return {
          jobs: [
            { name: "deploy", conclusion: "success", completed_at: iso(61) },
          ],
        };
      throw new Error(`Unexpected read ${path}`);
    },
    repo,
    "main",
    at(-1440),
    at(120),
    new Set([head, merge, main]),
    () => true,
  );
  expect(requested.some((url) => url.startsWith("actions/runs/4/"))).toBe(
    false,
  );
  const evidence = assemble(
    {
      admissions: [
        {
          id: "approval-1",
          issueId: "issue-1",
          task: "EX-1",
          approved: at(0),
          queued: at(0),
          pickup: at(12),
          links: [],
          active: false,
        },
      ],
      waits: [],
      pressure: [],
      gaps: [],
    },
    github,
    [],
    repo,
    false,
  );
  expect(evidence.tasks[0]).toMatchObject({
    firstPush: at(15),
    pulls: [
      {
        deployed: at(61),
        updates: [at(28)],
        ci: [
          { outcome: "failure" },
          { outcome: "success" },
          { target: "main" },
        ],
      },
    ],
  });
  expect(throughput(evidence, at(120), 1)).toMatchObject({
    gaps: [],
    observedDeliveries: 1,
  });
});

test("real queue writes survive withdrawal and are read in an owner-scoped snapshot", async () => {
  const { database, stop } = await startInProcess();
  try {
    const {
      addTaskRun,
      changeRun,
      dispatchRun,
      confirmDispatch,
      recordSkips,
      startPlan,
      approvals,
    } = await import("../apps/mcp/db/queue");
    const owner = "user_throughput";
    const picked = {
      id: "test-plan",
      repo: `github.com/${repo}`,
      name: "Synthetic",
    };
    const issueId = "sample-issue";
    const version = "exact-text";
    const id = randomUUID();
    const labels = {
      linear: { difficulty: null, sensitive: false },
      routing: { difficulty: "Standard", risk: "Routine", raisedByScan: false },
      ownerRoutine: false,
    } as const;
    expect(
      await startPlan(
        owner,
        { ...picked, adds: true },
        [{ issueId, version, plan: picked.id, labels }],
        new Date(at(0)),
      ),
    ).toBe(true);
    const yes = (await approvals(owner)).get(issueId);
    if (!yes) throw new Error("No approval");
    expect(
      await addTaskRun(
        owner,
        yes,
        labels,
        {
          id,
          issueId,
          version,
          task: "EX-1",
          plan: picked.id,
          attempt: 1,
          model: "synthetic",
          text: "made up",
        },
        [issueId],
        async () => false,
      ),
    ).toBe("reserved");
    const run = { userId: owner, id, version };
    await changeRun(run, ["waits"], { startedAt: new Date() });
    await dispatchRun(run, async () => "worker", {
      id: "fake",
      name: "Test machine",
    });
    await confirmDispatch(run, "fake/worker", new Date());
    await recordSkips(
      owner,
      [issueId],
      { [issueId]: "machine" },
      new Date(at(10)),
    );
    await recordSkips(
      owner,
      [issueId],
      { [issueId]: "model" },
      new Date(at(5)),
    );
    await database.query("delete from tasks where user_id = $1", [owner]);
    const snapshot = await queueEvidence(
      new SQL({ max: 1 }),
      owner,
      repo,
      at(-1),
    );
    expect(snapshot.admissions).toEqual([
      {
        id: `${issueId}/${at(0)}`,
        issueId,
        task: "EX-1",
        approved: at(0),
        queued: at(0),
        pickup: expect.any(Number),
        links: [],
        active: true,
      },
    ]);
    expect(snapshot.pressure).toEqual([
      { kind: "Machine", at: at(10), blocked: 1 },
      { kind: "Model", at: at(10), blocked: 0 },
    ]);
    expect(
      (await queueEvidence(new SQL({ max: 1 }), "user_other", repo, at(-1)))
        .admissions,
    ).toEqual([]);
  } finally {
    await stop();
  }
}, 30_000);
