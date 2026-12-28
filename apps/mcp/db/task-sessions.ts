import { threadLink } from "@agent-tools/t3-code/shown";
import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { db } from "./client";
import { type RunState, runs } from "./schema/queue";

type Session = NonNullable<typeof runs.$inferSelect.session>;

export interface TaskSession extends Session {
  issueId: string;
  task: string;
  role: "builder" | "reviewer" | "spike" | "fixer";
  provider: string | null;
  model: string;
  startedAt: Date;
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

/** Internal only. Callers must establish task visibility before requesting history.
 * The run is the association: its immutable task, model and lifetime stay together.
 * Old workers already have both IDs, but no snapshot of the machine's label. */
export async function taskSessions(userId: string, issueId: string) {
  const rows = await db()
    .select({
      task: runs.task,
      model: runs.model,
      reads: runs.reads,
      version: runs.version,
      session: runs.session,
      worker: runs.workerRun,
      state: runs.state,
      pickup: runs.pickedUpAt,
      started: runs.startedAt,
      created: runs.createdAt,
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
    const identity = row.session
      ? checkedSession(row.session, row.worker)
      : sessionOf(row.worker ?? "");
    const slash = row.model.indexOf("/");
    const common = {
      ...identity,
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
      startedAt: row.pickup ?? row.started ?? row.created,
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
  return { current: history.find((entry) => entry.active) ?? null, history };
}
