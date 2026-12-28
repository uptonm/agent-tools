import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { SQL } from "bun";
import { z } from "zod";
import { conflictCause } from "./conflicts";
import { githubEvidence } from "./github";
import { queueEvidence } from "./queue";
import { type Evidence, evidenceSchema, throughput } from "./report";

const hour = 3_600_000;
const repoName = z.string().regex(/^[\w-]+\/[\w.-]+$/);
const diskSchema = z.object({
  pressure: z
    .array(
      z.tuple([z.number().int().nonnegative(), z.number().int().min(0).max(2)]),
    )
    .optional(),
});

export function assemble(
  queue: Awaited<ReturnType<typeof queueEvidence>>,
  github: Awaited<ReturnType<typeof githubEvidence>>,
  disk: NonNullable<z.infer<typeof diskSchema>["pressure"]>,
  repo: string,
  diskMissing: boolean,
): Evidence {
  const sourceGaps = [...queue.gaps];
  if (diskMissing) sourceGaps.push("Disk pressure history was unavailable");
  const pullsById = new Map<string, typeof github.rows>();
  const url = (number: number) =>
    `https://github.com/${repo.toLowerCase()}/pull/${number}`;
  const branchFor = (task: string) => `tasks/${task.toLowerCase()}`;
  for (const row of github.rows) {
    const linked = queue.admissions.filter(({ links }) =>
      links.some((link) => link.toLowerCase() === url(row.pull.number)),
    );
    const candidates = linked.length
      ? linked
      : queue.admissions.filter(({ task }) => branchFor(task) === row.branch);
    const approved = candidates
      .filter(({ approved }) => approved <= row.pull.opened)
      .sort((a, b) => b.approved - a.approved)[0];
    if (!approved) {
      sourceGaps.push(
        `PR #${row.pull.number} has no matching approval at the time it opened`,
      );
      continue;
    }
    const rows = pullsById.get(approved.id) ?? [];
    rows.push(row);
    pullsById.set(approved.id, rows);
  }
  return {
    tasks: queue.admissions.map(
      ({ links: _links, issueId: _issueId, ...admission }) => {
        const rows = pullsById.get(admission.id) ?? [];
        const names = [
          ...new Set([
            branchFor(admission.task),
            ...rows.map(({ branch }) => branch),
          ]),
        ];
        const firstPush = names
          .flatMap(
            (branch) => github.creations.get(`refs/heads/${branch}`) ?? [],
          )
          .filter(
            (at) =>
              at >= admission.approved &&
              !queue.admissions.some(
                (next) =>
                  next.task === admission.task &&
                  next.approved > admission.approved &&
                  next.approved <= at,
              ),
          )
          .sort((a, b) => a - b)[0];
        return { ...admission, firstPush, pulls: rows.map(({ pull }) => pull) };
      },
    ),
    sourceGaps,
    waits: queue.waits,
    pressure: [
      ...queue.pressure,
      ...disk.map(([at, level]) => ({
        kind: "Disk" as const,
        at: at * 1000,
        blocked: level,
      })),
    ],
  };
}

async function live(
  repo: string,
  owner: string,
  diskPath: string,
  until: number,
  since: number,
) {
  if (!owner)
    throw new Error(
      "Use an existing DATABASE_URL and pass the owner ID with --owner.",
    );
  const queue = await queueEvidence(
    new SQL({ max: 1 }),
    owner,
    repo,
    since,
  ).catch(() => {
    throw new Error(
      "Could not read queue evidence. Check the existing database connection and the throughput migration.",
    );
  });
  const branchNames = new Set(
    queue.admissions.map(({ task }) => `tasks/${task.toLowerCase()}`),
  );
  const links = new Set(
    queue.admissions.flatMap(({ links }) =>
      links.map((link) => link.toLowerCase()),
    ),
  );
  const main = Bun.spawn(
    ["git", "rev-list", "--first-parent", "refs/remotes/origin/main"],
    { stderr: "ignore" },
  );
  const history = (await new Response(main.stdout).text()).trim();
  const mainHistory = new Set(
    (await main.exited) === 0 && history ? history.split("\n") : [],
  );
  const get = async (path: string): Promise<unknown> => {
    const process = Bun.spawn(["gh", "api", "--hostname", "github.com", path], {
      stderr: "ignore",
    });
    const body = await new Response(process.stdout).text();
    if ((await process.exited) !== 0)
      throw new Error(`GitHub read failed for ${path.split("?")[0]}.`);
    return JSON.parse(body);
  };
  const github = await githubEvidence(
    get,
    repo,
    "main",
    since,
    until,
    mainHistory,
    ({ branch, number }) =>
      branchNames.has(branch) ||
      links.has(`https://github.com/${repo.toLowerCase()}/pull/${number}`),
    conflictCause,
  );
  const diskFile = Bun.file(diskPath);
  const disk = (await diskFile.exists())
    ? diskSchema.parse(await diskFile.json()).pressure
    : undefined;
  const data = assemble(queue, github, disk ?? [], repo, disk === undefined);
  if (!mainHistory.size)
    data.sourceGaps?.push(
      "Local origin/main history was unavailable for merge-main-in attribution",
    );
  return data;
}

type Report = ReturnType<typeof throughput>;

