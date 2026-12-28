import { type Tool, ToolError } from "@agent-tools/internal";
import { notificationsVersion } from "../approvals/connection-version";
import { readNotificationsToken } from "../db/github-notifications-token";
import { NOTIFICATIONS, observePersonalToken } from "../db/github-personal";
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
  if (tool.name !== NOTIFICATIONS) return {};
  if (
    !tool.fromApi ||
    tool.effect !== "read" ||
    tool.apiDetails?.authentication !== "Personal access token"
  )
    throw new ToolError(
      "not_allowed",
      "The GitHub notifications tool changed.",
    );
  const { connection, metadata, version } = await notificationsVersion(
    userId,
    tool.fromApi.since,
  );
  if (!version)
    throw new ToolError("missing_key", personalCredential(metadata).reason);
  const changed = () =>
    new ToolError(
      "missing_key",
      "The GitHub credential changed. Check Connectors → GitHub → Personal access token and run the read again.",
    );
  if (approved !== undefined && connection !== approved) throw changed();
  return {
    async githubNotificationsToken() {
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
