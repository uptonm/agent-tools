import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareClient } from "../client";
import { unlessGone } from "../home-box/routes";
import type { OptionalScope } from "../scopes";
import type { Zone } from "./zones";

/** A zone's own rules of one kind. Cloudflare keeps each kind in a ruleset, which isn't there before the first rule. */
export interface RuleKind {
  phase: "http_request_dynamic_redirect" | "http_request_firewall_custom";
  read: OptionalScope;
  write: OptionalScope;
  /** What a rule is called in a refusal. */
  what: string;
  /** The tool that lists them. */
  listedBy: string;
}

/** Everything in it, because a change has to send it all back. */
const ruleSchema = z.looseObject({
  id: z.string(),
  action: z.string().default(""),
  expression: z.string().default(""),
  description: z.string().default(""),
  enabled: z.boolean().default(true),
  action_parameters: z.looseObject({}).optional(),
});
export type ZoneRule = z.output<typeof ruleSchema>;
export type RuleValues = Pick<
  ZoneRule,
  "action" | "expression" | "description" | "enabled" | "action_parameters"
>;

const rulesetSchema = z.object({
  id: z.string(),
  rules: z.array(ruleSchema).nullish(),
});

const pathOf = (zone: Zone, rest = "") =>
  `/zones/${pathPart(zone.id)}/rulesets${rest}`;

/** In the order Cloudflare goes through them. */
export async function readRules(
  client: CloudflareClient,
  zone: Zone,
  { phase, read }: RuleKind,
) {
  const ruleset = await unlessGone(
    client
      .needing(read)
      .get(pathOf(zone, `/phases/${phase}/entrypoint`), rulesetSchema),
  );
  return { rulesetId: ruleset?.id, rules: ruleset?.rules ?? [] };
}

export async function findRule(
  client: CloudflareClient,
  zone: Zone,
  kind: RuleKind,
  id: string,
) {
  const { rulesetId, rules } = await readRules(client, zone, kind);
  const rule = rules.find((each) => each.id === id);
  if (rulesetId && rule) return { rulesetId, rules, rule };
  throw new ToolError(
    "not_found",
    `The zone ${zone.name} has no ${kind.what} with the ID ${id}. ${kind.listedBy} has them.`,
  );
}

/** Cloudflare answers with the whole ruleset. */
const newest = (before: readonly ZoneRule[], after: readonly ZoneRule[]) =>
  after.find(({ id }) => !before.some((each) => each.id === id));

const lost = () =>
  new ToolError(
    "upstream",
    "Cloudflare didn't send the rule back. It may have been saved, so check before trying again.",
  );

/** At the end, so every rule that's there already still counts first. */
export async function addRule(
  client: CloudflareClient,
  zone: Zone,
  { phase, write }: RuleKind,
  { rulesetId, rules }: Awaited<ReturnType<typeof readRules>>,
  values: RuleValues,
): Promise<ZoneRule> {
  const allowed = client.needing(write);
  const saved = rulesetId
    ? await allowed.change(
        "POST",
        pathOf(zone, `/${pathPart(rulesetId)}/rules`),
        values,
        rulesetSchema,
      )
    : await allowed.change(
        "POST",
        pathOf(zone),
        { name: "default", kind: "zone", phase, rules: [values] },
        rulesetSchema,
      );
  const rule = newest(rules, saved.rules ?? []);
  if (rule) return rule;
  throw lost();
}

export async function changeRule(
  client: CloudflareClient,
  zone: Zone,
  { write }: RuleKind,
  rulesetId: string,
  { id, version: _version, last_updated: _updated, ...rule }: ZoneRule,
): Promise<ZoneRule> {
  const saved = await client
    .needing(write)
    .change(
      "PATCH",
      pathOf(zone, `/${pathPart(rulesetId)}/rules/${pathPart(id)}`),
      rule,
      rulesetSchema,
    );
  const changed = saved.rules?.find((each) => each.id === id);
  if (changed) return changed;
  throw lost();
}

export async function deleteRule(
  client: CloudflareClient,
  zone: Zone,
  { write }: RuleKind,
  rulesetId: string,
  { id }: ZoneRule,
): Promise<void> {
  await client
    .needing(write)
    .change(
      "DELETE",
      pathOf(zone, `/${pathPart(rulesetId)}/rules/${pathPart(id)}`),
      undefined,
      z.unknown(),
    );
}
