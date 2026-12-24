import { ALREADY, lines, type Plan, refuse } from "@agent-tools/internal";
import type { CloudflareContext } from "../connect";
import { type Conditions, readExpression, writeExpression } from "./expression";
import { isAtOrUnder } from "./names";
import { hostOf, ownHostsIn } from "./own";
import { refuseOwn } from "./refuse-own";
import {
  addRule,
  changeRule,
  deleteRule,
  findRule,
  type RuleKind,
  type RuleValues,
  readRules,
  type ZoneRule,
} from "./rulesets";
import { findZone, type Zone } from "./zones";

/** Custom rules of a zone's firewall: who is stopped before a site gets to see them. */
const FIREWALL: RuleKind = {
  phase: "http_request_firewall_custom",
  read: "zone-waf.read",
  write: "zone-waf.write",
  what: "firewall rule",
  listedBy: "cloudflare_list_firewall_rules",
};

export const FIREWALL_ACTIONS = ["block", "managed_challenge"] as const;
const MEANING: Record<string, string> = {
  block: "blocks",
  managed_challenge: "makes sure it's a person, for",
};

export interface FirewallValues {
  name: string;
  action: string;
  /** `www.example.com`, or `www.example.com/admin` for what starts like that. Without one, the whole zone. */
  address?: string | undefined;
  countries?: string[] | undefined;
  exceptCountries?: string[] | undefined;
  ips?: string[] | undefined;
  exceptIps?: string[] | undefined;
  isOn: boolean;
}

function conditionsOf(
  { address, countries, exceptCountries, ips, exceptIps }: FirewallValues,
  spared: readonly string[],
): Conditions {
  const host = address ? hostOf(address) : undefined;
  return {
    host,
    pathStart: address?.slice(host?.length) || undefined,
    ...{ countries, exceptCountries, ips, exceptIps },
    // Agent Tools itself has to stay reachable, whatever else is blocked.
    exceptHosts: host ? undefined : [...spared],
  };
}

/** Undefined for one that says more than the plain fields can. */
function valuesOf(rule: ZoneRule): FirewallValues | undefined {
  const conditions = readExpression(rule.expression);
  if (!conditions) return undefined;
  const { host, path, pathStart, exceptHosts: _own, ...rest } = conditions;
  if (path !== undefined || (pathStart !== undefined && !host)) {
    return undefined;
  }
  return {
    name: rule.description,
    action: rule.action,
    address: host && `${host}${pathStart ?? ""}`,
    ...rest,
    isOn: rule.enabled,
  };
}

const show = (rule: ZoneRule) => {
  const values = valuesOf(rule);
  const conditions = readExpression(rule.expression);
  return {
    id: rule.id,
    name: rule.description,
    action: rule.action,
    isOn: rule.enabled,
    ...(values
      ? {
          address: values.address ?? null,
          countries: values.countries ?? null,
          exceptCountries: values.exceptCountries ?? null,
          ips: values.ips ?? null,
          exceptIps: values.exceptIps ?? null,
          exceptAddresses: conditions?.exceptHosts ?? null,
        }
      : { expression: rule.expression }),
  };
};

function describe(values: FirewallValues, spared: readonly string[]): string {
  const { address, countries, exceptCountries, ips, exceptIps } = values;
  const who = [
    ips?.length && `the addresses ${ips.join(", ")}`,
    countries?.length && `visitors from ${countries.join(", ")}`,
    exceptCountries?.length &&
      `visitors from outside ${exceptCountries.join(", ")}`,
    exceptIps?.length && `everybody but ${exceptIps.join(", ")}`,
  ].filter(Boolean);
  return [
    `"${values.name}": ${MEANING[values.action] ?? `does ${values.action} for`} ${who.join(" and ") || "everybody"}`,
    `at ${address ?? "every address in the zone"}`,
    ...(!address && spared.length > 0
      ? [`but never at ${spared.join(", ")}`]
      : []),
    ...(values.isOn ? [] : ["turned off"]),
  ].join(", ");
}

const ruleOf = (
  values: FirewallValues,
  spared: readonly string[],
): RuleValues => ({
  action: values.action,
  description: values.name,
  expression: writeExpression(conditionsOf(values, spared)),
  enabled: values.isOn,
});

export async function listFirewallRules(
  { client }: CloudflareContext,
  zoneRef: string,
) {
  const zone = await findZone(client, zoneRef);
  const { rules } = await readRules(client, zone, FIREWALL);
  return { zone: zone.name, rules: rules.map(show) };
}

