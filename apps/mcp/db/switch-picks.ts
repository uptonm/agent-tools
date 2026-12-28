import type { Service } from "@agent-tools/internal";
import { and, eq, sql } from "drizzle-orm";
import { db } from "./client";
import { isAt, type Pick } from "./picks";
import { connectionPicks, connections } from "./schema/connections";

// Only for switches the owner pressed or approved: whoever has this can
// give the tools more than the owner did. A test holds who that is.

/** Switches one on. "full" when that would be more than the service takes, and "gone" when it isn't connected any more. */
export async function switchOn(
  userId: string,
  service: Service,
  { id: itemId, name }: Pick,
  most: number,
  expected?: Date,
): Promise<"on" | "full" | "gone"> {
  return db().transaction(async (transaction) => {
    // One at a time, or two could both be the last one that fits.
    const [connection] = await transaction
      .select({ connectedAt: connections.connectedAt })
      .from(connections)
      .where(
        and(eq(connections.userId, userId), eq(connections.service, service)),
      )
      .for("update");
    if (
      !connection ||
      (expected && connection.connectedAt.getTime() !== expected.getTime())
    )
      return "gone";
    const others = await transaction.$count(
      connectionPicks,
      and(isAt(userId, service), sql`${connectionPicks.itemId} <> ${itemId}`),
    );
    if (others >= most) return "full";
    await transaction
      .insert(connectionPicks)
      .values({ userId, service, itemId, name })
      .onConflictDoUpdate({
        target: [
          connectionPicks.userId,
          connectionPicks.service,
          connectionPicks.itemId,
        ],
        set: { name },
      });
    return "on";
  });
}

export async function switchOff(
  userId: string,
  service: Service,
  id: string,
): Promise<void> {
  await db()
    .delete(connectionPicks)
    .where(and(isAt(userId, service), eq(connectionPicks.itemId, id)));
}
