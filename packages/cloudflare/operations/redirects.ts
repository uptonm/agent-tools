import { ALREADY, lines, type Plan, refuse } from "@agent-tools/internal";
import type { CloudflareContext } from "../connect";
import { answersFor } from "./dns/answers";
import { readAllRecords } from "./dns/records";
import { quoted, readExpression, writeExpression } from "./expression";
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

const REDIRECTS: RuleKind = {
  phase: "http_request_dynamic_redirect",
  read: "dynamic-redirect.read",
  write: "dynamic-redirect.write",
  what: "redirect",
  listedBy: "cloudflare_list_redirects",
};

export const REDIRECT_CODES = [301, 302, 307, 308] as const;

export interface RedirectValues {
  name: string;
  /** `old.example.com` for all of it, `…/page` for one page, `…/blog/*` for everything below. */
  from: string;
  /** A whole address, with https://. */
  to: string;
  status: number;
  /** Whether the path that was asked for goes at the end of `to`. */
  keepsPath: boolean;
  keepsQuery: boolean;
  isOn: boolean;
}

function writeFrom(from: string): string {
  const host = hostOf(from);
  const path = from.slice(host.length);
  if (!path) return writeExpression({ host });
  return writeExpression(
    path.endsWith("/*")
      ? { host, pathStart: path.slice(0, -1) }
      : { host, path },
  );
}

/** Undefined when it's about more than an address. */
function readFrom(expression: string): string | undefined {
  const { host, path, pathStart, ...others } = readExpression(expression) ?? {};
  if (!host || Object.keys(others).length > 0) return undefined;
  if (path && pathStart) return undefined;
  return `${host}${path ?? (pathStart ? `${pathStart}*` : "")}`;
}

const PATH = "http.request.uri.path";
const WITH_PATH = new RegExp(`^concat\\("([^"\\\\]+)", ${PATH}\\)$`);

const targetOf = ({ to, keepsPath }: RedirectValues) =>
  keepsPath
    ? { expression: `concat(${quoted(to.replace(/\/$/, ""))}, ${PATH})` }
    : { value: to };

interface Target {
  target_url?: { value?: string; expression?: string };
  status_code?: number;
  preserve_query_string?: boolean;
}

/** What a rule does, as far as the plain fields can say it. */
function read(rule: ZoneRule) {
  const target: Target = Object(rule.action_parameters?.from_value);
  const { value, expression = "" } = Object(target.target_url);
  const whole = String(expression).match(WITH_PATH)?.[1];
  return {
    name: rule.description,
    from: readFrom(rule.expression),
    to: typeof value === "string" ? value : whole,
    status: target.status_code ?? 302,
    keepsPath: whole !== undefined,
    keepsQuery: target.preserve_query_string ?? false,
    isOn: rule.enabled,
  };
}

/** Undefined for one that says more than the plain fields can. */
function valuesOf(rule: ZoneRule): RedirectValues | undefined {
  const { from, to, ...rest } = read(rule);
  return rule.action === "redirect" && from && to
    ? { from, to, ...rest }
    : undefined;
}

const show = (rule: ZoneRule) => {
  const values = read(rule);
  return {
    id: rule.id,
    ...values,
    from: values.from ?? null,
    to: values.to ?? null,
    // Written by hand, so its own words are all there is.
    ...((!values.from || !values.to) && { expression: rule.expression }),
  };
};

const describe = (values: RedirectValues) =>
  [
    `"${values.name}": ${values.from} → ${values.to}`,
    `status ${values.status}`,
    values.keepsPath ? "with the same path" : "always to that address",
    values.keepsQuery ? "with the query" : "without the query",
    ...(values.isOn ? [] : ["turned off"]),
  ].join(", ");

const ruleOf = (values: RedirectValues): RuleValues => ({
  action: "redirect",
  description: values.name,
  expression: writeFrom(values.from),
  enabled: values.isOn,
  action_parameters: {
    from_value: {
      target_url: targetOf(values),
      status_code: values.status,
      preserve_query_string: values.keepsQuery,
    },
  },
});

export async function listRedirects(
  { client }: CloudflareContext,
  zoneRef: string,
) {
  const zone = await findZone(client, zoneRef);
  const { rules } = await readRules(client, zone, REDIRECTS);
  return { zone: zone.name, redirects: rules.map(show) };
}

