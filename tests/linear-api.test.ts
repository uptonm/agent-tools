import { expect, test } from "bun:test";
import { apiTool } from "@agent-tools/api-tools";
import { connectors } from "@agent-tools/catalog";
import type { ToolContext } from "@agent-tools/internal";
import type { ApiCall } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { readGraphql } from "../packages/api-tools/read/graphql";
import selection from "../packages/linear/api/select.json";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { callAs } from "./mcp-caller";

const linear = connectors.find(({ service }) => service === "linear");
if (!linear) throw new Error("Linear is missing.");
const generated = await loadApi(linear);
if (!generated) throw new Error("Linear API tools are missing.");

const TOKEN = "lin_oauth_linear-api-test";

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

const context: ToolContext = {
  userId: "test",
  keys: {
    async read() {
      return {};
    },
  },
};

const runWithAnswer = (
  call: ApiCall,
  input: Record<string, unknown>,
  data: Record<string, unknown>,
) =>
  apiTool(
    {
      ...generated.api,
      async send() {
        return { response: Response.json({ data }) };
      },
    },
    "Linear",
    call,
  ).run(input, context);

test("Linear groups sharing, team access, and visibility changes together", () => {
  for (const [method, name] of [
    ["POST", "documentUpdateGeneralAccess"],
    ["POST", "documentUpdateWorkspaceAccess"],
    ["POST", "customViewCreate"],
    ["PATCH", "customViewUpdate"],
    ["PATCH", "initiativeUpdate"],
    ["PATCH", "issueBatchUpdate"],
    ["POST", "projectMilestoneMove"],
    ["POST", "teamMembershipCreate"],
    ["DELETE", "teamMembershipDelete"],
    ["PATCH", "teamUpdate"],
  ] as const) {
    const call = callFor(`/mutation/${name}`, method);
    expect(call.group).toBe("linear/access");
    expect(call.careful).toBe("Changes who gets in");
  }
});

test("Linear returns only the host of a webhook in a write answer", async () => {
  const result = await runWithAnswer(
    callFor("/mutation/webhookUpdate", "PATCH"),
    { id: "fixture-hook", input: '{"enabled":false}', confirm: true },
    {
      webhookUpdate: {
        webhook: {
          __typename: "Webhook",
          url: "https://hooks.example.invalid/fixture-private-endpoint",
        },
      },
    },
  );
  const text = JSON.stringify(result);
  expect(text).toContain("hooks.example.invalid");
  expect(text).not.toContain("fixture-private-endpoint");
});

test("Linear hides the secrets in user and team calendar feeds", async () => {
  const user = await runWithAnswer(
    callFor("/query/user"),
    { id: "fixture-user" },
    {
      user: { name: "fixture-person", calendarHash: "fixture-calendar-hash" },
    },
  );
  const teams = await runWithAnswer(
    callFor("/query/administrableTeams"),
    {},
    {
      administrableTeams: {
        nodes: [
          {
            name: "fixture-team",
            cycleCalenderUrl: "https://calendar.example.invalid/fixture-feed",
          },
        ],
      },
    },
  );
  expect(JSON.stringify(user)).toContain("fixture-person");
  expect(JSON.stringify(user)).not.toContain("fixture-calendar-hash");
  expect(JSON.stringify(teams)).toContain("fixture-team");
  expect(JSON.stringify(teams)).not.toContain("fixture-feed");
});

