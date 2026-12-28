import { z } from "zod";

const time = z.number().int().nonnegative();
const stageTimes = z.object({
  approved: time,
  queued: time.optional(),
  pickup: time.optional(),
  firstPush: time.optional(),
});
const attempt = z.object({
  id: z.string(),
  target: z.enum(["PR", "main"]),
  sha: z.string(),
  queued: time,
  retry: z.boolean().optional(),
  started: time.optional(),
  ended: time.optional(),
  outcome: z.string().nullable(),
  causes: z.array(z.string()),
});
const pull = z.object({
  number: z.number().int().positive(),
  opened: time,
  head: z.string(),
  merged: time.optional(),
  mergeSha: z.string().optional(),
  conflicts: z.array(z.object({ at: time, cause: z.string() })),
  updates: z.array(time),
  ci: z.array(attempt),
  deployed: time.optional(),
});
export const evidenceSchema = z.object({
  tasks: z.array(
    z.object({
      id: z.string(),
      task: z.string(),
      ...stageTimes.shape,
      pulls: z.array(pull),
      active: z.boolean(),
      lastRunEnded: time.optional(),
    }),
  ),
  waits: z.array(
    z.object({
      kind: z.enum(["Question", "Tool approval", "Owner merge"]),
      start: time,
      end: time.optional(),
    }),
  ),
  pressure: z.array(
    z.object({
      kind: z.enum(["Model", "Machine", "Disk"]),
      at: time,
      blocked: z.number().int().nonnegative(),
    }),
  ),
  sourceGaps: z.array(z.string()).default([]),
});

export type Evidence = z.input<typeof evidenceSchema>;
export type Pull = z.infer<typeof pull>;
export type Attempt = z.infer<typeof attempt>;
const HOUR = 3_600_000;

function distribution(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const lower = sorted[Math.floor((sorted.length - 1) / 2)];
  const upper = sorted[Math.floor(sorted.length / 2)];
  return {
    samples: sorted.length,
    medianMs:
      lower !== undefined && upper !== undefined ? (lower + upper) / 2 : null,
    p90Ms: sorted[Math.ceil(sorted.length * 0.9) - 1] ?? null,
  };
}

function rank(causes: string[]) {
  const counts = new Map<string, number>();
  for (const cause of causes) counts.set(cause, (counts.get(cause) ?? 0) + 1);
  return [...counts].sort(([a, ac], [b, bc]) => bc - ac || a.localeCompare(b));
}

const stages = [
  "Approved",
  "Queued",
  "Pickup",
  "First push",
  "PR open",
  "Green",
  "Merged",
  "Deployed",
] as const;

