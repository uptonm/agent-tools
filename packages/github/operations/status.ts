import { ToolError } from "@agent-tools/internal";
import type { GithubContext } from "../connect";
import { missingPermissions, missingToChange } from "../permissions";

/** Whose account the App is on, and how many repos are switched on there. */
export async function checkStatus({ client }: GithubContext) {
  const { app_slug, account, permissions } = await client.getInstallation();
  const missing = missingPermissions(permissions);
  if (missing.length > 0) {
    throw new ToolError(
      "missing_key",
      `The GitHub App is missing permissions: ${missing.join(", ")}.`,
    );
  }
  const toChange = missingToChange(permissions);
  return {
    account: account?.login ?? null,
    app: app_slug,
    repos: `${client.countOn() || "None"} on`,
    warning:
      toChange.length > 0
        ? `The App may not change these on GitHub: ${toChange.join(", ")}. Tools that do need Read and write for them.`
        : null,
  };
}
