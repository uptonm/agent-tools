import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { GithubContext } from "../connect";
import { missingPermissions } from "../permissions";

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
  const { total_count } = await client.get({
    path: "/installation/repositories?per_page=1",
    what: "list of the App's repos",
    response: reposSchema,
  });
  return {
    account: account?.login ?? null,
    app: app_slug,
    repos: `${total_count} ${total_count === 1 ? "repo" : "repos"}`,
  };
}
