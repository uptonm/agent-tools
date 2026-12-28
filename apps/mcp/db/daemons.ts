import {
  type Capability,
  type Heartbeat,
  type HomeBoxAsk,
  needs,
} from "@agent-tools/internal";
import { and, eq, isNull } from "drizzle-orm";
import { serveCodeId } from "../server/settings";
import { db } from "./client";
import { daemons } from "./schema/daemons";
import { homeBoxes } from "./schema/home-box";
import { machines } from "./schema/machines";

const binding = (userId: string, id: string) =>
  and(eq(daemons.userId, userId), eq(daemons.id, id));

/** Only adopt the scoped identity already selected by the owner for this tunnel. */
export async function enroll(
  userId: string,
  id: string,
  allowed: Capability[],
) {
  return db().transaction(async (tx) => {
    const [machine] = await tx
      .select({ id: machines.id })
      .from(machines)
      .innerJoin(homeBoxes, eq(homeBoxes.machineId, machines.id))
      .where(
        and(
          eq(homeBoxes.userId, userId),
          eq(machines.userId, userId),
          eq(machines.id, id),
          eq(machines.isHomeConnection, true),
          isNull(machines.revokedAt),
        ),
      )
      .for("update");
    if (!machine) return false;
    const saved = await tx
      .insert(daemons)
      .values({ id, userId, allowed })
      .onConflictDoUpdate({
        target: daemons.id,
        set: { legacy: false, allowed, report: null, seen: null },
        setWhere: and(
          binding(userId, id),
          eq(daemons.legacy, true),
          isNull(daemons.revoked),
        ),
      })
      .returning();
    return saved.length === 1;
  });
}

/** Only an explicit owner action restores the previous paths. A signed-out
 * identity stays signed out even on a deployment that predates daemons. */
export async function restoreLegacy(userId: string, id: string) {
  const [changed] = await db()
    .update(daemons)
    .set({ legacy: true, report: null, seen: null })
    .where(
      and(
        binding(userId, id),
        eq(daemons.legacy, false),
        isNull(daemons.revoked),
      ),
    )
    .returning({ id: daemons.id });
  return !!changed;
}

export async function revokeDaemon(userId: string, id: string) {
  return db().transaction(async (tx) => {
    const [ended] = await tx
      .update(machines)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(machines.userId, userId),
          eq(machines.id, id),
          eq(machines.isHomeConnection, true),
          eq(
            machines.id,
            tx
              .select({ id: daemons.id })
              .from(daemons)
              .where(binding(userId, id)),
          ),
        ),
      )
      .returning();
    if (!ended) return false;
    await tx
      .update(daemons)
      .set({ revoked: new Date() })
      .where(binding(userId, id));
    return true;
  });
}

export async function registry(userId: string) {
  const rows = await db()
    .select({ daemon: daemons, signedOut: machines.revokedAt })
    .from(daemons)
    .innerJoin(machines, eq(machines.id, daemons.id))
    .where(eq(daemons.userId, userId));
  return rows.map(({ daemon, signedOut }) => {
    const revoked = daemon.revoked ?? signedOut;
    const online =
      !revoked && !!daemon.seen && Date.now() - daemon.seen.getTime() < 180_000;
    return {
      ...daemon,
      revoked,
      online,
      updateAvailable:
        daemon.report && serveCodeId
          ? daemon.report.code !== serveCodeId
          : null,
    };
  });
}

export async function declare(userId: string, id: string, report: Heartbeat) {
  return db().transaction(async (tx) => {
    const [row] = await tx
      .select({ allowed: daemons.allowed })
      .from(daemons)
      .innerJoin(machines, eq(machines.id, daemons.id))
      .innerJoin(
        homeBoxes,
        and(eq(homeBoxes.machineId, daemons.id), eq(homeBoxes.userId, userId)),
      )
      .where(
        and(
          binding(userId, id),
          isNull(daemons.revoked),
          eq(daemons.legacy, false),
          isNull(machines.revokedAt),
          eq(machines.userId, userId),
          eq(machines.isHomeConnection, true),
        ),
      )
      .for("update");
    if (!row || report.capabilities.some((c) => !row.allowed.includes(c)))
      return false;
    await tx
      .update(daemons)
      .set({ report, seen: new Date() })
      .where(binding(userId, id));
    return true;
  });
}

export async function permits(userId: string, id: string, ask: HomeBoxAsk) {
  const daemon = (await registry(userId)).find((d) => d.id === id);
  if (daemon?.revoked) return false;
  if (!daemon || daemon.legacy) return ask.kind !== "relay";
  const capability = needs(ask);
  return (
    daemon.online &&
    (!capability ||
      (daemon.allowed.includes(capability) &&
        !!daemon.report?.capabilities.includes(capability)))
  );
}