/** Refuses what would redirect our own hosts, visitors in circles, or nobody. */
async function check(
  context: CloudflareContext,
  zone: Zone,
  { from, to, keepsPath }: RedirectValues,
): Promise<string | undefined> {
  const host = hostOf(from);
  if (!isAtOrUnder(host, zone.name)) {
    throw refuse(`${host} isn't in the zone ${zone.name}.`);
  }
  if ((await ownHostsIn(context, zone)).includes(host)) {
    throw refuseOwn(host, "this would send its visitors away");
  }
  const target = new URL(to);
  const isWhole = !from.includes("/") || from.endsWith("/*");
  const below = from.slice(host.length).replace(/\*$/, "");
  if (
    target.hostname === host &&
    (isWhole
      ? target.pathname.startsWith(below) || keepsPath
      : target.pathname === below)
  ) {
    throw refuse(`${to} is redirected too, so visitors would go in circles.`);
  }
  const records = await readAllRecords(context.client, zone);
  return answersFor(host, records, zone).some(({ proxied }) => proxied)
    ? undefined
    : `No proxied DNS record leads to ${host}, so this does nothing until one does.`;
}

export async function planRedirect(
  context: CloudflareContext,
  zoneRef: string,
  values: RedirectValues,
): Promise<Plan> {
  const { client } = context;
  const zone = await findZone(client, zoneRef);
  const warning = await check(context, zone, values);
  const there = await readRules(client, zone, REDIRECTS);
  const same = there.rules.find((rule) => read(rule).from === values.from);
  if (same) {
    throw refuse(
      `The redirect ${same.id} is about ${values.from} already, and only the first one counts. Change that one.`,
    );
  }
  return {
    description: lines(`Would create: ${describe(values)}`, warning),
    apply: async () => ({
      zone: zone.name,
      created: show(
        await addRule(client, zone, REDIRECTS, there, ruleOf(values)),
      ),
    }),
  };
}

async function findRedirect(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
) {
  const { client } = context;
  const zone = await findZone(client, zoneRef);
  const { rulesetId, rule } = await findRule(client, zone, REDIRECTS, id);
  const values = valuesOf(rule);
  const ownHosts = await ownHostsIn(context, zone);
  const [own] = ownHosts;
  if (!values && own) {
    throw refuseOwn(
      own,
      "this redirect was written by hand, so nobody can tell whether it's about that address",
    );
  }
  const host = values && hostOf(values.from);
  if (host && ownHosts.includes(host)) {
    throw refuseOwn(host, "this redirect is about its visitors");
  }
  return { zone, rulesetId, rule, values };
}

const byHand = (rule: ZoneRule) => `"${rule.description}": ${rule.expression}`;

export async function planRedirectChange(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
  asked: Partial<RedirectValues>,
): Promise<Plan> {
  const { zone, rulesetId, rule, values } = await findRedirect(
    context,
    zoneRef,
    id,
  );
  if (!values) {
    throw refuse(
      "This redirect was written by hand. Change it in Cloudflare's dashboard.",
      byHand(rule),
    );
  }
  const changed = { ...values, ...asked };
  const [before, after] = [describe(values), describe(changed)];
  if (before === after) throw refuse(ALREADY);
  const warning = await check(context, zone, changed);
  return {
    description: lines(`Now: ${before}`, `Then: ${after}`, warning),
    apply: async () => ({
      zone: zone.name,
      before: show(rule),
      after: show(
        await changeRule(context.client, zone, REDIRECTS, rulesetId, {
          ...rule,
          ...ruleOf(changed),
        }),
      ),
    }),
  };
}

export async function planRedirectDeletion(
  context: CloudflareContext,
  zoneRef: string,
  id: string,
): Promise<Plan> {
  const { zone, rulesetId, rule, values } = await findRedirect(
    context,
    zoneRef,
    id,
  );
  return {
    description: `Would delete: ${values ? describe(values) : byHand(rule)}`,
    async apply() {
      await deleteRule(context.client, zone, REDIRECTS, rulesetId, rule);
      return { zone: zone.name, deleted: show(rule) };
    },
  };
}
