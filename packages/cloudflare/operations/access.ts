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
export type Rule = z.output<typeof ruleSchema>;

export const policySchema = z.object({
  id: z.string(),
  name: z.string().nullish(),
  /** Whether several applications can use it. Otherwise it belongs to one. */
  reusable: z.boolean().nullish(),
  /** allow, deny, bypass, or non_identity for a service token. */
  decision: z.string().nullish(),
  include: z.array(ruleSchema).nullish(),
  require: z.array(ruleSchema).nullish(),
  exclude: z.array(ruleSchema).nullish(),
});
export type Policy = z.output<typeof policySchema>;

export const applicationSchema = z.object({
  id: z.string(),
  name: z.string().default(""),
  type: z.string().nullish(),
  domain: z.string().nullish(),
  destinations: z
    .array(z.object({ type: z.string().nullish(), uri: z.string().nullish() }))
    .nullish(),
  policies: z.array(policySchema).nullish(),
  session_duration: z.string().nullish(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
});

export type Application = z.output<typeof applicationSchema>;

export const serviceTokenSchema = z.object({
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
export function describeRule(rule: Rule): string {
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

export const summarizePolicy = (policy: Policy) => ({
  id: policy.id,
  name: policy.name ?? null,
  isShared: policy.reusable ?? false,
  decision: policy.decision ?? null,
  include: (policy.include ?? []).map(describeRule),
  require: (policy.require ?? []).map(describeRule),
  exclude: (policy.exclude ?? []).map(describeRule),
});

export const accessPath = (account: Account, rest: string) =>
  `/accounts/${pathPart(account.id)}/access/${rest}`;

const eachApplication = (client: CloudflareClient, account: Account) =>
  client.each(accessPath(account, "apps"), {}, applicationSchema);

export const readApplications = (client: CloudflareClient, account: Account) =>
  Array.fromAsync(eachApplication(client, account));

/** Those of one application, or else the ones that several can share. */
const eachPolicy = (
  client: CloudflareClient,
  account: Account,
  application?: Application,
) =>
  client.each(
    accessPath(
      account,
      application ? `apps/${pathPart(application.id)}/policies` : "policies",
    ),
    {},
    policySchema,
  );

export const readPolicies = (...from: Parameters<typeof eachPolicy>) =>
  Array.fromAsync(eachPolicy(...from));

const eachServiceToken = (client: CloudflareClient, account: Account) =>
  client.each(accessPath(account, "service_tokens"), {}, serviceTokenSchema);

export const readServiceTokens = (client: CloudflareClient, account: Account) =>
  Array.fromAsync(eachServiceToken(client, account));

export const summarizeApplication = (each: Application) => ({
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
  sessionDuration: each.session_duration ?? null,
  createdAt: each.created_at ?? null,
  updatedAt: each.updated_at ?? null,
});

export async function listApplications(
  client: CloudflareClient,
  account: Account,
  limit: number,
) {
  const { items, hasMore } = await takeItems(
    eachApplication(client, account),
    limit,
  );
  return { applications: items.map(summarizeApplication), hasMore };
}

export async function listPolicies(
  client: CloudflareClient,
  account: Account,
  { application, limit }: { application?: string; limit: number },
) {
  const found = application
    ? pickOne(
        "Access application",
        application,
        await readApplications(client, account),
      )
    : undefined;
  const { items, hasMore } = await takeItems(
    eachPolicy(client, account, found),
    limit,
  );
  return { policies: items.map(summarizePolicy), hasMore };
}

export const summarizeServiceToken = (
  each: z.output<typeof serviceTokenSchema>,
) => ({
  id: each.id,
  name: each.name ?? null,
  duration: each.duration ?? null,
  expiresAt: each.expires_at ?? null,
  lastSeenAt: each.last_seen_at ?? null,
  isEnabled: each.enabled ?? true,
  leakReportedAt: each.leak_reported_at ?? null,
});

export async function listServiceTokens(
  client: CloudflareClient,
  account: Account,
  limit: number,
) {
  const { items, hasMore } = await takeItems(
    eachServiceToken(client, account),
    limit,
  );
  return { serviceTokens: items.map(summarizeServiceToken), hasMore };
}
