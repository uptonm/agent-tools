import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubContext } from "../connect";
import { missingPermissions, missingToChange } from "../permissions";

const reposSchema = z.object({ total_count: z.int() });

/** Whose account the App is on, and how many repos it can read there. */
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
  const { total_count } = await client.get({
    path: "/installation/repositories?per_page=1",
    what: "list of the App's repos",
    response: reposSchema,
  });
  return {
    account: account?.login ?? null,
    app: app_slug,
    repos: `${total_count} ${total_count === 1 ? "repo" : "repos"}`,
    warning:
      toChange.length > 0
        ? `The App may not change these on GitHub: ${toChange.join(", ")}. Tools that do need Read and write for them.`
        : null,
  };
}
