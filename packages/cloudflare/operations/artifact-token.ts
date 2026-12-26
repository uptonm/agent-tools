import { createHash } from "node:crypto";
import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type CloudflareClient, createCloudflareClient } from "../client";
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
const rawValue = z
  .string()
  .min(40)
  .max(80)
  .regex(/^[A-Za-z0-9_-]+$/);
const suffix = z.string().length(4).optional().catch(undefined);
const token = z.object({
  id,
  name: z.string(),
  token_suffix: suffix,
  policies: z
    .array(z.object({ resources: z.record(z.string(), z.unknown()) }))
    .optional()
    .catch(undefined),
});

export const artifactTokenReceipt = z.object({
  id,
  rawValue: rawValue.optional(),
  suffix,
});
export type ArtifactTokenReceipt = z.output<typeof artifactTokenReceipt>;
const policy = z.object({
  effect: z.string(),
  resources: z.record(z.string(), z.unknown()),
  permission_groups: z.array(z.object({ id })),
});
// Keep the ID even if the policy or the value is missing. The caller can still revoke it.
const createdToken = z.object({
  id,
  name: z.unknown().optional(),
  value: rawValue.optional().catch(undefined),
  policies: z.array(policy).optional().catch(undefined),
});

const missingPermission = () =>
  new ToolError("unauthorized", ARTIFACT_TOKEN_PERMISSIONS);

const bucketResource = (accountId: string) =>
  `${BUCKET_SCOPE}.${accountId}_default_${ARTIFACT_BUCKET}`;
const opensArtifactBucket = (
  policies: z.output<typeof token>["policies"],
  accountId: string,
) =>
  policies?.some(({ resources }) =>
    Object.hasOwn(resources, bucketResource(accountId)),
  );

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
    async details(tokenId: string) {
      try {
        return await client.get(
          `${path}/${pathPart(tokenId)}`,
          z.object({ id: z.literal(tokenId), token_suffix: suffix }),
        );
      } catch (error) {
        if (error instanceof ToolError && error.code === "not_found")
          return undefined;
        if (error instanceof ToolError && error.code === "unauthorized")
          throw missingPermission();
        throw new ToolError(
          "upstream",
          "Cloudflare didn't confirm the current artifact token details.",
        );
      }
    },
    async revoke(id: string, mayConfirmAbsence: () => Promise<boolean>) {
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
        if (
          (await list()).some((each) => each.id === id) ||
          !(await mayConfirmAbsence())
        )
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
      const resource = bucketResource(accountId);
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
        receipt: {
          id: answer.id,
          rawValue: answer.value,
          suffix: answer.value?.slice(-4),
        } satisfies ArtifactTokenReceipt,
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
      const listed = await tokens.list();
      if (listed.some(({ name }) => name.startsWith(TOKEN_PREFIX))) {
        throw new ToolError(
          "invalid_input",
          "An artifact token is already there. No new token was created.",
        );
      }
      if (
        listed.some(({ policies }) => opensArtifactBucket(policies, account.id))
      )
        throw new ToolError(
          "invalid_input",
          "A Cloudflare token already targets the artifact bucket. No new token was created.",
        );
      return {
        create: (attempt: string) => tokens.create(attempt, permission),
        revoke: tokens.revoke,
      };
    },
  };
}

export async function artifactTokenRecovery(
  context: Parameters<typeof connect>[0],
  accountId: string,
) {
  const { client } = await cloudflare(
    () => connect(context),
    "Connect Cloudflare to finish cleaning up the artifact token.",
  );
  const tokens = accountTokens(client, accountId);
  return {
    async find(
      attempt: string,
      mayConfirmAbsence: () => Promise<boolean>,
    ): Promise<ArtifactTokenReceipt | undefined> {
      const listed = await tokens.list();
      const matches = listed.filter(
        ({ name }) => name === TOKEN_PREFIX + attempt,
      );
      if (matches.length > 1)
        throw new ToolError(
          "ambiguous",
          "Cloudflare lists more than one token with this provisioning attempt's name. Cleanup didn't revoke any of them.",
        );
      const [match] = matches;
      if (match) return { id: match.id, suffix: match.token_suffix };
      if (
        listed.some(
          ({ policies }) =>
            opensArtifactBucket(policies, accountId) || !policies,
        )
      )
        throw new ToolError(
          "ambiguous",
          "Cloudflare lists a token that may open the artifact bucket under another name. Cleanup remains pending until the token can be identified or is removed.",
        );
      if (!(await mayConfirmAbsence()))
        throw new ToolError(
          "upstream",
          "Cloudflare's current sign-in couldn't confirm whether the earlier token exists.",
        );
      return undefined;
    },
    async revoke(
      receipt: ArtifactTokenReceipt,
      mayConfirmAbsence: () => Promise<boolean>,
      checkReceipt: () => Promise<void>,
    ) {
      const current = await tokens.details(receipt.id);
      if (!current) {
        if (
          !(await tokens.list()).some(({ id }) => id === receipt.id) &&
          (await mayConfirmAbsence())
        ) {
          await checkReceipt();
          return;
        }
        throw new ToolError(
          "upstream",
          "Cloudflare didn't confirm absence of the artifact token.",
        );
      }
      const matchingSuffix =
        receipt.suffix && receipt.suffix === current.token_suffix;
      let matches = Boolean(matchingSuffix);
      if (matchingSuffix && receipt.rawValue) {
        // Cloudflare authenticates this request with the original value, rather than with the ID.
        const original = createCloudflareClient(receipt.rawValue, {
          redirect: "error",
        });
        matches = await original
          .get(
            `/accounts/${pathPart(accountId)}/tokens/verify`,
            z.object({
              id: z.literal(receipt.id),
              status: z.literal("active"),
            }),
          )
          .then(
            () => true,
            () => false,
          );
      }
      if (!matches)
        throw new ToolError(
          "ambiguous",
          "Cloudflare couldn't verify that the pending token still has its original value. Cleanup didn't revoke it.",
        );
      await checkReceipt();
      await tokens.revoke(receipt.id, mayConfirmAbsence);
    },
  };
}
