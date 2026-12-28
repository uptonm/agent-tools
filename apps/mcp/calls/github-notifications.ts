import { personalRoute, retiredImport } from "@agent-tools/github/personal";
import { type Tool, ToolError } from "@agent-tools/internal";
import { githubPersonalVersion } from "../approvals/connection-version";
import { readNotificationsToken } from "../db/github-notifications-token";
import { observePersonalToken } from "../db/github-personal";
import {
  notificationsCredential,
  personalCredential,
} from "./github-credentials";

/** No token is decrypted for a preview, an approval request or an unrelated tool. */
export async function notificationsContext(
  userId: string,
  tool: Tool,
  approved?: string,
) {
  const entry = personalRoute(tool.name);
  if (tool.apiDetails?.authentication === "Retired")
    throw new ToolError("not_allowed", retiredImport);
  if (!entry && tool.apiDetails?.authentication !== "Personal access token")
    return {};
  if (
    !tool.fromApi ||
    !entry ||
    tool.effect !== entry.effect ||
    tool.apiDetails?.personalScopes !== entry.scopes ||
    tool.apiDetails?.authentication !== "Personal access token"
  )
    throw new ToolError(
      "not_allowed",
      "The GitHub personal token route changed.",
    );
  const { connection, metadata, version } = await githubPersonalVersion(
    userId,
    tool.name,
    tool.fromApi.since,
  );
  if (!version)
    throw new ToolError("missing_key", personalCredential(metadata).reason);
  const changed = () =>
    new ToolError(
      "missing_key",
      "The GitHub credential changed. Check Connectors → GitHub → Personal access token and run the tool again.",
    );
  if (approved !== undefined && connection !== approved) throw changed();
  return {
    async githubNotificationsToken(name: string, scopes: string) {
      if (name !== tool.name || scopes !== entry.scopes)
        throw new ToolError(
          "not_allowed",
          "The GitHub personal token route changed.",
        );
      const token = await readNotificationsToken(userId, version);
      if (!token) {
        const current = await notificationsCredential(userId);
        throw current.state === "blocked"
          ? new ToolError("missing_key", current.reason)
          : changed();
      }
      return token;
    },
    observeGitHubNotifications: (
      observation: Parameters<typeof observePersonalToken>[2],
    ) => observePersonalToken(userId, version, observation).catch(() => {}),
  };
}
