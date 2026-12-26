import { createHash } from "node:crypto";
import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareClient } from "../client";
import { connect } from "../connect";
import { ARTIFACT_TOKEN_PERMISSIONS } from "../scopes";

export const ARTIFACT_BUCKET = "agent-tools-artifacts";
const TOKEN_PREFIX = "Agent Tools artifacts ";
const GROUP = "Workers R2 Storage Bucket Item Write";
const BUCKET_SCOPE = "com.cloudflare.edge.r2.bucket";
const id = z.string().regex(/^[0-9a-f]{32}$/);
const group = z.object({
  id,
  name: z.string(),
  scopes: z.array(z.string()),
  is_selectable: z.boolean().optional(),
});
const token = z.object({ id, name: z.string() });
const policy = z.object({
  effect: z.string(),
  resources: z.record(z.string(), z.unknown()),
  permission_groups: z.array(z.object({ id })),
});
// Keep the ID even if the policy or the value is missing. The caller can still revoke it.
const createdToken = z.object({
  id,
  name: z.unknown(),
  value: z
    .string()
    .min(40)
    .max(80)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional()
    .catch(undefined),
  policies: z.array(policy).optional().catch(undefined),
});

const missingPermission = () =>
  new ToolError("unauthorized", ARTIFACT_TOKEN_PERMISSIONS);

/** Drop provider response text and causes, which can contain credentials. */
async function cloudflare<T>(
  read: () => Promise<T>,
  failure: string,
): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ToolError && error.code === "unauthorized")
      throw missingPermission();
    throw new ToolError("upstream", failure);
  }
}

function accountTokens(client: CloudflareClient, accountId: string) {
  const path = `/accounts/${pathPart(accountId)}/tokens`;
  const list = () =>
    cloudflare(
      () => Array.fromAsync(client.each(path, {}, token, 50, { strict: true })),
      "Cloudflare didn't list the account tokens.",
    );
  return {
    list,
    async revoke(id: string, mayConfirmAbsence: boolean) {
      try {
        await client.change(
          "DELETE",
          `${path}/${pathPart(id)}`,
          undefined,
          z.object({ id: z.literal(id) }),
        );
      } catch (error) {
        if (error instanceof ToolError && error.code === "unauthorized")
          throw missingPermission();
        // A different sign-in may only list tokens it created.
        if (!mayConfirmAbsence || (await list()).some((each) => each.id === id))
          throw new ToolError(
            "upstream",
            "Cloudflare didn't confirm revocation of the artifact token.",
          );
      }
    },
    async permission() {
      const query = new URLSearchParams({ name: GROUP });
      const groups = await cloudflare(
        () => client.get(`${path}/permission_groups?${query}`, z.array(group)),
        "Cloudflare didn't list the permissions for account tokens.",
      );
      const matches = groups.filter((each) => each.name === GROUP);
      const [only] = matches;
      if (
        matches.length !== 1 ||
        !only ||
        only.scopes.length !== 1 ||
        only.scopes[0] !== BUCKET_SCOPE
      ) {
        throw new ToolError(
          "upstream",
          "Cloudflare didn't identify a single bucket-scoped Object Read & Write permission.",
        );
      }
      if (only.is_selectable === false) throw missingPermission();
      return only.id;
    },
    async create(attempt: string, permissionId: string) {
      const name = TOKEN_PREFIX + attempt;
      const resource = `${BUCKET_SCOPE}.${accountId}_default_${ARTIFACT_BUCKET}`;
      const ofBucket = {
        effect: "allow",
        resources: { [resource]: "*" },
        permission_groups: [{ id: permissionId }],
      };
      const answer = await cloudflare(
        () =>
          client.change(
            "POST",
            path,
            { name, policies: [ofBucket] },
            createdToken,
          ),
        "Cloudflare didn't confirm creation of the artifact token.",
      );
      const [returned] = answer.policies ?? [];
      const matches =
        answer.name === name &&
        answer.policies?.length === 1 &&
        returned?.effect === "allow" &&
        Object.keys(returned.resources).length === 1 &&
        returned.resources[resource] === "*" &&
        returned.permission_groups.length === 1 &&
        returned.permission_groups[0]?.id === permissionId;
      return {
        accessKeyId: answer.id,
        secretAccessKey:
          matches && answer.value
            ? createHash("sha256").update(answer.value).digest("hex")
            : undefined,
      };
    },
  };
}

export async function artifactAccount(context: Parameters<typeof connect>[0]) {
  const connected = await cloudflare(
    () => connect(context),
    "Connect Cloudflare on the Connectors page before provisioning artifact storage.",
  );
  if (!connected.mayProvisionArtifacts) throw missingPermission();
  const { authorizationId } = connected;
  if (!authorizationId)
    throw new ToolError(
      "unauthorized",
      "Reconnect Cloudflare so Agent Tools can verify which sign-in provisions the artifact token.",
    );
  const account = await cloudflare(
    () => connected.account(),
    "Choose the account with the artifact bucket on the Cloudflare connector page.",
  );
  if (!id.safeParse(account.id).success)
    throw new ToolError(
      "upstream",
      "Cloudflare didn't identify the artifact account.",
    );
  return {
    accountId: account.id,
    authorizationId,
    async prepare() {
      const query = new URLSearchParams({
        name_contains: ARTIFACT_BUCKET,
        per_page: "1000",
      });
      const { buckets } = await cloudflare(
        () =>
          connected.client.get(
            `/accounts/${pathPart(account.id)}/r2/buckets?${query}`,
            z.object({
              buckets: z.array(
                z.object({
                  name: z.string(),
                  jurisdiction: z.string().default("default"),
                }),
              ),
            }),
          ),
        "Cloudflare couldn't verify the artifact bucket in the connected account.",
      );
      if (
        !buckets.some(
          ({ name, jurisdiction }) =>
            name === ARTIFACT_BUCKET && jurisdiction === "default",
        )
      ) {
        throw new ToolError(
          "not_found",
          "Cloudflare didn't find the artifact bucket in the connected account's default jurisdiction.",
        );
      }
      const tokens = accountTokens(connected.client, account.id);
      const permission = await tokens.permission();
      if (
        (await tokens.list()).some(({ name }) => name.startsWith(TOKEN_PREFIX))
      ) {
        throw new ToolError(
          "invalid_input",
          "An artifact token is already there. No new token was created.",
        );
      }
      return {
        create: (attempt: string) => tokens.create(attempt, permission),
      };
    },
  };
}

/** Only the creating sign-in can use an empty list as proof of absence. */
export async function revokeArtifactToken(
  context: Parameters<typeof connect>[0],
  accountId: string,
  attempt: string,
  creatingAuthorizationId: string,
  createdId?: string,
) {
  const { client, authorizationId } = await cloudflare(
    () => connect(context),
    "Connect Cloudflare to finish cleaning up the artifact token.",
  );
  const tokens = accountTokens(client, accountId);
  const mayConfirmAbsence = authorizationId === creatingAuthorizationId;
  const ids = createdId
    ? [createdId]
    : (await tokens.list())
        .filter(({ name }) => name === TOKEN_PREFIX + attempt)
        .map(({ id }) => id);
  if (!mayConfirmAbsence && ids.length === 0) {
    throw new ToolError(
      "upstream",
      "Cloudflare's current sign-in couldn't confirm whether the earlier token exists.",
    );
  }
  await Promise.all(ids.map((id) => tokens.revoke(id, mayConfirmAbsence)));
}
