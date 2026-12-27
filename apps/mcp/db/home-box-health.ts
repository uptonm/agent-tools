import { and, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { db } from "./client";
import type { findHomeBox } from "./home-box";
import { type HomeBoxHealth, homeBoxes } from "./schema/home-box";
import { machines } from "./schema/machines";

export const HEALTH_INTERVAL_MS = 15 * 60_000;
export const HEALTH_WINDOW_MS = 24 * 60 * 60_000;
export const HEALTH_GAP_MS = 2 * HEALTH_INTERVAL_MS;

type Revision = NonNullable<
  Awaited<ReturnType<typeof findHomeBox>>
>["revision"];

/** Save a bounded history. A probe from before a newer probe or key change cannot overwrite it. */
export async function recordHomeBoxHealth(
  userId: string,
  revision: Revision,
  at: number,
  online: boolean,
): Promise<HomeBoxHealth | null> {
  const where = and(
    eq(homeBoxes.userId, userId),
    eq(homeBoxes.encryptedToken, revision.token),
    eq(homeBoxes.encryptedAccessSecret, revision.access),
  );
  return db().transaction(async (tx) => {
    const [row] = await tx
      .select({ health: homeBoxes.health, lastSeenAt: homeBoxes.lastSeenAt })
      .from(homeBoxes)
      .where(where)
      .for("update");
    if (!row) return null;
    const before = row.health?.observations ?? [];
    const last = before.at(-1);
    if (last && at <= last.at) return row.health;

    // Keep changes immediately. Repeated checks in the same minute only need one sample.
    const same = last?.online === online;
    if (same && Math.floor(at / 60_000) === Math.floor(last.at / 60_000)) {
      return row.health;
    }
    const health: HomeBoxHealth = {
      observations: [
        ...before.filter(
          (entry) => at - entry.at < HEALTH_WINDOW_MS + HEALTH_GAP_MS,
        ),
        { at, online, since: same ? last.since : at },
      ].slice(-1500),
      lastHandshakeAt: online ? at : (row.health?.lastHandshakeAt ?? null),
    };
    await tx
      .update(homeBoxes)
      .set({
        health,
        healthCheckedAt: new Date(at),
        lastSeenAt:
          online && at - (row.lastSeenAt?.getTime() ?? 0) >= 60_000
            ? new Date(at)
            : row.lastSeenAt,
      })
      .where(where);
    return health;
  });
}

const lastCheck = sql<Date>`date_trunc('minute', coalesce(${homeBoxes.healthCheckedAt}, ${homeBoxes.lastSeenAt}))`;

function observedHomes() {
  return db()
    .select({ userId: homeBoxes.userId, lastAt: lastCheck })
    .from(homeBoxes)
    .innerJoin(machines, eq(machines.id, homeBoxes.machineId))
    .$dynamic();
}

const canCheck = and(
  isNotNull(homeBoxes.lastSeenAt),
  isNull(machines.revokedAt),
);

export async function nextHomeBoxHealthCheck(): Promise<Date | null> {
  const [first] = await observedHomes()
    .where(canCheck)
    .orderBy(lastCheck)
    .limit(1);
  return first ? new Date(first.lastAt.getTime() + HEALTH_INTERVAL_MS) : null;
}

export async function homeBoxesDueForHealthCheck(now: Date, limit: number) {
  return observedHomes()
    .where(
      and(
        canCheck,
        lte(lastCheck, new Date(now.getTime() - HEALTH_INTERVAL_MS)),
      ),
    )
    .orderBy(lastCheck, homeBoxes.userId)
    .limit(limit);
}
