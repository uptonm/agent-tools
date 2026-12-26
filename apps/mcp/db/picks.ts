import type { Service } from "@agent-tools/internal";
import { and, eq } from "drizzle-orm";
import { db } from "./client";
import { connectionPicks } from "./schema/connections";

/** Something that the owner switched on at a service, such as a repo. */
export interface Pick {
  readonly id: string;
  /** What it was called when they did. */
  readonly name: string;
}

export const isAt = (userId: string, service: Service) =>
  and(eq(connectionPicks.userId, userId), eq(connectionPicks.service, service));

/** What's on at a service, as it is now. Nobody keeps this: what's switched off is off for the next call. */
export async function listPicks(
  userId: string,
  service: Service,
): Promise<Pick[]> {
  return db()
    .select({ id: connectionPicks.itemId, name: connectionPicks.name })
    .from(connectionPicks)
    .where(isAt(userId, service))
    .orderBy(connectionPicks.itemId);
}
