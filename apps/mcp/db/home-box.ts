import { randomBytes } from "node:crypto";
import { seal, unseal } from "@agent-tools/internal";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { settings } from "../server/settings";
import { db } from "./client";
import { homeBoxes } from "./schema/home-box";
import { machines } from "./schema/machines";

/** How the hosted app reaches the home box, and the two secrets that get it in. */
export interface HomeBox {
  readonly identity?: { userId: string; id: string };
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

type Secret = "access" | "token" | "tunnel";
const labelOf = (userId: string, what: Secret) => `${userId}/home box ${what}`;
const lock = (userId: string, what: Secret, secret: string) =>
  seal(settings().KEY_ENCRYPTION_KEY, labelOf(userId, what), secret);
const unlock = (userId: string, what: Secret, sealed: string) =>
  unseal(settings().KEY_ENCRYPTION_KEY, labelOf(userId, what), sealed);

/** The home box and the machine it is, or undefined before it's set up. */
export async function findHomeBox(
  userId: string,
  purpose: "status" | "call" = "status",
) {
  const [row] = await db()
    .select({
      box: {
        address: homeBoxes.address,
        accessId: homeBoxes.accessId,
        encryptedAccessSecret: homeBoxes.encryptedAccessSecret,
        accessExpiresOn: homeBoxes.accessExpiresOn,
        encryptedToken: homeBoxes.encryptedToken,
        accessSavedAt: homeBoxes.accessSavedAt,
        tokenSavedAt: homeBoxes.tokenSavedAt,
        isOurTunnel: sql<boolean>`${homeBoxes.encryptedTunnelToken} is not null`,
        lastSeenAt: homeBoxes.lastSeenAt,
        // A tool call never shows the 24-hour availability chart.
        health: purpose === "status" ? homeBoxes.health : sql<null>`null`,
      },
      machine: {
        id: machines.id,
        name: machines.name,
        lastSeenAt: machines.lastSeenAt,
        revokedAt: machines.revokedAt,
      },
    })
    .from(homeBoxes)
    .innerJoin(machines, eq(machines.id, homeBoxes.machineId))
    .where(eq(homeBoxes.userId, userId));
  if (!row) return undefined;
  const { box, machine } = row;
  return {
    identity: { userId, id: machine.id },
    address: box.address,
    accessId: box.accessId,
    accessSecret: unlock(userId, "access", box.encryptedAccessSecret),
    accessExpiresOn: box.accessExpiresOn,
    token: unlock(userId, "token", box.encryptedToken),
    revision: {
      token: box.encryptedToken,
      access: box.encryptedAccessSecret,
    },
    health: box.health,
    accessSavedAt: box.accessSavedAt,
    tokenSavedAt: box.tokenSavedAt,
    /** Whether the setup with Cloudflare made the tunnel. */
    isOurTunnel: box.isOurTunnel,
    lastSeenAt: box.lastSeenAt,
    machine: {
      id: machine.id,
      name: machine.name,
      /** When it last asked us something. `serve` does that until its tunnel is open. */
      lastSeenAt: machine.lastSeenAt,
      revokedAt: machine.revokedAt,
    },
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
  box: AccessToken & {
    machineId: string;
    address: string;
    /** Only when we made the tunnel. */
    tunnelToken?: string;
  },
  database: Pick<ReturnType<typeof db>, "insert"> = db(),
): Promise<void> {
  const { accessSecret, tunnelToken, ...rest } = box;
  const now = new Date();
  const values = {
    ...rest,
    encryptedAccessSecret: lock(userId, "access", accessSecret),
    encryptedToken: lock(userId, "token", newToken()),
    encryptedTunnelToken: tunnelToken
      ? lock(userId, "tunnel", tunnelToken)
      : null,
    lastSeenAt: null,
    health: null,
    healthCheckedAt: null,
    accessSavedAt: now,
    tokenSavedAt: now,
  };
  await database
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
      accessSavedAt: new Date(),
    })
    .where(eq(homeBoxes.userId, userId));
}

/** The old token stops working as soon as the box sees a request with the new one. */
export async function replaceHomeBoxToken(userId: string): Promise<void> {
  await db()
    .update(homeBoxes)
    .set({
      encryptedToken: lock(userId, "token", newToken()),
      tokenSavedAt: new Date(),
    })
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
export async function homeBoxTokensFor(
  userId: string,
  machineId: string,
  database: Pick<ReturnType<typeof db>, "select"> = db(),
): Promise<{ token: string; tunnelToken: string | null } | undefined> {
  const [row] = await database
    .select({
      token: homeBoxes.encryptedToken,
      tunnelToken: homeBoxes.encryptedTunnelToken,
    })
    .from(homeBoxes)
    .innerJoin(machines, eq(homeBoxes.machineId, machines.id))
    .where(
      and(
        eq(homeBoxes.userId, userId),
        eq(homeBoxes.machineId, machineId),
        eq(machines.userId, userId),
        isNull(machines.revokedAt),
      ),
    );
  return (
    row && {
      token: unlock(userId, "token", row.token),
      tunnelToken: row.tunnelToken && unlock(userId, "tunnel", row.tunnelToken),
    }
  );
}
