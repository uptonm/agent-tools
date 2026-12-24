import { z } from "zod";
import { defineCloudflareTool, definePlannedTool } from "../cloudflare-tool";
import {
  planApplication,
  planApplicationChange,
  planApplicationDeletion,
} from "../operations/access-applications";
import { listLogins } from "../operations/access-logins";
import {
  DECISIONS,
  planPolicy,
  planPolicyChange,
  planPolicyDeletion,
} from "../operations/access-policies";
import {
  planTokenDeletion,
  planTokenExtension,
} from "../operations/access-tokens";
import {
  FIREWALL_ACTIONS,
  listFirewallRules,
  planFirewallRule,
  planFirewallRuleChange,
  planFirewallRuleDeletion,
} from "../operations/firewall-rules";
import { listFirewallEvents } from "../operations/traffic";
import {
  address,
  countries,
  emailDomains,
  emails,
  given,
  ips,
  isOn,
  limit,
  list,
  onOff,
  ruleId,
  text,
  zoneRef,
} from "./inputs";

/** Who gets to a site at all, and who gets in. */

const firewallRuleId = ruleId("cloudflare_list_firewall_rules");
const TWO_LETTERS = "two letters each, with commas between them, such as NL,BE";
const firewallInput = {
  name: text().max(200).describe("A name to recognize it by."),
  action: z
    .enum(FIREWALL_ACTIONS)
    .describe("managed_challenge lets people through, and stops programs."),
  address: address()
    .optional()
    .describe(
      "Where it counts: www.example.com, or www.example.com/admin for every path that starts like that. The whole zone when missing.",
    ),
  countries: countries()
    .optional()
    .describe(`Only visitors from these countries: ${TWO_LETTERS}.`),
  exceptCountries: countries()
    .optional()
    .describe(`Everybody but visitors from these countries: ${TWO_LETTERS}.`),
  ips: ips()
    .optional()
    .describe("Only these IP addresses or ranges, with commas between them."),
  exceptIps: ips()
    .optional()
    .describe("Everybody but these IP addresses or ranges."),
};

const firewallTools = [
  defineCloudflareTool({
    name: "cloudflare_list_firewall_rules",
    description:
      "List a zone's own firewall rules, with their IDs: whom each one stops, and where.",
    effect: "read",
    input: z.strictObject({ zone: zoneRef }),
    run: ({ zone }, context) => listFirewallRules(context, zone),
  }),
  definePlannedTool({
    name: "cloudflare_create_firewall_rule",
    description:
      "Block visitors to a zone or one of its addresses, or make them prove that they're people. All conditions that you send have to fit. The addresses that Agent Tools needs are always left out. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ zone: zoneRef, ...firewallInput }),
    action: ({ zone, action, name }) =>
      `create the firewall rule "${name}" in ${zone}, which can ${action === "block" ? "block" : "challenge"} visitors`,
    plan: ({ zone, ...values }, context) =>
      planFirewallRule(context, zone, { ...values, isOn: true }),
  }),
  definePlannedTool({
    name: "cloudflare_update_firewall_rule",
    description:
      "Change a firewall rule, or turn it on or off. Leaves alone what you don't send, and an empty list takes a condition out. Without confirm: true, it shows the rule as it is now and as it would be.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      zone: zoneRef,
      rule: firewallRuleId,
      ...firewallInput,
      name: firewallInput.name.optional(),
      action: firewallInput.action.optional(),
      state: onOff.optional(),
    }),
    action: ({ zone, rule }) => `change firewall rule ${rule} in ${zone}`,
    plan: ({ zone, rule, state, ...values }, context) =>
      planFirewallRuleChange(
        context,
        zone,
        rule,
        given({ ...values, isOn: isOn(state) }),
      ),
  }),
  definePlannedTool({
    name: "cloudflare_delete_firewall_rule",
    description:
      "Delete a firewall rule. Whoever it stopped can get through again. Without confirm: true, it shows the rule that would be deleted.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ zone: zoneRef, rule: firewallRuleId }),
    action: ({ zone, rule }) => `delete firewall rule ${rule} from ${zone}`,
    plan: ({ zone, rule }, context) =>
      planFirewallRuleDeletion(context, zone, rule),
  }),
  defineCloudflareTool({
    name: "cloudflare_list_firewall_events",
    description:
      "List who Cloudflare's firewall stopped or checked in a zone, newest first, with their IP addresses. Reaches back 30 days at most.",
    effect: "read",
    // Visitors' addresses, and what they looked at.
    alwaysAsks: true,
    input: z.strictObject({
      zone: zoneRef,
      hours: z
        .int()
        .min(1)
        .max(720)
        .default(24)
        .describe("How far to look back."),
      limit: limit(50),
    }),
    action: ({ zone, hours }) =>
      `list who the firewall of ${zone} stopped in the last ${hours} hours`,
    run: ({ zone, ...range }, context) =>
      listFirewallEvents(context, zone, range),
  }),
];

const applicationRef = text().describe(
  "The application's exact name or its ID. cloudflare_list_access_applications has them.",
);
const applicationInput = {
  name: text().max(200).describe("Its name."),
  address: address().describe(
    "What it guards: wiki.example.com, *.example.com, or a path such as example.com/admin.",
  ),
  policies: list(text(), 20).describe(
    "Who gets in: shared policies by name or ID, with commas between them, in the order they count. cloudflare_list_access_policies has them.",
  ),
  session: z
    .string()
    .trim()
    .regex(/^\d{1,4}[mh]$/, "Must be such as 30m or 24h.")
    .describe("How long somebody stays signed in, such as 30m or 24h."),
};

