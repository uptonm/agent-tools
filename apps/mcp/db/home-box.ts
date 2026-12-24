import { randomBytes } from "node:crypto";
import { seal, unseal } from "@agent-tools/internal";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { settings } from "../settings";
import { db } from "./client";
import { homeBoxes, machines } from "./schema";

/** How the hosted app reaches the home box, and the two secrets that get it in. */
export interface HomeBox {
  readonly address: string;
  readonly accessId: string;
  readonly accessSecret: string;
  /** Ours. The box fetches it with its machine token. */
  readonly token: string;
}

export interface AccessToken {
  readonly accessId: string;
  readonly accessSecret: string;
  /** As the owner copied it from Cloudflare, which doesn't tell us. */
  readonly accessExpiresOn: string | null;
}

const newToken = () => `ahb_${randomBytes(32).toString("base64url")}`;

const labelOf = (userId: string, what: "access" | "token") =>
  `${userId}/home box ${what}`;
const lock = (userId: string, what: "access" | "token", secret: string) =>
  seal(settings().KEY_ENCRYPTION_KEY, labelOf(userId, what), secret);
const unlock = (userId: string, what: "access" | "token", sealed: string) =>
  unseal(settings().KEY_ENCRYPTION_KEY, labelOf(userId, what), sealed);

/** The home box and the machine it is, or undefined before it's set up. */
export async function findHomeBox(userId: string) {
  const [row] = await db()
    .select({ box: homeBoxes, machine: machines })
    .from(homeBoxes)
    .innerJoin(machines, eq(machines.id, homeBoxes.machineId))
    .where(eq(homeBoxes.userId, userId));
  if (!row) return undefined;
  const { box, machine } = row;
  return {
    address: box.address,
    accessId: box.accessId,
    accessSecret: unlock(userId, "access", box.encryptedAccessSecret),
    accessExpiresOn: box.accessExpiresOn,
    token: unlock(userId, "token", box.encryptedToken),
    lastSeenAt: box.lastSeenAt,
    machine: { name: machine.name, revokedAt: machine.revokedAt },
  };
}

/** Where the home box is, or undefined before it's set up. */
export async function homeBoxAddress(
  userId: string,
): Promise<string | undefined> {
  const [row] = await db()
    .select({ address: homeBoxes.address })
    .from(homeBoxes)
    .where(eq(homeBoxes.userId, userId));
  return row?.address;
}

/** A new box always gets a new token of ours. */
export async function saveHomeBox(
  userId: string,
  box: AccessToken & { machineId: string; address: string },
): Promise<void> {
  const { accessSecret, ...rest } = box;
  const values = {
    ...rest,
    encryptedAccessSecret: lock(userId, "access", accessSecret),
    encryptedToken: lock(userId, "token", newToken()),
    lastSeenAt: null,
  };
  await db()
    .insert(homeBoxes)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: homeBoxes.userId, set: values });
}

export async function replaceAccessToken(
  userId: string,
  { accessSecret, ...rest }: AccessToken,
): Promise<void> {
  await db()
    .update(homeBoxes)
    .set({
      ...rest,
      encryptedAccessSecret: lock(userId, "access", accessSecret),
    })
    .where(eq(homeBoxes.userId, userId));
}

/** The old token stops working as soon as the box sees a request with the new one. */
export async function replaceHomeBoxToken(userId: string): Promise<void> {
  await db()
    .update(homeBoxes)
    .set({ encryptedToken: lock(userId, "token", newToken()) })
    .where(eq(homeBoxes.userId, userId));
}

export async function removeHomeBox(userId: string): Promise<void> {
  await db().delete(homeBoxes).where(eq(homeBoxes.userId, userId));
}

/** Notes that the box answered, at most once a minute. */
export async function markHomeBoxSeen(userId: string): Promise<void> {
  await db()
    .update(homeBoxes)
    .set({ lastSeenAt: new Date() })
    .where(
      and(
        eq(homeBoxes.userId, userId),
        or(
          isNull(homeBoxes.lastSeenAt),
          sql`${homeBoxes.lastSeenAt} < now() - interval '1 minute'`,
        ),
      ),
    );
}

/** Undefined for any machine but the one the owner chose as the home box. */
export async function homeBoxTokenFor(
  userId: string,
  machineId: string,
): Promise<string | undefined> {
  const [row] = await db()
    .select({ encryptedToken: homeBoxes.encryptedToken })
    .from(homeBoxes)
    .where(
      and(eq(homeBoxes.userId, userId), eq(homeBoxes.machineId, machineId)),
    );
  return row && unlock(userId, "token", row.encryptedToken);
}
