import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareContext } from "../connect";
import {
  type Application,
  accessPath,
  applicationSchema,
  describeRule,
  type Policy,
  readApplications,
  readPolicies,
  summarizeApplication,
} from "./access";
import type { Account } from "./accounts";
import { addressesOf, guardOwnLocks, hostOf, locksOn } from "./own";
import { pickOne } from "./pick-one";
import { ALREADY, lines, type Plan, refuse } from "./plan";
import { zoneAround } from "./zones";

/** Access applications: each stands in front of an address, and its policies say who gets past. */

const SELF_HOSTED = "self_hosted";
/** What Cloudflare uses when nobody says. */
const USUAL_SESSION = "24h";

export interface ApplicationValues {
  name: string;
  address: string;
  /** Shared policies, by name or ID, in the order they count. */
  policies: string[];
  session: string;
}

const conditions = (word: string, rules: Policy["include"]) =>
  rules?.length ? `${word} ${rules.map(describeRule).join(" or ")}` : undefined;

/** `Ada (allow: email ada@example.com, but only geo NL)` */
export function describePolicy(policy: Policy): string {
  const said = [
    conditions("", policy.include)?.trim(),
    conditions("but only", policy.require),
    conditions("but not", policy.exclude),
  ].filter(Boolean);
  return `${policy.name ?? policy.id} (${policy.decision ?? "unknown"}: ${said.join(", ") || "nobody"})`;
}

const describePolicies = (policies: readonly Policy[]) =>
  policies.length > 0
    ? policies.map(describePolicy).join("; ")
    : "none, so nobody gets in";

const describe = (application: Application) =>
  `${application.name}, in front of ${addressesOf(application).join(", ")}, with a login that lasts ${application.session_duration ?? USUAL_SESSION}. Policies: ${describePolicies(application.policies ?? [])}`;

/** What to know about the addresses that an application no longer covers. */
function warnOpened(
  before: Application,
  then: readonly Application[],
): string | undefined {
  const open = addressesOf(before).filter(
    (address) => locksOn(hostOf(address), then).length === 0,
  );
  return open.length > 0
    ? `Nothing would guard ${open.join(", ")} anymore: anybody who knows the address could open it.`
    : undefined;
}

async function findPolicies(
  { client }: CloudflareContext,
  account: Account,
  refs: readonly string[],
): Promise<Policy[]> {
  const shared = (await readPolicies(client, account)).map((policy) => ({
    ...policy,
    name: policy.name ?? "",
  }));
  return refs.map((ref) => pickOne("shared Access policy", ref, shared));
}

/** As Cloudflare takes them: only which ones, and in which order. */
const linksTo = (policies: readonly { id: string }[]) =>
  policies.map(({ id }, index) => ({ id, precedence: index + 1 }));

export async function planApplication(
  context: CloudflareContext,
  { name, address, policies: refs, session }: ApplicationValues,
): Promise<Plan> {
  const { client } = context;
  await zoneAround(client, hostOf(address));
  const account = await context.account();
  const [now, policies] = await Promise.all([
    readApplications(client, account),
    findPolicies(context, account, refs),
  ]);
  const made: Application = {
    id: "new",
    name,
    type: SELF_HOSTED,
    domain: address,
    policies,
    session_duration: session,
  };
  await guardOwnLocks(context, now, [...now, made], made);
  const taken = now.find((each) => addressesOf(each).includes(address));
  if (taken) {
    throw refuse(
      `The Access application ${taken.name} is in front of ${address} already. Change that one.`,
    );
  }
  return {
    description: lines(
      `Would create: ${describe(made)}`,
      "From then on, only who a policy lets in can open that address.",
    ),
    async apply() {
      const created = await client.needing("access-app.write").change(
        "POST",
        accessPath(account, "apps"),
        {
          name,
          type: SELF_HOSTED,
          domain: address,
          session_duration: session,
          policies: linksTo(policies),
        },
        applicationSchema,
      );
      return { created: summarizeApplication(created) };
    },
  };
}

async function findApplication(context: CloudflareContext, ref: string) {
  const { client } = context;
  const account = await context.account();
  const now = await readApplications(client, account);
  const application = pickOne("Access application", ref, now);
  const path = accessPath(account, `apps/${pathPart(application.id)}`);
  return { account, now, application, path };
}

const rawSchema = z.looseObject({
  scim_config: z.unknown().optional(),
  destinations: z.array(z.looseObject({})).nullish(),
});

/** What Cloudflare itself keeps about it. The policies go in as links. */
const NOT_SENT = ["id", "uid", "aud", "created_at", "updated_at"];

/** All of an application, because Cloudflare only takes it as a whole. Never goes out. */
async function readWhole({ client }: CloudflareContext, path: string) {
  const whole = await client.get(path, rawSchema);
  if (whole.scim_config) {
    throw refuse(
      "This application passes its users on to another service with a password, and that could get lost. Change it in Cloudflare's dashboard.",
    );
  }
  return Object.fromEntries(
    Object.entries(whole).filter(([key]) => !NOT_SENT.includes(key)),
  );
}

export async function planApplicationChange(
  context: CloudflareContext,
  ref: string,
  { name, address, policies: refs, session }: Partial<ApplicationValues>,
): Promise<Plan> {
  const { client } = context;
  const { account, now, application, path } = await findApplication(
    context,
    ref,
  );
  if (application.type !== SELF_HOSTED) {
    throw refuse(
      `${application.name} is of the type ${application.type ?? "unknown"}. Change it in Cloudflare's dashboard.`,
    );
  }
  if (address) {
    await zoneAround(client, hostOf(address));
    if (addressesOf(application).length > 1) {
      throw refuse(
        `${application.name} is in front of several addresses. Change those in Cloudflare's dashboard.`,
      );
    }
  }
  const policies = refs
    ? await findPolicies(context, account, refs)
    : (application.policies ?? []);
  const changed: Application = {
    ...application,
    policies,
    ...(name && { name }),
    ...(session && { session_duration: session }),
    ...(address && {
      domain: address,
      destinations: [{ type: "public", uri: address }],
    }),
  };
  const [before, after] = [describe(application), describe(changed)];
  if (before === after) throw refuse(ALREADY);
  const then = now.map((each) => (each === application ? changed : each));
  await guardOwnLocks(context, now, then, application);
  const whole = await readWhole(context, path);
  const [destination] = rawSchema.parse(whole).destinations ?? [];
  return {
    description: lines(
      `Now: ${before}`,
      `Then: ${after}`,
      warnOpened(application, then),
    ),
    async apply() {
      const { self_hosted_domains: _old, ...rest } = whole;
      const saved = await client.needing("access-app.write").change(
        "PUT",
        path,
        {
          ...(address ? rest : whole),
          ...(name && { name }),
          ...(session && { session_duration: session }),
          ...(address && {
            domain: address,
            destinations: [{ ...destination, type: "public", uri: address }],
          }),
          policies: linksTo(policies),
        },
        applicationSchema,
      );
      return {
        before: summarizeApplication(application),
        after: summarizeApplication(saved),
      };
    },
  };
}

export async function planApplicationDeletion(
  context: CloudflareContext,
  ref: string,
): Promise<Plan> {
  const { now, application, path } = await findApplication(context, ref);
  const then = now.filter((each) => each !== application);
  await guardOwnLocks(context, now, then, application);
  return {
    description: lines(
      `Would delete: ${describe(application)}`,
      warnOpened(application, then),
    ),
    async apply() {
      await context.client
        .needing("access-app.write")
        .change("DELETE", path, undefined, z.unknown());
      return { deleted: summarizeApplication(application) };
    },
  };
}
