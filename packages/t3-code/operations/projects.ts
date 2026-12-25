import { z } from "zod";
import type { T3CodeClient } from "../client";
import { nameSchema } from "../shown";

const PAGE = 100;
/** More than anyone has. It ends a list that never does. */
const MAX_PAGES = 10;

const pageSchema = z.object({
  projects: z.array(
    z.object({
      id: z.string(),
      title: nameSchema,
      repositoryIdentity: z.object({ canonicalKey: z.string() }).nullish(),
      defaultModelSelection: z
        .object({ instanceId: z.string(), model: z.string() })
        .nullish(),
      archivedAt: z.string().nullish(),
    }),
  ),
  nextCursor: z.number().nullable(),
});

/** A folder on that machine that a thread can start in. T3 Code hides the archived ones there too. */
export interface Project {
  readonly id: string;
  readonly name: string;
  /** Such as `github.com/acme/web`, when it has one. */
  readonly repo: string | undefined;
  /** What T3 Code starts there when nobody picks a model. */
  readonly usualModel: { provider: string; model: string } | undefined;
}

export async function listProjects(
  client: T3CodeClient,
): Promise<readonly Project[]> {
  const found = new Map<string, Project>();
  let cursor: number | null = 0;
  for (let page = 0; page < MAX_PAGES && cursor !== null; page++) {
    const { projects, nextCursor }: z.output<typeof pageSchema> =
      await client.look("t3_project_list", { cursor, limit: PAGE }, pageSchema);
    // Pages can shift while they're read, so one may come twice.
    for (const { id, title, ...project } of projects) {
      if (project.archivedAt) continue;
      const usual = project.defaultModelSelection;
      found.set(id, {
        ...{ id, name: title },
        repo: project.repositoryIdentity?.canonicalKey,
        usualModel: usual
          ? { provider: usual.instanceId, model: usual.model }
          : undefined,
      });
    }
    cursor = nextCursor;
  }
  return [...found.values()];
}
