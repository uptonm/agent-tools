import { z } from "zod";
import type { T3CodeClient } from "../client";
import { CannotStartHere } from "../refusals";

const PAGE = 100;
/** More than anyone has. It ends a list that never does. */
const MAX_PAGES = 10;

const pageSchema = z.object({
  projects: z.array(
    z.object({
      id: z.string(),
      repositoryIdentity: z.object({ canonicalKey: z.string() }).nullish(),
      archivedAt: z.string().nullish(),
    }),
  ),
  nextCursor: z.number().nullable(),
});

/** The project in T3 Code for a repo such as `github.com/acme/web`. A thread can only start in one that's there. */
export async function findProject(
  client: T3CodeClient,
  repo: string,
): Promise<string> {
  // Pages can shift while they're read, so one may come twice.
  const found = new Set<string>();
  let cursor: number | null = 0;
  for (let page = 0; page < MAX_PAGES && cursor !== null; page++) {
    const { projects, nextCursor }: z.output<typeof pageSchema> =
      await client.look("t3_project_list", { cursor, limit: PAGE }, pageSchema);
    for (const { id, repositoryIdentity, archivedAt } of projects) {
      const key = repositoryIdentity?.canonicalKey.toLowerCase();
      if (!archivedAt && key === repo.toLowerCase()) found.add(id);
    }
    cursor = nextCursor;
  }
  const [project] = found;
  if (project && found.size === 1) return project;
  throw project
    ? new CannotStartHere(
        "ambiguous",
        `T3 Code has ${found.size} projects for ${repo}, so nothing was started. Archive all but one there.`,
      )
    : new CannotStartHere(
        "not_found",
        `T3 Code has no project for ${repo}, so nothing was started. Add it there first.`,
      );
}
