import { threadLink } from "@agent-tools/t3-code/shown";
import { and, desc, eq, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { db } from "./client";
import { type RunState, runs } from "./schema/queue";

type Session = NonNullable<typeof runs.$inferSelect.session>;

export interface TaskSession extends Session {
  runId: string;
  issueId: string;
  task: string;
  role: "builder" | "reviewer" | "spike" | "fixer";
  provider: string | null;
  model: string;
  startedAt: Date | null;
  endedAt: Date | null;
  outcome: RunState | "conflict" | null;
  active: boolean;
}

export function sessionOf(worker: string, machine?: string): Session {
  const [environmentId, threadId, extra] = worker.split("/");
  const valid = /^[a-zA-Z0-9_:-]+$/;
  if (
    !environmentId ||
    !threadId ||
    extra !== undefined ||
    !valid.test(environmentId) ||
    !valid.test(threadId)
  )
    throw new Error("Invalid worker session identity.");
  return {
    environmentId,
    threadId,
    machine: machine ?? environmentId,
    url: threadLink(environmentId, threadId),
  };
}

/** A link is only a cache of the canonical address for these exact IDs. */
export function checkedSession(session: Session, worker: string | null) {
  const id = `${session.environmentId}/${session.threadId}`;
  const expected = sessionOf(id, session.machine);
  if (expected.url !== session.url || (worker !== null && worker !== id))
    throw new Error("The worker session does not match this launch.");
  return expected;
}

function recordedSession(session: Session | null, worker: string | null) {
  try {
    return session
      ? checkedSession(session, worker)
      : worker
        ? sessionOf(worker)
        : null;
  } catch {
    // A legacy worker ID may lack an environment. Invalid records never link.
    return null;
  }
}

export function sessionHref(session: Session | null, worker: string | null) {
  return recordedSession(session, worker)?.url ?? null;
}

/** Owner views provide IDs from records they already looked up for this owner. */
export async function sessionLinks(
  userId: string,
  runIds: readonly string[],
  issueIds: readonly string[] = [],
) {
  const byRun = new Map<string, string | null>();
  const current = new Map<string, string>();
  if (!runIds.length && !issueIds.length) return { byRun, current };
  const exact = new Set(runIds);
  const issues = new Set(issueIds);
  const rows = await db()
    .select({
      id: runs.id,
      issueId: runs.issueId,
      session: runs.session,
      worker: runs.workerRun,
      endedAt: runs.endedAt,
    })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        or(
          exact.size ? inArray(runs.id, [...exact]) : undefined,
          issues.size
            ? and(isNull(runs.endedAt), inArray(runs.issueId, [...issues]))
            : undefined,
        ),
      ),
    )
    .orderBy(desc(runs.createdAt), desc(runs.id));
  for (const row of rows) {
    const href = sessionHref(row.session, row.worker);
    if (exact.has(row.id)) byRun.set(row.id, href);
    if (
      !row.endedAt &&
      href &&
      issues.has(row.issueId) &&
      !current.has(row.issueId)
    )
      current.set(row.issueId, href);
  }
  return { byRun, current };
}

/** Internal only. Callers must establish task visibility before requesting history.
 * The run is the association: its immutable task, model and lifetime stay together.
 * Old workers already have both IDs, but no snapshot of the machine's label. */
export async function taskSessions(userId: string, issueId: string) {
  const rows = await db()
    .select({
      id: runs.id,
      task: runs.task,
      model: runs.model,
      reads: runs.reads,
      version: runs.version,
      session: runs.session,
      worker: runs.workerRun,
      state: runs.state,
      pickup: runs.pickedUpAt,
      started: runs.startedAt,
      endedAt: runs.endedAt,
      fixingAt: runs.fixingAt,
    })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.issueId, issueId),
        or(isNotNull(runs.session), isNotNull(runs.workerRun)),
      ),
    )
    .orderBy(desc(runs.createdAt), desc(runs.id));
  const history = rows.flatMap((row): TaskSession[] => {
    const identity = recordedSession(row.session, row.worker);
    if (!identity) return [];
    const slash = row.model.indexOf("/");
    const common = {
      ...identity,
      runId: row.id,
      issueId,
      task: row.task,
      provider: slash < 0 ? null : row.model.slice(0, slash),
      model: row.model.slice(slash + 1),
    };
    const role = row.reads
      ? "reviewer"
      : row.version.startsWith("research:")
        ? "spike"
        : "builder";
    const latest = {
      ...common,
      startedAt: row.pickup ?? row.started,
      endedAt: row.endedAt,
      outcome: row.endedAt ? row.state : null,
      active: row.endedAt === null,
    };
    return row.fixingAt
      ? [
          { ...latest, role: "fixer", startedAt: row.fixingAt },
          {
            ...latest,
            role,
            endedAt: row.fixingAt,
            outcome: "conflict",
            active: false,
          },
        ]
      : [{ ...latest, role }];
  });
  history.sort(
    (a, b) =>
      (b.startedAt?.getTime() ?? Number.MIN_SAFE_INTEGER) -
      (a.startedAt?.getTime() ?? Number.MIN_SAFE_INTEGER),
  );
  return {
    current: history.find((entry) => entry.active) ?? null,
    history,
    count: new Set(history.map(({ url }) => url)).size,
  };
}
