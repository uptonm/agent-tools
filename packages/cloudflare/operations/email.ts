import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareContext } from "../connect";
import { pickOne } from "./pick-one";
import { ALREADY, lines, type Plan, refuse } from "./plan";
import { eachZone, findZone, type Zone } from "./zones";

/** Email Routing: mail to an address in a zone goes on to a mailbox somewhere else. */

// Mailboxes that mail may go to.

const mailboxSchema = z.object({
  id: z.string(),
  email: z.string(),
  /** When its owner said yes to it. Until then, Cloudflare sends it nothing. */
  verified: z.string().nullish(),
  created: z.string().nullish(),
});
type Mailbox = z.output<typeof mailboxSchema>;

const showMailbox = (each: Mailbox) => ({
  id: each.id,
  email: each.email,
  isVerified: Boolean(each.verified),
  createdAt: each.created ?? null,
});

async function readMailboxes({ client, account }: CloudflareContext) {
  const path = `/accounts/${pathPart((await account()).id)}/email/routing/addresses`;
  const mailboxes = await Array.fromAsync(
    client.needing("email-routing-address.read").each(path, {}, mailboxSchema),
  );
  return { path, mailboxes };
}

export async function listMailboxes(context: CloudflareContext) {
  const { mailboxes } = await readMailboxes(context);
  return { addresses: mailboxes.map(showMailbox) };
}

const isSameEmail = (one: string, other: string) =>
  one.toLowerCase() === other.toLowerCase();

export async function planMailbox(
  context: CloudflareContext,
  email: string,
): Promise<Plan> {
  const { path, mailboxes } = await readMailboxes(context);
  if (mailboxes.some((each) => isSameEmail(each.email, email))) {
    throw refuse(`${email} is there already.`);
  }
  return {
    description: lines(
      `Would add ${email} as an address that mail can go on to.`,
      "Cloudflare sends a message there with a link. Nothing goes to it until somebody opens that.",
    ),
    async apply() {
      const added = await context.client
        .needing("email-routing-address.write")
        .change("POST", path, { email }, mailboxSchema);
      return { created: showMailbox(added) };
    },
  };
}

// Rules.

const ruleSchema = z.object({
  id: z.string(),
  name: z.string().nullish(),
  enabled: z.boolean().nullish(),
  priority: z.number().nullish(),
  matchers: z
    .array(
      z.object({
        type: z.string(),
        field: z.string().nullish(),
        value: z.string().nullish(),
      }),
    )
    .default([]),
  actions: z
    .array(z.object({ type: z.string(), value: z.array(z.string()).nullish() }))
    .default([]),
});
type Rule = z.output<typeof ruleSchema>;

const rulesPath = (zone: Zone, rest = "") =>
  `/zones/${pathPart(zone.id)}/email/routing/rules${rest}`;

/** The list has the one for all other addresses in it, too. */
const isCatchAll = ({ matchers }: Rule) =>
  matchers.some(({ type }) => type === "all");

const readRules = async ({ client }: CloudflareContext, zone: Zone) =>
  (
    await Array.fromAsync(
      client
        .needing("email-routing-rule.read")
        .each(rulesPath(zone), {}, ruleSchema),
    )
  ).filter((rule) => !isCatchAll(rule));

const readCatchAll = ({ client }: CloudflareContext, zone: Zone) =>
  client
    .needing("email-routing-rule.read")
    .get(rulesPath(zone, "/catch_all"), ruleSchema);

const recipientOf = ({ matchers }: Rule) =>
  matchers.find(({ field }) => field === "to")?.value ?? "every other address";

const mailboxesOf = ({ actions }: Rule) =>
  actions.flatMap(({ type, value }) =>
    type === "forward" ? (value ?? []) : [],
  );

function describeActions(rule: Rule): string {
  const words = rule.actions.map(({ type, value }) => {
    if (type === "forward") return `goes on to ${(value ?? []).join(", ")}`;
    if (type === "drop") return "is thrown away";
    return `goes to the ${type} ${(value ?? []).join(", ")}`;
  });
  return words.join(" and ") || "goes nowhere";
}

const describe = (rule: Rule) =>
  `Mail to ${recipientOf(rule)} ${describeActions(rule)}${rule.enabled ? "" : " (turned off)"}`;

