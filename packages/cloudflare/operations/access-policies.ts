import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareContext } from "../connect";
import {
  type Application,
  accessPath,
  type Policy,
  policySchema,
  type Rule,
  readApplications,
  readPolicies,
  readServiceTokens,
  summarizePolicy,
} from "./access";
import { describePolicy } from "./access-applications";
import type { Account } from "./accounts";
import { guardOwnPolicy } from "./own";
import { pickOne } from "./pick-one";
import { ALREADY, lines, type Plan, refuse } from "./plan";

/** Who gets past an Access application. */

export const DECISIONS = ["allow", "deny", "non_identity", "bypass"] as const;
type Decision = (typeof DECISIONS)[number];

/** Whom a policy is about. Each list replaces what the policy says of that kind, and an empty one takes it out. */
export interface PolicyPeople {
  emails?: string[] | undefined;
  emailDomains?: string[] | undefined;
  countries?: string[] | undefined;
  ips?: string[] | undefined;
  /** By name or ID. */
  serviceTokens?: string[] | undefined;
  everyone?: "on" | "off" | undefined;
  /** Whoever matches also has to be in one of these. */
  onlyFromCountries?: string[] | undefined;
}

export interface PolicyValues extends PolicyPeople {
  name: string;
  decision: Decision;
}

/** Cloudflare's own word for each kind. */
type Kind =
  "email" | "email_domain" | "geo" | "ip" | "service_token" | "everyone";

const isOf = (kind: Kind) => (rule: Rule) => kind in rule;

const geo = (countries: readonly string[]) =>
  countries.map((country_code) => ({ geo: { country_code } }));

/** The rules with those of some kinds replaced. The others stay as they are. */
function replaceKinds(
  rules: readonly Rule[],
  given: Partial<Record<Kind, Rule[] | undefined>>,
): Rule[] {
  const kinds = Object.entries(given).filter(([, each]) => each !== undefined);
  return [
    ...rules.filter((rule) => !kinds.some(([kind]) => kind in rule)),
    ...kinds.flatMap(([, each]) => each ?? []),
  ];
}

async function applyPeople(
  { client }: CloudflareContext,
  account: Account,
  policy: Policy,
  people: PolicyPeople,
): Promise<Policy> {
  const { emails, emailDomains, countries, ips, everyone } = people;
  const refs = people.serviceTokens;
  const known = refs?.length ? await readServiceTokens(client, account) : [];
  const named = known.map((each) => ({ ...each, name: each.name ?? "" }));
  return {
    ...policy,
    include: replaceKinds(policy.include ?? [], {
      email: emails?.map((email) => ({ email: { email } })),
      email_domain: emailDomains?.map((domain) => ({
        email_domain: { domain },
      })),
      geo: countries && geo(countries),
      ip: ips?.map((ip) => ({ ip: { ip } })),
      service_token: refs?.map((ref) => ({
        service_token: { token_id: pickOne("service token", ref, named).id },
      })),
      everyone: everyone && (everyone === "on" ? [{ everyone: {} }] : []),
    }),
    require: replaceKinds(policy.require ?? [], {
      geo: people.onlyFromCountries && geo(people.onlyFromCountries),
    }),
  };
}

/** Refuses what Cloudflare would save, but that would never do what it says. */
function guardSense({ decision, include }: Policy): void {
  const rules = include ?? [];
  if (rules.length === 0) {
    throw refuse(
      "A policy has to say whom it's about: emails, email domains, countries, IP addresses, service tokens, or everyone.",
    );
  }
  const isAboutPeople = rules.some(
    (rule) => isOf("email")(rule) || isOf("email_domain")(rule),
  );
  if (isAboutPeople && decision !== "allow" && decision !== "deny") {
    throw refuse(
      `With ${decision}, nobody signs in, so Cloudflare can't tell an email address.`,
    );
  }
  if (rules.some(isOf("service_token")) && decision !== "non_identity") {
    throw refuse("A service token only works with the decision non_identity.");
  }
}

function warn({ decision, include }: Policy): string | undefined {
  const rules = include ?? [];
  if (decision === "bypass") {
    return "This turns Access off for whoever it's about: they get in without signing in, and Cloudflare keeps no log of it.";
  }
  if (
    decision === "non_identity" &&
    !rules.every(isOf("service_token")) &&
    !rules.every((rule) => "any_valid_service_token" in rule)
  ) {
    return "Whoever it's about gets in without signing in.";
  }
  return decision === "allow" && rules.some(isOf("everyone"))
    ? "This lets in everybody who can sign in at all. When Access sends login codes by email, that's anybody with an email address."
    : undefined;
}