const applicationTools = [
  definePlannedTool({
    name: "cloudflare_create_access_application",
    description:
      "Put Cloudflare Access in front of an address, so only who a policy lets in can open it. Refuses an address that Agent Tools itself needs. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      ...applicationInput,
      session: applicationInput.session.default("24h"),
    }),
    action: ({ name, address }) =>
      `put the Access application ${name} in front of ${address}`,
    plan: (input, context) => planApplication(context, input),
  }),
  definePlannedTool({
    name: "cloudflare_update_access_application",
    description:
      "Change an Access application: its name, its address, who gets in, or how long a login lasts. Leaves alone what you don't send. Without confirm: true, it shows it as it is now and as it would be.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      application: applicationRef,
      name: applicationInput.name.optional(),
      address: applicationInput.address.optional(),
      policies: applicationInput.policies.optional(),
      session: applicationInput.session.optional(),
    }),
    action: ({ application }) =>
      `change the Access application ${application}, which decides who gets in`,
    plan: ({ application, ...changes }, context) =>
      planApplicationChange(context, application, given(changes)),
  }),
  definePlannedTool({
    name: "cloudflare_delete_access_application",
    description:
      "Delete an Access application. Nothing guards its address after that. Without confirm: true, it shows what would be open to anybody.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ application: applicationRef }),
    action: ({ application }) =>
      `delete the Access application ${application}, which can leave its address open to anybody`,
    plan: ({ application }, context) =>
      planApplicationDeletion(context, application),
  }),
];

const policyRef = {
  policy: text().describe(
    "The policy's exact name or its ID. cloudflare_list_access_policies has them.",
  ),
  application: text()
    .optional()
    .describe(
      "Only for a policy that isn't shared: the name or ID of the application it belongs to.",
    ),
};
const policyInput = {
  name: text().max(200).describe("Its name."),
  decision: z
    .enum(DECISIONS)
    .describe(
      "allow lets them in once they've signed in. deny keeps them out. non_identity is for service tokens, without a login. bypass turns Access off for them.",
    ),
};
const peopleInput = {
  emails: emails()
    .optional()
    .describe("Email addresses, with commas between them."),
  emailDomains: emailDomains()
    .optional()
    .describe("Everybody with an email address at these domains."),
  countries: countries()
    .optional()
    .describe(`Everybody from these countries: ${TWO_LETTERS}.`),
  ips: ips().optional().describe("Everybody at these IP addresses or ranges."),
  serviceTokens: list(text(), 20)
    .optional()
    .describe("Service tokens by name or ID, with commas between them."),
  everyone: onOff.optional().describe("on for everybody."),
  onlyFromCountries: countries()
    .optional()
    .describe(
      `Whoever it's about also has to be in one of these countries: ${TWO_LETTERS}.`,
    ),
};

const policyTools = [
  definePlannedTool({
    name: "cloudflare_create_access_policy",
    description:
      "Create a policy that Access applications can share: who gets in. Somebody only has to fit one of the lists. It does nothing until an application has it. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ ...policyInput, ...peopleInput }),
    action: ({ name, decision }) =>
      `create the Access policy ${name}, with the decision ${decision}`,
    plan: (input, context) => planPolicy(context, input),
  }),
  definePlannedTool({
    name: "cloudflare_update_access_policy",
    description:
      "Change who an Access policy is about, or what it decides. A list that you send replaces the one that's there, and an empty one takes it out. Without confirm: true, it shows the policy as it is now and as it would be, and which applications have it.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      ...policyRef,
      name: policyInput.name.optional(),
      decision: policyInput.decision.optional(),
      ...peopleInput,
    }),
    action: ({ policy }) =>
      `change the Access policy ${policy}, which decides who gets in`,
    plan: ({ policy, application, ...changes }, context) =>
      planPolicyChange(context, { policy, application }, given(changes)),
  }),
  definePlannedTool({
    name: "cloudflare_delete_access_policy",
    description:
      "Delete an Access policy. Without confirm: true, it shows the policy and which applications have it.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject(policyRef),
    action: ({ policy }) => `delete the Access policy ${policy}`,
    plan: ({ policy, application }, context) =>
      planPolicyDeletion(context, policy, application),
  }),
];

const tokenRef = text().describe(
  "The service token's exact name or its ID. cloudflare_list_access_service_tokens has them.",
);

const tokenTools = [
  definePlannedTool({
    name: "cloudflare_extend_access_service_token",
    description:
      "Let an Access service token last longer, from today. Its secret stays the same. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ token: tokenRef }),
    action: ({ token }) => `let the service token ${token} last longer`,
    plan: ({ token }, context) => planTokenExtension(context, token),
  }),
  definePlannedTool({
    name: "cloudflare_delete_access_service_token",
    description:
      "Delete an Access service token. Whatever uses it is locked out at once. Refuses the one that Agent Tools itself needs. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ token: tokenRef }),
    action: ({ token }) =>
      `delete the service token ${token}, which locks out whatever uses it`,
    plan: ({ token }, context) => planTokenDeletion(context, token),
  }),
];

export const protectionTools = [
  ...firewallTools,
  ...applicationTools,
  ...policyTools,
  ...tokenTools,
  defineCloudflareTool({
    name: "cloudflare_list_access_logins",
    description:
      "List who tried to get past Cloudflare Access, newest first, and whether they got in. How far back depends on the plan: the free one keeps a day.",
    effect: "read",
    // Who, from where and when.
    alwaysAsks: true,
    input: z.strictObject({ limit: limit(50) }),
    action: () => "list who tried to sign in through Access",
    run: (input, context) => listLogins(context, input.limit),
  }),
];
