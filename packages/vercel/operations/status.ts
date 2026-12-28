import { type ConnectorInspection, ToolError } from "@agent-tools/internal";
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
export async function checkStatus(context: VercelContext) {
  return (await inspectPermissions(context)).facts;
}
export async function inspectPermissions(
  context: VercelContext,
): Promise<ConnectorInspection> {
  const { client, defaultProject } = context;
  const { toLook, toChange } = await context.findMissing();
  const warnings = [
    toLook.length > 0 &&
      `Vercel may be missing permissions: ${toLook.join(", ")}. Each needs at least Read.`,
    toChange.length > 0 &&
      `Agent Tools may not change these on Vercel: ${toChange.join(", ")}. Tools that do need Read and write for them.`,
  ];
  const warning = warnings.filter(Boolean).join(" ") || null;
  const permissionHints = [
    ...toLook.map((label) => ({ label, level: "read" as const })),
    ...toChange.map((label) => ({ label, level: "read and write" as const })),
  ];
  const permissions = { grants: [], permissionHints };
  const team = await nameTeam(context);
  if (!defaultProject) {
    await listProjects(client, 1);
    return { ...permissions, facts: { team, warning } };
  }
  const { deployments } = await listDeployments(client, {
    project: defaultProject,
    environment: "production",
    limit: 1,
  });
  return {
    ...permissions,
    facts: {
      team,
      project: defaultProject,
      production: deployments[0]?.state ?? "never deployed",
      deployedAt: deployments[0]?.createdAt ?? null,
      warning,
    },
  };
}
