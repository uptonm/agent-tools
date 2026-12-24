import { z } from "zod";
import type { GithubClient } from "../client";
import { nameOf, pathOf, type Repo } from "../refs";
import { takeItems } from "./pages";

const workflowSchema = z.object({
  id: z.int(),
  name: z.string(),
  path: z.string(),
  /** Such as active or disabled_manually. */
  state: z.string(),
});

export async function listWorkflows(
  client: GithubClient,
  repo: Repo,
  limit: number,
) {
  const { items, hasMore } = await takeItems(limit, async (page) => {
    const { workflows } = await client.get({
      path: `${pathOf(repo)}/actions/workflows?${new URLSearchParams(page)}`,
      what: `repo ${nameOf(repo)}`,
      response: z.object({ workflows: z.array(workflowSchema) }),
    });
    return workflows;
  });
  return { workflows: items, hasMore };
}