test("Linear API tools stay Off, then run through GraphQL and hide secrets", async () => {
  const stack = await startInProcess();
  const original = globalThis.fetch;
  let sends = 0;
  let notificationSends = 0;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host !== "api.linear.app") return original(input, init);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        `Bearer ${TOKEN}`,
      );
      expect(init?.redirect).toBe("manual");
      sends++;
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      if (body.query?.includes("comments(")) {
        expect(body.variables).toEqual({
          first: 1,
          includeArchived: false,
          filter: {},
        });
        return Response.json({ data: { comments: { nodes: [] } } });
      }
      if (body.query?.includes("pushSubscriptionTest")) {
        notificationSends++;
        return new Response(null, { status: 503 });
      }
      if (body.query?.includes("webhook")) {
        return Response.json({
          data: {
            webhooks: {
              nodes: [
                { url: "https://hooks.example.invalid/private-endpoint" },
              ],
            },
          },
        });
      }
      expect(body.query).toContain("organization");
      return Response.json({
        data: {
          organization: {
            name: "Example",
            secret: "fixture-only-private",
            token: TOKEN,
          },
        },
      });
    },
    original,
  );
  process.env.LINEAR_CLIENT_ID = LINEAR_APP.clientId;
  process.env.LINEAR_CLIENT_SECRET = LINEAR_APP.clientSecret;
  try {
    const app = await import("../apps/mcp/db/agents");
    const { saveConnection } = await import("../apps/mcp/db/connections");
    await saveConnection(OWNER, "linear", { accessToken: TOKEN });
    const clientId = "linear-api-test";
    await app.addAgent(OWNER, {
      clientId,
      name: "Muse",
      returnsTo: "https://agent.example",
    });
    const id = (
      await stack.database.query("select id from agents where client_id = $1", [
        clientId,
      ])
    ).rows[0].id as string;
    await app.allowAgent(OWNER, id, standard());
    await app.setToolList(OWNER, id, "all");
    const caller = async () => {
      const agent = await app.findAgent(OWNER, id);
      if (!agent) throw new Error("Expected the test agent.");
      return agent;
    };

    const org = callFor("/query/organization");
    expect((await callAs(await caller(), org.name, {})).isError).toBe(true);
    expect(sends).toBe(0);

    const allowed = change(
      standard(),
      ...generated.api.config.groups.map(
        ({ name }) =>
          ({
            group: name,
            setting: {
              reads: "allow",
              writes: "allow",
              upTo: generated.api.update,
            },
          }) as const,
      ),
    );
    await app.resetPermissions(OWNER, id, allowed);

    const success = await callAs(await caller(), org.name, {});
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("Example");
    expect(success.text).not.toContain("fixture-only-private");
    expect(success.text).not.toContain(TOKEN);

    const comments = callFor("/query/comments");
    const page = await callAs(await caller(), comments.name, {
      first: 1,
      includeArchived: false,
      filter: "{}",
    });
    expect(page.isError).not.toBe(true);
    expect(page.text).toContain("comments");

    const notify = callFor("/query/pushSubscriptionTest");
    expect(notify.effect).toBe("write");
    expect((await callAs(await caller(), notify.name, {})).isError).toBe(true);
    expect(notificationSends).toBe(0);
    const failed = await callAs(await caller(), notify.name, { confirm: true });
    expect(failed.isError).toBe(true);
    expect(notificationSends).toBe(1);
    const hooks = await callAs(
      await caller(),
      callFor("/query/webhooks").name,
      {},
    );
    expect(hooks.isError).not.toBe(true);
    expect(hooks.text).toContain("hooks.example.invalid");
    expect(hooks.text).not.toContain("private-endpoint");
  } finally {
    globalThis.fetch = original;
    delete process.env.LINEAR_CLIENT_ID;
    delete process.env.LINEAR_CLIENT_SECRET;
    await stack.stop();
  }
}, 60_000);

test("Linear restricts sign-in and export tools, scopes selection, and labels access writes", () => {
  const paths = generated.api.calls.map(({ path }) => path);
  for (const path of [
    "/mutation/organizationUpdate",
    "/mutation/userUnlinkFromIdentityProvider",
    "/mutation/organizationDomainDelete",
    "/mutation/airbyteIntegrationConnect",
  ])
    expect(paths).not.toContain(path);
  expect(selection.selections["query/user"]).not.toMatch(
    /assignedIssues\s*\{[^}]*\bdescription\b/,
  );
  expect(selection.selections["query/issue"]).toMatch(/\bdescription\b/);
  expect(
    callFor("/mutation/integrationGithubConnect", "POST").inputs.find(
      ({ name }) => name === "code",
    )?.secret,
  ).toBe(true);
  for (const name of [
    "issueShare",
    "documentShare",
    "resendOrganizationInvite",
  ]) {
    const share = callFor(`/mutation/${name}`, "POST");
    expect(share.group).toBe("linear/access");
    expect(share.careful).toBe("Changes who gets in");
  }
  expect(
    callFor("/mutation/integrationGitlabUpdateToken", "POST").careful,
  ).toBe("Replaces the integration token");
});

test("Linear selects only the names and identifiers of related types", () => {
  const { selections } = readGraphql(`
    type Query { person: Person }
    type Mutation { edit: PersonPayload }
    type Person { name: String, issue: Issue }
    type PersonPayload { person: Person, otherIssue: Issue }
    type Issue { id: ID, title: String, description: String }
  `);
  expect(selections["query/person"]).toBe(
    "{ __typename name issue { id title } }",
  );
  expect(selections["mutation/edit"]).toBe(
    "{ __typename person { __typename name issue { id title } } otherIssue { id title } }",
  );
});

test("Linear masks the serialized credentials of a push subscription", () => {
  const call = callFor("/mutation/pushSubscriptionCreate", "POST");
  const masked = generated.byName.get(call.name)?.inputForApproval?.(
    "input",
    JSON.stringify({
      type: "web",
      data: JSON.stringify({
        endpoint: "https://push.example.invalid/fixture-endpoint",
        keys: { auth: "fixture-auth" },
      }),
      encryptionKey: "fixture-encryption-key",
    }),
  );
  expect(masked).toContain('"type":"web"');
  expect(masked).toContain("[hidden,");
  expect(masked).not.toContain("fixture-");
});