const showRule = (rule: Rule) => ({
  id: rule.id,
  name: rule.name || null,
  to: recipientOf(rule),
  does: rule.actions.map(({ type }) => type).join(", ") || null,
  forwardsTo: mailboxesOf(rule),
  isOn: rule.enabled ?? false,
});

const routingSchema = z.object({
  enabled: z.boolean(),
  status: z.string().nullish(),
});

export async function listEmailRules(
  context: CloudflareContext,
  zoneRef: string,
) {
  const zone = await findZone(context.client, zoneRef);
  const [routing, rules, catchAll] = await Promise.all([
    context.client
      .needing("zone-settings.read")
      .get(`/zones/${pathPart(zone.id)}/email/routing`, routingSchema),
    readRules(context, zone),
    readCatchAll(context, zone),
  ]);
  const { id: _id, to: _to, name: _name, ...others } = showRule(catchAll);
  return {
    zone: zone.name,
    isOn: routing.enabled,
    status: routing.status ?? null,
    rules: rules.map(showRule),
    allOtherAddresses: others,
  };
}

/** What happens to mail: on to a mailbox, or away. */
export interface MailAction {
  action: "forward" | "drop";
  forwardTo?: string | undefined;
}

async function actionsFor(
  context: CloudflareContext,
  { action, forwardTo }: MailAction,
): Promise<Rule["actions"]> {
  if (action === "drop") {
    if (forwardTo) throw refuse("Mail that is dropped doesn't go on anywhere.");
    return [{ type: "drop" }];
  }
  if (!forwardTo) throw refuse("Say which address the mail goes on to.");
  const { mailboxes } = await readMailboxes(context);
  const mailbox = mailboxes.find(({ email }) => isSameEmail(email, forwardTo));
  if (!mailbox?.verified) {
    throw refuse(
      mailbox
        ? `The owner of ${mailbox.email} hasn't opened Cloudflare's link yet, so no mail can go on to it.`
        : `Cloudflare doesn't know ${forwardTo} yet. Add it first with cloudflare_create_email_address.`,
    );
  }
  return [{ type: "forward", value: [mailbox.email] }];
}

const matcherFor = (address: string) => [
  { type: "literal", field: "to", value: address },
];

const bodyOf = ({ id: _id, ...rule }: Rule) => rule;

function checkRecipient(
  zone: Zone,
  rules: readonly Rule[],
  address: string,
): void {
  if (!address.toLowerCase().endsWith(`@${zone.name}`)) {
    throw refuse(`${address} isn't an address in the zone ${zone.name}.`);
  }
  const taken = rules.find((rule) => isSameEmail(recipientOf(rule), address));
  if (taken) {
    throw refuse(`The rule ${taken.id} is about ${address} already.`);
  }
}

export async function planEmailRule(
  context: CloudflareContext,
  zoneRef: string,
  { address, ...action }: MailAction & { address: string },
): Promise<Plan> {
  const zone = await findZone(context.client, zoneRef);
  const rules = await readRules(context, zone);
  checkRecipient(zone, rules, address);
  const rule: Rule = {
    id: "new",
    name: `Mail to ${address}`,
    enabled: true,
    matchers: matcherFor(address),
    actions: await actionsFor(context, action),
  };
  return {
    description: `Would create: ${describe(rule)}`,
    async apply() {
      const created = await context.client
        .needing("email-routing-rule.write")
        .change("POST", rulesPath(zone), bodyOf(rule), ruleSchema);
      return { zone: zone.name, created: showRule(created) };
    },
  };
}

async function findRule(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
) {
  const zone = await findZone(context.client, zoneRef);
  const rules = await readRules(context, zone);
  const rule = rules.find((each) => each.id === id);
  if (rule) {
    const others = rules.filter((each) => each !== rule);
    return { zone, rule, others, path: rulesPath(zone, `/${pathPart(id)}`) };
  }
  throw new ToolError(
    "not_found",
    `The zone ${zone.name} has no email rule with the ID ${id}. cloudflare_list_email_rules has them.`,
  );
}