/** Refuses a rule for our own hosts, and one that stops everybody by mistake. */
function check(
  zone: Zone,
  values: FirewallValues,
  ownHosts: readonly string[],
): void {
  const { address, countries, exceptCountries, ips, exceptIps } = values;
  const host = address && hostOf(address);
  if (host && !isAtOrUnder(host, zone.name)) {
    throw refuse(`${host} isn't in the zone ${zone.name}.`);
  }
  if (host && ownHosts.includes(host)) {
    throw refuseOwn(host, "this rule could stop its visitors");
  }
  const isForSome = [countries, exceptCountries, ips, exceptIps].some(
    (each) => each?.length,
  );
  if (!address && !isForSome) {
    throw refuse(
      "This rule would stop everybody at every address. Say for which address, countries or IP addresses it is.",
    );
  }
}

const CAREFUL =
  "Whoever it's about can't open those addresses anymore, also when that's you.";

export async function planFirewallRule(
  context: CloudflareContext,
  zoneRef: string,
  values: FirewallValues,
): Promise<Plan> {
  const { client } = context;
  const zone = await findZone(client, zoneRef);
  const ownHosts = await ownHostsIn(context, zone);
  check(zone, values, ownHosts);
  const there = await readRules(client, zone, FIREWALL);
  return {
    description: lines(
      `Would create: ${describe(values, ownHosts)}`,
      !values.address && ownHosts.length > 0
        ? "Agent Tools needs the addresses that it leaves out."
        : undefined,
      CAREFUL,
    ),
    apply: async () => ({
      zone: zone.name,
      created: show(
        await addRule(client, zone, FIREWALL, there, ruleOf(values, ownHosts)),
      ),
    }),
  };
}

const byHand = ({ action, description, expression }: ZoneRule) =>
  `"${description}": ${action} when ${expression}`;

async function findFirewallRule(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
) {
  const { client } = context;
  const zone = await findZone(client, zoneRef);
  const { rulesetId, rule } = await findRule(client, zone, FIREWALL, id);
  const ownHosts = await ownHostsIn(context, zone);
  const values = valuesOf(rule);
  const [own] = ownHosts;
  // One that lets somebody past the others may be what Agent Tools gets in by.
  const isPlain = FIREWALL_ACTIONS.some((action) => action === rule.action);
  if (own && !(values && isPlain)) {
    throw refuseOwn(
      own,
      "this rule was written by hand, so nobody can tell whether it's about that address",
    );
  }
  const host = values?.address && hostOf(values.address);
  if (host && ownHosts.includes(host)) {
    throw refuseOwn(host, "this rule is about its visitors");
  }
  return { zone, rulesetId, rule, ownHosts, values: isPlain && values };
}

export async function planFirewallRuleChange(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
  asked: Partial<FirewallValues>,
): Promise<Plan> {
  const { zone, rulesetId, rule, ownHosts, values } = await findFirewallRule(
    context,
    zoneRef,
    id,
  );
  if (!values) {
    throw refuse(
      "This rule was written by hand. Change it in Cloudflare's dashboard.",
      byHand(rule),
    );
  }
  const changed = { ...values, ...asked };
  const nowSpared = readExpression(rule.expression)?.exceptHosts ?? [];
  const spared = [...new Set([...nowSpared, ...ownHosts])];
  const [before, after] = [
    describe(values, nowSpared),
    describe(changed, spared),
  ];
  if (before === after) throw refuse(ALREADY);
  check(zone, changed, ownHosts);
  return {
    description: lines(`Now: ${before}`, `Then: ${after}`, CAREFUL),
    apply: async () => ({
      zone: zone.name,
      before: show(rule),
      after: show(
        await changeRule(context.client, zone, FIREWALL, rulesetId, {
          ...rule,
          ...ruleOf(changed, spared),
        }),
      ),
    }),
  };
}

export async function planFirewallRuleDeletion(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
): Promise<Plan> {
  const { zone, rulesetId, rule, values } = await findFirewallRule(
    context,
    zoneRef,
    id,
  );
  const spared = readExpression(rule.expression)?.exceptHosts ?? [];
  return {
    description: lines(
      `Would delete: ${values ? describe(values, spared) : byHand(rule)}`,
      "Whoever it stops can open those addresses again.",
    ),
    async apply() {
      await deleteRule(context.client, zone, FIREWALL, rulesetId, rule);
      return { zone: zone.name, deleted: show(rule) };
    },
  };
}
