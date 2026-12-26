import { ARTIFACT_BUCKET } from "@agent-tools/cloudflare/artifact-token";
import {
  ARTIFACT_PROJECT,
  ENVIRONMENTS,
} from "@agent-tools/vercel/artifact-variables";

export const PROVISION_R2 = "artifacts_provision_r2";

export const ARTIFACT_LENGTHS = {
  R2_ACCOUNT_ID: 32,
  R2_ACCESS_KEY_ID: 32,
  R2_SECRET_ACCESS_KEY: 64,
  R2_BUCKET: ARTIFACT_BUCKET.length,
};

export const artifactAudit = {
  project: ARTIFACT_PROJECT,
  bucket: ARTIFACT_BUCKET,
  environments: ENVIRONMENTS.join(", "),
  ...Object.fromEntries(
    Object.entries(ARTIFACT_LENGTHS).map(([name, length]) => [
      name,
      `${length} characters`,
    ]),
  ),
};

export const artifactSummary = Object.entries(ARTIFACT_LENGTHS)
  .map(([name, length]) => `${name} (${length} characters)`)
  .join(", ");
