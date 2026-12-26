import { artifactTokenRecovery } from "@agent-tools/cloudflare/artifact-token";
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
  rememberArtifactToken,
} from "../db/artifact-provisioning";
import { listConnections } from "../db/connections";
import { artifactConnectorContext } from "./connector-context";

export async function cleanUpArtifactAttempt(
  attempt: ProvisioningAttempt,
  created?: {
    id: string;
    revoke(
      id: string,
      mayConfirmAbsence: () => Promise<boolean>,
    ): Promise<void>;
  },
) {
  const { userId, projectId, accountId, attemptId } = attempt;
  const mayConfirmAbsence = async () => {
    const current = (await listConnections(userId)).get("cloudflare");
    return current?.getTime() === attempt.cloudflareConnectedAt.getTime();
  };
  const [token, variables] = await Promise.allSettled([
    (async () => {
      if (created) {
        // Only this run has the ID from creation. Revoke it even if the journal is unavailable.
        await rememberArtifactToken(attempt, created.id).catch(() => undefined);
        await created.revoke(created.id, mayConfirmAbsence);
        await rememberArtifactRevocation(attempt);
        return;
      }
      const pending = await readProvisioning(projectId);
      if (pending?.attemptId !== attemptId || pending.verified)
        throw new ToolError(
          "internal",
          "The artifact cleanup attempt changed.",
        );
      if (pending.revoked) return;
      const savedId = artifactTokenId(pending);
      const recovery = await artifactTokenRecovery(
        artifactConnectorContext(userId, "cloudflare"),
        accountId,
      );
      const tokenId =
        savedId ?? (await recovery.find(attemptId, mayConfirmAbsence));
      // Without a token ID the job still has to check for a late creation.
      if (!tokenId) return;
      if (!savedId) await rememberArtifactToken(pending, tokenId);
      const receipt = await readProvisioning(projectId);
      if (
        receipt?.attemptId !== attemptId ||
        receipt.verified ||
        receipt.revoked ||
        artifactTokenId(receipt) !== tokenId
      )
        throw new ToolError(
          "internal",
          "The artifact cleanup receipt changed.",
        );
      await recovery.revoke(tokenId, mayConfirmAbsence);
      await rememberArtifactRevocation(receipt);
    })(),
    openArtifactVariables(
      artifactConnectorContext(userId, "vercel"),
      projectId,
    ).then((variables) => variables.remove(attemptId)),
  ]);
  return {
    cleaned: token.status === "fulfilled" && variables.status === "fulfilled",
    ambiguity:
      token.status === "rejected" &&
      token.reason instanceof ToolError &&
      token.reason.code === "ambiguous"
        ? token.reason.message
        : undefined,
  };
}

/** After interruption, revoke and remove only resources identified by the journal. */
export const artifactCleanup = {
  name: "clean-up-artifact-provisioning",
  due: nextProvisioningCleanup,
  async run(now: Date) {
    for (const { projectId, attemptId } of await dueProvisioning(now)) {
      await holdArtifactProject(projectId, async () => {
        const pending = await readProvisioning(projectId);
        if (pending?.attemptId !== attemptId || pending.checkAfter > now)
          return;
        if (!pending.verified) {
          const { cleaned, ambiguity } = await cleanUpArtifactAttempt(pending);
          if (!cleaned)
            throw new ToolError(
              "upstream",
              ambiguity ??
                "Artifact provisioning cleanup still needs access to Cloudflare and Vercel.",
            );
        }
        await finishProvisioning(pending);
      });
    }
  },
};
