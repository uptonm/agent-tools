import {
  type ArtifactTokenReceipt,
  artifactTokenReceipt,
  artifactTokenRecovery,
} from "@agent-tools/cloudflare/artifact-token";
import { ToolError } from "@agent-tools/internal";
import { openArtifactVariables } from "@agent-tools/vercel/artifact-variables";
import {
  artifactTokenReceiptOf,
  dueProvisioning,
  finishProvisioning,
  holdArtifactProject,
  nextProvisioningCleanup,
  type ProvisioningAttempt,
  priorArtifactTokenIds,
  readProvisioning,
  rememberArtifactObservation,
  rememberArtifactRevocation,
  rememberArtifactToken,
} from "../db/artifact-provisioning";
import { listConnections } from "../db/connections";
import { artifactConnectorContext } from "./connector-context";

export const artifactCleanupInstructions = (attemptId: string) =>
  `Look for Agent Tools artifacts ${attemptId} or the token made at that time in Cloudflare. If you reconnected, let cleanup see the original token before removing it. Agent Tools needs proof that the original credential is gone before another run.`;

export async function cleanUpArtifactAttempt(
  attempt: ProvisioningAttempt,
  immediate?: {
    created?:
      | {
          receipt: ArtifactTokenReceipt;
          revoke(
            id: string,
            mayConfirmAbsence: () => Promise<boolean>,
          ): Promise<void>;
        }
      | undefined;
  },
) {
  const { userId, projectId, accountId, attemptId } = attempt;
  const connectedAt = async () =>
    (await listConnections(userId)).get("cloudflare");
  const mayConfirmAbsence = async () => {
    const current = await connectedAt();
    return current?.getTime() === attempt.cloudflareConnectedAt.getTime();
  };
  const [token, variables] = await Promise.allSettled([
    (async () => {
      const created = immediate?.created;
      if (created) {
        // Only this run has the ID from creation. Revoke it even if the journal is unavailable.
        await rememberArtifactToken(
          attempt,
          JSON.stringify(created.receipt),
        ).catch(() => undefined);
        await created.revoke(created.receipt.id, mayConfirmAbsence);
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
      const saved = artifactTokenReceiptOf(pending);
      const receipt = saved
        ? artifactTokenReceipt.parse(JSON.parse(saved))
        : undefined;
      const openedAt = receipt?.rawValue ? undefined : await connectedAt();
      const recovery = await artifactTokenRecovery(
        artifactConnectorContext(userId, "cloudflare"),
        accountId,
      );
      const checkReceipt = async (expected: string | undefined) => {
        const current = await readProvisioning(projectId);
        if (
          current?.attemptId !== attemptId ||
          current.verified ||
          current.revoked ||
          artifactTokenReceiptOf(current) !== expected
        )
          throw new ToolError(
            "internal",
            "The artifact cleanup receipt changed.",
          );
      };
      if (receipt?.rawValue) {
        await recovery.revoke(
          { id: receipt.id, rawValue: receipt.rawValue },
          mayConfirmAbsence,
          () => checkReceipt(saved),
        );
        await rememberArtifactRevocation(pending);
        return;
      }

      const inspection = await recovery.inspect(
        attemptId,
        priorArtifactTokenIds(pending),
        receipt?.id,
      );
      if (!inspection.possible) {
        if (!(await mayConfirmAbsence()))
          throw new ToolError(
            "ambiguous",
            `Cloudflare didn't confirm the artifact token's absence after reconnecting. ${artifactCleanupInstructions(attemptId)}`,
          );
        await checkReceipt(saved);
        return;
      }
      const observedAt =
        openedAt && openedAt.getTime() === (await connectedAt())?.getTime()
          ? openedAt
          : undefined;
      let expected = saved;
      if (!saved && inspection.namedId) {
        expected = JSON.stringify({ id: inspection.namedId });
        await rememberArtifactToken(
          pending,
          expected,
          observedAt?.getTime() === pending.cloudflareConnectedAt.getTime()
            ? undefined
            : observedAt,
        );
      } else if (
        receipt &&
        receipt.id === inspection.observedId &&
        observedAt &&
        observedAt.getTime() !== pending.cloudflareConnectedAt.getTime()
      ) {
        await rememberArtifactObservation(pending, observedAt);
      }

      // Only the call that just sent the create request can revoke by its attempt name.
      if (
        immediate &&
        !saved &&
        inspection.namedId &&
        observedAt?.getTime() === pending.cloudflareConnectedAt.getTime()
      ) {
        await checkReceipt(expected);
        await recovery.revokeJustCreated(inspection.namedId, mayConfirmAbsence);
        await rememberArtifactRevocation(pending);
        return;
      }
      await checkReceipt(expected);
      throw new ToolError(
        "ambiguous",
        `Cloudflare couldn't rule out a token from this attempt. ${artifactCleanupInstructions(attemptId)}`,
      );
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
                `Artifact provisioning cleanup still needs access to Cloudflare and Vercel. ${artifactCleanupInstructions(attemptId)}`,
            );
        }
        await finishProvisioning(pending);
      });
    }
  },
};
