import { ToolError } from "@agent-tools/internal";
import type { GithubContext } from "../connect";
import { getInstallation } from "./get-installation";

const fail = (problem: string) =>
  new ToolError("missing_key", `The GitHub App ${problem}`);

/** Whether the App works, and on how many repos. */
export async function checkStatus({ client }: GithubContext) {
  const { slug, installation } = await getInstallation(client);
  if (!installation) throw fail("isn't installed on any repo yet.");
  if (installation.isSuspended) throw fail("is suspended on GitHub.");
  const { missingPermissions, repoCount } = installation;
  if (missingPermissions.length > 0) {
    throw fail(`is missing permissions: ${missingPermissions.join(", ")}.`);
  }
  return { app: slug, repos: String(repoCount) };
}
