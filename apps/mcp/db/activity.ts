import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  isNull,
  lt,
  lte,
  max,
  ne,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { SelectedFields } from "drizzle-orm/pg-core";
import { TASK_EDITS } from "../queue/tool-names";
import { agentIdentities, displayName, profileJoin } from "./agent-profiles";
import { statusNow } from "./approvals";
import { db } from "./client";
import { activity, type Via } from "./schema/activity";
import { agentProfiles } from "./schema/agent-profiles";
import { agents } from "./schema/agents";
import { approvals } from "./schema/approvals";
import { machines } from "./schema/machines";
import { runs } from "./schema/queue";
import { sessionHref } from "./task-sessions";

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
  await db()
    .insert(activity)
    .values(call)
    .onConflictDoUpdate({
      target: activity.id,
      set: {
        errorCode,
        errorMessage,
        durationMs,
        approvalId,
        // The edit recorded its before and after values before writing to Linear.
        input: TASK_EDITS.includes(call.tool) ? activity.input : call.input,
      },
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

/** Exact database position. JavaScript dates lose the sub-millisecond digits. */
export type CallPosition = { at: string; id: string };

/** Which calls to list. */
export interface Wanted {
  /** Maximum number of recent calls to return. */
  limit?: number | undefined;
  /** Only those that came in this way. */
  via?: Via | undefined;
  /** Connectors whose recorded calls can appear in the result. */
  connectors?: readonly string[] | undefined;
  /** Leave out approval requests and confirmation previews. */
  callsOnly?: boolean | undefined;
  /** Only those of other tools, and none that only heard what would change. For finding changes among many reads. */
  notOf?: readonly string[] | undefined;
  id?: string | undefined;
  issueId?: string | undefined;
  agentId?: string | undefined;
  machineId?: string | undefined;
  tool?: string | undefined;
  from?: Date | undefined;
  through?: Date | undefined;
  after?: CallPosition | undefined;
}

/** Connector status shows the latest four outcomes, without inputs or sessions. */
export function connectorCalls(userId: string, connectors: readonly string[]) {
  return callsWith(userId, { connectors, callsOnly: true, limit: 4 }, {}).then(
    (rows) => identify(userId, rows),
  );
}

const details = {
  machineId: activity.machineId,
  via: activity.via,
  input: activity.input,
  approvalId: activity.approvalId,
  approval: statusNow,
  approvalCreatedAt: approvals.createdAt,
  approvalChangedAt: approvals.changedAt,
  delegatedActivityId: approvals.delegatedActivityId,
  task: runs.task,
  taskIssueId: runs.issueId,
  session: runs.session,
  workerRun: runs.workerRun,
  durationMs: activity.durationMs,
};

/** The last 100 calls that are wanted. */
export function listCalls(userId: string, wanted?: Wanted) {
  return callsWith(userId, wanted, details).then((rows) =>
    identify(userId, rows.map(withSession)),
  );
}

export function scanCalls(userId: string, wanted: Wanted) {
  return callsWith(userId, wanted, {
    ...details,
    positionAt: sql<string>`to_char(${activity.createdAt} at time zone 'UTC',
      'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
  }).then((rows) => identify(userId, rows.map(withSession)));
}

function withSession<
  Row extends {
    session: typeof runs.$inferSelect.session;
    workerRun: string | null;
  },
>({ session, workerRun, ...row }: Row) {
  return { ...row, taskSessionHref: sessionHref(session, workerRun) };
}

function callsWith<Extra extends SelectedFields>(
  userId: string,
  {
    limit = 100,
    via,
    connectors,
    callsOnly,
    notOf,
    issueId,
    id,
    agentId,
    machineId,
    tool,
    from,
    through,
    after,
  }: Wanted = {},
  extra: Extra,
) {
  return db()
    .select({
      id: activity.id,
      machine: machines.name,
      agentId: activity.agentId,
      tool: activity.tool,
      errorCode: activity.errorCode,
      errorMessage: activity.errorMessage,
      model: runs.model,
      createdAt: activity.createdAt,
      ...extra,
    })
    .from(activity)
    .leftJoin(machines, eq(machines.id, activity.machineId))
    .leftJoin(
      approvals,
      and(eq(approvals.id, activity.approvalId), eq(approvals.userId, userId)),
    )
    .leftJoin(
      runs,
      and(
        eq(runs.userId, userId),
        eq(runs.agentId, activity.agentId),
        // A saved approval takes precedence over the run in the logged input.
        sql`${runs.id} = coalesce(${approvals.workerRunId}, case
          when (${activity.input}->>'run') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          then (${activity.input}->>'run')::uuid end)`,
      ),
    )
    .where(
      and(
        eq(activity.userId, userId),
        id ? eq(activity.id, id) : undefined,
        issueId !== undefined ? eq(runs.issueId, issueId) : undefined,
        agentId ? eq(activity.agentId, agentId) : undefined,
        machineId ? eq(activity.machineId, machineId) : undefined,
        tool !== undefined ? eq(activity.tool, tool) : undefined,
        from && gte(activity.createdAt, from),
        through && lte(activity.createdAt, through),
        after &&
          sql`(${activity.createdAt}, ${activity.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`,
        via && eq(activity.via, via),
        connectors &&
          (connectors.length > 0
            ? or(
                ...connectors.map(
                  (name) => sql`starts_with(${activity.tool}, ${name})`,
                ),
              )
            : sql`false`),
        callsOnly ? wasCalled : undefined,
        notOf?.length ? notInArray(activity.tool, [...notOf]) : undefined,
        notOf &&
          or(
            isNull(activity.errorCode),
            ne(activity.errorCode, "confirmation_required"),
          ),
      ),
    )
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(limit);
}

async function identify<Row extends { agentId: string | null }>(
  userId: string,
  rows: Row[],
) {
  // A page can have a hundred calls by one agent. Read its profile once.
  const identities = await agentIdentities(
    userId,
    rows.map((row) => row.agentId),
  );
  return rows.map((row) => {
    const identity = row.agentId && identities.get(row.agentId);
    return {
      ...row,
      agent: identity ? identity.name : null,
      agentPicture: identity ? (identity.picture ?? null) : null,
      agentReturnsTo: identity ? identity.returnsTo : null,
    };
  });
}

/** The changes that agents began and that have no end yet. One that can't be running any more is left out. */
export const listRunningChanges = (userId: string) =>
  db()
    .select({
      id: activity.id,
      tool: activity.tool,
      agent: displayName,
      agentPicture: agentProfiles.picture,
      agentReturnsTo: agents.returnsTo,
    })
    .from(activity)
    .innerJoin(agents, eq(agents.id, activity.agentId))
    .leftJoin(agentProfiles, profileJoin)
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

const wasCalled = or(
  isNull(activity.errorCode),
  notInArray(activity.errorCode, [
    "approval_required",
    "confirmation_required",
  ]),
);

/** Calls made since the start of the day in UTC, by tool. */
export async function countCallsToday(userId: string) {
  const midnight = new Date();
  midnight.setUTCHours(0, 0, 0, 0);
  return db()
    .select({ tool: activity.tool, calls: count() })
    .from(activity)
    .where(
      and(
        eq(activity.userId, userId),
        gte(activity.createdAt, midnight),
        wasCalled,
      ),
    )
    .groupBy(activity.tool);
}
