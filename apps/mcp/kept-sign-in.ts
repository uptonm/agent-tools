import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type { Service, Values } from "@agent-tools/internal";
import { getCache } from "@vercel/functions";
import { z } from "zod";
import { forToolsNow } from "./connect/oauth-tokens";
import { openConnection, readSealedConnection } from "./db/connections";
import { codeOf } from "./server/trace";

/**
 * A copy of a sign-in outside the database, in Vercel's Runtime Cache, so that
 * `clock` can look at what runs without waking the database. It's the only
 * place that writes, reads or removes one, and `may-import.json` names who may
 * use it.
 *
 * The copy is the encrypted text from the database as it is. Only this server
 * can open it, and only as the sign-in of this user at this service. The cache
 * may forget it at any time, and then the database is asked.
 */

/** Which services may have a copy there at all. */
const SERVICES: readonly Service[] = ["t3-code"];

const HOURS_KEPT = 6;
/** Longer than a look can take. So one that read a sign-in before it was removed can't put it back. */
const MINUTES_GONE = 10;
const PATIENCE_MS = 2_000;
const TRIES = 2;

const copySchema = z.object({ sealed: z.string(), keptAt: z.number() });
const goneSchema = z.object({ gone: z.string() });

/** As much of the cache as this needs. Tests give a stand-in. */
export interface SignInStore {
  get(key: string): Promise<unknown>;
  set(
    key: string,
    value: unknown,
    options: { ttl: number; name: string },
  ): Promise<void>;
}

const runtimeCache = (): SignInStore => getCache({ namespace: "sign-ins" });

const keyOf = (userId: string, service: Service) => `${userId}/${service}`;

/** Undefined when the cache fails or doesn't answer. Nothing may hang on it. */
async function soon<Result>(
  ask: () => Promise<Result>,
): Promise<Result | undefined> {
  const stop = new AbortController();
  const tooSlow = sleep(PATIENCE_MS, undefined, { signal: stop.signal });
  try {
    return await Promise.race([ask(), tooSlow]);
  } catch (error) {
    console.error(`A kept sign-in: the cache failed. Error: ${codeOf(error)}.`);
    return undefined;
  } finally {
    stop.abort();
    tooSlow.catch(() => {});
  }
}

/** Without a name, Vercel would call it by its key, and that has the user's ID in it. */
const write = (
  store: SignInStore,
  key: string,
  value: unknown,
  minutes: number,
) => soon(() => store.set(key, value, { ttl: minutes * 60, name: "sign-in" }));

/** Copies the sign-in that's in the database now. Call it while that's awake anyway. */
export async function keepSignIn(
  userId: string,
  service: Service,
  store: SignInStore = runtimeCache(),
): Promise<void> {
  if (!SERVICES.includes(service)) {
    throw new Error(`Nobody may keep a copy of the sign-in for ${service}.`);
  }
  const sealed = await readSealedConnection(userId, service);
  if (!sealed) return;
  const key = keyOf(userId, service);
  const there = await soon(() => store.get(key));
  if (goneSchema.safeParse(there).success) return;
  await write(store, key, { sealed, keptAt: Date.now() }, HOURS_KEPT * 60);
}

/**
 * What tools get of the sign-in, without asking the database. Undefined when
 * there's no copy, when it's too old, and when the sign-in has ended.
 */
export async function readKeptSignIn(
  userId: string,
  service: Service,
  store: SignInStore = runtimeCache(),
): Promise<Values | undefined> {
  const { data } = copySchema.safeParse(
    await soon(() => store.get(keyOf(userId, service))),
  );
  if (!data) return undefined;
  const age = Date.now() - data.keptAt;
  if (age < 0 || age >= HOURS_KEPT * 60 * 60_000) return undefined;
  try {
    return forToolsNow(openConnection(userId, service, data.sealed));
  } catch (error) {
    // Encrypted with another key, or for somebody else.
    console.error(`A kept sign-in didn't open. Error: ${codeOf(error)}.`);
    return undefined;
  }
}

/**
 * Removes the copy, before the sign-in itself is ended or replaced. Returns
 * whether it's surely gone.
 *
 * Vercel's cache reports no error, and a copy that it can't read looks like one
 * that isn't there. So this writes something else in its place, and only
 * believes it when that comes back.
 */
export async function removeKeptSignIn(
  userId: string,
  service: Service,
  store: SignInStore = runtimeCache(),
): Promise<boolean> {
  if (!SERVICES.includes(service)) return true;
  const key = keyOf(userId, service);
  const gone = randomUUID();
  for (let left = TRIES; left > 0; left--) {
    await write(store, key, { gone }, MINUTES_GONE);
    const { data } = goneSchema.safeParse(await soon(() => store.get(key)));
    if (data?.gone === gone) return true;
  }
  return false;
}
