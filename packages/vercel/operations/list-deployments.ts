import { z } from "zod";
import type { VercelClient } from "../client";
import { commitOf, metaSchema } from "./commit";
import { creatorSchema } from "./creator";
import {
  type DeploymentState,
  readyStateSchema,
  stateFilter,
} from "./deployment-state";
import { eachItem, pageSize, paginationSchema, takeItems } from "./pages";
import { timestampSchema } from "./timestamp";

const pageSchema = z.object({
  deployments: z.array(
    z.object({
      uid: z.string(),
      name: z.string(),
      projectId: z.string().nullish().default(null),
      url: z.string().nullish().default(null),
      readyState: readyStateSchema,
      target: z.string().nullish().default(null),
      meta: metaSchema,
      creator: creatorSchema,
      createdAt: timestampSchema,
    }),
  ),
  pagination: paginationSchema,
});

interface Filter {
  /** An id or a name. */
  project?: string;
  environment?: string;
  state?: DeploymentState;
  limit: number;
}

export async function listDeployments(
  client: VercelClient,
  { project, environment, state, limit }: Filter,
) {
  const all = eachItem(async (until) => {
    const query = {
      projectId: project,
      target: environment,
      state: state && stateFilter(state),
      limit: pageSize(limit),
      until,
    };
    const page = await client.get("/v7/deployments", query, pageSchema);
    return { items: page.deployments, pagination: page.pagination };
  });
  const { items, hasMore } = await takeItems(all, limit);
  const deployments = items.map(({ uid, name, readyState, meta, ...rest }) => ({
    id: uid,
    project: name,
    state: readyState,
    commit: commitOf(meta),
    ...rest,
  }));
  return { deployments, hasMore };
}
