import type { SQL } from "bun";
import { z } from "zod";
import type { Evidence } from "./report";

const timestamp = z.coerce.date().transform((value) => value.getTime());
const admission = z.object({
  issue_id: z.string(),
  approved_at: timestamp,
  queued_at: timestamp,
});
const run = z.object({
  issue_id: z.string(),
  approved_at: timestamp.nullable(),
  picked_up_at: timestamp.nullable(),
  task: z.string(),
  pull_request: z.string().nullable(),
  ended_at: timestamp.nullable(),
});
const waiting = z.object({
  kind: z.enum(["Question", "Tool approval", "Owner merge"]),
  created_at: timestamp,
  ended_at: timestamp.nullable(),
});
const pressure = z.object({
  at: timestamp,
  machine: z.number().int().nonnegative(),
  model: z.number().int().nonnegative(),
});

export async function queueEvidence(
  db: SQL,
  owner: string,
  repo: string,
  since: number,
) {
  const cutoff = new Date(since);
  try {
    return await db.begin(
      "ISOLATION LEVEL REPEATABLE READ READ ONLY",
      async (sql) => {
        const admissions = z.array(admission).parse(
          await sql`
        select issue_id, approved_at, queued_at from queue_admissions
        where user_id = ${owner} and lower(repo) = ${`github.com/${repo.toLowerCase()}`}
      `,
        );
        const runs = z.array(run).parse(
          await sql`
        select r.issue_id, a.approved_at, r.picked_up_at, r.task, r.pull_request, r.ended_at
        from runs r
        left join queue_admissions a
          on a.user_id = r.user_id and a.issue_id = r.issue_id
          and a.version = r.version and a.approved_at = r.task_approved_at
        where r.user_id = ${owner} and r.reads is null
          and (lower(a.repo) = ${`github.com/${repo.toLowerCase()}`}
            or (a.approved_at is null and split_part(lower(r.pull_request), '/pull/', 1) = ${`https://github.com/${repo.toLowerCase()}`}))
      `,
        );
        const queued = z
          .array(z.object({ issue_id: z.string(), approved_at: timestamp }))
          .parse(
            await sql`
        select t.issue_id, t.approved_at from tasks t
        join queue_settings q on q.user_id = t.user_id
        where t.user_id = ${owner} and q.dispatch_order ? t.issue_id
          and not coalesce(q.dequeued ? t.issue_id, false)
      `,
          );
        const stillQueued = new Set(
          queued.map((row) => `${row.issue_id}/${row.approved_at}`),
        );
        const waits = z.array(waiting).parse(
          await sql`
        select case when kind = 'merge-yourself' then 'Owner merge' else 'Question' end as kind,
          created_at, case when status <> 'waiting' then changed_at end as ended_at
        from decisions where user_id = ${owner}
          and kind in ('run-asks', 'read-twice', 'merge-yourself')
          and (status = 'waiting' or changed_at >= ${cutoff})
        union all
        select 'Tool approval', created_at,
          case when status <> 'waiting' then coalesce(
            (select min(answered_at) from approval_answers
              where user_id = approvals.user_id and item_id = approvals.id::text
                and answered_at >= approvals.created_at), changed_at
          ) end
        from approvals where user_id = ${owner} and worker_run_id is not null
          and (status = 'waiting' or changed_at >= ${cutoff})
      `,
        );
        const samples = z.array(pressure).parse(
          await sql`
        select at, machine, model from queue_pressure
        where user_id = ${owner} and at >= ${cutoff}
        order by at
      `,
        );
        const byAdmission = new Map<string, z.output<typeof run>[]>();
        const names = new Map<string, string>();
        const gaps = new Set<string>();
        for (const row of runs) {
          names.set(row.issue_id, row.task);
          if (row.approved_at === null) {
            if (row.ended_at === null || row.ended_at >= since)
              gaps.add(
                `${row.task} has a run without a recorded queue admission`,
              );
            continue;
          }
          const key = `${row.issue_id}/${row.approved_at}`;
          const prior = byAdmission.get(key) ?? [];
          prior.push(row);
          byAdmission.set(key, prior);
        }
        return {
          admissions: admissions.map((row) => {
            const id = `${row.issue_id}/${row.approved_at}`;
            const matching = byAdmission.get(id) ?? [];
            const pickup = matching
              .flatMap(({ picked_up_at }) => picked_up_at ?? [])
              .sort((a, b) => a - b)[0];
            const lastRunEnded = matching
              .flatMap(({ ended_at }) => ended_at ?? [])
              .sort((a, b) => b - a)[0];
            return {
              id,
              issueId: row.issue_id,
              task: names.get(row.issue_id) ?? row.issue_id,
              approved: row.approved_at,
              queued: row.queued_at,
              pickup,
              links: [
                ...new Set(
                  matching.flatMap(({ pull_request }) => pull_request ?? []),
                ),
              ],
              active: matching.length
                ? matching.some(({ ended_at }) => ended_at === null)
                : stillQueued.has(id),
              ...(lastRunEnded !== undefined && { lastRunEnded }),
            };
          }),
          waits: waits.map((row) => ({
            kind: row.kind,
            start: row.created_at,
            end: row.ended_at ?? undefined,
          })),
          pressure: samples.flatMap<Evidence["pressure"][number]>((row) => [
            { kind: "Machine", at: row.at, blocked: row.machine },
            { kind: "Model", at: row.at, blocked: row.model },
          ]),
          gaps: [...gaps],
        };
      },
    );
  } finally {
    await db.close();
  }
}
