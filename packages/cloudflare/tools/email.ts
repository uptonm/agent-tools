import { z } from "zod";
import { defineCloudflareTool, definePlannedTool } from "../cloudflare-tool";
import {
  listEmailRules,
  listMailboxes,
  planCatchAll,
  planEmailRule,
  planEmailRuleChange,
  planEmailRuleDeletion,
  planMailbox,
  planMailboxDeletion,
} from "../operations/email";
import { given, isOn, onOff, ruleId, text, zoneRef } from "./inputs";

/** Email Routing: where mail to a domain goes on to. */

const email = () => z.string().trim().pipe(z.email());
const emailRuleId = ruleId("cloudflare_list_email_rules");
const ruleInput = {
  address: email().describe(
    "The address in the zone that the mail is sent to, such as hello@example.com.",
  ),
  action: z
    .enum(["forward", "drop"])
    .describe("drop throws the mail away, and nobody hears of it."),
  forwardTo: email()
    .optional()
    .describe(
      "Where it goes on to: a verified address from cloudflare_list_email_addresses.",
    ),
};

export const emailTools = [
  defineCloudflareTool({
    name: "cloudflare_list_email_rules",
    description:
      "List a zone's email rules, with their IDs: which addresses there are, where their mail goes, and what happens to all other mail.",
    effect: "read",
    // Private addresses, and which of them belong together.
    alwaysAsks: true,
    input: z.strictObject({ zone: zoneRef }),
    action: ({ zone }) =>
      `list the email addresses of ${zone}, and where their mail goes`,
    run: ({ zone }, context) => listEmailRules(context, zone),
  }),
  defineCloudflareTool({
    name: "cloudflare_list_email_addresses",
    description:
      "List the mailboxes that Cloudflare may send mail on to, and whether each one was verified.",
    effect: "read",
    alwaysAsks: true,
    input: z.strictObject({}),
    action: () => "list the mailboxes that Cloudflare sends mail on to",
    run: (_input, context) => listMailboxes(context),
  }),
  definePlannedTool({
    name: "cloudflare_create_email_address",
    description:
      "Add a mailbox that Cloudflare may send mail on to. It gets a message with a link, and has to open that first. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ email: email() }),
    action: ({ email }) =>
      `add ${email} as a mailbox for forwarded mail, which sends a message there`,
    plan: ({ email }, context) => planMailbox(context, email),
  }),
  definePlannedTool({
    name: "cloudflare_delete_email_address",
    description:
      "Delete a mailbox that Cloudflare sends mail on to. Without confirm: true, it shows which rules would stop working.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      email: text().describe("The email address or its ID."),
    }),
    action: ({ email }) => `delete the mailbox ${email} for forwarded mail`,
    plan: ({ email }, context) => planMailboxDeletion(context, email),
  }),
  definePlannedTool({
    name: "cloudflare_create_email_rule",
    description:
      "Say where mail to one address of a zone goes: on to a mailbox, or away. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      zone: zoneRef,
      ...ruleInput,
      action: ruleInput.action.default("forward"),
    }),
    action: ({ address, action, forwardTo }) =>
      action === "drop"
        ? `throw away all mail to ${address}`
        : `send mail to ${address} on to ${forwardTo ?? "nowhere"}`,
    plan: ({ zone, ...rule }, context) => planEmailRule(context, zone, rule),
  }),
  definePlannedTool({
    name: "cloudflare_update_email_rule",
    description:
      "Change where mail to one address goes, or turn its rule on or off. Leaves alone what you don't send. Without confirm: true, it shows the rule as it is now and as it would be.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      zone: zoneRef,
      rule: emailRuleId,
      address: ruleInput.address.optional(),
      action: ruleInput.action.optional(),
      forwardTo: ruleInput.forwardTo,
      state: onOff.optional(),
    }),
    action: ({ zone, rule }) => `change email rule ${rule} in ${zone}`,
    plan: ({ zone, rule, state, ...changes }, context) =>
      planEmailRuleChange(
        context,
        zone,
        rule,
        given({ ...changes, isOn: isOn(state) }),
      ),
  }),
  definePlannedTool({
    name: "cloudflare_delete_email_rule",
    description:
      "Delete an email rule. Without confirm: true, it shows the rule, and what happens to that mail afterwards.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ zone: zoneRef, rule: emailRuleId }),
    action: ({ zone, rule }) => `delete email rule ${rule} from ${zone}`,
    plan: ({ zone, rule }, context) =>
      planEmailRuleDeletion(context, zone, rule),
  }),
  definePlannedTool({
    name: "cloudflare_set_catch_all_email",
    description:
      "Say what happens to mail to every address of a zone that has no rule: it goes on to a mailbox, is thrown away, or goes back. Without confirm: true, it shows what happens now.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      zone: zoneRef,
      action: z
        .enum(["forward", "drop", "off"])
        .describe(
          "drop throws the mail away, and nobody hears of it. off sends it back.",
        ),
      forwardTo: ruleInput.forwardTo,
    }),
    action: ({ zone, action, forwardTo }) =>
      `change what happens to all other mail to ${zone}: ${action}${forwardTo ? ` to ${forwardTo}` : ""}`,
    plan: ({ zone, ...rule }, context) => planCatchAll(context, zone, rule),
  }),
];
