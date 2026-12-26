import { ToolError } from "@agent-tools/internal";
import type { ApiConnector } from "@agent-tools/internal/api";
import { vercelAccess, vercelUrl } from "./access";
import { never } from "./never";
import { checkAliasAnswer, own } from "./own";

const sandboxLists = new Set([
  "/v2/sandboxes/drives",
  "/v2/sandboxes/sessions",
  "/v2/sandboxes/snapshots",
]);

const unconfirmedRecovery = () =>
  new ToolError(
    "upstream",
    "Vercel did not confirm the recovery. Check the sandbox before trying again.",
  );

function namesAnotherTeam(value: unknown, teamId: string): boolean {
  if (!value || typeof value !== "object") return false;
  return Object.entries(value).some(([key, child]) => {
    if (key === "teamId" || key === "ownerId") return child !== teamId;
    if (key === "teamSlug") return true;
    return namesAnotherTeam(child, teamId);
  });
}

export const send: ApiConnector["send"] = async (request, context) => {
  if (never(request)) {
    throw new ToolError(
      "not_allowed",
      "This Vercel target is not available to API tools.",
    );
  }
  const recoversSandbox =
    request.method === "GET" &&
    /^\/v2\/sandboxes(?:\/[^/]+)?$/.test(request.path) &&
    !sandboxLists.has(request.path);
  if (recoversSandbox) {
    const project = request.path === "/v2/sandboxes" ? "project" : "projectId";
    if (!request.query.get(project)) {
      throw new ToolError(
        "invalid_input",
        "Name the project before a sandbox session can be recovered.",
      );
    }
  }
  const access = await vercelAccess(context);
  const pathTeam = /^\/v\d+\/teams\/([^/]+)/.exec(request.path)?.[1];
  const body =
    request.media === "application/json" && request.body
      ? JSON.parse(request.body)
      : undefined;
  const teams = [
    pathTeam,
    ...request.query.getAll("ownerId"),
    ...request.query.getAll("newDefaultTeamId"),
  ];
  if (
    teams.some((team) => team !== undefined && team !== access.team.teamId) ||
    namesAnotherTeam(body, access.team.teamId)
  ) {
    throw new ToolError(
      "not_allowed",
      "The Vercel target belongs to a different team.",
    );
  }
  const protectedProjects = await own(request, context, access, body);
  const response = await fetch(
    vercelUrl(request.path, request.query, access.team),
    {
      method: request.method,
      headers: {
        ...request.headers,
        authorization: `Bearer ${access.token}`,
        ...(request.media &&
          request.body !== undefined && { "content-type": request.media }),
      },
      ...(request.body !== undefined && { body: request.body }),
      redirect: "manual",
      signal: AbortSignal.timeout(
        request.method === "GET" || request.method === "HEAD" ? 15_000 : 30_000,
      ),
    },
  ).catch((error: unknown) => {
    if (recoversSandbox) throw unconfirmedRecovery();
    throw error;
  });
  if (recoversSandbox && response.status >= 500) {
    await response.body?.cancel().catch(() => {});
    throw unconfirmedRecovery();
  }
  await checkAliasAnswer(request, response, protectedProjects);
  return { response, secrets: access.secrets };
};
