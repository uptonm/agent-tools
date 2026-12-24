import type { VercelContext } from "../connect";
import { listDeployments } from "./list-deployments";
import { listProjects } from "./list-projects";

/** Whether the token can read the team, and how production is doing. */
export async function checkStatus(
  context: VercelContext,
): Promise<Record<string, string | null>> {
  const { client, team, defaultProject } = context;
  if (!defaultProject) {
    await listProjects(client, 1);
    return { team };
  }
  const { deployments } = await listDeployments(client, {
    project: defaultProject,
    environment: "production",
    limit: 1,
  });
  return {
    team,
    project: defaultProject,
    production: deployments[0]?.state ?? "never deployed",
    deployedAt: deployments[0]?.createdAt ?? null,
  };
}
