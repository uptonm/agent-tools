import { and, eq, exists, sql } from "drizzle-orm";
import { db } from "./client";
import { connectionPicks, connections } from "./schema/connections";
import { repoFolders, type repoTexts } from "./schema/repo-texts";

// Which of their GitHub repos the owner switched on. The copy of what's in the
// others stays, so what they approved there is still approved once one is on
// again. Until then, nothing here reads it.

const GITHUB = "github";

/** For every read of a copy: whether the row's repo is on, right now. */
export const isOn = (table: typeof repoFolders | typeof repoTexts) =>
  exists(
    db()
      .select({ one: sql`1` })
      .from(connectionPicks)
      .where(
        and(
          eq(connectionPicks.userId, table.userId),
          eq(connectionPicks.service, GITHUB),
          eq(connectionPicks.itemId, sql`${table.repoId}::text`),
        ),
      ),
  );

export interface RepoOn {
  readonly id: number;
  /** As owner/name, as GitHub called it at the last look. */
  readonly name: string;
  readonly isArchived: boolean;
  /** GitHub doesn't list it any more. The pick stays, so it can be switched off. */
  readonly isGone: boolean;
}

/** The repos that are on. Undefined when GitHub isn't connected, which is something else than none. */
export async function listReposOn(
  userId: string,
): Promise<RepoOn[] | undefined> {
  const rows = await db()
    .select({
      id: connectionPicks.itemId,
      picked: connectionPicks.name,
      name: repoFolders.name,
      isArchived: repoFolders.isArchived,
      goneSince: repoFolders.goneSince,
    })
    .from(connections)
    .leftJoin(
      connectionPicks,
      and(
        eq(connectionPicks.userId, connections.userId),
        eq(connectionPicks.service, connections.service),
      ),
    )
    .leftJoin(
      repoFolders,
      and(
        eq(repoFolders.userId, connections.userId),
        eq(connectionPicks.itemId, sql`${repoFolders.repoId}::text`),
      ),
    )
    .where(
      and(eq(connections.userId, userId), eq(connections.service, GITHUB)),
    );
  if (rows.length === 0) return undefined;
  const on = new Map<number, RepoOn>();
  for (const { id, picked, name, isArchived, goneSince } of rows) {
    if (id === null || picked === null) continue;
    const repoId = Number(id);
    const before = on.get(repoId);
    on.set(repoId, {
      ...{ id: repoId, name: name ?? picked },
      isArchived: isArchived ?? false,
      // No copy yet means it was switched on a moment ago, and that counts.
      isGone: (before?.isGone ?? false) || goneSince !== null,
    });
  }
  return [...on.values()];
}
