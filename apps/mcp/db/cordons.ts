import { ToolError } from "@agent-tools/internal";
import { and, arrayOverlaps, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "./client";
import { machineCordons } from "./schema/machines";
import { runs } from "./schema/queue";

type Database = Pick<ReturnType<typeof db>, "select">;
type Destination = { readonly id: string; readonly name: string };

export function listCordons(userId: string, database: Database = db()) {
  return database
    .select({
      name: machineCordons.name,
      environments: machineCordons.environments,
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
  return cordons.find(
    ({ name, environments }) =>
      name === machine.name || environments.includes(machine.id),
  );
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
  name: string,
  environments: string[],
  cordoned: boolean,
) {
  return db().transaction(async (tx) => {
    await lock(tx, userId);
    const where = and(
      eq(machineCordons.userId, userId),
      or(
        eq(machineCordons.name, name),
        environments.length
          ? arrayOverlaps(machineCordons.environments, environments)
          : undefined,
      ),
    );
    if (!cordoned) {
      await tx.delete(machineCordons).where(where);
      return;
    }
    const old = await tx.delete(machineCordons).where(where).returning({
      environments: machineCordons.environments,
    });
    const ids = [
      ...new Set([...old.flatMap((row) => row.environments), ...environments]),
    ];
    await tx.insert(machineCordons).values({ userId, name, environments: ids });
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
    const [run] = await tx
      .update(runs)
      .set({ startEnvironment: machine.id })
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
