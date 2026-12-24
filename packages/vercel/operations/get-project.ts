import { pathPart } from "@agent-tools/internal";
import type { VercelClient } from "../client";
import { MAX_PAGE_SIZE } from "./pages";
import { projectSchema, summarizeProject, summarizeTarget } from "./project";
import { listProjectDomains } from "./project-domains";

export async function getProject(client: VercelClient, idOrName: string) {
  const path = `/v9/projects/${pathPart(idOrName)}`;
  const project = await client.get(path, {}, projectSchema);
  const attached = await listProjectDomains(client, project.id, MAX_PAGE_SIZE);
  return {
    ...summarizeProject(project),
    productionBranch: project.link?.productionBranch ?? null,
    targets: {
      production: summarizeTarget(project.targets?.production),
      preview: summarizeTarget(project.targets?.preview),
    },
    domains: attached.domains,
    hasMoreDomains: attached.hasMore,
  };
}
