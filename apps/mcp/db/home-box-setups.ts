import type { Keys, Setup } from "@agent-tools/cloudflare/home-box";
import { seal, unseal } from "@agent-tools/internal";
import { and, eq, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { settings } from "../server/settings";
import { db } from "./client";
import { saveHomeBox } from "./home-box";
import { homeBoxes, homeBoxSetups, type SetupSignIn } from "./schema/home-box";

/** Longer than Vercel lets a request run, so a run that died can't block the next one for good. */
const BUSY_FOR = sql`now() + interval '6 minutes'`;

/** How long to mention a sign-in when nobody knows its end. */
const DAY_MS = 24 * 60 * 60_000;

const labelOf = (userId: string) => `${userId}/home box setup`;

export interface SavedSetup {
  readonly machineId: string | null;
  readonly made: Setup | null;
  /** Null once the home box was saved with them, and once the setup can't be finished any more. */
  readonly keys: Partial<Keys> | null;
  readonly isBusy: boolean;
  /** A sign-in at Cloudflare that may still be active, because nobody saw it end. */
  readonly openSignIn: SetupSignIn | null;
}

function unlessOver(signIn: SetupSignIn | null): SetupSignIn | null {
  if (!signIn) return null;
  const { startedAt, endsAt } = signIn;
  const until = endsAt ? Date.parse(endsAt) : Date.parse(startedAt) + DAY_MS;
  return until < Date.now() ? null : signIn;
}

const isFree = () =>
  or(isNull(homeBoxSetups.busyUntil), lt(homeBoxSetups.busyUntil, sql`now()`));

type Row = typeof homeBoxSetups.$inferSelect;

function read(userId: string, row: Row): SavedSetup {
  const { machineId, made, encryptedKeys, busyUntil, signIn } = row;
  const key = settings().KEY_ENCRYPTION_KEY;
  return {
    ...{ machineId, made },
    isBusy: busyUntil !== null && busyUntil > new Date(),
    openSignIn: unlessOver(signIn),
    keys:
      encryptedKeys === null
        ? null
        : JSON.parse(unseal(key, labelOf(userId), encryptedKeys)),
  };
}

export async function readSetup(
  userId: string,
): Promise<SavedSetup | undefined> {
  const [row] = await db()
    .select()
    .from(homeBoxSetups)
    .where(eq(homeBoxSetups.userId, userId));
  return row && read(userId, row);
}

/** Starts a run, unless one is going on: then it's undefined. Returns the last one. */
export async function claimSetup(
  userId: string,
): Promise<SavedSetup | undefined> {
  const [row] = await db()
    .insert(homeBoxSetups)
    .values({ userId, busyUntil: BUSY_FOR })
    .onConflictDoUpdate({
      target: homeBoxSetups.userId,
      set: { busyUntil: BUSY_FOR },
      setWhere: isFree(),
    })
    .returning();
  return row && read(userId, row);
}

type Changes = Partial<
  Pick<Row, "machineId" | "made" | "busyUntil" | "signIn">
> & { keys?: SavedSetup["keys"] };

export async function noteSetup(
  userId: string,
  { keys, ...rest }: Changes,
): Promise<void> {
  const key = settings().KEY_ENCRYPTION_KEY;
  const encryptedKeys =
    keys && seal(key, labelOf(userId), JSON.stringify(keys));
  await db()
    .update(homeBoxSetups)
    .set({ ...rest, ...(encryptedKeys !== undefined && { encryptedKeys }) })
    .where(eq(homeBoxSetups.userId, userId));
}

/** Leaves what the last run made to the owner. No later run looks for it. */
export async function forgetSetup(userId: string): Promise<void> {
  await db()
    .update(homeBoxSetups)
    .set({ made: null, encryptedKeys: null })
    .where(and(eq(homeBoxSetups.userId, userId), isFree()));
}

/**
 * Saves the home box with the keys of one run. Does nothing when another run
 * has started since, when they were used already, or when there's a home box by
 * now: then they're only forgotten.
 */
export async function saveBoxOf(
  userId: string,
  setup: { tag: string; machineId: string; hostname: string; keys: Keys },
): Promise<void> {
  const { tag, machineId, hostname, keys } = setup;
  await db().transaction(async (transaction) => {
    const taken = await transaction
      .update(homeBoxSetups)
      .set({ encryptedKeys: null })
      .where(
        and(
          eq(homeBoxSetups.userId, userId),
          sql`${homeBoxSetups.made}->>'tag' = ${tag}`,
          isNotNull(homeBoxSetups.encryptedKeys),
          isFree(),
        ),
      )
      .returning({ userId: homeBoxSetups.userId });
    if (taken.length === 0) return;
    const [box] = await transaction
      .select({ userId: homeBoxes.userId })
      .from(homeBoxes)
      .where(eq(homeBoxes.userId, userId));
    if (box) return;
    const address = `https://${hostname}`;
    await saveHomeBox(userId, { machineId, address, ...keys }, transaction);
  });
}
