import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import { type CloudflareClient, takeItems } from "../client";
import type { Account } from "./accounts";
import { pickOne } from "./pick-one";

/**
 * Cloudflare sends secrets along with some of these, such as the password an
 * application uses to pass on its users. So every field that goes out is named here.
 */

/** One condition, such as `{ email: { email: "ada@example.com" } }`. */
const ruleSchema = z.record(z.string(), z.unknown());

const policySchema = z.object({
  id: z.string(),
  name: z.string().nullish(),
  /** allow, deny, bypass, or non_identity for a service token. */
  decision: z.string().nullish(),
  include: z.array(ruleSchema).nullish(),
  require: z.array(ruleSchema).nullish(),
  exclude: z.array(ruleSchema).nullish(),
});
type Policy = z.output<typeof policySchema>;

const applicationSchema = z.object({
  id: z.string(),
  name: z.string().default(""),
  type: z.string().nullish(),
  domain: z.string().nullish(),
  destinations: z
    .array(z.object({ type: z.string().nullish(), uri: z.string().nullish() }))
    .nullish(),
  policies: z.array(policySchema).nullish(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
});

const serviceTokenSchema = z.object({
  id: z.string(),
  name: z.string().nullish(),
  duration: z.string().nullish(),
  expires_at: z.string().nullish(),
  last_seen_at: z.string().nullish(),
  enabled: z.boolean().nullish(),
  leak_reported_at: z.string().nullish(),
});

/** What a condition compares with. None of these is secret. */
const RULE_VALUES = [
  "email",
  "domain",
  "ip",
  "country_code",
  "common_name",
  "token_id",
  "id",
] as const;

/** `email ada@example.com`. Of a kind we don't know, only its name. */
function describeRule(rule: z.output<typeof ruleSchema>): string {
  return Object.entries(rule)
    .map(([kind, condition]) => {
      const { data = {} } = ruleSchema.safeParse(condition);
      const value = RULE_VALUES.map((key) => data[key]).find(
        (each) => typeof each === "string",
      );
      return value === undefined ? kind : `${kind} ${value}`;
    })
    .join(", ");
}

const summarizePolicy = (policy: Policy) => ({
  id: policy.id,
  name: policy.name ?? null,
  decision: policy.decision ?? null,
  include: (policy.include ?? []).map(describeRule),
  require: (policy.require ?? []).map(describeRule),
  exclude: (policy.exclude ?? []).map(describeRule),
});

const pathOf = (account: Account, rest: string) =>
  `/accounts/${pathPart(account.id)}/access/${rest}`;

const eachApplication = (client: CloudflareClient, account: Account) =>
  client.each(pathOf(account, "apps"), {}, applicationSchema);

export async function listApplications(
  client: CloudflareClient,
  account: Account,
  limit: number,
) {
  const { items, hasMore } = await takeItems(
    eachApplication(client, account),
    limit,
  );
  const applications = items.map((each) => ({
    id: each.id,
    name: each.name,
    type: each.type ?? null,
    domain: each.domain ?? null,
    destinations: (each.destinations ?? []).flatMap(({ uri }) => uri ?? []),
    policies: (each.policies ?? []).map(({ id, name, decision }) => ({
      id,
      name: name ?? null,
      decision: decision ?? null,
    })),
    createdAt: each.created_at ?? null,
    updatedAt: each.updated_at ?? null,
  }));
  return { applications, hasMore };
}

/** Those of one application, or else the ones that several can share. */
export async function listPolicies(
  client: CloudflareClient,
  account: Account,
  { application, limit }: { application?: string; limit: number },
) {
  const { id } = application
    ? pickOne(
        "Access application",
        application,
        await Array.fromAsync(eachApplication(client, account)),
      )
    : {};
  const path = id ? `apps/${pathPart(id)}/policies` : "policies";
  const { items, hasMore } = await takeItems(
    client.each(pathOf(account, path), {}, policySchema),
    limit,
  );
  return { policies: items.map(summarizePolicy), hasMore };
}

export async function listServiceTokens(
  client: CloudflareClient,
  account: Account,
  limit: number,
) {
  const { items, hasMore } = await takeItems(
    client.each(pathOf(account, "service_tokens"), {}, serviceTokenSchema),
    limit,
  );
  const serviceTokens = items.map((each) => ({
    id: each.id,
    name: each.name ?? null,
    duration: each.duration ?? null,
    expiresAt: each.expires_at ?? null,
    lastSeenAt: each.last_seen_at ?? null,
    isEnabled: each.enabled ?? true,
    leakReportedAt: each.leak_reported_at ?? null,
  }));
  return { serviceTokens, hasMore };
}
