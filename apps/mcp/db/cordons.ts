import { ToolError } from "@agent-tools/internal";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "./client";
import { placeOf, readSettings } from "./queue";
import { machineCordons } from "./schema/machines";
import { runs } from "./schema/queue";

type Database = Pick<ReturnType<typeof db>, "select">;
type Destination = { readonly id: string; readonly name: string };
export type CordonTarget = {
  readonly name: string;
  readonly environment: string | null;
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
  machine: Destination,
) {
  return cordons.find(({ environment }) => environment === machine.id);
}

/** Orders a cordon change and a dispatch admission for the same owner. */
function lock(
  transaction: Pick<ReturnType<typeof db>, "execute">,
  userId: string,
) {
  return transaction.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`${userId}/machine-cordons`}, 0))`,
  );
}

export function saveCordon(
  userId: string,
  { name, environment }: CordonTarget,
  cordoned: boolean,
) {
  return db().transaction(async (tx) => {
    await lock(tx, userId);
    const target = environment === null ? `name:${name}` : `t3:${environment}`;
    if (!cordoned) {
      await tx
        .delete(machineCordons)
        .where(
          and(
            eq(machineCordons.userId, userId),
            eq(machineCordons.target, target),
          ),
        );
      return;
    }
    await tx
      .insert(machineCordons)
      .values({ userId, target, name, environment })
      .onConflictDoUpdate({
        target: [machineCordons.userId, machineCordons.target],
        set: { name },
      });
  });
}

/** The last database step before launch. A lost reply must be retried on the same machine. */
export function admitStart(
  userId: string,
  request: string,
  machine: Destination,
) {
  return db().transaction(async (tx) => {
    await lock(tx, userId);
    if (blockedBy(await listCordons(userId, tx), machine)) return false;
    const place = await placeOf({ userId, id: request }, tx);
    if (place > (await readSettings(userId, tx)).workers)
      throw new ToolError(
        "upstream",
        "The queue's worker places are full. It will check again.",
      );
    const [run] = await tx
      .update(runs)
      .set({ startEnvironment: machine.id, cordonedMachines: null })
      .where(
        and(
          eq(runs.id, request),
          eq(runs.userId, userId),
          eq(runs.state, "waits"),
          isNull(runs.endedAt),
          or(
            isNull(runs.startEnvironment),
            eq(runs.startEnvironment, machine.id),
          ),
        ),
      )
      .returning({ id: runs.id });
    if (!run)
      throw new ToolError(
        "upstream",
        "The queue's start changed. It will check again.",
      );
    return true;
  });
}