const usersOf = (applications: readonly Application[], { id }: Policy) =>
  applications.filter(({ policies }) =>
    policies?.some((policy) => policy.id === id),
  );

const describeUsers = (users: readonly Application[]) =>
  users.length > 0
    ? `Applications with it: ${users.map(({ name }) => name).join(", ")}.`
    : "No application has it.";

export async function planPolicy(
  context: CloudflareContext,
  { name, decision, ...people }: PolicyValues,
): Promise<Plan> {
  const { client } = context;
  const account = await context.account();
  const policy = await applyPeople(
    context,
    account,
    { id: "new", name, decision, reusable: true },
    people,
  );
  guardSense(policy);
  const { include, require } = policy;
  return {
    description: lines(
      `Would create: ${describePolicy(policy)}`,
      warn(policy),
      "It does nothing until an application has it.",
    ),
    async apply() {
      const created = await client
        .needing("access-policy.write")
        .change(
          "POST",
          accessPath(account, "policies"),
          { name, decision, include, require },
          policySchema,
        );
      return { created: summarizePolicy(created) };
    },
  };
}

/** A shared one, or one that belongs to the application that's named. */
async function findPolicy(
  context: CloudflareContext,
  ref: string,
  applicationRef: string | undefined,
) {
  const { client } = context;
  const account = await context.account();
  const applications = await readApplications(client, account);
  const application = applicationRef
    ? pickOne("Access application", applicationRef, applications)
    : undefined;
  const policies = await readPolicies(client, account, application);
  const policy = pickOne(
    application ? `Access policy of ${application.name}` : "Access policy",
    ref,
    policies.map((each) => ({ ...each, name: each.name ?? "" })),
  );
  await guardOwnPolicy(context, applications, policy);
  const isOwned = application && !policy.reusable;
  const path = accessPath(
    account,
    `${isOwned ? `apps/${pathPart(application.id)}/` : ""}policies/${pathPart(policy.id)}`,
  );
  return { account, policy, path, users: usersOf(applications, policy) };
}

const wholeSchema = z.looseObject({});
/** What Cloudflare itself keeps about it. */
const NOT_SENT = [
  "id",
  "uid",
  "app_count",
  "reusable",
  "created_at",
  "updated_at",
];

export async function planPolicyChange(
  context: CloudflareContext,
  { policy: ref, application }: { policy: string; application?: string },
  { name, decision, ...people }: Partial<PolicyValues>,
): Promise<Plan> {
  const { client } = context;
  const { account, policy, path, users } = await findPolicy(
    context,
    ref,
    application,
  );
  const changed = {
    ...(await applyPeople(context, account, policy, people)),
    ...(name && { name }),
    ...(decision && { decision }),
  };
  const [before, after] = [describePolicy(policy), describePolicy(changed)];
  if (before === after) throw refuse(ALREADY);
  guardSense(changed);
  return {
    description: lines(
      `Now: ${before}`,
      `Then: ${after}`,
      warn(changed),
      describeUsers(users),
    ),
    async apply() {
      // Cloudflare only takes it as a whole, and has more to it than we show.
      const whole = await client.get(path, wholeSchema);
      const kept = Object.entries(whole).filter(
        ([key]) => !NOT_SENT.includes(key),
      );
      const saved = await client.needing("access-policy.write").change(
        "PUT",
        path,
        {
          ...Object.fromEntries(kept),
          name: changed.name,
          decision: changed.decision,
          include: changed.include,
          require: changed.require,
        },
        policySchema,
      );
      return { before: summarizePolicy(policy), after: summarizePolicy(saved) };
    },
  };
}

export async function planPolicyDeletion(
  context: CloudflareContext,
  ref: string,
  application?: string,
): Promise<Plan> {
  const { policy, path, users } = await findPolicy(context, ref, application);
  return {
    description: lines(
      `Would delete: ${describePolicy(policy)}`,
      describeUsers(users),
    ),
    async apply() {
      await context.client
        .needing("access-policy.write")
        .change("DELETE", path, undefined, z.unknown());
      return { deleted: summarizePolicy(policy) };
    },
  };
}
