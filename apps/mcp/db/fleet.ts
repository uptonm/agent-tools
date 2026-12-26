import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "./client";
import { queueMachines } from "./schema/machines";
import { runs } from "./schema/queue";

export const DRAIN_TIMEOUT_MS = 300_000;

type Database = Pick<ReturnType<typeof db>, "select">;
export type QueueMachine = typeof queueMachines.$inferSelect;

export function fleet(userId: string, database: Database = db()) {
  return database
    .select()
    .from(queueMachines)
    .where(eq(queueMachines.userId, userId));
}

/** The environment prefix also identifies workers started before reservations existed. */
export const destinationOf = (
  run: {
    workerRun: string | null;
    startEnvironment: string | null;
  },
  primary: string,
) => run.workerRun?.split("/", 1)[0] || run.startEnvironment || primary;

export async function occupied(
  userId: string,
  primary: string,
  database: Database = db(),
) {
  const rows = await database
    .select({
      id: runs.id,
      startEnvironment: runs.startEnvironment,
      workerRun: runs.workerRun,
    })
    .from(runs)
    .where(
      and(
        eq(runs.userId, userId),
        isNull(runs.endedAt),
        or(
          inArray(runs.state, ["works", "handoff"]),
          and(
            eq(runs.state, "waits"),
            sql`${runs.pendingLaunches} is distinct from 0`,
          ),
        ),
      ),
    );
  return rows.map((row) => ({
    id: row.id,
    environment: destinationOf(row, primary),
  }));
}
