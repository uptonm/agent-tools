import { personalRoute, retiredImport } from "@agent-tools/github/personal";
import {
  type GitHubCredential,
  githubNotificationRefusals,
  NEEDS_GITHUB_PAT,
  REPLACE_GITHUB_PAT,
  type Tool,
} from "@agent-tools/internal";
import {
  NOTIFICATIONS,
  personalMetadata,
  personalTokenExpired,
} from "../db/github-personal";
import { listPicks } from "../db/picks";

export function personalCredential(
  saved: Awaited<ReturnType<typeof personalMetadata>>,
): GitHubCredential {
  const route = "Personal access token";
  if (!saved) return { route, state: "blocked", reason: NEEDS_GITHUB_PAT };
  if (!saved.scopes)
    return {
      route,
      state: "blocked",
      reason: `Token verification required. ${REPLACE_GITHUB_PAT}`,
    };
  if (personalTokenExpired(saved.expiry))
    return {
      route,
      state: "blocked",
      reason: `The saved token expired. ${REPLACE_GITHUB_PAT}`,
    };
  if (saved.observation && saved.observation !== "accepted")
    return {
      route,
      state: "blocked",
      reason: githubNotificationRefusals[saved.observation].reason,
    };
  return saved.observation === "accepted"
    ? {
        route,
        state: "usable",
        reason:
          "GitHub accepted this token for a repository notifications read. Access to each target repository is checked when called.",
      }
    : {
        route,
        state: "unchecked",
        reason:
          "Token saved. Run the notifications read on a switched-on repository to check it.",
      };
}

export async function notificationsCredential(
  userId: string,
): Promise<GitHubCredential> {
  const credential = personalCredential(await personalMetadata(userId));
  if (
    credential.state !== "blocked" &&
    !(await listPicks(userId, "github")).length
  )
    return {
      ...credential,
      state: "blocked",
      reason:
        "No repository is switched on. Open Connectors → GitHub → Repos and switch on a repository to read its notifications.",
    };
  return credential;
}

export function appCredential(
  connected: boolean,
  checked = false,
): GitHubCredential {
  return {
    route: "GitHub App installation",
    state: checked ? "usable" : connected ? "unchecked" : "blocked",
    reason: checked
      ? "GitHub App installation answered. Tool grants and access to each target are checked separately."
      : connected
        ? "GitHub App installation configured. Live grants and target access are unchecked."
        : "GitHub App installation unavailable. Check Connectors → GitHub and the installation on GitHub.",
  };
}

export function credentialFor(
  tool: Tool,
  app: GitHubCredential,
  personal: GitHubCredential,
): GitHubCredential {
  if (tool.apiDetails?.authentication === "Retired")
    return { route: "Retired", state: "blocked", reason: retiredImport };
  const entry = personalRoute(tool.name);
  const credential = entry
    ? app.state === "blocked" && personal.state !== "blocked"
      ? { ...personal, state: "blocked" as const, reason: app.reason }
      : tool.name === NOTIFICATIONS || personal.state === "blocked"
        ? personal
        : {
            ...personal,
            state: "unchecked" as const,
            reason: `Personal token saved. GitHub checks target access and scopes (${entry.scopes}) when called.`,
          }
    : app;
  return tool.apiDetails?.missing.length
    ? {
        ...credential,
        state: "blocked",
        reason:
          "A required API grant is outside the connector’s declared permissions.",
      }
    : credential;
}