/** A later observation can recover an old push or retain a resolved conflict. */
export function withPrior(current: Evidence, prior: Evidence): Evidence {
  const before = new Map(prior.tasks.map((task) => [task.id, task]));
  return {
    ...current,
    tasks: current.tasks.map((task) => {
      const old = before.get(task.id);
      if (!old) return task;
      return {
        ...task,
        firstPush: [old.firstPush, task.firstPush]
          .flatMap((at) => at ?? [])
          .sort((a, b) => a - b)[0],
        pulls: task.pulls.map((pull) => {
          const conflicts =
            old.pulls.find(({ number }) => number === pull.number)?.conflicts ??
            [];
          return {
            ...pull,
            conflicts: [
              ...new Map(
                [...conflicts, ...pull.conflicts].map((event) => [
                  `${Math.floor(event.at / (24 * hour))}/${event.cause}`,
                  event,
                ]),
              ).values(),
            ],
          };
        }),
      };
    }),
  };
}

function display(report: Report) {
  const duration = (ms: number | null) =>
    ms === null ? "—" : `${(ms / 60_000).toFixed(1)}m`;
  const stats = (record: Report["approvedToDeployed"]) =>
    `${duration(record.medianMs)} / ${duration(record.p90Ms)} (n=${record.samples})`;
  const causes = (rows: [string, number][]) =>
    rows
      .slice(0, 5)
      .map(([name, count]) => `${name} (${count})`)
      .join(", ") || "none observed";
  const time = (ms: number) => new Date(ms).toISOString();
  const lines = [
    `${time(report.since)} to ${time(report.until)} UTC (end exclusive)`,
    `${report.observedDeliveries} tasks merged and deployed in this window, ${report.deliveriesPerHour.toFixed(2)}/hour observed`,
    `${report.approved} approvals in the cohort. Counts in every row add up to this total.`,
    "Stage       Observed  Waiting  Missing  Unreached   Median / p90 from preceding stage",
    ...report.funnel.map((row) =>
      [
        row.stage.padEnd(12),
        ...[row.observed, row.waiting, row.missing, row.unreached].map((n) =>
          String(n).padStart(8),
        ),
        "   ",
        stats(row.elapsed),
      ].join(""),
    ),
    `Approval to deployment ${stats(report.approvedToDeployed)}`,
    ...(report.slowest
      ? [
          `Longest measured transition ends at ${report.slowest.stage}, ${stats(report.slowest.elapsed)}`,
        ]
      : []),
    ...(report.oldest
      ? [
          `Oldest open transition leads to ${report.oldest.stage}, ${stats(report.oldest.waitingAge)}`,
        ]
      : []),
    ...report.ci.map(
      (row) =>
        `${row.target} CI: ${row.successful} successful, ${row.unsuccessful} unsuccessful, ${row.pending} pending. Queue ${stats(row.queue)}. Running ${stats(row.running)}. Causes ${causes(row.topCauses)}.`,
    ),
    `Unsuccessful PR CI to next attempt ${stats(report.redToNextAttempt)}.`,
    `Merge-main-in commits ${report.mergeMainIn}. Conflict causes ${causes(report.topConflictCauses)}.`,
    ...report.waits.map(
      (row) =>
        `${row.kind}: ${row.open} open of ${row.total}. Open age ${stats(row.openAge)}. Resolved wait ${stats(row.resolvedWait)}.`,
    ),
    ...report.pressure.map(
      (row) =>
        `${row.kind}: ${row.blockedSamples}/${row.samples} samples under pressure. Peak ${row.peak ?? "unknown"}.`,
    ),
    ...report.gaps.map((gap) => `Missing or inconsistent evidence: ${gap}`),
    ...report.notes,
  ];
  return lines.join("\n");
}

async function main() {
  const { values } = parseArgs({
    options: {
      day: { type: "boolean" },
      week: { type: "boolean" },
      json: { type: "boolean" },
      strict: { type: "boolean" },
      fixture: { type: "string" },
      snapshot: { type: "boolean" },
      prior: { type: "string" },
      until: { type: "string" },
      owner: { type: "string" },
      repo: { type: "string", default: "uptonm/agent-tools" },
      disk: {
        type: "string",
        default: join(homedir(), ".local/state/agent-tools-disk/sample.json"),
      },
    },
  });
  if (values.day && values.week) throw new Error("Choose --day or --week.");
  if (values.until && !values.fixture)
    throw new Error("--until requires a recorded evidence fixture.");
  const until = values.until
    ? Date.parse(z.iso.datetime({ offset: true }).parse(values.until))
    : Date.now();
  const days = values.day ? 1 : 7;
  const width = days * 24 * hour;
  let data = values.fixture
    ? evidenceSchema.parse(await Bun.file(values.fixture).json())
    : await live(
        repoName.parse(values.repo),
        values.owner ?? "",
        values.disk,
        until,
        until - 2 * width,
      );
  if (values.prior)
    data = withPrior(
      data,
      evidenceSchema.parse(await Bun.file(values.prior).json()),
    );
  if (values.snapshot) {
    console.log(JSON.stringify(data, null, 2));
    return;
  }
  const current = throughput(data, until, days);
  const previous = throughput(data, until - width, days);
  console.log(
    values.json
      ? JSON.stringify({ current, previous }, null, 2)
      : `${display(current)}\n\nPrevious window\n${display(previous)}`,
  );
  if (values.strict && current.gaps.length) process.exitCode = 2;
}

if (import.meta.main) {
  try {
    await main();
  } catch (error) {
    // Driver errors can contain connection metadata. Emit validation and known
    // operation failures without copying underlying driver or GitHub output.
    console.error(
      error instanceof z.ZodError
        ? "Invalid throughput evidence or arguments."
        : error instanceof Error && error.constructor === Error
          ? error.message
          : "Throughput data could not be read.",
    );
    process.exitCode = 1;
  }
}
