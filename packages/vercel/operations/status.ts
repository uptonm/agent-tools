import { ToolError } from "@agent-tools/internal";
import { readTeamName } from "../client";
import type { VercelContext } from "../connect";
import { listDeployments } from "./list-deployments";
import { listProjects } from "./list-projects";

async function nameTeam({ client, team }: VercelContext): Promise<string> {
  if ("slug" in team) return team.slug;
  try {
    return await readTeamName(client, team.teamId);
  } catch (error) {
    // Only this name needs the Teams permission. Every tool works without it.
    const isForbidden =
      error instanceof ToolError && error.code === "unauthorized";
    if (isForbidden) return team.teamId;
    throw error;
  }
}

/** Whether the tools can read the team, and how production is doing. */
export async function checkStatus(
  context: VercelContext,
): Promise<Record<string, string | null>> {
  const { client, defaultProject } = context;
  const missing = await context.findMissing();
  const warning =
    missing.length > 0
      ? `Vercel may be missing permissions: ${missing.join(", ")}. Each needs at least Read.`
      : null;
  const team = await nameTeam(context);
  if (!defaultProject) {
    await listProjects(client, 1);
    return { team, warning };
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
    warning,
  };
}
