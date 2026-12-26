import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "./client";
import { hashOf } from "./hash";
import { queueMachines, queuePowerSignals } from "./schema/machines";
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

export async function findPowerSignIn(token: string) {
  if (!/^atp_[0-9a-f]{64}$/.test(token)) return undefined;
  const tokenHash = hashOf(token);
  const [machine] = await db()
    .select({
      userId: queueMachines.userId,
      environment: queueMachines.environment,
    })
    .from(queueMachines)
    .where(eq(queueMachines.powerTokenHash, tokenHash));
  return machine && { ...machine, tokenHash };
}

export function powerStates(
  userId: string,
  database: Database = db(),
  environment?: string,
) {
  return database
    .select({
      environment: queueMachines.environment,
      state: sql<"available" | "draining" | "missing">`case
        when ${queuePowerSignals.tokenHash} is null then 'missing'
        when ${queuePowerSignals.availableUntil} is null then 'draining'
        when ${queuePowerSignals.availableUntil} > clock_timestamp() then 'available'
        else 'missing' end`,
    })
    .from(queueMachines)
    .leftJoin(
      queuePowerSignals,
      eq(queuePowerSignals.tokenHash, queueMachines.powerTokenHash),
    )
    .where(
      and(
        eq(queueMachines.userId, userId),
        eq(queueMachines.powerRequired, true),
        environment !== undefined
          ? eq(queueMachines.environment, environment)
          : undefined,
      ),
    );
}

export async function isPowerHeld(
  userId: string,
  environment: string,
  database: Database = db(),
): Promise<boolean> {
  const [power] = await powerStates(userId, database, environment);
  return power !== undefined && power.state !== "available";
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
