import { randomUUID } from "node:crypto";
import { seal, unseal } from "@agent-tools/internal";
import { and, desc, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import { settings } from "../server/settings";
import { db } from "./client";
import {
  type Picked,
  queueSettings,
  type RunState,
  runs,
  tasks,
} from "./schema/queue";

export type { Picked, RunState };

/** With these, a run has no end yet. Only `works` has a worker. */
export const OPEN: readonly RunState[] = ["waits", "works", "asks", "merging"];

export interface Settings {
  readonly workers: number;
  readonly models: readonly string[];
  readonly projects: readonly Picked[];
  readonly toldLowAt: Date | null;
}

/** Until the owner sets something: two workers, and nothing to work on. */
const START: Settings = {
  workers: 2,
  models: [],
  projects: [],
  toldLowAt: null,
};

export async function readSettings(userId: string): Promise<Settings> {
  const [row] = await db()
    .select()
    .from(queueSettings)
    .where(eq(queueSettings.userId, userId));
  return row ?? START;
}

export async function saveSettings(
  userId: string,
  change: Partial<Settings>,
): Promise<void> {
  const row = { ...(await readSettings(userId)), ...change, userId };
  await db()
    .insert(queueSettings)
    .values(row)
    .onConflictDoUpdate({ target: queueSettings.userId, set: change });
}

/** The owner's yes for one task. */
export interface Approved {
  readonly issueId: string;
  readonly version: string;
  readonly plan: string;
  readonly approvedAt: Date;
  readonly addedByRunId: string | null;
}

/** Every yes of this owner, by Linear's ID of the issue. */
export async function approvals(
  userId: string,
): Promise<Map<string, Approved>> {
  const rows = await db().select().from(tasks).where(eq(tasks.userId, userId));
  return new Map(rows.map((row) => [row.issueId, row]));
}

/** Saves a yes for each of these texts. A newer one replaces the one before. */
export async function approve(
  userId: string,
  texts: readonly Pick<Approved, "issueId" | "version" | "plan">[],
  now: Date,
  addedByRunId: string | null = null,
): Promise<void> {
  for (const text of texts) {
    const yes = { ...text, approvedAt: now, addedByRunId };
    await db()
      .insert(tasks)
      .values({ userId, ...yes })
      .onConflictDoUpdate({ target: [tasks.userId, tasks.issueId], set: yes });
  }
}

/** Takes a yes back, so that the task starts only with the next one. */
export async function takeBack(userId: string, issueId: string): Promise<void> {
  await db()
    .delete(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.issueId, issueId)));
}

const key = () => settings().KEY_ENCRYPTION_KEY;

/** Whose run it is, is part of the seal: words that were moved to another row don't open. */
const labelOf = (userId: string, id: string, what: "text" | "report") =>
  `${userId}/run/${id}/${what}`;

type Row = typeof runs.$inferSelect;

function toRun({ encryptedText, encryptedReport, ...row }: Row) {
  const open = (what: "text" | "report", sealed: string) =>
    unseal(key(), labelOf(row.userId, row.id, what), sealed);
  return {
    ...row,
    text: open("text", encryptedText),
    report:
      encryptedReport === null ? undefined : open("report", encryptedReport),
  };
}

export type Run = ReturnType<typeof toRun>;

/** What a new run starts with. */
export type NewRun = Pick<
  Run,
  "issueId" | "task" | "plan" | "attempt" | "model" | "text" | "version"
> & { readonly notBefore?: Date | null };

/** Puts a task in line. Undefined, and nothing saved, when it has a run that isn't over. */
export async function addRun(
  userId: string,
  { text, ...run }: NewRun,
): Promise<string | undefined> {
  const id = randomUUID();
  const encryptedText = seal(key(), labelOf(userId, id, "text"), text);
  const added = await db()
    .insert(runs)
    .values({ ...run, id, userId, state: "waits", encryptedText })
    .onConflictDoNothing()
    .returning({ id: runs.id });
  return added[0]?.id;
}

/** A run of this owner's. Undefined when there's none, also for somebody else's. */
export async function findRun(
  userId: string,
  id: string,
): Promise<Run | undefined> {
  const [row] = await db()
    .select()
    .from(runs)
    .where(and(eq(runs.userId, userId), eq(runs.id, id)));
  return row && toRun(row);
}

/** The runs that aren't over, the oldest first, and those that ended since `since`. */
export async function listRuns(userId: string, since: Date): Promise<Run[]> {
  const rows = await db()
    .select()
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        or(isNull(runs.endedAt), gt(runs.endedAt, since)),
      ),
    )
    .orderBy(runs.createdAt);
  return rows.map(toRun);
}

/** The last run of each of these tasks that has ended, with what it left behind. */
export async function lastEnded(
  userId: string,
  issueId: string,
): Promise<Run | undefined> {
  const [row] = await db()
    .select()
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.issueId, issueId),
        inArray(runs.state, ["done", "failed", "stopped"]),
      ),
    )
    .orderBy(desc(runs.endedAt))
    .limit(1);
  return row && toRun(row);
}

/** How many runs of a task have failed since the owner's last yes to it. */
export async function failedSince(
  userId: string,
  issueId: string,
  since: Date,
): Promise<number> {
  const [row] = await db()
    .select({ count: sql<number>`count(*)::int` })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        eq(runs.issueId, issueId),
        eq(runs.state, "failed"),
        gt(runs.endedAt, since),
      ),
    );
  return row?.count ?? 0;
}

/** How many workers this owner has now. Asked right before each start. */
export async function countWorking(userId: string): Promise<number> {
  const [row] = await db()
    .select({ count: sql<number>`count(*)::int` })
    .from(runs)
    .where(and(eq(runs.userId, userId), eq(runs.state, "works")));
  return row?.count ?? 0;
}

/** What changes in a run. `report` is sealed here. */
export type RunChange = Partial<
  Pick<
    Row,
    | "state"
    | "model"
    | "workerRun"
    | "pullRequest"
    | "notBefore"
    | "toldAt"
    | "startedAt"
    | "endedAt"
  >
> & { readonly report?: string };

/**
 * Changes a run that's still in one of these states, in one step. False, and
 * nothing changed, when it isn't: then somebody else was faster.
 */
export async function changeRun(
  { userId, id }: Pick<Run, "userId" | "id">,
  from: readonly RunState[],
  { report, ...change }: RunChange,
): Promise<boolean> {
  const changed = await db()
    .update(runs)
    .set({
      ...change,
      ...(report !== undefined && {
        encryptedReport: seal(key(), labelOf(userId, id, "report"), report),
      }),
    })
    .where(and(eq(runs.id, id), inArray(runs.state, [...from])))
    .returning({ id: runs.id });
  return changed.length > 0;
}

/** Every owner with a run that the queue has to look at. */
export async function ownersWithRuns(): Promise<string[]> {
  const rows = await db()
    .selectDistinct({ userId: runs.userId })
    .from(runs)
    .where(inArray(runs.state, ["waits", "works", "merging"]));
  return rows.map(({ userId }) => userId);
}
