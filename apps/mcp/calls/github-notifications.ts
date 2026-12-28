import { type Tool, ToolError } from "@agent-tools/internal";
import { notificationsVersion } from "../approvals/connection-version";
import { readNotificationsToken } from "../db/github-notifications-token";
import { NOTIFICATIONS } from "../db/github-personal";

const missing = () =>
  new ToolError(
    "missing_key",
    "Needs GitHub PAT. Add a current personal access token for notifications on the GitHub connector page.",
  );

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
  const { connection, version } = await notificationsVersion(
    userId,
    tool.fromApi.since,
  );
  if (!version || (approved !== undefined && connection !== approved))
    throw missing();
  return {
    async githubNotificationsToken() {
      const token = await readNotificationsToken(userId, version);
      if (!token) throw missing();
      return token;
    },
  };
}
