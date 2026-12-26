import { revokeArtifactToken } from "@agent-tools/cloudflare/artifact-token";
import { ToolError } from "@agent-tools/internal";
import { openArtifactVariables } from "@agent-tools/vercel/artifact-variables";
import {
  dueProvisioning,
  finishProvisioning,
  holdArtifactProject,
  nextProvisioningCleanup,
  type ProvisioningAttempt,
  readProvisioning,
} from "../db/artifact-provisioning";
import { artifactConnectorContext } from "./connector-context";

export async function cleanUpArtifactAttempt(
  { userId, projectId, accountId, attemptId }: ProvisioningAttempt,
  createdId?: string,
) {
  const results = await Promise.allSettled([
    revokeArtifactToken(
      artifactConnectorContext(userId, "cloudflare"),
      accountId,
      attemptId,
      createdId,
    ),
    openArtifactVariables(
      artifactConnectorContext(userId, "vercel"),
      projectId,
    ).then((variables) => variables.remove(attemptId)),
  ]);
  return results.every(({ status }) => status === "fulfilled");
}

/** After interruption, revoke and remove only resources named by the journal. */
export const artifactCleanup = {
  name: "clean-up-artifact-provisioning",
  due: nextProvisioningCleanup,
  async run(now: Date) {
    for (const { projectId } of await dueProvisioning(now)) {
      await holdArtifactProject(projectId, async () => {
        const pending = await readProvisioning(projectId);
        if (!pending || pending.checkAfter > now) return;
        if (!(await cleanUpArtifactAttempt(pending))) {
          throw new ToolError(
            "upstream",
            "Artifact provisioning cleanup still needs access to Cloudflare and Vercel.",
          );
        }
        await finishProvisioning(pending);
      });
    }
  },
};
