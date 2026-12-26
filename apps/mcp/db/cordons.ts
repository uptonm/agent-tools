import { MachineCordoned, NotSure, ToolError } from "@agent-tools/internal";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db } from "./client";
import { placeOf, readSettings } from "./queue";
import { machineCordons } from "./schema/machines";
import { runs } from "./schema/queue";

type Database = Pick<ReturnType<typeof db>, "select">;
type Destination = { readonly id: string; readonly name: string };
export type CordonTarget = {
  readonly name: string;
  readonly environment: string;
};

export function listCordons(userId: string, database: Database = db()) {
  return database
    .select({
      name: machineCordons.name,
      environment: machineCordons.environment,
    })
    .from(machineCordons)
    .where(eq(machineCordons.userId, userId))
    .orderBy(machineCordons.name);
}

export async function isCordoned(userId: string, machine: Destination) {
  return blockedBy(await listCordons(userId), machine) !== undefined;
}

export function blockedBy(
  cordons: Awaited<ReturnType<typeof listCordons>>,
  machine: Pick<Destination, "id">,
) {
  return cordons.find(({ environment }) => environment === machine.id);
}

function lock(
  transaction: Pick<ReturnType<typeof db>, "execute">,
  key: readonly string[],
  shared = false,
) {
  const keyText = JSON.stringify(key);
  return transaction.execute(
    shared
      ? sql`select pg_advisory_xact_lock_shared(hashtextextended(${keyText}, 0))`
      : sql`select pg_advisory_xact_lock(hashtextextended(${keyText}, 0))`,
  );
}

export function saveCordon(
  userId: string,
  { name, environment }: CordonTarget,
  cordoned: boolean,
) {
  return db().transaction(async (tx) => {
    await lock(tx, ["machine-cordons", userId, environment]);
    if (!cordoned) {
      await tx
        .delete(machineCordons)
        .where(
          and(
            eq(machineCordons.userId, userId),
            eq(machineCordons.environment, environment),
          ),
        );
      return;
    }
    await tx
      .insert(machineCordons)
      .values({ userId, name, environment })
      .onConflictDoUpdate({
        target: [machineCordons.userId, machineCordons.environment],
        set: { name },
      });
  });
}

/** Orders the outgoing request with cordon changes to this destination. */
export async function dispatchOnMachine<T>(
  userId: string,
  machine: { readonly id: string; readonly name?: string },
  send: () => Promise<T>,
): Promise<T> {
  let answered = false;
  try {
    return await db().transaction(async (tx) => {
      await lock(tx, ["machine-cordons", userId, machine.id], true);
      const cordon = blockedBy(await listCordons(userId, tx), machine);
      if (cordon) throw new MachineCordoned([machine.name ?? cordon.name]);
      const result = await send();
      answered = true;
      return result;
    });
  } catch (error) {
    // A database failure after dispatch cannot justify resending the request.
    if (answered) throw new NotSure();
    throw error;
  }
}

/** The last database step before launch. A lost reply must be retried on the same machine. */
export function admitStart(
  userId: string,
  request: string,
  machine: Destination,
) {
  return db().transaction(async (tx) => {
    const waiting = and(
      eq(runs.id, request),
      eq(runs.userId, userId),
      eq(runs.state, "waits"),
      isNull(runs.endedAt),
      or(isNull(runs.startEnvironment), eq(runs.startEnvironment, machine.id)),
    );
    // A refusal can be returning this run to Linear. Wait for the run before
    // taking the capacity lock shared with other starts.
    const [waitingRun] = await tx
      .select({ id: runs.id })
      .from(runs)
      .where(waiting)
      .for("update");
    if (!waitingRun)
      throw new ToolError(
        "upstream",
        "The queue's start changed. It will check again.",
      );
    await lock(tx, ["worker-places", userId]);
    if (blockedBy(await listCordons(userId, tx), machine)) return false;
    const place = await placeOf({ userId, id: request }, tx);
    if (place > (await readSettings(userId, tx)).workers)
      throw new ToolError(
        "upstream",
        "The queue's worker places are full. It will check again.",
      );
    await tx
      .update(runs)
      .set({
        startEnvironment: machine.id,
        pendingLaunches: sql`coalesce(${runs.pendingLaunches}, 1) + 1`,
        startAdmittedAt: sql`greatest(date_trunc('milliseconds', clock_timestamp()), ${runs.startAdmittedAt} + interval '1 millisecond')`,
        cordonedMachines: null,
        startDeferred: false,
      })
      .where(waiting);
    return true;
  });
}

/** A definite refusal accounts for exactly one launch. Earlier lost replies still count. */
export async function releaseRefusedLaunch(
  userId: string,
  request: string,
  machine: Destination,
) {
  const [run] = await db()
    .update(runs)
    .set({
      pendingLaunches: sql`${runs.pendingLaunches} - 1`,
      startEnvironment: sql`case when ${runs.pendingLaunches} = 1 then null else ${runs.startEnvironment} end`,
    })
    .where(
      and(
        eq(runs.id, request),
        eq(runs.userId, userId),
        eq(runs.state, "waits"),
        isNull(runs.endedAt),
        eq(runs.startEnvironment, machine.id),
        gt(runs.pendingLaunches, 0),
      ),
    )
    .returning({ pendingLaunches: runs.pendingLaunches });
  return run?.pendingLaunches === 0;
}
