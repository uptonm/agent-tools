import type { Values } from "@agent-tools/internal";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  isNotNull,
  isNull,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { db } from "./client";
import { hashOf } from "./hash";
import { devices } from "./schema/devices";
import { openValues, sealValues } from "./sealed-values";

/** One can fail by itself. After two in a row, the owner should know. */
const FAILURES_THAT_COUNT = 2;

/**
 * For how long one sound is enough. After that, the next notification makes one
 * again, even if the owner never looked.
 */
export const QUIET_HOURS = 4;

/** More than anybody has. With another one, the first to go are those that are off, then the oldest. */
const MOST_DEVICES = 20;

const labelOf = (userId: string, id: string) => `${userId}/device/${id}`;

/** The browser makes the same one, to tell which of the devices it is. */
export const deviceIdOf = (address: string): string => hashOf(address);

const one = (userId: string, id: string) =>
  and(eq(devices.id, id), eq(devices.userId, userId));

const nothingWrong = { failures: 0, failedSince: null };
const nothingUnseen = { unseen: 0, soundedAt: null, messageSoundedAt: null };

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
    ...nothingUnseen,
    ...nothingWrong,
  };
  await db().transaction(async (transaction) => {
    const [previous] = replaces
      ? await transaction
          .select({ soundMuted: devices.soundMuted })
          .from(devices)
          .where(one(userId, replaces))
          .for("update")
      : [];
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
      .values({ id, userId, soundMuted: previous?.soundMuted, ...values })
      .onConflictDoUpdate({
        target: devices.id,
        set: values,
        setWhere: eq(devices.userId, userId),
      });
    const kept = transaction
      .select({ id: devices.id })
      .from(devices)
      .where(eq(devices.userId, userId))
      .orderBy(desc(devices.isOn), desc(devices.addedAt))
      .limit(MOST_DEVICES);
    await transaction
      .delete(devices)
      .where(and(eq(devices.userId, userId), notInArray(devices.id, kept)));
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
    .set({ isOn, ...nothingUnseen, ...nothingWrong })
    .where(and(one(userId, id), isNotNull(devices.encryptedSubscription)));
}

/** Forget only a device the owner still has switched off. */
export async function forgetDevice(
  userId: string,
  id: string,
): Promise<boolean> {
  const removed = await db()
    .delete(devices)
    .where(and(one(userId, id), eq(devices.isOn, false)))
    .returning({ id: devices.id });
  return removed.length === 1;
}

export interface Device {
  readonly id: string;
  readonly name: string;
  readonly isOn: boolean;
  readonly soundMuted: boolean;
  readonly lastAt: Date | undefined;
  readonly hasEnded: boolean;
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
      soundMuted: devices.soundMuted,
      lastAt: devices.lastAt,
      failedSince: devices.failedSince,
      hasEnded: sql<boolean>`${devices.encryptedSubscription} is null`,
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
  readonly name: string;
  readonly soundMuted: boolean;
  /** Throws when it can't be opened any more. */
  readonly subscription: () => Values;
}

const targetOf = (
  userId: string,
  {
    id,
    name,
    soundMuted,
    sealed,
  }: {
    id: string;
    name: string;
    soundMuted: boolean;
    sealed: string | null;
  },
): Target => ({
  id,
  name,
  soundMuted,
  subscription: () => openValues(labelOf(userId, id), sealed ?? ""),
});

const reachable = (userId: string) =>
  and(
    eq(devices.userId, userId),
    eq(devices.isOn, true),
    isNotNull(devices.encryptedSubscription),
  );

export async function isReachable(
  userId: string,
  id: string,
): Promise<boolean> {
  const [row] = await db()
    .select({ id: devices.id })
    .from(devices)
    .where(and(eq(devices.id, id), reachable(userId)));
  return !!row;
}

/** Every device that is on, without counting anything. */
export async function listTargets(userId: string): Promise<Target[]> {
  const rows = await db()
    .select({
      id: devices.id,
      name: devices.name,
      soundMuted: devices.soundMuted,
      sealed: devices.encryptedSubscription,
    })
    .from(devices)
    .where(reachable(userId));
  return rows.map((row) => targetOf(userId, row));
}

const isLately = (
  at: typeof devices.soundedAt | typeof devices.messageSoundedAt,
) => sql`coalesce(${at} > now() - ${QUIET_HOURS} * interval '1 hour', false)`;

/** Of the two times that a sound is noted in, the one that this notification has. */
const soundOf = (isMessage: boolean) =>
  isMessage ? "messageSoundedAt" : "soundedAt";

/**
 * Counts a notification for every device that is on, before it's sent, and says
 * whether it makes a sound there. So of two at the same time, only one does. An
 * agent's message is silent after any sound, and everything else only after one
 * that wasn't a message. So agents can't use up the sound of an approval.
 */
export async function countUnseen(
  userId: string,
  path: string,
  isMessage: boolean,
  reasonMuted: boolean,
): Promise<(Target & { readonly isLoud: boolean })[]> {
  const own = soundOf(isMessage);
  const isQuiet = isMessage
    ? or(isLately(devices.soundedAt), isLately(devices.messageSoundedAt))
    : isLately(devices.soundedAt);
  const muted = or(sql`${reasonMuted}::boolean`, devices.soundMuted);
  const rows = await db()
    .update(devices)
    .set({
      unseen: sql`${devices.unseen} + 1`,
      lastPath: path,
      lastAt: sql`now()`,
      [own]: sql`case when ${muted} or ${isQuiet} then ${devices[own]} else now() end`,
    })
    .where(reachable(userId))
    .returning({
      id: devices.id,
      name: devices.name,
      soundMuted: devices.soundMuted,
      sealed: devices.encryptedSubscription,
      isLoud: sql<boolean>`not (${muted}) and coalesce(${devices[own]} = now(), false)`,
    });
  return rows.map((row) => ({ ...targetOf(userId, row), isLoud: row.isLoud }));
}

export async function setDeviceSound(
  userId: string,
  id: string,
  soundMuted: boolean,
) {
  await db().update(devices).set({ soundMuted }).where(one(userId, id));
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
  {
    hasEnded,
    wasCounted,
    wasSilent,
    isMessage,
    wasSkipped = false,
  }: {
    hasEnded: boolean;
    wasCounted: boolean;
    wasSilent: boolean;
    isMessage: boolean;
    wasSkipped?: boolean;
  },
): Promise<void> {
  await db()
    .update(devices)
    .set({
      ...(!wasSkipped && {
        failures: sql`${devices.failures} + 1`,
        failedSince: sql`coalesce(${devices.failedSince}, now())`,
      }),
      ...(wasCounted && { unseen: sql`greatest(${devices.unseen} - 1, 0)` }),
      ...(wasCounted && !wasSilent && { [soundOf(isMessage)]: null }),
      ...(hasEnded && { encryptedSubscription: null }),
    })
    .where(one(userId, id));
}

/** The owner looks at what waits, on whichever device. */
export async function markSeen(userId: string): Promise<void> {
  await db()
    .update(devices)
    .set(nothingUnseen)
    .where(
      and(
        eq(devices.userId, userId),
        or(
          gt(devices.unseen, 0),
          isNotNull(devices.soundedAt),
          isNotNull(devices.messageSoundedAt),
        ),
      ),
    );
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

/** A preference change never enrolls a browser or removes an expired subscription. */
export async function updateDevicePreference(
  userId: string,
  id: string,
  change: { isOn: boolean } | { soundMuted: boolean },
) {
  const [updated] = await db()
    .update(devices)
    .set(
      "isOn" in change
        ? { isOn: change.isOn, ...nothingUnseen, ...nothingWrong }
        : { soundMuted: change.soundMuted },
    )
    .where(and(one(userId, id), isNotNull(devices.encryptedSubscription)))
    .returning({ id: devices.id });
  return !!updated;
}