export async function planEmailRuleChange(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
  asked: Partial<MailAction> & { address?: string; isOn?: boolean },
): Promise<Plan> {
  const { address, action, forwardTo, isOn } = asked;
  const { zone, rule, others, path } = await findRule(context, zoneRef, id);
  if (address) checkRecipient(zone, others, address);
  const wanted = action ?? (forwardTo ? "forward" : undefined);
  const changed: Rule = {
    ...rule,
    ...(address && { matchers: matcherFor(address) }),
    ...(wanted && {
      actions: await actionsFor(context, { action: wanted, forwardTo }),
    }),
    ...(isOn !== undefined && { enabled: isOn }),
  };
  const [before, after] = [describe(rule), describe(changed)];
  if (before === after) throw refuse(ALREADY);
  return {
    description: lines(`Now: ${before}`, `Then: ${after}`),
    async apply() {
      const saved = await context.client
        .needing("email-routing-rule.write")
        .change("PUT", path, bodyOf(changed), ruleSchema);
      return {
        zone: zone.name,
        before: showRule(rule),
        after: showRule(saved),
      };
    },
  };
}

export async function planEmailRuleDeletion(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
): Promise<Plan> {
  const { zone, rule, path } = await findRule(context, zoneRef, id);
  const catchAll = await readCatchAll(context, zone);
  return {
    description: lines(
      `Would delete: ${describe(rule)}`,
      `After that, it's one of the other addresses. ${describe(catchAll)}`,
    ),
    async apply() {
      await context.client
        .needing("email-routing-rule.write")
        .change("DELETE", path, undefined, z.unknown());
      return { zone: zone.name, deleted: showRule(rule) };
    },
  };
}

/** `off` sends mail back to whoever sent it. */
export async function planCatchAll(
  context: CloudflareContext,
  zoneRef: string,
  {
    action,
    forwardTo,
  }: { action: "forward" | "drop" | "off"; forwardTo?: string },
): Promise<Plan> {
  const zone = await findZone(context.client, zoneRef);
  const now = await readCatchAll(context, zone);
  const changed: Rule = {
    ...now,
    enabled: action !== "off",
    ...(action !== "off" && {
      actions: await actionsFor(context, { action, forwardTo }),
    }),
  };
  const [before, after] = [describe(now), describe(changed)];
  if (before === after) throw refuse(ALREADY);
  return {
    description: lines(
      `Now: ${before}`,
      `Then: ${after}`,
      action === "off"
        ? "Mail to an address without a rule then goes back to who sent it."
        : undefined,
    ),
    async apply() {
      const saved = await context.client
        .needing("email-routing-rule.write")
        .change(
          "PUT",
          rulesPath(zone, "/catch_all"),
          {
            name: now.name ?? "",
            enabled: changed.enabled,
            matchers: [{ type: "all" }],
            actions: changed.actions,
          },
          ruleSchema,
        );
      return { zone: zone.name, before: showRule(now), after: showRule(saved) };
    },
  };
}

export async function planMailboxDeletion(
  context: CloudflareContext,
  ref: string,
): Promise<Plan> {
  const { path, mailboxes } = await readMailboxes(context);
  const mailbox = pickOne(
    "email address",
    ref,
    mailboxes.map((each) => ({ ...each, name: each.email })),
  );
  const { id: accountId } = await context.account();
  const zones = (await Array.fromAsync(eachZone(context.client))).filter(
    ({ account }) => account.id === accountId,
  );
  const rules = await Promise.all(
    zones.map(async (zone) => [
      ...(await readRules(context, zone)),
      await readCatchAll(context, zone),
    ]),
  );
  const affected = rules
    .flat()
    .filter((rule) =>
      mailboxesOf(rule).some((each) => isSameEmail(each, mailbox.email)),
    );
  return {
    description: lines(
      `Would delete ${mailbox.email} as an address that mail can go on to.`,
      affected.length > 0
        ? `These would stop working: ${affected.map(describe).join("; ")}.`
        : "No rule sends mail there.",
    ),
    async apply() {
      await context.client
        .needing("email-routing-address.write")
        .change(
          "DELETE",
          `${path}/${pathPart(mailbox.id)}`,
          undefined,
          z.unknown(),
        );
      return { deleted: showMailbox(mailbox) };
    },
  };
}
