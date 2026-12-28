import {
  type GitHubCredential,
  NEEDS_GITHUB_PAT,
  REPLACE_GITHUB_PAT,
  type Tool,
} from "@agent-tools/internal";
import { NOTIFICATIONS, personalMetadata } from "../db/github-personal";
import { listPicks } from "../db/picks";

export function personalCredential(
  saved: Awaited<ReturnType<typeof personalMetadata>>,
): GitHubCredential {
  const route = "Personal access token";
  if (!saved) return { route, state: "blocked", reason: NEEDS_GITHUB_PAT };
  if (!saved.expiry || !(Date.parse(saved.expiry) > Date.now()))
    return {
      route,
      state: "blocked",
      reason: `The saved token expired. ${REPLACE_GITHUB_PAT}`,
    };
  if (saved.observation === "rejected")
    return {
      route,
      state: "blocked",
      reason: `GitHub rejected the token (HTTP 401). ${REPLACE_GITHUB_PAT}`,
    };
  if (saved.observation === "missing_scope")
    return {
      route,
      state: "blocked",
      reason: `GitHub reported that the token lacks the notifications scope. ${REPLACE_GITHUB_PAT}`,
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

export async function notificationsCredential(userId: string) {
  const credential = personalCredential(await personalMetadata(userId));
  if (
    credential.state !== "blocked" &&
    !(await listPicks(userId, "github")).length
  )
    return {
      ...credential,
      state: "blocked",
      reason:
        "No repository is switched on. Open Connectors → GitHub → Repositories and switch on a repository to read its notifications.",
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
  const credential =
    tool.name === NOTIFICATIONS
      ? app.state === "blocked" && personal.state !== "blocked"
        ? { ...personal, state: "blocked" as const, reason: app.reason }
        : personal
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
