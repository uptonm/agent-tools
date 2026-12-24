import type { FakeApplication } from "./fake-cloudflare-data";
import {
  type Handler,
  List,
  Refusal,
  type Route,
} from "./fake-cloudflare-server";
import {
  deployment,
  type FakeEmailRule,
  type FakeRule,
  type FakeRuleset,
  type Sites,
} from "./fake-cloudflare-sites-data";

/**
 * Cloudflare's API for sites, rules, mail and who gets in. What each call takes
 * and gives follows Cloudflare's published schema, and which permission it needs
 * follows the same. The refusals' words are made up.
 */

interface State extends Sites {
  zones: { id: string; name: string }[];
  applications: FakeApplication[];
  policies: { id: string; [other: string]: unknown }[];
  serviceTokens: { id: string; expires_at?: string }[];
}

const V4 = "^/client/v4";
const newId = () => crypto.randomUUID().replaceAll("-", "");

export function createSiteRoutes(
  state: State,
  accountOnly: (handle: Handler) => Handler,
): Route[] {
  const find = <Item extends { id: string }>(
    items: readonly Item[] | undefined,
    id: string | undefined,
    code = 1003,
  ): Item => {
    const item = items?.find((each) => each.id === id);
    if (item) return item;
    throw new Refusal(404, code, "Not found");
  };
  const remove = <Item extends { id: string }>(
    items: Item[],
    id: string | undefined,
  ) => {
    const item = find(items, id);
    items.splice(items.indexOf(item), 1);
    return { id: item.id };
  };
  const readOrWrite = (name: string) => [`${name}.read`, `${name}.write`];
  const route =
    (area: string, wrap: (handle: Handler) => Handler = (handle) => handle) =>
    (method: string, path: string, scopes: string[], handle: Handler) => ({
      method,
      path: new RegExp(`${V4}/${area}/([^/]+)/${path}$`),
      scopes,
      handle: wrap(handle),
    });
  const zone = route("zones");
  const account = route("accounts", accountOnly);

  // Rules.

  const PHASES: Record<string, string> = {
    http_request_dynamic_redirect: "dynamic-redirect",
    http_request_firewall_custom: "zone-waf",
  };
  const RULES = Object.values(PHASES).flatMap(readOrWrite);
  const RULES_WRITE = Object.values(PHASES).map((name) => `${name}.write`);
  const rulesetsOf = (id = "") => state.rulesets[id] ?? [];
  const newRule = (body: object) =>
    ({
      enabled: true,
      ...body,
      id: newId(),
      version: "1",
      last_updated: "2026-12-24T01:02:03Z",
    }) as FakeRule;
  /** Real rulesets refuse what they give out themselves. */
  const checkRule = (rule: Record<string, unknown>) => {
    for (const key of ["id", "version", "last_updated"]) {
      if (key in rule) throw new Refusal(400, 20120, `unknown field "${key}"`);
    }
    if (!rule.action || !rule.expression) {
      throw new Refusal(400, 20021, "a rule needs an action and an expression");
    }
  };

  // Pages.

  const projectOf = (name: string | undefined) => {
    const project = state.pages.projects.find((each) => each.name === name);
    if (project) return project;
    throw new Refusal(404, 8000007, "Project not found.");
  };

  // Mail.

  const checkEmailRule = (rule: Record<string, unknown>) => {
    const { actions } = rule as unknown as FakeEmailRule;
    for (const { type, value } of actions) {
      const isKnown = value?.every((email) =>
        state.mail.mailboxes.some(
          (each) => each.email === email && each.verified,
        ),
      );
      if (type === "forward" && !isKnown) {
        throw new Refusal(400, 2020, "Destination address is not verified");
      }
    }
  };

  // Access.

  const policyIn = (application: FakeApplication, id: string | undefined) =>
    find(application.policies as { id: string }[], id);

  return [
    zone("GET", "settings", readOrWrite("zone-settings"), ({ parts: [id] }) =>
      Object.entries(state.settings[id ?? ""] ?? {}).map(([name, value]) => ({
        id: name,
        value,
        editable: true,
        modified_on: null,
      })),
    ),
    zone(
      "GET",
      "settings/([^/]+)",
      readOrWrite("zone-settings"),
      ({ parts: [id, name = ""] }) => {
        const value = state.settings[id ?? ""]?.[name];
        if (value === undefined) {
          throw new Refusal(400, 1003, "Unrecognized zone setting name");
        }
        return { id: name, value, editable: name !== "always_use_https" };
      },
    ),
    zone(
      "PATCH",
      "settings/([^/]+)",
      ["zone-settings.write"],
      ({ parts: [id, name = ""], body }) => {
        const settings = state.settings[id ?? ""] ?? {};
        settings[name] = body.value as string;
        return { id: name, value: body.value, editable: true };
      },
    ),
    zone("POST", "purge_cache", ["cache.purge"], ({ parts: [id], body }) => {
      state.purged.push(body);
      return { id };
    }),
    zone(
      "GET",
      "ssl/certificate_packs",
      readOrWrite("ssl-and-certificates"),
      ({ query }) =>
        new List(
          state.certificates.filter(
            ({ status }) =>
              query.get("status") === "all" || status === "active",
          ),
        ),
    ),

    zone(
      "GET",
      "rulesets/phases/([^/]+)/entrypoint",
      RULES,
      ({ parts: [id, phase] }) => {
        const found = rulesetsOf(id).find((each) => each.phase === phase);
        if (found) return found;
        throw new Refusal(404, 10003, "could not find entrypoint ruleset");
      },
    ),
    zone("POST", "rulesets", RULES_WRITE, ({ parts: [id], body }) => {
      const { rules, ...rest } = body as unknown as FakeRuleset;
      for (const rule of rules) checkRule(rule);
      if (rulesetsOf(id).some(({ phase }) => phase === rest.phase)) {
        throw new Refusal(400, 20217, "exceeded maximum number of rulesets");
      }
      const ruleset = { ...rest, id: newId(), rules: rules.map(newRule) };
      rulesetsOf(id).push(ruleset);
      return ruleset;
    }),
    zone(
      "POST",
      "rulesets/([^/]+)/rules",
      RULES_WRITE,
      ({ parts: [id, rulesetId], body }) => {
        const ruleset = find(rulesetsOf(id), rulesetId);
        checkRule(body);
        ruleset.rules.push(newRule(body));
        return ruleset;
      },
    ),
    zone(
      "PATCH",
      "rulesets/([^/]+)/rules/([^/]+)",
      RULES_WRITE,
      ({ parts: [id, rulesetId, ruleId], body }) => {
        const ruleset = find(rulesetsOf(id), rulesetId);
        const rule = find(ruleset.rules, ruleId);
        checkRule(body);
        // Whatever isn't sent is gone.
        ruleset.rules[ruleset.rules.indexOf(rule)] = {
          ...newRule(body),
          id: rule.id,
          version: "2",
        };
        return ruleset;
      },
    ),
    zone(
      "DELETE",
      "rulesets/([^/]+)/rules/([^/]+)",
      RULES_WRITE,
      ({ parts: [id, rulesetId, ruleId] }) => {
        const ruleset = find(rulesetsOf(id), rulesetId);
        remove(ruleset.rules, ruleId);
        return ruleset;
      },
    ),

    // One a page, and the last one's pointer is empty.
    {
      method: "GET",
      path: new RegExp(`${V4}/accounts/([^/]+)/registrar/registrations$`),
      scopes: ["registrar-domains.read"],
      handle: accountOnly(({ query }) => {
        const at = Number(query.get("cursor") ?? 0);
        const next = at + 1 < state.registrations.length ? String(at + 1) : "";
        return new List(state.registrations.slice(at, at + 1), {
          count: 1,
          per_page: 1,
          cursor: next,
        });
      }),
    },
    account(
      "GET",
      "workers/scripts",
      ["workers-scripts.metadata_read"],
      () => state.workers.scripts,
    ),
    account(
      "GET",
      "workers/domains",
      ["workers-scripts.metadata_read"],
      () => state.workers.domains,
    ),
    zone(
      "GET",
      "workers/routes",
      ["workers-scripts.metadata_read", ...readOrWrite("workers-routes")],
      ({ parts: [id] }) =>
        state.workers.routes.filter(({ pattern }) =>
          pattern.startsWith(`${find(state.zones, id).name}/`),
        ),
    ),
    account("GET", "r2/buckets", readOrWrite("workers-r2"), () => ({
      buckets: state.buckets,
    })),

    account("GET", "pages/projects", readOrWrite("page"), ({ query }) => {
      if (Number(query.get("per_page")) > 10) {
        throw new Refusal(400, 8000024, "Invalid list options provided.");
      }
      return new List(state.pages.projects);
    }),
    account(
      "GET",
      "pages/projects/([^/]+)/deployments",
      readOrWrite("page"),
      ({ parts: [, name] }) =>
        new List(
          projectOf(name).name === "landing" ? state.pages.deployments : [],
        ),
    ),
    account(
      "POST",
      "pages/projects/([^/]+)/deployments",
      ["page.write"],
      ({ parts: [, name], body }) => {
        const { production_branch, source } = projectOf(name);
        if (!source) throw new Refusal(400, 8000069, "No git repository");
        const branch = String(body.branch);
        const made = deployment(
          "dep-made",
          branch === production_branch ? "production" : "preview",
          branch,
          "active",
          "Newest",
        );
        state.pages.deployments.unshift(made);
        return made;
      },
    ),
    account(
      "GET",
      "pages/projects/([^/]+)/deployments/([^/]+)",
      readOrWrite("page"),
      ({ parts: [, , id] }) => find(state.pages.deployments, id, 8000009),
    ),
    account(
      "GET",
      "pages/projects/([^/]+)/deployments/([^/]+)/history/logs",
      readOrWrite("page"),
      ({ parts: [, , id] }) => {
        find(state.pages.deployments, id, 8000009);
        const data = state.pages.log.map((line) => ({
          line,
          ts: "2026-12-24T01:02:03Z",
        }));
        return { total: data.length, includes_container_logs: true, data };
      },
    ),
    account(
      "POST",
      "pages/projects/([^/]+)/deployments/([^/]+)/rollback",
      ["page.write"],
      ({ parts: [, name, id] }) => {
        const target = find(state.pages.deployments, id, 8000009);
        projectOf(name).canonical_deployment = target;
        return target;
      },
    ),

    account(
      "GET",
      "email/routing/addresses",
      readOrWrite("email-routing-address"),
      () => new List(state.mail.mailboxes),
    ),
    account(
      "POST",
      "email/routing/addresses",
      ["email-routing-address.write"],
      ({ body }) => {
        const id = newId();
        const made = {
          ...{ id, tag: id, email: String(body.email) },
          ...{ verified: null, created: "2026-12-24T01:02:03Z" },
        };
        state.mail.mailboxes.push(made);
        return made;
      },
    ),
    account(
      "DELETE",
      "email/routing/addresses/([^/]+)",
      ["email-routing-address.write"],
      ({ parts: [, id] }) => remove(state.mail.mailboxes, id),
    ),
    zone(
      "GET",
      "email/routing",
      readOrWrite("zone-settings"),
      ({ parts: [id] }) => ({ id, enabled: true, status: "ready" }),
    ),
    zone(
      "GET",
      "email/routing/rules",
      readOrWrite("email-routing-rule"),
      ({ parts: [id = ""] }) =>
        new List([...(state.mail.rules[id] ?? []), state.mail.catchAll[id]]),
    ),
    zone(
      "GET",
      "email/routing/rules/catch_all",
      readOrWrite("email-routing-rule"),
      ({ parts: [id = ""] }) => state.mail.catchAll[id],
    ),
    zone(
      "PUT",
      "email/routing/rules/catch_all",
      ["email-routing-rule.write"],
      ({ parts: [id = ""], body }) => {
        checkEmailRule(body);
        const saved = { ...body, id: state.mail.catchAll[id]?.id };
        state.mail.catchAll[id] = saved as FakeEmailRule;
        return saved;
      },
    ),
    zone(
      "POST",
      "email/routing/rules",
      ["email-routing-rule.write"],
      ({ parts: [id = ""], body }) => {
        checkEmailRule(body);
        const made = { ...body, id: newId() } as unknown as FakeEmailRule;
        state.mail.rules[id]?.push(made);
        return made;
      },
    ),
    zone(
      "PUT",
      "email/routing/rules/([^/]+)",
      ["email-routing-rule.write"],
      ({ parts: [id = "", ruleId], body }) => {
        checkEmailRule(body);
        const rules = state.mail.rules[id] ?? [];
        const rule = find(rules, ruleId);
        const saved = { ...body, id: rule.id } as unknown as FakeEmailRule;
        rules[rules.indexOf(rule)] = saved;
        return saved;
      },
    ),
    zone(
      "DELETE",
      "email/routing/rules/([^/]+)",
      ["email-routing-rule.write"],
      ({ parts: [id = "", ruleId] }) =>
        remove(state.mail.rules[id] ?? [], ruleId),
    ),

    account(
      "PUT",
      "access/apps/([^/]+)",
      ["access-app.write"],
      ({ parts: [, id], body }) => {
        const application = find(state.applications, id);
        const links = body.policies as { id: string }[];
        const known = [
          ...state.policies,
          ...(application.policies as { id: string }[]),
        ];
        const policies = links.map((link) => find(known, link.id));
        // Whatever isn't sent is gone.
        for (const key of Object.keys(application)) delete application[key];
        return Object.assign(application, body, { id, policies });
      },
    ),
    account("POST", "access/policies", ["access-policy.write"], ({ body }) => {
      const made = { ...body, id: newId(), reusable: true };
      state.policies.push(made);
      return made;
    }),
    account(
      "GET",
      "access/policies/([^/]+)",
      readOrWrite("access-policy"),
      ({ parts: [, id] }) => find(state.policies, id),
    ),
    account(
      "PUT",
      "access/policies/([^/]+)",
      ["access-policy.write"],
      ({ parts: [, id], body }) => {
        const policy = find(state.policies, id);
        if ("reusable" in body) throw new Refusal(400, 12130, "unknown field");
        for (const key of Object.keys(policy)) delete policy[key];
        return Object.assign(policy, body, { id, reusable: true });
      },
    ),
    account(
      "DELETE",
      "access/policies/([^/]+)",
      ["access-policy.write"],
      ({ parts: [, id] }) => remove(state.policies, id),
    ),
    account(
      "GET",
      "access/apps/([^/]+)/policies/([^/]+)",
      readOrWrite("access-policy"),
      ({ parts: [, appId, id] }) =>
        policyIn(find(state.applications, appId), id),
    ),
    account(
      "PUT",
      "access/apps/([^/]+)/policies/([^/]+)",
      ["access-policy.write"],
      ({ parts: [, appId, id], body }) =>
        Object.assign(policyIn(find(state.applications, appId), id), body),
    ),
    account(
      "DELETE",
      "access/apps/([^/]+)/policies/([^/]+)",
      ["access-policy.write"],
      ({ parts: [, appId, id] }) =>
        remove(
          find(state.applications, appId).policies as { id: string }[],
          id,
        ),
    ),
    account(
      "POST",
      "access/service_tokens/([^/]+)/refresh",
      ["access-service-token.write"],
      ({ parts: [, id] }) =>
        Object.assign(find(state.serviceTokens, id), {
          expires_at: "2027-12-24T01:02:03Z",
        }),
    ),
    account(
      "GET",
      "access/logs/access_requests",
      ["access-audit-log.read"],
      () => new List(state.logins),
    ),
  ];
}

/** The analytics: not a list, and it says no with status 200. */
export function answerAnalytics(
  state: Sites,
  scopes: readonly string[],
  body: Record<string, unknown>,
): object {
  const refuse = (message: string) => ({
    data: null,
    errors: [{ message, path: ["viewer", "zones"] }],
  });
  if (!scopes.includes("account-analytics.read")) {
    return refuse("not authorized for that account");
  }
  const { query, variables } = body as {
    query: string;
    variables: Record<string, string | number>;
  };
  const from = String(variables.from);
  if (from < "2026-11-20") return refuse("cannot request data older than 31d");
  const zone = query.includes("firewallEventsAdaptive(")
    ? { events: state.events.slice(0, Number(variables.limit)) }
    : { days: state.traffic };
  return { data: { viewer: { zones: [zone] } }, errors: null };
}
