import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { VercelContext } from "../connect";
import { listDeployments } from "./list-deployments";
import { listProjects } from "./list-projects";

const teamSchema = z.object({ slug: z.string() });

/** The team's name in Vercel's addresses. */
async function nameTeam({ client, team }: VercelContext): Promise<string> {
  if (team.slug) return team.slug;
  if (!team.teamId) return "your own account";
  const path = `/v2/teams/${pathPart(team.teamId)}`;
  return (await client.get(path, {}, teamSchema)).slug;
}

/** Whether the tools can read the team, and how production is doing. */
export async function checkStatus(
  context: VercelContext,
): Promise<Record<string, string | null>> {
  const { client, defaultProject } = context;
  const missing = await context.findMissing();
  if (missing.length > 0) {
    throw new ToolError(
      "missing_key",
      `The integration on Vercel is missing permissions: ${missing.join(", ")}. Each has to be on Read.`,
    );
  }
  const team = await nameTeam(context);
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
