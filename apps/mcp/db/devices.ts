import type { Values } from "@agent-tools/internal";
import { and, asc, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "./client";
import { hashOf } from "./hash";
import { devices } from "./schema/devices";
import { openValues, sealValues } from "./sealed-values";

/** One can fail by itself. After two in a row, the owner should know. */
const FAILURES_THAT_COUNT = 2;

const labelOf = (userId: string, id: string) => `${userId}/device/${id}`;

/** The browser makes the same one, to tell which of the devices it is. */
export const deviceIdOf = (address: string): string => hashOf(address);

const one = (userId: string, id: string) =>
  and(eq(devices.id, id), eq(devices.userId, userId));

const nothingWrong = { failures: 0, failedSince: null };

/**
 * Turns notifications on for a browser. When it had another address before,
 * that one goes: `replaces`, or one of the same name that ended.
 */
export async function addDevice(
  userId: string,
  {
    address,
    name,
    subscription,
    replaces,
  }: {
    address: string;
    name: string;
    subscription: Values;
    replaces?: string | undefined;
  },
): Promise<void> {
  const id = deviceIdOf(address);
  const values = {
    name,
    isOn: true,
    encryptedSubscription: sealValues(labelOf(userId, id), subscription),
    unseen: 0,
    ...nothingWrong,
  };
  await db().transaction(async (transaction) => {
    const isGone = and(
      eq(devices.name, name),
      isNull(devices.encryptedSubscription),
    );
    await transaction
      .delete(devices)
      .where(
        and(
          eq(devices.userId, userId),
          replaces ? or(isGone, eq(devices.id, replaces)) : isGone,
        ),
      );
    await transaction
      .insert(devices)
      .values({ id, userId, ...values })
      .onConflictDoUpdate({
        target: devices.id,
        set: values,
        setWhere: eq(devices.userId, userId),
      });
  });
}

/** One that ended can only be turned on again in its own browser. Once it's off, nothing is left of it. */
export async function switchDevice(
  userId: string,
  id: string,
  isOn: boolean,
): Promise<void> {
  const hasEnded = isNull(devices.encryptedSubscription);
  if (!isOn)
    await db()
      .delete(devices)
      .where(and(one(userId, id), hasEnded));
  await db()
    .update(devices)
    .set({ isOn, unseen: 0, ...nothingWrong })
    .where(and(one(userId, id), isNotNull(devices.encryptedSubscription)));
}

export interface Device {
  readonly id: string;
  readonly name: string;
  readonly isOn: boolean;
  readonly lastAt: Date | undefined;
  /** Since when notifications don't get there. Undefined when they do, as far as anyone knows. */
  readonly failsSince: Date | undefined;
}

const fails = sql<boolean>`(${devices.encryptedSubscription} is null or ${devices.failures} >= ${FAILURES_THAT_COUNT})`;

export async function listDevices(userId: string): Promise<Device[]> {
  const rows = await db()
    .select({
      id: devices.id,
      name: devices.name,
      isOn: devices.isOn,
      lastAt: devices.lastAt,
      failedSince: devices.failedSince,
      fails,
    })
    .from(devices)
    .where(eq(devices.userId, userId))
    .orderBy(asc(devices.addedAt));
  return rows.map(({ lastAt, failedSince, fails, ...device }) => ({
    ...device,
    lastAt: lastAt ?? undefined,
    failsSince: fails ? (failedSince ?? undefined) : undefined,
  }));
}

/** A device that a notification can go to. */
export interface Target {
  readonly id: string;
  readonly subscription: Values;
}

const open = (
  userId: string,
  rows: { id: string; sealed: string | null }[],
): Target[] =>
  rows.flatMap(({ id, sealed }) =>
    sealed
      ? [{ id, subscription: openValues(labelOf(userId, id), sealed) }]
      : [],
  );

const reachable = (userId: string) =>
  and(
    eq(devices.userId, userId),
    eq(devices.isOn, true),
    isNotNull(devices.encryptedSubscription),
  );

/** Every device that is on, without counting anything. */
export async function listTargets(userId: string): Promise<Target[]> {
  const rows = await db()
    .select({ id: devices.id, sealed: devices.encryptedSubscription })
    .from(devices)
    .where(reachable(userId));
  return open(userId, rows);
}

/**
 * Counts a notification for every device that is on, before it's sent. So of
 * two at the same time, only one is the first that the owner hasn't seen.
 */
export async function countUnseen(
  userId: string,
  path: string,
): Promise<(Target & { readonly isFirst: boolean })[]> {
  const rows = await db()
    .update(devices)
    .set({
      unseen: sql`${devices.unseen} + 1`,
      lastPath: path,
      lastAt: sql`now()`,
    })
    .where(reachable(userId))
    .returning({
      id: devices.id,
      sealed: devices.encryptedSubscription,
      unseen: devices.unseen,
    });
  const first = new Set(
    rows.filter(({ unseen }) => unseen === 1).map(({ id }) => id),
  );
  return open(userId, rows).map((target) => ({
    ...target,
    isFirst: first.has(target.id),
  }));
}

export async function recordArrival(userId: string, id: string): Promise<void> {
  await db()
    .update(devices)
    .set(nothingWrong)
    .where(and(one(userId, id), gt(devices.failures, 0)));
}

/** The next one makes the sound that this one didn't. */
export async function recordFailure(
  userId: string,
  id: string,
  { hasEnded, wasCounted }: { hasEnded: boolean; wasCounted: boolean },
): Promise<void> {
  await db()
    .update(devices)
    .set({
      failures: sql`${devices.failures} + 1`,
      failedSince: sql`coalesce(${devices.failedSince}, now())`,
      ...(wasCounted && { unseen: sql`greatest(${devices.unseen} - 1, 0)` }),
      ...(hasEnded && { encryptedSubscription: null }),
    })
    .where(one(userId, id));
}

/** The owner looks at what waits, on whichever device. */
export async function markSeen(userId: string): Promise<void> {
  await db()
    .update(devices)
    .set({ unseen: 0 })
    .where(and(eq(devices.userId, userId), gt(devices.unseen, 0)));
}

/** What went to a device in the last `seconds` that the owner hasn't looked at. */
export async function findUnseen(
  userId: string,
  id: string,
  seconds: number,
): Promise<{ count: number; lastPath: string } | undefined> {
  const [device] = await db()
    .select({ count: devices.unseen, lastPath: devices.lastPath })
    .from(devices)
    .where(
      and(
        one(userId, id),
        gt(devices.unseen, 0),
        sql`${devices.lastAt} > now() - ${seconds} * interval '1 second'`,
      ),
    );
  return device?.lastPath
    ? { count: device.count, lastPath: device.lastPath }
    : undefined;
}
