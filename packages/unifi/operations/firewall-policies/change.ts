import { pathPart } from "@agent-tools/internal";
import type { UnifiClient } from "../../client";
import type { UnifiContext } from "../../context";
import { findByName } from "../find-official";
import { ALREADY, lines, type Plan, refuse } from "../plan";
import { buildPolicy, type NewPolicy } from "./build";
import { describePolicy, showPolicy } from "./describe";
import { guardOwnTraffic } from "./own-traffic";
import {
  isBlocking,
  isOwnersOwn,
  POLICIES,
  type Policy,
  policySchema,
  readPolicies,
  readSite,
  type Side,
  type Site,
} from "./policies";

export async function listPolicies(client: UnifiClient) {
  const [site, policies] = await Promise.all([
    readSite(client),
    readPolicies(client),
  ]);
  return {
    zones: site.zones.map(({ id, name, networkIds }) => ({
      id,
      name,
      networks: site.networks
        .filter((network) => networkIds.includes(network.id))
        .map(({ name, subnet }) => ({ name, subnet: subnet || null })),
    })),
    policies: policies
      .toSorted((a, b) => (a.index ?? 0) - (b.index ?? 0))
      .map((policy) => showPolicy(policy, site)),
  };
}

const findPolicy = async (client: UnifiClient, ref: string) =>
  findByName("firewall policy", await readPolicies(client), ref);

export async function getPolicy(client: UnifiClient, ref: string) {
  const [site, policy] = await Promise.all([
    readSite(client),
    findPolicy(client, ref),
  ]);
  return { description: describePolicy(policy, site), policy };
}

/** What an approval should know about a policy that isn't obvious from its fields. */
function warningsFor(policy: Policy, site: Site): string[] {
  const zoneOf = ({ zoneId }: Side) =>
    site.zones.find(({ id }) => id === zoneId)?.name.toLowerCase();
  const warnings: string[] = [];
  if (!isBlocking(policy) && zoneOf(policy.source) === "external") {
    warnings.push("This lets traffic from the internet in.");
  }
  if (isBlocking(policy) && zoneOf(policy.destination) === "gateway") {
    warnings.push(
      "The gateway also has UniFi's own pages and may answer for names (DNS), so this can lock people out of both.",
    );
  }
  return warnings;
}

export async function planPolicy(
  context: UnifiContext,
  input: NewPolicy,
): Promise<Plan> {
  const { client } = context;
  const [site, policies] = await Promise.all([
    readSite(client),
    readPolicies(client),
  ]);
  if (policies.some(({ name }) => name === input.name)) {
    throw refuse(`There's a firewall policy ${input.name} already.`);
  }
  const body = buildPolicy(input, site);
  const policy = policySchema.parse(body);
  const unsure = await guardOwnTraffic(context, policy, site, "on");
  return {
    description: lines(
      `Would create: ${describePolicy(policy, site)}`,
      "It comes after the site's other own policies, and the first one that fits decides.",
      ...warningsFor(policy, site),
      unsure,
    ),
    async apply() {
      const created = await client.official.post(POLICIES, body, policySchema);
      return { created: showPolicy(created, site) };
    },
  };
}

/** One that can be changed here, with what a change would show. */
async function findOwn(client: UnifiClient, ref: string) {
  const [site, policy] = await Promise.all([
    readSite(client),
    findPolicy(client, ref),
  ]);
  const { id, name } = policy;
  if (!id) {
    throw refuse(
      `UniFi made ${name} from an older rule and gives it no ID, so it can't be changed from here. Make it again in UniFi's policies first.`,
    );
  }
  if (!isOwnersOwn(policy)) {
    throw refuse(
      `${name} is one that UniFi keeps itself, so it can't be changed from here.`,
    );
  }
  return { site, policy, path: `${POLICIES}/${pathPart(id)}` };
}

export async function planPolicySwitch(
  context: UnifiContext,
  ref: string,
  state: "on" | "off",
): Promise<Plan> {
  const { client } = context;
  const { site, policy, path } = await findOwn(client, ref);
  const enabled = state === "on";
  if (policy.enabled === enabled) throw refuse(ALREADY);
  const unsure = await guardOwnTraffic(context, policy, site, state);
  return {
    description: lines(
      `Now: ${describePolicy(policy, site)}`,
      `Would change: ${state}`,
      ...(enabled ? warningsFor(policy, site) : []),
      unsure,
    ),
    async apply() {
      await client.official.edit(path, (current) => {
        const {
          id: _id,
          index: _index,
          metadata: _metadata,
          ...rest
        } = current;
        return { ...rest, enabled };
      });
      return { policy: showPolicy({ ...policy, enabled }, site) };
    },
  };
}

export async function planPolicyDeletion(
  context: UnifiContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const { site, policy, path } = await findOwn(client, ref);
  const unsure = policy.enabled
    ? await guardOwnTraffic(context, policy, site, "off")
    : undefined;
  return {
    description: lines(
      `Would delete: ${describePolicy(policy, site)}`,
      isBlocking(policy) && policy.enabled
        ? "What it stops gets through then, unless another policy stops it."
        : undefined,
      unsure,
    ),
    async apply() {
      await client.official.delete(path);
      return { deleted: showPolicy(policy, site) };
    },
  };
}
