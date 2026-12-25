import type { Service, Values } from "@agent-tools/internal";
import { and, eq } from "drizzle-orm";
import { db } from "./client";
import { connections } from "./schema/connections";
import { openValues, sealValues } from "./sealed-values";

const labelOf = (userId: string, service: Service) =>
  `${userId}/connection/${service}`;

const rowOf = (userId: string, service: Service) =>
  and(eq(connections.userId, userId), eq(connections.service, service));

/** What this user approved at a service. Undefined when they aren't connected. */
export async function readConnection(
  userId: string,
  service: Service,
): Promise<Values | undefined> {
  const sealed = await readSealedConnection(userId, service);
  return sealed === undefined
    ? undefined
    : openConnection(userId, service, sealed);
}

/** The same, still encrypted as it's saved. */
export async function readSealedConnection(
  userId: string,
  service: Service,
): Promise<string | undefined> {
  const [row] = await db()
    .select({ encryptedValues: connections.encryptedValues })
    .from(connections)
    .where(rowOf(userId, service));
  return row?.encryptedValues;
}

/** Opens what `readSealedConnection` returned, without the database. Throws for anybody else's. */
export const openConnection = (
  userId: string,
  service: Service,
  sealed: string,
): Values => openValues(labelOf(userId, service), sealed);

export async function saveConnection(
  userId: string,
  service: Service,
  connection: Values,
): Promise<void> {
  const encryptedValues = sealValues(labelOf(userId, service), connection);
  await db()
    .insert(connections)
    .values({ userId, service, encryptedValues })
    .onConflictDoUpdate({
      target: [connections.userId, connections.service],
      set: { encryptedValues, connectedAt: new Date() },
    });
}

/**
 * Saves what `change` makes of the connection, or removes it when that's
 * undefined. Nobody else can change the same one meanwhile: they wait, and
 * then get what this saved. When `change` throws, nothing changes.
 *
 * `change` must not use the database. Everyone who waits holds one of the
 * pool's few connections, so it could wait forever for one of its own.
 *
 * With `skipLocked`, it leaves one alone that somebody else is changing.
 */
export async function changeConnection(
  userId: string,
  service: Service,
  change: (current: Values) => Promise<Values | undefined>,
  options?: { skipLocked: true },
): Promise<Values | undefined> {
  const label = labelOf(userId, service);
  return db().transaction(async (transaction) => {
    const [row] = await transaction
      .select({ encryptedValues: connections.encryptedValues })
      .from(connections)
      .where(rowOf(userId, service))
      .for("update", options);
    if (!row) return undefined;
    const current = openValues(label, row.encryptedValues);
    const changed = await change(current);
    if (!changed) {
      await transaction.delete(connections).where(rowOf(userId, service));
    } else if (changed !== current) {
      await transaction
        .update(connections)
        .set({ encryptedValues: sealValues(label, changed) })
        .where(rowOf(userId, service));
    }
    return changed;
  });
}

export async function removeConnection(
  userId: string,
  service: Service,
): Promise<void> {
  await db().delete(connections).where(rowOf(userId, service));
}

/** Everyone who connected the service. */
export async function listConnectedTo(service: Service): Promise<string[]> {
  const rows = await db()
    .select({ userId: connections.userId })
    .from(connections)
    .where(eq(connections.service, service));
  return rows.map(({ userId }) => userId);
}

/** When this user connected each service. */
export async function listConnections(
  userId: string,
): Promise<Map<Service, Date>> {
  const rows = await db()
    .select({
      service: connections.service,
      connectedAt: connections.connectedAt,
    })
    .from(connections)
    .where(eq(connections.userId, userId));
  return new Map(rows.map((row) => [row.service, row.connectedAt]));
}
