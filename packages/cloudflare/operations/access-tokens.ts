import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareContext } from "../connect";
import {
  accessPath,
  readApplications,
  readPolicies,
  readServiceTokens,
  serviceTokenSchema,
  summarizeServiceToken,
} from "./access";
import { guardOwnToken } from "./own";
import { pickOne } from "./pick-one";
import { lines, type Plan } from "./plan";

/** Service tokens: what a program opens an application with. Nothing here ever has its secret. */

async function findToken(context: CloudflareContext, ref: string) {
  const { client } = context;
  const account = await context.account();
  const tokens = await readServiceTokens(client, account);
  const token = pickOne(
    "service token",
    ref,
    tokens.map((each) => ({ ...each, name: each.name ?? "" })),
  );
  const path = accessPath(account, `service_tokens/${pathPart(token.id)}`);
  const ends = token.expires_at?.slice(0, 10) ?? "never";
  return { account, token, path, now: `${token.name}, which ends ${ends}` };
}

/** Its secret stays the same, so this is fine for our own token too. */
export async function planTokenExtension(
  context: CloudflareContext,
  ref: string,
): Promise<Plan> {
  const { token, path, now } = await findToken(context, ref);
  return {
    description: lines(
      `Now: ${now}`,
      `Then: it lasts another ${token.duration ?? "while"} from today, with the same secret.`,
    ),
    async apply() {
      const extended = await context.client
        .needing("access-service-token.write")
        .change("POST", `${path}/refresh`, {}, serviceTokenSchema);
      return {
        before: summarizeServiceToken(token),
        after: summarizeServiceToken(extended),
      };
    },
  };
}

export async function planTokenDeletion(
  context: CloudflareContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const { account, token, path, now } = await findToken(context, ref);
  const [applications, shared] = await Promise.all([
    readApplications(client, account),
    readPolicies(client, account),
  ]);
  await guardOwnToken(context, applications, token);
  const all = [
    ...shared,
    ...applications.flatMap((each) => each.policies ?? []),
  ];
  const names = all
    .filter(({ include }) =>
      include?.some((rule) => Object(rule.service_token).token_id === token.id),
    )
    .map(({ id, name }) => name ?? id);
  return {
    description: lines(
      `Would delete: ${now}`,
      "Whatever uses it is locked out at once, and it can't be brought back.",
      names.length > 0
        ? `Policies that let it in: ${[...new Set(names)].join(", ")}.`
        : "No policy lets in this one by name.",
    ),
    async apply() {
      await client
        .needing("access-service-token.write")
        .change("DELETE", path, undefined, z.unknown());
      return { deleted: summarizeServiceToken(token) };
    },
  };
}