export function throughput(input: Evidence, until: number, days: 1 | 7) {
  const evidence = evidenceSchema.parse(input);
  const since = until - days * 24 * HOUR;
  const inWindow = (at: number) => at >= since && at < until;
  const gaps = new Set(evidence.sourceGaps);
  const notes = new Set<string>();
  const taskIds = new Set<string>();
  const numbers = new Set<number>();
  const attemptIds = new Set<string>();
  const tasks = evidence.tasks
    .filter((task) => {
      if (taskIds.has(task.id)) {
        gaps.add(`Duplicate approval ${task.id}`);
        return false;
      }
      taskIds.add(task.id);
      return task.approved < until;
    })
    .map((task) => {
      const pulls = task.pulls
        .filter(({ opened, number }) => {
          if (opened >= until) return false;
          if (numbers.has(number)) {
            gaps.add(`PR #${number} is attributed more than once`);
            return false;
          }
          numbers.add(number);
          return true;
        })
        .sort((a, b) => a.opened - b.opened);
      for (const pull of pulls) {
        for (const attempt of pull.ci) {
          if (attempt.target === "PR" && attemptIds.has(attempt.id))
            gaps.add(`CI attempt ${attempt.id} is attributed to multiple PRs`);
          if (attempt.target === "PR") attemptIds.add(attempt.id);
        }
      }
      const merged = pulls.filter(
        (item) => item.merged !== undefined && item.merged < until,
      );
      const landed = merged
        .filter(({ deployed }) => deployed !== undefined && deployed < until)
        .sort((a, b) => (a.deployed ?? Infinity) - (b.deployed ?? Infinity));
      const landing = landed[0] ?? merged.at(-1) ?? pulls.at(-1);
      const latestGate = landing?.ci
        .filter(
          (run) =>
            run.target === "PR" &&
            run.sha === landing.head &&
            run.ended !== undefined &&
            run.ended <= (landing.merged ?? until),
        )
        .sort((a, b) => (b.ended ?? 0) - (a.ended ?? 0))[0];
      const green =
        latestGate?.outcome === "success" ? latestGate.ended : undefined;
      const times = [
        task.approved,
        task.queued,
        task.pickup,
        task.firstPush,
        landing?.opened,
        green,
        landing?.merged,
        landing?.deployed,
      ].map((at) => (at !== undefined && at < until ? at : undefined));
      const active =
        times[6] === undefined &&
        (task.active || (task.lastRunEnded ?? 0) >= until);
      const relevant =
        inWindow(task.approved) ||
        times.some((at) => at !== undefined && inWindow(at)) ||
        active;
      for (const [index, at] of times.entries()) {
        if (
          relevant &&
          at === undefined &&
          times.slice(index + 1).some((later) => later !== undefined)
        )
          gaps.add(
            `${task.task} approval ${task.id} is missing ${stages[index]}`,
          );
        const before = times[index - 1];
        if (relevant && at !== undefined && before !== undefined && at < before)
          gaps.add(
            `${task.task} approval ${task.id} has ${stages[index]} before ${stages[index - 1]}`,
          );
      }
      if (
        relevant &&
        landing?.merged !== undefined &&
        landing.merged < until &&
        !landing.mergeSha
      )
        gaps.add(`PR #${landing.number} is missing its merge SHA`);
      if (
        relevant &&
        landing?.merged !== undefined &&
        until - landing.merged >= HOUR &&
        !landing.ci.some(
          ({ target, queued }) => target === "main" && queued < until,
        )
      )
        gaps.add(`PR #${landing.number} has no observed main CI attempt`);
      if (
        relevant &&
        landing &&
        times.at(-1) === undefined &&
        landing.ci.some(
          ({ target, ended, outcome }) =>
            target === "main" &&
            outcome === "success" &&
            ended !== undefined &&
            ended < until,
        )
      )
        gaps.add(
          `PR #${landing.number} has successful main CI without deployment evidence`,
        );
      if (
        relevant &&
        landing &&
        !landing.ci.some(({ target }) => target === "PR") &&
        until - landing.opened >= HOUR
      )
        gaps.add(`PR #${landing.number} has no observed PR CI attempt`);
      return { ...task, active, pulls, times };
    });

  const cohort = tasks.filter(({ approved }) => inWindow(approved));
  const funnel = stages.map((label, index) => {
    const completed = cohort.filter(({ times }) => times[index] !== undefined);
    const durations = completed.flatMap(({ times }) => {
      const start = times[index - 1];
      const end = times[index];
      return start !== undefined && end !== undefined && end >= start
        ? [end - start]
        : [];
    });
    const missing = cohort.filter(
      ({ times }) =>
        times[index] === undefined &&
        times.slice(index + 1).some((at) => at !== undefined),
    );
    const waitingAt = ({ active, times }: (typeof tasks)[number]) => {
      const before = times[index - 1];
      return active &&
        before !== undefined &&
        times[index] === undefined &&
        !times.slice(index + 1).some((at) => at !== undefined)
        ? [until - before]
        : [];
    };
    const cohortWaiting = cohort.flatMap(waitingAt);
    return {
      stage: label,
      observed: completed.length,
      missing: missing.length,
      waiting: cohortWaiting.length,
      unreached:
        cohort.length -
        completed.length -
        missing.length -
        cohortWaiting.length,
      elapsed: distribution(durations),
      waitingAge: distribution(tasks.flatMap(waitingAt)),
    };
  });
  // Active carry-in work contributes pressure and deliveries but cannot change this cohort's denominator.
  const deliveries = tasks.filter(({ times }) => {
    const at = times.at(-1);
    return (
      at !== undefined &&
      inWindow(at) &&
      times[6] !== undefined &&
      at >= times[6]
    );
  });
  const builds = new Map<string, Attempt>();
  for (const { pulls } of tasks)
    for (const { ci } of pulls)
      for (const run of ci) {
        if (run.queued >= until || (run.ended ?? until) < since) continue;
        if (
          builds.has(run.id) &&
          JSON.stringify(builds.get(run.id)) !== JSON.stringify(run)
        ) {
          gaps.add(`CI attempt ${run.id} has inconsistent evidence`);
          continue;
        }
        builds.set(run.id, run);
        if (run.outcome && run.ended === undefined)
          gaps.add(
            `CI attempt ${run.id} has a conclusion without a completion time`,
          );
        if (run.outcome === "success" && run.started === undefined)
          gaps.add(`CI attempt ${run.id} succeeded without a start time`);
        if (
          (run.started !== undefined && run.started < run.queued) ||
          (run.ended !== undefined && run.ended < (run.started ?? run.queued))
        )
          gaps.add(`CI attempt ${run.id} has out-of-order timestamps`);
      }
  const allBuilds = [...builds.values()];
  const ci = (["PR", "main"] as const).map((target) => {
    const runs = allBuilds.filter((run) => run.target === target);
    const completed = runs.filter(
      ({ ended }) => ended !== undefined && ended < until,
    );
    const red = completed.filter(({ outcome }) => outcome !== "success");
    return {
      target,
      observed: runs.length,
      pending: runs.length - completed.length,
      successful: completed.length - red.length,
      unsuccessful: red.length,
      queue: distribution(
        runs.flatMap(({ queued, started, retry }) =>
          !retry &&
          started !== undefined &&
          started >= queued &&
          started < until
            ? [started - queued]
            : [],
        ),
      ),
      running: distribution(
        completed.flatMap(({ started, ended }) =>
          started !== undefined && ended !== undefined && ended >= started
            ? [ended - started]
            : [],
        ),
      ),
      topCauses: rank(
        red.flatMap(({ causes, outcome }) =>
          causes.length
            ? [...new Set(causes)]
            : [outcome ?? "Unknown conclusion"],
        ),
      ),
    };
  });
  const waits = (["Question", "Tool approval", "Owner merge"] as const).map(
    (kind) => {
      const matching = evidence.waits.filter(
        (row) =>
          row.kind === kind && row.start < until && (row.end ?? until) >= since,
      );
      const open = matching.filter(
        ({ end }) => end === undefined || end >= until,
      );
      return {
        kind,
        total: matching.length,
        open: open.length,
        resolvedWait: distribution(
          matching.flatMap(({ start, end }) =>
            end !== undefined && end < until && end >= start
              ? [end - start]
              : [],
          ),
        ),
        openAge: distribution(open.map(({ start }) => until - start)),
      };
    },
  );
  const pressure = (["Machine", "Model", "Disk"] as const).map((kind) => {
    const matching = evidence.pressure.filter(
      (row) => row.kind === kind && inWindow(row.at),
    );
    if (!matching.length)
      notes.add(`No ${kind.toLowerCase()} pressure samples in this window`);
    return {
      kind,
      samples: matching.length,
      blockedSamples: matching.filter(({ blocked }) => blocked > 0).length,
      peak: matching.length
        ? Math.max(...matching.map(({ blocked }) => blocked))
        : null,
    };
  });
  const conflicts = tasks.flatMap(({ pulls }) =>
    pulls.flatMap((pr) => [
      ...new Set(
        pr.conflicts.filter(({ at }) => inWindow(at)).map(({ cause }) => cause),
      ),
    ]),
  );
  const recovery = tasks.flatMap(({ pulls }) =>
    pulls.flatMap(({ ci }) => {
      const attempts = ci.filter(({ target }) => target === "PR");
      const starts = attempts
        .flatMap(({ started }) =>
          started !== undefined && started < until ? [started] : [],
        )
        .sort((a, b) => a - b);
      return attempts.flatMap(({ outcome, ended }) => {
        if (
          !outcome ||
          outcome === "success" ||
          ended === undefined ||
          !inWindow(ended)
        )
          return [];
        const next = starts.find((start) => start >= ended);
        return next === undefined ? [] : [next - ended];
      });
    }),
  );
  const mergeMainIn = tasks.flatMap(({ pulls }) =>
    pulls.flatMap((pr) => pr.updates.filter(inWindow)),
  ).length;
  const slowest = funnel
    .filter(({ elapsed }) => elapsed.medianMs !== null)
    .sort((a, b) => (b.elapsed.medianMs ?? 0) - (a.elapsed.medianMs ?? 0))[0];
  const oldest = funnel
    .filter(({ waitingAge }) => waitingAge.p90Ms !== null)
    .sort((a, b) => (b.waitingAge.p90Ms ?? 0) - (a.waitingAge.p90Ms ?? 0))[0];
  return {
    since,
    until,
    approved: cohort.length,
    funnel,
    observedDeliveries: new Set(deliveries.map(({ task }) => task)).size,
    deliveriesPerHour:
      new Set(deliveries.map(({ task }) => task)).size / (days * 24),
    approvedToDeployed: distribution(
      cohort.flatMap(({ approved, times }) => {
        const deployed = times.at(-1);
        return deployed !== undefined && deployed >= approved
          ? [deployed - approved]
          : [];
      }),
    ),
    slowest,
    oldest,
    ci,
    redToNextAttempt: distribution(recovery),
    waits,
    pressure,
    mergeMainIn,
    topConflictCauses: rank(conflicts),
    gaps: [...gaps].sort(),
    notes: [...notes],
    timeline: tasks,
  };
}
