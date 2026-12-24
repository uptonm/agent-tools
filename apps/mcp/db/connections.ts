import type { Service, Values } from "@agent-tools/internal";
import { and, eq } from "drizzle-orm";
import { db } from "./client";
import { connections } from "./schema";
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
  const [row] = await db()
    .select({ encryptedValues: connections.encryptedValues })
    .from(connections)
    .where(rowOf(userId, service));
  return row && openValues(labelOf(userId, service), row.encryptedValues);
}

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

export async function removeConnection(
  userId: string,
  service: Service,
): Promise<void> {
  await db().delete(connections).where(rowOf(userId, service));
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
