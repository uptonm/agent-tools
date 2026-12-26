import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  max,
  ne,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { statusNow } from "./approvals";
import { db } from "./client";
import { activity, type Via } from "./schema/activity";
import { agents } from "./schema/agents";
import { approvals } from "./schema/approvals";
import { machines } from "./schema/machines";

const KEPT_DAYS = 30;
/** Vercel stops a function after that. */
const MOST_MINUTES_TO_RUN = 5;

/** Of a change whose end isn't known. */
export const NO_END =
  "It's still running, or its end was never saved. Then it may have changed something.";

type NewCall = typeof activity.$inferInsert & { id: string; via: Via };

/**
 * Logs a change before it runs. If the server stops in the middle, or can't
 * reach the database at the end, there's still a trace of it.
 */
export async function recordStart(
  call: Omit<NewCall, "errorCode" | "errorMessage" | "durationMs">,
): Promise<void> {
  await db()
    .insert(activity)
    .values({
      ...call,
      errorCode: "unfinished",
      errorMessage: NO_END,
      durationMs: 0,
    })
    // It took so long that the end is there already.
    .onConflictDoNothing();
}

/** Logs how a call ended, and drops this user's calls that are past the limit. */
export async function recordCall(call: NewCall): Promise<void> {
  const { errorCode, errorMessage, durationMs, approvalId } = call;
  await db().insert(activity).values(call).onConflictDoUpdate({
    target: activity.id,
    set: { errorCode, errorMessage, durationMs, approvalId },
  });
  await db()
    .delete(activity)
    .where(
      and(
        eq(activity.userId, call.userId),
        lt(
          activity.createdAt,
          sql`now() - make_interval(days => ${KEPT_DAYS})`,
        ),
      ),
    );
}

/** What one agent did in the last seven days. A call that only asked for approval isn't one yet. */
export async function countWeek(userId: string, agentId: string) {
  const weekAgo = sql`now() - interval '7 days'`;
  const [calls, [requests]] = await Promise.all([
    db().$count(
      activity,
      and(
        eq(activity.userId, userId),
        eq(activity.agentId, agentId),
        gt(activity.createdAt, weekAgo),
        sql`${activity.errorCode} is distinct from 'approval_required'`,
      ),
    ),
    db()
      .select({
        asked: count(),
        denied:
          sql`count(*) filter (where ${approvals.status} = 'denied')`.mapWith(
            Number,
          ),
      })
      .from(approvals)
      .where(
        and(
          eq(approvals.userId, userId),
          eq(approvals.agentId, agentId),
          gt(approvals.createdAt, weekAgo),
        ),
      ),
  ]);
  return { calls, asked: requests?.asked ?? 0, denied: requests?.denied ?? 0 };
}

/**
 * Where a call stands. `waiting` waits for the owner's approval. `approved` is
 * a request that the owner said yes to: the call that ran then has a row of
 * its own, which says how it went. `unfinished` is a change without an end.
 */
export const OUTCOMES = [
  "done",
  "failed",
  "waiting",
  "approved",
  "unfinished",
] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** A request that was denied, ran out of time or was cancelled never ran, so it failed. */
const outcome = sql<Outcome>`case
  when ${activity.errorCode} is null then 'done'
  when ${activity.errorCode} = 'unfinished' then 'unfinished'
  when ${activity.errorCode} = 'approval_required' and ${statusNow} = 'waiting' then 'waiting'
  when ${activity.errorCode} = 'approval_required' and ${statusNow} in ('running', 'done', 'unknown') then 'approved'
  else 'failed'
end`;

/** Where a call is in the list. Two can be from the same moment, so the time alone doesn't say it. */
type Place = SQL;

/** The place of one of this user's calls. Undefined when there's no such call, or not any more. */
export async function placeOf(
  userId: string,
  id: string,
): Promise<Place | undefined> {
  const [call] = await db()
    // As text, because the database counts smaller steps than a millisecond.
    .select({ at: sql<string>`${activity.createdAt}::text` })
    .from(activity)
    .where(and(eq(activity.userId, userId), eq(activity.id, id)));
  return call && sql`(${call.at}::timestamptz, ${id}::uuid)`;
}

/** Which calls to list. */
export interface Wanted {
  /** Only those that came in this way. */
  via?: Via | undefined;
  /** Only those of other tools, and none that only heard what would change. For finding changes among many reads. */
  notOf?: readonly string[] | undefined;
  /** Only those of these tools. */
  of?: readonly string[] | undefined;
  /** Only those of this agent. */
  agentId?: string | undefined;
  outcome?: Outcome | undefined;
  /** Only those from then on. */
  since?: Date | undefined;
  /** Only those that come after this one in the list. */
  after?: Place | undefined;
  most?: number | undefined;
}

/** The last calls that are wanted, 100 of them unless `most` says otherwise. */
export function listCalls(
  userId: string,
  { via, notOf, of, agentId, since, after, most = 100, ...wanted }: Wanted = {},
) {
  return db()
    .select({
      id: activity.id,
      machineId: activity.machineId,
      machine: machines.name,
      agentId: activity.agentId,
      agent: agents.name,
      agentReturnsTo: agents.returnsTo,
      via: activity.via,
      tool: activity.tool,
      input: activity.input,
      outcome,
      errorCode: activity.errorCode,
      errorMessage: activity.errorMessage,
      approvalId: activity.approvalId,
      approval: statusNow,
      durationMs: activity.durationMs,
      createdAt: activity.createdAt,
    })
    .from(activity)
    .leftJoin(machines, eq(machines.id, activity.machineId))
    .leftJoin(agents, eq(agents.id, activity.agentId))
    .leftJoin(approvals, eq(approvals.id, activity.approvalId))
    .where(
      and(
        eq(activity.userId, userId),
        via && eq(activity.via, via),
        notOf && notInArray(activity.tool, [...notOf]),
        notOf &&
          or(
            isNull(activity.errorCode),
            ne(activity.errorCode, "confirmation_required"),
          ),
        of && inArray(activity.tool, [...of]),
        agentId === undefined ? undefined : eq(activity.agentId, agentId),
        wanted.outcome && eq(outcome, wanted.outcome),
        since && gte(activity.createdAt, since),
        after && sql`(${activity.createdAt}, ${activity.id}) < ${after}`,
      ),
    )
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(most);
}

/** The changes that agents began and that have no end yet. One that can't be running any more is left out. */
export const listRunningChanges = (userId: string) =>
  db()
    .select({
      id: activity.id,
      tool: activity.tool,
      agent: agents.name,
      agentReturnsTo: agents.returnsTo,
    })
    .from(activity)
    .innerJoin(agents, eq(agents.id, activity.agentId))
    .where(
      and(
        eq(activity.userId, userId),
        eq(activity.errorCode, "unfinished"),
        gt(
          activity.createdAt,
          sql`now() - make_interval(mins => ${MOST_MINUTES_TO_RUN})`,
        ),
      ),
    )
    .orderBy(desc(activity.createdAt));

/** When each tool last worked, the newest first. One that isn't here didn't in the days that are kept. */
export async function listLastCalls(
  userId: string,
): Promise<{ tool: string; lastAt: Date }[]> {
  const lastAt = max(activity.createdAt);
  const rows = await db()
    .select({ tool: activity.tool, lastAt })
    .from(activity)
    .where(and(eq(activity.userId, userId), isNull(activity.errorCode)))
    .groupBy(activity.tool)
    .orderBy(desc(lastAt));
  return rows.flatMap(({ tool, lastAt }) => (lastAt ? [{ tool, lastAt }] : []));
}
