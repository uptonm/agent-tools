import { revokeArtifactToken } from "@agent-tools/cloudflare/artifact-token";
import { ToolError } from "@agent-tools/internal";
import { openArtifactVariables } from "@agent-tools/vercel/artifact-variables";
import {
  artifactTokenId,
  dueProvisioning,
  finishProvisioning,
  holdArtifactProject,
  nextProvisioningCleanup,
  type ProvisioningAttempt,
  readProvisioning,
  rememberArtifactRevocation,
} from "../db/artifact-provisioning";
import { listConnections } from "../db/connections";
import { artifactConnectorContext } from "./connector-context";

export async function cleanUpArtifactAttempt(
  attempt: ProvisioningAttempt,
  createdId?: string,
) {
  const { userId, projectId, accountId, attemptId } = attempt;
  const results = await Promise.allSettled([
    (async () => {
      if (attempt.revoked) return;
      const tokenId = createdId ?? artifactTokenId(attempt);
      await revokeArtifactToken(
        artifactConnectorContext(userId, "cloudflare"),
        accountId,
        attemptId,
        async () => {
          const current = (await listConnections(userId)).get("cloudflare");
          return current?.getTime() === attempt.cloudflareConnectedAt.getTime();
        },
        tokenId,
      );
      // A lost response from creation can still be followed by a late token.
      if (tokenId) await rememberArtifactRevocation(attempt);
    })(),
    openArtifactVariables(
      artifactConnectorContext(userId, "vercel"),
      projectId,
    ).then((variables) => variables.remove(attemptId)),
  ]);
  return results.every(({ status }) => status === "fulfilled");
}

/** After interruption, revoke and remove only resources identified by the journal. */
export const artifactCleanup = {
  name: "clean-up-artifact-provisioning",
  due: nextProvisioningCleanup,
  async run(now: Date) {
    for (const { projectId } of await dueProvisioning(now)) {
      await holdArtifactProject(projectId, async () => {
        const pending = await readProvisioning(projectId);
        if (!pending || pending.checkAfter > now) return;
        if (!pending.verified && !(await cleanUpArtifactAttempt(pending))) {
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
