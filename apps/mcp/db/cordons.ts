import {
  MachineCordoned,
  NotSure,
  StartDeferred,
  ToolError,
} from "@agent-tools/internal";
import { and, eq, gt, isNull, or, sql } from "drizzle-orm";
import { db } from "./client";
import type { Drain } from "./drains";
import { fleet, isPowerHeld, occupied } from "./fleet";
import {
  changeApprovedRun,
  placeOf,
  type Run,
  type RunChange,
  readSettings,
} from "./queue";
import {
  machineCordons,
  machineDrains,
  queueMachines,
  queuePowerSignals,
} from "./schema/machines";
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
      drainAt: machineCordons.drainAt,
    })
    .from(machineCordons)
    .where(eq(machineCordons.userId, userId))
    .orderBy(machineCordons.name);
}

export async function isCordoned(userId: string, machine: Destination) {
  return (
    blockedBy(await listCordons(userId), machine) !== undefined ||
    (await isPowerHeld(userId, machine.id))
  );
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
        .update(machineDrains)
        .set({ releasedAt: new Date() })
        .where(
          and(
            eq(machineDrains.userId, userId),
            eq(machineDrains.environment, environment),
            isNull(machineDrains.releasedAt),
          ),
        );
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

/** Cordon and request checkpoints in the same transaction as dispatch uses. */
export function startDrain(
  userId: string,
  { name, environment }: CordonTarget,
  now: Date,
) {
  return db().transaction(async (tx) => {
    await lock(tx, ["machine-cordons", userId, environment]);
    const [existing] = await tx
      .select()
      .from(machineDrains)
      .where(
        and(
          eq(machineDrains.userId, userId),
          eq(machineDrains.environment, environment),
          isNull(machineDrains.releasedAt),
        ),
      );
    if (existing) return existing;
    const [cordon] = await tx
      .insert(machineCordons)
      .values({ userId, name, environment, drainAt: now })
      .onConflictDoUpdate({
        target: [machineCordons.userId, machineCordons.environment],
        set: {
          drainAt: sql`coalesce(${machineCordons.drainAt}, ${now.toISOString()}::timestamptz)`,
        },
      })
      .returning();
    const [drain] = await tx
      .insert(machineDrains)
      .values({ userId, name, environment, startedAt: cordon?.drainAt ?? now })
      .returning();
    if (!drain) throw new Error("Could not record the drain.");
    return drain;
  });
}

/** An uncordon waits for in-flight steers and fences out stale observers. */
export function whileDraining({ userId, environment, id }: Drain) {
  return (send: () => Promise<void>) =>
    db().transaction(async (tx) => {
      await lock(tx, ["machine-cordons", userId, environment], true);
      const [drain] = await tx
        .select({ id: machineDrains.id })
        .from(machineDrains)
        .where(
          and(
            eq(machineDrains.userId, userId),
            eq(machineDrains.environment, environment),
            eq(machineDrains.id, id),
            isNull(machineDrains.releasedAt),
          ),
        );
      if (!drain)
        throw new ToolError("not_allowed", "This drain was released.");
      await send();
    });
}

export function registerOverflow(
  userId: string,
  primary: Destination,
  laptop: Destination & { system?: string },
  capacity: number,
) {
  const powerRequired =
    laptop.system === "darwin" || laptop.system === "unknown";
  return db().transaction(async (tx) => {
    await lock(tx, ["machine-cordons", userId, laptop.id]);
    await lock(tx, ["worker-places", userId]);
    const existing = (await fleet(userId, tx)).find(
      (machine) => machine.primary,
    );
    if (existing && existing.environment !== primary.id) {
      throw new ToolError(
        "not_allowed",
        "The connected primary machine differs from the saved primary.",
      );
    }
    await tx
      .insert(queueMachines)
      .values({
        userId,
        environment: primary.id,
        name: primary.name,
        primary: true,
        capacity: 0,
      })
      .onConflictDoNothing();
    await tx
      .insert(queueMachines)
      .values({
        userId,
        environment: laptop.id,
        name: laptop.name,
        primary: false,
        capacity,
        powerRequired,
      })
      .onConflictDoUpdate({
        target: [queueMachines.userId, queueMachines.environment],
        set: { capacity, ...(powerRequired && { powerRequired }) },
      });
  });
}

/** Only the owner's machine page pairs or ends a helper sign-in. */
export function pairPowerHelper(
  userId: string,
  environment: string,
  tokenHash: string | null,
) {
  return db().transaction(async (tx) => {
    await lock(tx, ["machine-cordons", userId, environment]);
    const destination = and(
      eq(queueMachines.userId, userId),
      eq(queueMachines.environment, environment),
      eq(queueMachines.primary, false),
      eq(queueMachines.powerRequired, true),
    );
    const [saved] = await tx
      .select({ tokenHash: queueMachines.powerTokenHash })
      .from(queueMachines)
      .where(destination);
    if (!saved || saved.tokenHash === tokenHash) return;
    await tx
      .update(queueMachines)
      .set({ powerTokenHash: tokenHash })
      .where(destination);
    if (saved.tokenHash)
      await tx
        .delete(queuePowerSignals)
        .where(eq(queuePowerSignals.tokenHash, saved.tokenHash));
  });
}

/** Orders a helper report with new starts without changing the manual cordon. */
export function savePowerReport(
  {
    userId,
    environment,
    tokenHash,
  }: {
    readonly userId: string;
    readonly environment: string;
    readonly tokenHash: string;
  },
  available: boolean,
) {
  return db().transaction(async (tx) => {
    await lock(tx, ["machine-cordons", userId, environment]);
    const [previous] = await tx
      .select({
        available: sql<boolean>`coalesce(${queuePowerSignals.availableUntil} > clock_timestamp(), false)`,
        draining: sql<boolean>`${queuePowerSignals.tokenHash} is not null and ${queuePowerSignals.availableUntil} is null`,
      })
      .from(queueMachines)
      .leftJoin(
        queuePowerSignals,
        eq(queuePowerSignals.tokenHash, queueMachines.powerTokenHash),
      )
      .where(
        and(
          eq(queueMachines.userId, userId),
          eq(queueMachines.environment, environment),
          eq(queueMachines.powerTokenHash, tokenHash),
        ),
      );
    if (!previous) return undefined;
    const availableUntil = available
      ? sql`clock_timestamp() + interval '45 seconds'`
      : null;
    await tx
      .insert(queuePowerSignals)
      .values({ tokenHash, availableUntil })
      .onConflictDoUpdate({
        target: queuePowerSignals.tokenHash,
        set: { availableUntil },
      });
    return available ? !previous.available : !previous.draining;
  });
}

/** Resuming an existing thread spends a place on that same machine. */
export function resumeInPlace(run: Run, change: RunChange, checkpoint = false) {
  const { userId, workerRun } = run;
  const environment = workerRun?.split("/", 1)[0];
  if (!environment) return Promise.resolve(false);
  return db().transaction(async (tx) => {
    await lock(tx, ["machine-cordons", userId, environment], true);
    if (blockedBy(await listCordons(userId, tx), { id: environment }))
      return false;
    if (await isPowerHeld(userId, environment, tx)) return false;
    const machines = await fleet(userId, tx);
    const primary = machines.find((machine) => machine.primary);
    if (primary || checkpoint) {
      const target = machines.find(
        (machine) => machine.environment === environment,
      );
      if (primary && !target) return false;
      await lock(tx, ["worker-places", userId]);
      const capacity =
        target && !target.primary
          ? target.capacity
          : (await readSettings(userId, tx)).workers;
      const places = await occupied(
        userId,
        primary?.environment ?? environment,
        tx,
      );
      if (
        places.filter((place) => place.environment === environment).length >=
        capacity
      )
        return false;
    }
    return changeApprovedRun(run, [run.state], change, run, tx);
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
      if (await isPowerHeld(userId, machine.id, tx))
        throw new MachineCordoned([machine.name ?? machine.id]);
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
      .select({ primaryOnly: runs.primaryOnly })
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
    if (await isPowerHeld(userId, machine.id, tx)) return false;
    const configured = await fleet(userId, tx);
    const primary = configured.find((entry) => entry.primary);
    const settings = await readSettings(userId, tx);
    if (primary) {
      const target = configured.find(
        ({ environment }) => environment === machine.id,
      );
      if (!target || (waitingRun.primaryOnly && !target.primary)) {
        throw new StartDeferred("This worker waits for its eligible machine.");
      }
      const busy = (await occupied(userId, primary.environment, tx)).filter(
        ({ id, environment }) => id !== request && environment === machine.id,
      );
      const capacity = target.primary ? settings.workers : target.capacity;
      if (busy.length >= capacity) {
        throw new StartDeferred("This machine's worker places are full.");
      }
    } else if (
      (await placeOf({ userId, id: request }, tx)) > settings.workers
    ) {
      throw new ToolError(
        "upstream",
        "The queue's worker places are full. It will check again.",
      );
    }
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
