import { randomUUID } from "node:crypto";
import {
  ARTIFACT_BUCKET,
  type ArtifactTokenReceipt,
  artifactAccount,
} from "@agent-tools/cloudflare/artifact-token";
import { ToolError } from "@agent-tools/internal";
import {
  ARTIFACT_VARIABLES,
  ENVIRONMENTS,
  openArtifactVariables,
} from "@agent-tools/vercel/artifact-variables";
import { artifactConnectionVersion } from "../approvals/connection-version";
import { jobIsDue } from "../clock/tell";
import {
  completeProvisioning,
  finishProvisioning,
  holdArtifactProject,
  type ProvisioningAttempt,
  readProvisioning,
  rememberArtifactToken,
  startProvisioning,
} from "../db/artifact-provisioning";
import { settings } from "../server/settings";
import {
  artifactCleanup,
  artifactCleanupInstructions,
  cleanUpArtifactAttempt,
} from "./cleanup";
import { artifactConnectorContext } from "./connector-context";
import { ARTIFACT_LENGTHS } from "./metadata";

const RECOVERY_DELAY_MS = 5 * 60_000;

function projectIdForProvisioning() {
  const { VERCEL_PROJECT_ID: projectId } = settings();
  if (projectId?.startsWith("prj_")) return projectId;
  throw new ToolError(
    "missing_key",
    "The server needs Vercel's system project ID. Enable System Environment Variables on the agent-tools project and deploy again.",
  );
}

async function openTargets(userId: string, projectId: string) {
  return Promise.all([
    artifactAccount(artifactConnectorContext(userId, "cloudflare")),
    openArtifactVariables(
      artifactConnectorContext(userId, "vercel"),
      projectId,
    ),
  ]);
}

async function checkPending(projectId: string) {
  const pending = await readProvisioning(projectId);
  if (pending) {
    throw new ToolError(
      "invalid_input",
      pending.verified || pending.revoked
        ? "An earlier artifact provisioning attempt is still being checked for cleanup. No new token was created."
        : `An earlier artifact provisioning attempt is still being checked for cleanup. ${artifactCleanupInstructions(pending.attemptId)}`,
    );
  }
}

export async function checkArtifactTargets(userId: string) {
  const projectId = projectIdForProvisioning();
  await checkPending(projectId);
  const [account, variables] = await openTargets(userId, projectId);
  await variables.checkEmpty();
  await account.prepare();
}

export async function provisionArtifacts(
  userId: string,
  approvedConnection: string,
) {
  const projectId = projectIdForProvisioning();
  return holdArtifactProject(projectId, async () => {
    await checkPending(projectId);
    const [account, variables] = await openTargets(userId, projectId);
    await variables.checkEmpty();
    const cloudflare = await account.prepare();
    const { version, cloudflareConnectedAt } =
      await artifactConnectionVersion(userId);
    if (!cloudflareConnectedAt || approvedConnection !== version) {
      throw new ToolError(
        "not_allowed",
        "A connector changed since this call was approved. Ask the owner again.",
      );
    }
    const attempt = {
      userId,
      projectId,
      accountId: account.accountId,
      cloudflareConnectedAt,
      attemptId: randomUUID(),
      checkAfter: new Date(Date.now() + RECOVERY_DELAY_MS),
    } satisfies ProvisioningAttempt;
    await startProvisioning(attempt, cloudflare.priorTokenIds);
    // Wake the cleanup job even if the server stops immediately after minting.
    await jobIsDue(artifactCleanup.name, attempt.checkAfter);
    let created: ArtifactTokenReceipt | undefined;
    let safe: { name: (typeof ARTIFACT_VARIABLES)[number]; length: number }[];
    let storing = false;
    try {
      const { receipt, secretAccessKey } = await cloudflare.create(
        attempt.attemptId,
      );
      created = receipt;
      await rememberArtifactToken(attempt, JSON.stringify(receipt));
      if (!secretAccessKey)
        throw new ToolError(
          "upstream",
          "Cloudflare didn't confirm a usable token for just this bucket with Object Read & Write.",
        );
      const values = {
        R2_ACCOUNT_ID: account.accountId,
        R2_ACCESS_KEY_ID: receipt.id,
        R2_SECRET_ACCESS_KEY: secretAccessKey,
        R2_BUCKET: ARTIFACT_BUCKET,
      };
      safe = ARTIFACT_VARIABLES.map((name) => ({
        name,
        length: values[name].length,
      }));
      if (safe.some(({ name, length }) => length !== ARTIFACT_LENGTHS[name])) {
        throw new ToolError(
          "upstream",
          "Cloudflare returned unexpected artifact credential lengths.",
        );
      }
      storing = true;
      await variables.store(attempt.attemptId, values);
    } catch (error) {
      // Once a write has started, use the saved receipt that authorized it.
      const { cleaned, ambiguity } = await cleanUpArtifactAttempt(
        attempt,
        created && !storing
          ? { receipt: created, revoke: cloudflare.revoke }
          : undefined,
      );
      // After a lost write response, give the providers time to settle and check again.
      if (cleaned && created && !storing) await finishProvisioning(attempt);
      const failure =
        error instanceof ToolError
          ? error.message
          : "Artifact provisioning couldn't finish.";
      throw new ToolError(
        "upstream",
        `${ambiguity ?? failure} ${cleaned && created ? "The new token was revoked." : "Cleanup is pending. Agent Tools will check again before any new token can be created."}`,
      );
    }
    await completeProvisioning(attempt);
    return { variables: safe, environments: ENVIRONMENTS };
  });
}
