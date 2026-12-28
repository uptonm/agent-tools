import { beforeEach, expect, test } from "bun:test";
import type { ToolContext } from "@agent-tools/internal";
import { clerk } from "../packages/clerk";
import { type Call, developmentCalls, route } from "../packages/clerk/calls";
import { deleteTestUserTool as remove } from "../packages/clerk/tools/delete-test-user";
import { key, requests } from "./fake-clerk-development";

const context = (developmentKey = key): ToolContext => ({
  userId: "user_owner",
  keys: { read: async () => ({ developmentKey }) },
  isSeparateClerkKey: (candidate) => candidate !== "sk_test_site",
  clerkOwner: async () => ({
    ids: ["user_owner"],
    emails: ["jane@example.com"],
  }),
});
beforeEach(() => {
  requests.length = 0;
});

const target = { id: "user_test", confirm: true };
test("only the five Development tools and nine approved calls", async () => {
  expect(clerk.tools.map((t) => t.name)).toEqual([
    "clerk_list_users",
    "clerk_get_user",
    "clerk_list_sign_ins",
    "clerk_get_sign_in",
    "clerk_delete_test_user",
  ]);
  expect(Object.values(developmentCalls)).toEqual([
    "GET /instance",
    "GET /domains",
    "GET /users",
    "GET /users/count",
    "GET /users/{id}",
    "DELETE /users/{id}",
    "GET /logs",
    "GET /logs/groups/{id}/events",
    "GET /logs/{id}",
  ]);
  for (const path of [
    "sign_in_tokens",
    "sessions",
    "invitations",
    "actor_tokens",
    "keys",
    "constructor",
    "__proto__",
  ])
    expect(() => route(path as Call)).toThrow();
  for (const id of [
    "../sign_in_tokens",
    "user_1/../../actor_tokens",
    "user_a?x",
    "user_x%2f",
  ])
    await expect(
      remove.run({ id, confirm: true }, context()),
    ).rejects.toThrow();
  expect(requests).toHaveLength(0);
  const seen: unknown[] = [await clerk.status(context())];
  for (const tool of clerk.tools) {
    const inputs: Record<string, object> = {
      clerk_get_user: { id: target.id },
      clerk_delete_test_user: target,
      clerk_get_sign_in: { id: "sia_test" },
      clerk_list_sign_ins: {
        email: "missing@example.com",
        failure: "sign_in.failed",
      },
    };
    seen.push(await tool.run(inputs[tool.name] ?? {}, context()));
  }
  const observed = new Set(
    requests.map(
      (req) =>
        `${req.method} ${decodeURIComponent(new URL(req.url).pathname.slice(3))
          .replace("user_test", "{id}")
          .replace("sia_test", "{id}")
          .replace(/\d+:[0-9a-f-]+$/, "{id}")}`,
    ),
  );
  expect(observed).toEqual(new Set(Object.values(developmentCalls)));
  const text = JSON.stringify(seen);
  for (const secret of [key, "privateSentinel", "+12025550123"])
    expect(text).not.toContain(secret);
  for (const expected of [
    "form_identifier_not_found",
    "unknown",
    "retention_floor",
    "test.example.com",
  ])
    expect(text).toContain(expected);
  expect(
    requests.some(
      (r) =>
        new URL(r.url).searchParams.get("payload_filter[identifier]") ===
        "missing@example.com",
    ),
  ).toBe(true);
  for (const req of requests) {
    expect(req.redirect).toBe("error");
    expect(req.headers.get("Clerk-API-Version")).toBe("2026-11-18");
    expect(req.headers.get("authorization")).toBe(`Bearer ${key}`);
  }
  expect(
    requests.filter((r) => r.method === "DELETE").map((r) => r.url),
  ).toEqual(["https://api.clerk.com/v1/users/user_test"]);
});
test("a site, production, publishable, rejected or inconsistent key cannot connect or delete", async () => {
  for (const bad of [
    "sk_test_site",
    "sk_live_fake",
    "pk_test_fake",
    "",
    "sk_test_wrongHalf",
    "sk_test_invalid",
  ]) {
    await expect(clerk.status(context(bad))).rejects.toThrow();
    await expect(remove.run(target, context(bad))).rejects.toThrow();
  }
  expect(requests.map((r) => new URL(r.url).pathname)).toEqual(
    Array(4).fill("/v1/instance"),
  );
});
test("protect owner on preview and execution, even if the identity changes", async () => {
  for (const [id, email] of [
    ["user_test", "other@example.com"],
    ["user_owner", "Jane+clerk_test@example.com"],
    ["user_owner", "LINKED@example.com"],
    ["user_owner", ""],
  ] as const) {
    const denied = {
      ...context(),
      clerkOwner: async () => ({ ids: [id], emails: [email] }),
    };
    await expect(remove.describe?.(target, denied)).rejects.toThrow();
    await expect(remove.run(target, denied)).rejects.toThrow();
  }
  const ctx = context();
  expect(JSON.stringify(await remove.describe?.(target, ctx))).toContain(
    "Jane Tester",
  );
  ctx.clerkOwner = async () => {
    throw new Error("unavailable");
  };
  await expect(remove.run(target, ctx)).rejects.toThrow();
  delete ctx.clerkOwner;
  await expect(remove.run(target, ctx)).rejects.toThrow();
  expect(requests.some((r) => r.method === "DELETE")).toBe(false);
});

test("the forbidden Clerk families stay unreachable, including descendants", () => {
  // Impersonation and session control, authentication factors, sign-up and
  // domain policy, OAuth applications, credentials, roles and metadata.
  const forbidden = [
    "/sign_in_tokens",
    "/actor_tokens",
    "/agents/tasks",
    "/testing_tokens",
    "/sessions",
    "/clients",
    "POST /users",
    "PATCH /users/{id}",
    "/email_addresses",
    "/phone_numbers",
    ...[
      "email_address",
      "phone_number",
      "merge",
      "remove_password",
      "verify_password",
      "password",
      "verify_totp",
      "totp",
      "mfa",
      "backup_code",
      "passkeys",
      "trusted_devices",
      "biometric_credentials",
      "web3_wallets",
      "external_accounts",
      "oauth_access_tokens",
      "metadata",
      "organization_memberships",
      "organization_invitations",
      "ban",
      "unban",
      "lock",
      "unlock",
    ].map((path) => `/users/{id}/${path}`),
    "/saml_connections",
    "/enterprise_connections",
    "/sso_bypass_allowlist_users",
    "/directories",
    "/scim_directories",
    "/admin_portal_link_tokens",
    "/organization_domains",
    "/organizations",
    "/invitations",
    "/organization_invitations",
    "/waitlist_entries",
    "/allowlist_identifiers",
    "/blocklist_identifiers",
    "/sign_ups",
    "PATCH /instance",
    "/instance/",
    "/beta_features",
    "POST /domains",
    "/domains/",
    "/proxy_checks",
    "/redirect_urls",
    "/jwt_templates",
    "/templates",
    "/webhooks",
    "/oauth_applications",
    "/api_keys",
    "/machines",
    "/m2m_tokens",
    "/signing_keys",
    "/organization_memberships",
    "/organization_roles",
    "/organization_permissions",
    "/role_sets",
  ];
  for (const call of Object.values(developmentCalls)) {
    const path = call.slice(call.indexOf(" ") + 1);
    expect(
      forbidden.filter((rule) =>
        rule.startsWith("/")
          ? path === rule ||
            path.startsWith(rule.endsWith("/") ? rule : `${rule}/`)
          : call === rule,
      ),
    ).toEqual([]);
  }
});
