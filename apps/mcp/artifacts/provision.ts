import { randomUUID } from "node:crypto";
import { connectors } from "@agent-tools/catalog";
import {
  ARTIFACT_BUCKET,
  artifactAccount,
  revokeArtifactToken,
} from "@agent-tools/cloudflare/artifact-token";
import { ToolError } from "@agent-tools/internal";
import {
  ARTIFACT_VARIABLES,
  ENVIRONMENTS,
  openArtifactVariables,
} from "@agent-tools/vercel/artifact-variables";
import { connectionVersion } from "../approvals/connection-version";
import { toolContext } from "../calls/tool-context";
import { jobIsDue } from "../clock/tell";
import {
  dueProvisioning,
  finishProvisioning,
  holdArtifactProject,
  nextProvisioningCleanup,
  type ProvisioningAttempt,
  readProvisioning,
  startProvisioning,
} from "../db/artifact-provisioning";
import { settings } from "../server/settings";
import { ARTIFACT_LENGTHS } from "./metadata";

const RECOVERY_DELAY_MS = 5 * 60_000;
const CLEANUP_JOB = "clean-up-artifact-provisioning";

function contextFor(userId: string, service: "cloudflare" | "vercel") {
  const connector = connectors.find((each) => each.service === service);
  if (!connector)
    throw new ToolError(
      "internal",
      "The artifact storage connector is unavailable.",
    );
  return toolContext(userId, connector);
}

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
    artifactAccount(contextFor(userId, "cloudflare")),
    openArtifactVariables(contextFor(userId, "vercel"), projectId),
  ]);
}

async function checkPending(projectId: string) {
  if (await readProvisioning(projectId)) {
    throw new ToolError(
      "invalid_input",
      "An earlier artifact provisioning attempt is still being checked for cleanup. No new token was created.",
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

async function cleanUp(
  { userId, projectId, accountId, attemptId }: ProvisioningAttempt,
  createdId?: string,
) {
  const results = await Promise.allSettled([
    revokeArtifactToken(
      contextFor(userId, "cloudflare"),
      accountId,
      attemptId,
      createdId,
    ),
    openArtifactVariables(contextFor(userId, "vercel"), projectId).then(
      (variables) => variables.remove(attemptId),
    ),
  ]);
  return results.every(({ status }) => status === "fulfilled");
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
    if (approvedConnection !== (await connectionVersion(userId, "artifacts"))) {
      throw new ToolError(
        "not_allowed",
        "A connector changed since this call was approved. Ask the owner again.",
      );
    }
    const attempt = {
      userId,
      projectId,
      accountId: account.accountId,
      attemptId: randomUUID(),
      checkAfter: new Date(Date.now() + RECOVERY_DELAY_MS),
    } satisfies ProvisioningAttempt;
    await startProvisioning(attempt);
    // Wake the cleanup job even if the server stops immediately after minting.
    await jobIsDue(CLEANUP_JOB, attempt.checkAfter);
    let createdId: string | undefined;
    let storing = false;
    try {
      const { accessKeyId, secretAccessKey } = await cloudflare.create(
        attempt.attemptId,
      );
      createdId = accessKeyId;
      if (!secretAccessKey)
        throw new ToolError(
          "upstream",
          "Cloudflare didn't confirm a token for just this bucket with Object Read & Write.",
        );
      const values = {
        R2_ACCOUNT_ID: account.accountId,
        R2_ACCESS_KEY_ID: accessKeyId,
        R2_SECRET_ACCESS_KEY: secretAccessKey,
        R2_BUCKET: ARTIFACT_BUCKET,
      };
      const safe = ARTIFACT_VARIABLES.map((name) => ({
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
      await finishProvisioning(attempt);
      return { variables: safe, environments: ENVIRONMENTS };
    } catch (error) {
      const cleaned = await cleanUp(attempt, createdId);
      // After a lost write response, give the providers time to settle and check again.
      if (cleaned && createdId && !storing) await finishProvisioning(attempt);
      const failure =
        error instanceof ToolError
          ? error.message
          : "Artifact provisioning couldn't finish.";
      throw new ToolError(
        "upstream",
        `${failure} ${cleaned && createdId ? "The new token was revoked." : "Cleanup is pending. Agent Tools will check again before any new token can be created."}`,
      );
    }
  });
}

/** After interruption, retry rollback. It can revoke and remove only resources named by the journal. */
export const artifactCleanup = {
  name: CLEANUP_JOB,
  due: nextProvisioningCleanup,
  async run(now: Date) {
    for (const { projectId } of await dueProvisioning(now)) {
      await holdArtifactProject(projectId, async () => {
        const pending = await readProvisioning(projectId);
        if (!pending || pending.checkAfter > now) return;
        if (!(await cleanUp(pending)))
          throw new ToolError(
            "upstream",
            "Artifact provisioning cleanup still needs access to Cloudflare and Vercel.",
          );
        await finishProvisioning(pending);
      });
    }
  },
};
