import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  spyOn,
  test,
} from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { inspect } from "node:util";
import { cloudflare } from "@agent-tools/cloudflare";
import { ARTIFACT_VARIABLES } from "@agent-tools/vercel/artifact-variables";
import { OPTIONAL_SCOPES, TOOL_SCOPES } from "../packages/cloudflare/scopes";
import { startInProcess } from "./app-in-process";
import { addAgent, requestIn } from "./discord-agent";
import { OWNER } from "./fake-clerk";
import { callAs, connectAs } from "./mcp-caller";

const TOOL = "artifacts_provision_r2";
const PROJECT_ID = "prj_our_app";
const ACCOUNT_ID = "a".repeat(32);
const ACCESS_KEY = "b".repeat(32);
const REPLACEMENT_KEY = "f".repeat(32);
const GROUP_ID = "c".repeat(32);
const RAW_TOKEN = "cfat_fake_r2_token_value_never_for_an_agent_123456QZxk";
const ROLLED_TOKEN = "cfat_fake_rolled_token_for_this_same_id_123456789XYqj";
const SECRET = createHash("sha256").update(RAW_TOKEN).digest("hex");
const BUCKET = "agent-tools-artifacts";
const ACTUAL_SCOPE = `com.cloudflare.edge.r2.bucket.${ACCOUNT_ID}_default_${BUCKET}`;
const GROUP = "Workers R2 Storage Bucket Item Write";
const ARTIFACT_SCOPES = [
  "account-api-tokens.write",
  "workers-r2-bucket-item.write",
];
const TARGETS = ["production", "preview", "development"];
const CF_CONNECTOR = "fake-cloudflare-connector-token";
const REAUTHORIZED_CF_CONNECTOR = "fake-cloudflare-other-member-token";
const REFRESHED_CF_CONNECTOR = "fake-cloudflare-refreshed-access-token";
const VERCEL_CONNECTOR = "fake-vercel-connector-token";
const LEAK = [
  RAW_TOKEN,
  RAW_TOKEN.slice(-4),
  ROLLED_TOKEN,
  ROLLED_TOKEN.slice(-4),
  SECRET,
  ACCESS_KEY,
  REPLACEMENT_KEY,
  ACCOUNT_ID,
  CF_CONNECTOR,
  REAUTHORIZED_CF_CONNECTOR,
  REFRESHED_CF_CONNECTOR,
  VERCEL_CONNECTOR,
  Buffer.from(SECRET).toString("base64"),
].join(" ");

const tokenPath = `/client/v4/accounts/${ACCOUNT_ID}/tokens`;
const envPath = `/v10/projects/${PROJECT_ID}/env`;
const CONFIRM = { confirm: true };

interface Policy {
  effect: string;
  resources: Record<string, string>;
  permission_groups: { id: string }[];
}

interface Variable {
  id: string;
  key: string;
  value: string;
  type: string;
  target: string[];
  comment?: string;
}

function fakeProviders() {
  let token:
    | { id: string; name: string; policies: Policy[]; value: string }
    | undefined;
  let variables: Variable[] = [];
  const state = {
    creates: [] as Policy[][],
    writes: [] as Variable[][],
    deletes: [] as string[],
    revoked: 0,
    wrongScope: false,
    missingTokenGrant: false,
    wrongGroup: false,
    wrongName: false,
    omitName: false,
    omitTokenValue: false,
    duplicateName: false,
    omitTokenPolicies: false,
    failTokenDetails: false,
    tokenVerificationFault: undefined as
      | 403
      | 503
      | "malformed"
      | "other code"
      | undefined,
    tokenVerifications: 0,
    otherMemberCanManageTokens: false,
    tokenValue: RAW_TOKEN,
    dropDevelopment: false,
    readable: false,
    failVercel: false,
    failVercelCleanup: false,
    loseCloudflareAnswer: false,
    changeDuringLostCreate: undefined as "roll" | "replace" | undefined,
    loseAnswerBeforeCreation: false,
    loseDeleteReply: false,
    failCleanup: false,
    denyDelete: false,
    hideTokens: false,
    paginateTokens: false,
    tokenListFault: undefined as "refused" | "null" | "missing" | undefined,
  };
  const envelope = (result: unknown) =>
    Response.json({ success: true, result });
  return {
    state,
    variables: () => variables,
    token: () => token,
    renameToken(name: string) {
      if (!token) throw new Error("Expected an existing fake token.");
      token.name = name;
    },
    replaceToken(name: string) {
      if (!token) throw new Error("Expected an existing fake token.");
      token = { ...token, id: REPLACEMENT_KEY, name };
    },
    removeToken() {
      token = undefined;
    },
    rollToken(value: string) {
      if (!token) throw new Error("Expected an existing fake token.");
      token.value = value;
    },
    seedAccountToken(resource: string) {
      token = {
        id: ACCESS_KEY,
        name: "Manually named token",
        value: RAW_TOKEN,
        policies: [
          {
            effect: "allow",
            resources: { [resource]: "*" },
            permission_groups: [{ id: GROUP_ID }],
          },
        ],
      };
    },
    preexisting() {
      variables.push({
        id: "env_existing",
        key: "R2_BUCKET",
        value: LEAK,
        type: "sensitive",
        target: TARGETS,
      });
    },
    async fetch(input: Parameters<typeof fetch>[0], init?: RequestInit) {
      const { host, pathname, searchParams } = new URL(String(input));
      const method = init?.method ?? "GET";
      const tokenDeletion =
        method === "DELETE" &&
        [ACCESS_KEY, REPLACEMENT_KEY].some(
          (id) => pathname === `${tokenPath}/${id}`,
        );
      const body: unknown =
        typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      const auth = new Headers(init?.headers).get("authorization");
      if (
        host === "api.cloudflare.com" &&
        pathname === `${tokenPath}/verify` &&
        method === "GET"
      ) {
        expect(init?.redirect).toBe("error");
        state.tokenVerifications++;
        if (state.tokenVerificationFault === "malformed")
          return new Response(LEAK, { status: 401 });
        if (state.tokenVerificationFault === "other code")
          return Response.json(
            { errors: [{ code: 9109, message: LEAK }] },
            { status: 401 },
          );
        if (state.tokenVerificationFault)
          return Response.json(
            { errors: [{ code: 1000, message: LEAK }] },
            { status: state.tokenVerificationFault },
          );
        if (token && auth === `Bearer ${token.value}`)
          return envelope({ id: token.id, status: "active" });
        return Response.json(
          {
            success: false,
            errors: [{ code: 1000, message: "Invalid API Token" }],
            messages: [],
            result: null,
          },
          { status: 401 },
        );
      }
      if (
        host === "dash.cloudflare.com" &&
        pathname === "/oauth2/token" &&
        method === "POST"
      ) {
        expect(
          new URLSearchParams(init?.body as URLSearchParams).get("grant_type"),
        ).toBe("refresh_token");
        return Response.json({
          access_token: REFRESHED_CF_CONNECTOR,
          expires_in: 3600,
        });
      }
      if (
        host === "api.cloudflare.com" &&
        auth === `Bearer ${REAUTHORIZED_CF_CONNECTOR}` &&
        !state.otherMemberCanManageTokens
      ) {
        if (pathname === tokenPath && method === "GET") return envelope([]);
        if (
          method === "GET" &&
          /^\/[0-9a-f]{32}$/.test(pathname.slice(tokenPath.length))
        )
          return Response.json(
            { errors: [{ code: 7003, message: LEAK }] },
            { status: 404 },
          );
        if (tokenDeletion) {
          state.deletes.push(pathname);
          return Response.json(
            { errors: [{ code: 10000, message: LEAK }] },
            { status: 403 },
          );
        }
      }
      if (
        host === "api.cloudflare.com" &&
        (auth === `Bearer ${CF_CONNECTOR}` ||
          auth === `Bearer ${REFRESHED_CF_CONNECTOR}` ||
          auth === `Bearer ${REAUTHORIZED_CF_CONNECTOR}`)
      ) {
        if (pathname === "/client/v4/zones" && method === "GET") {
          return envelope([
            {
              id: "zone",
              name: "example.com",
              account: { id: ACCOUNT_ID, name: "Example" },
            },
          ]);
        }
        if (pathname.endsWith("/r2/buckets") && method === "GET") {
          expect(searchParams.get("name_contains")).toBe(BUCKET);
          return envelope({
            buckets: [{ name: BUCKET, jurisdiction: "default" }],
          });
        }
        if (pathname === `${tokenPath}/permission_groups` && method === "GET") {
          expect(searchParams.get("name")).toBe(GROUP);
          if (state.missingTokenGrant)
            return Response.json(
              { errors: [{ code: 10000, message: LEAK }] },
              { status: 403 },
            );
          return envelope([
            {
              id: GROUP_ID,
              name: GROUP,
              scopes: ["com.cloudflare.edge.r2.bucket"],
            },
          ]);
        }
        if (pathname === tokenPath && method === "GET") {
          if (state.hideTokens) return envelope([]);
          const listed = token
            ? {
                id: token.id,
                name: token.name,
                policies: state.omitTokenPolicies ? undefined : token.policies,
              }
            : undefined;
          const result = listed ? [listed] : [];
          if (listed && state.duplicateName)
            result.push({ ...listed, id: REPLACEMENT_KEY });
          if (!state.paginateTokens || !token) return envelope(result);
          const page = Number(searchParams.get("page"));
          const result_info = { page, per_page: 1, total_count: 2 };
          if (page === 1)
            return Response.json({
              success: true,
              result_info,
              result: [{ id: "e".repeat(32), name: "A different token" }],
            });
          expect(page).toBe(2);
          switch (state.tokenListFault) {
            case "refused":
              return Response.json({
                success: false,
                result_info,
                result: [
                  { id: "f".repeat(32), name: "No artifact token here" },
                ],
                errors: [{ code: 9000, message: LEAK }],
              });
            case "null":
              return envelope(null);
            case "missing":
              return Response.json({ success: true });
          }
          return Response.json({ success: true, result_info, result });
        }
        if (
          method === "GET" &&
          /^\/[0-9a-f]{32}$/.test(pathname.slice(tokenPath.length))
        ) {
          if (state.failTokenDetails)
            return Response.json(
              { errors: [{ code: 10000, message: LEAK }] },
              { status: 403 },
            );
          if (!token || pathname !== `${tokenPath}/${token.id}`)
            return Response.json(
              { errors: [{ code: 7003, message: LEAK }] },
              { status: 404 },
            );
          return envelope({
            id: token.id,
            policies: state.omitTokenPolicies ? undefined : token.policies,
          });
        }
        if (pathname === tokenPath && method === "POST") {
          const { name, policies } = body as {
            name: string;
            policies: Policy[];
          };
          state.creates.push(policies);
          if (state.loseAnswerBeforeCreation) throw new Error(LEAK);
          token = {
            id: ACCESS_KEY,
            name: state.wrongName ? "Unexpected name" : name,
            policies: structuredClone(policies),
            value: RAW_TOKEN,
          };
          if (state.wrongScope && token.policies[0])
            token.policies[0].resources["com.cloudflare.edge.r2.bucket.*"] =
              "*";
          if (state.wrongGroup && token.policies[0])
            token.policies[0].permission_groups = [{ id: "d".repeat(32) }];
          if (state.loseCloudflareAnswer) {
            if (state.changeDuringLostCreate) {
              token.value = ROLLED_TOKEN;
              if (state.changeDuringLostCreate === "replace")
                token.id = REPLACEMENT_KEY;
            }
            throw new Error(LEAK);
          }
          if (state.omitName) {
            const { name: _, ...answer } = token;
            return envelope(answer);
          }
          if (state.omitTokenValue) {
            const { value: _, ...answer } = token;
            return envelope(answer);
          }
          return envelope({ ...token, value: state.tokenValue });
        }
        if (tokenDeletion) {
          state.deletes.push(pathname);
          if (state.denyDelete)
            return Response.json(
              { errors: [{ code: 10000, message: LEAK }] },
              { status: 403 },
            );
          if (state.failCleanup)
            return Response.json(
              { errors: [{ code: 9000, message: LEAK }] },
              { status: 503 },
            );
          if (!token || pathname !== `${tokenPath}/${token.id}`)
            return Response.json(
              { errors: [{ code: 7003, message: LEAK }] },
              { status: 404 },
            );
          const { id } = token;
          token = undefined;
          state.revoked++;
          if (state.loseDeleteReply) throw new Error(LEAK);
          return envelope({ id });
        }
      }
      if (host === "api.vercel.com" && auth === `Bearer ${VERCEL_CONNECTOR}`) {
        if (pathname === `/v9/projects/${PROJECT_ID}` && method === "GET")
          return Response.json({
            id: PROJECT_ID,
            name: "agent-tools",
            env: LEAK,
          });
        if (pathname === envPath && method === "GET")
          return Response.json({ envs: variables });
        if (pathname === envPath && method === "POST") {
          expect(searchParams.has("upsert")).toBe(false);
          const incoming = (body as Omit<Variable, "id">[]).map((each, i) => ({
            ...each,
            id: `env_${i}`,
          }));
          state.writes.push(structuredClone(incoming));
          variables.push(
            ...(state.failVercel ? incoming.slice(0, 2) : incoming),
          );
          if (state.dropDevelopment)
            variables = variables.map((each) => ({
              ...each,
              target: ["production", "preview"],
            }));
          if (state.readable)
            variables = variables.map((each) => ({
              ...each,
              type: "encrypted",
            }));
          return state.failVercel
            ? Response.json({ error: { message: LEAK } }, { status: 400 })
            : Response.json(
                { created: variables, failed: [] },
                { status: 201 },
              );
        }
        if (
          pathname.startsWith(`/v9/projects/${PROJECT_ID}/env/`) &&
          method === "DELETE"
        ) {
          if (state.failVercelCleanup)
            return Response.json({ error: { message: LEAK } }, { status: 503 });
          variables = variables.filter(
            ({ id }) => !pathname.endsWith(`/${id}`),
          );
          return new Response(null, { status: 204 });
        }
      }
      throw new Error(`Unexpected fake request ${method} to ${host}`);
    },
  };
}

type App = Awaited<ReturnType<typeof loadApp>>;
async function loadApp() {
  return {
    ...(await import("../apps/mcp/access/permissions")),
    ...(await import("../apps/mcp/approvals/answer")),
    ...(await import("../apps/mcp/approvals/decide")),
    ...(await import("../apps/mcp/artifacts/cleanup")),
    ...(await import("../apps/mcp/calls/dispatch-tool")),
    ...(await import("../apps/mcp/db/agents")),
    ...(await import("../apps/mcp/db/approvals")),
    ...(await import("../apps/mcp/db/connections")),
    ...(await import("../apps/mcp/db/key-store")),
    cli: await import("../apps/mcp/app/api/tools/[name]/route"),
    cliCatalog: await import("../apps/mcp/app/api/tools/route"),
  };
}

let app: App;
let local: Awaited<ReturnType<typeof startInProcess>>;
let fake: ReturnType<typeof fakeProviders>;
let checkServerLogs: () => void;
let agentId: string;
let fetchMock: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;

beforeAll(async () => {
  Object.assign(process.env, {
    CLOUDFLARE_CLIENT_ID: "fake-client",
    CLOUDFLARE_CLIENT_SECRET: "fake-client-secret",
    VERCEL_PROJECT_ID: PROJECT_ID,
    VERCEL_CLIENT_ID: "",
    VERCEL_CLIENT_SECRET: "",
  });
  local = await startInProcess();
  app = await loadApp();
  fetchMock = spyOn(globalThis, "fetch");
}, 60_000);

afterAll(async () => {
  fetchMock?.mockRestore();
  await local?.stop();
});

const saveCloudflare = (accessToken = CF_CONNECTOR) =>
  app.saveConnection(OWNER, "cloudflare", {
    accessToken,
    grantedScopes: ["zone.read", "workers-r2.read", ...ARTIFACT_SCOPES].join(
      " ",
    ),
  });

beforeEach(async () => {
  fake = fakeProviders();
  fetchMock.mockImplementation(
    Object.assign(fake.fetch, { preconnect: globalThis.fetch.preconnect }),
  );
  await local.database.query("delete from artifact_provisioning");
  await app.changeFields(OWNER, "cloudflare", () => ({
    provisionArtifacts: "yes",
  }));
  await app.changeFields(OWNER, "vercel", () => ({
    token: VERCEL_CONNECTOR,
    team: "our-team",
  }));
  await saveCloudflare();
  agentId = await addAgent(local.database, "Muse");
  checkServerLogs = captureServerLogs();
});

afterEach(() => checkServerLogs?.());

async function agent() {
  const who = await app.findAgent(OWNER, agentId);
  if (!who) throw new Error("The test agent is missing.");
  return who;
}

const grant = (setting: "ask" | "allow" = "ask") =>
  app.changePermissions(
    OWNER,
    agentId,
    { part: "artifacts", column: "reads", setting: "allow" },
    { tool: TOOL, setting },
  );
const viaCli = async () =>
  app.dispatchTool(await agent(), "cli", TOOL, CONFIRM);

async function ask() {
  const id = requestIn(await viaCli());
  const request = await app.readRequest(OWNER, id);
  if (!request) throw new Error("The approval is missing.");
  const description = await app.describeRequest(request);
  if (!description) throw new Error("The approval is no longer available.");
  return { id, ...description };
}

test("the artifact toolbox loads when any of its files is imported first", async () => {
  const script = `
    await import(process.argv[1]);
    const { ownToolboxes } = await import("./apps/mcp/toolboxes.ts");
    const artifacts = ownToolboxes.find(({ service }) => service === "artifacts");
    console.log(artifacts.tools.map(({ name }) => name).join());
  `;
  for (const file of [
    "apps/mcp/jobs.ts",
    ...new Bun.Glob("apps/mcp/artifacts/*.ts").scanSync(),
  ]) {
    const child = Bun.spawnSync([process.execPath, "-e", script, `./${file}`]);
    expect({
      file,
      exit: child.exitCode,
      output: child.stdout.toString().trim(),
    }).toEqual({
      file,
      exit: 0,
      output: [
        "artifacts_list",
        "artifacts_get",
        "artifacts_share",
        "artifacts_revoke_share",
        TOOL,
      ].join(),
    });
  }
});

function noCredentials(value: unknown) {
  const text = JSON.stringify(value);
  for (const entry of LEAK.split(" ")) expect(text.includes(entry)).toBe(false);
}

function captureServerLogs() {
  const methods = [
    "log",
    "info",
    "debug",
    "warn",
    "error",
    "trace",
    "dir",
    "table",
  ] as const;
  const spies = methods.map((method) =>
    spyOn(console, method).mockImplementation(() => {}),
  );
  return () => {
    const calls = spies.map((spy) => spy.mock.calls);
    for (const spy of spies) spy.mockRestore();
    noCredentials(
      inspect(calls, {
        depth: null,
        maxArrayLength: null,
        maxStringLength: null,
        customInspect: false,
      }),
    );
  };
}

test("Off hides the tool in MCP lists and search and refuses direct calls despite column Allow", async () => {
  await app.changePermissions(OWNER, agentId, {
    part: "artifacts",
    column: "writes",
    setting: "allow",
  });
  const who = await agent();
  const mcp = await connectAs(who);
  expect((await mcp.listTools()).tools.map(({ name }) => name)).not.toContain(
    TOOL,
  );
  const search = await app.dispatchTool(who, "mcp", "find_tools", {
    query: "provision artifact",
  });
  expect(JSON.stringify(search)).not.toContain(TOOL);
  const called = await callAs(who, TOOL, CONFIRM);
  expect(called.isError).toBe(true);
  expect(called.text).toContain("not_allowed");
  expect(fake.state.creates).toHaveLength(0);
  await mcp.close();
});

test("the queue's owner CLI login cannot ask or provision", async () => {
  const token = "atm_fake-owner-machine-token";
  const { hashOf } = await import("../apps/mcp/db/hash");
  await local.database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, $2, $3, $4)",
    [OWNER, "Queue machine", "Linux", hashOf(token)],
  );
  const headers = { authorization: `Bearer ${token}` };
  const req = new Request(`https://tools.example.com/api/tools/${TOOL}`, {
    method: "POST",
    headers,
    body: JSON.stringify(CONFIRM),
  });
  const response = await app.cli.POST(req, {
    params: Promise.resolve({ name: TOOL }),
  });
  expect(await response.json()).toMatchObject({
    ok: false,
    error: { code: "not_allowed" },
  });
  expect(
    await (
      await app.cliCatalog.GET(
        new Request("https://tools.example.com/api/tools", { headers }),
      )
    ).text(),
  ).not.toContain(TOOL);
  expect(fake.state.creates).toHaveLength(0);
});

test("artifact provisioning still needs the owner when another agent can answer approvals", async () => {
  await grant();
  const { id } = await ask();
  const delegateId = await addAgent(local.database, "Delegate");
  await app.changePermissions(
    OWNER,
    delegateId,
    { tool: "approvals_answer", setting: "allow" },
    { part: "approvals", column: "reads", setting: "allow" },
    { tool: "approvals_list_pending", setting: "allow" },
    { tool: "approvals_get_approval", setting: "allow" },
  );
  const delegate = await app.findAgent(OWNER, delegateId);
  if (!delegate) throw new Error("The test delegate is missing.");
  const { approvalToAnswer, describeApproval } = await import(
    "../apps/mcp/inbox/for-agents"
  );
  const item = await approvalToAnswer(OWNER, id);
  if (item?.source !== "call") throw new Error("The approval is missing.");
  const preview = await describeApproval(item);
  for (const [decision, seen] of [
    ["yes", preview.seen],
    ["no", item.seen],
  ]) {
    const result = await callAs(delegate, "approvals_answer", {
      id,
      seen,
      decision,
      confirm: true,
    });
    expect(result).toMatchObject({
      isError: true,
      text: expect.stringContaining("Only the owner can decide this request."),
    });
  }
  expect((await app.readRequest(OWNER, id))?.status).toBe("waiting");
  expect(fake.state.creates).toHaveLength(0);
});

test("even a stored Allow needs a fresh Ask approval, and only one owner press can mint without leaking credentials", async () => {
  await grant("allow");
  const { id, seen, preview } = await ask();
  expect(preview).toContain(BUCKET);
  expect(preview).toContain("R2_SECRET_ACCESS_KEY (64 characters)");
  expect(preview).toContain(TARGETS.join(", "));
  noCredentials(preview);
  expect(fake.state.creates).toHaveLength(0);
  expect((await app.alwaysAllow(OWNER, id, seen)).status).toBe("changed");
  expect(fake.state.creates).toHaveLength(0);
  const approved = await Promise.all([
    app.approve(OWNER, id, seen),
    app.approve(OWNER, id, seen),
  ]);
  expect(approved.filter((each) => "result" in each)).toHaveLength(1);
  expect(fake.state.creates).toEqual([
    [
      {
        effect: "allow",
        resources: { [ACTUAL_SCOPE]: "*" },
        permission_groups: [{ id: GROUP_ID }],
      },
    ],
  ]);
  const values = [ACCOUNT_ID, ACCESS_KEY, SECRET, BUCKET];
  expect(fake.state.writes[0]).toEqual(
    ARTIFACT_VARIABLES.map((key, i) =>
      expect.objectContaining({
        key,
        value: values[i],
        type: "sensitive",
        target: TARGETS,
      }),
    ),
  );
  const result = await app.getAnswer(await agent(), { request: id });
  expect(result).toMatchObject({
    ok: true,
    output: {
      variables: ARTIFACT_VARIABLES.map((name, i) => ({
        name,
        length: values[i]?.length,
      })),
      environments: TARGETS,
    },
  });
  const history = (
    await local.database.query(
      "select agent_id, created_at, input, error_message from activity where approval_id = $1",
      [id],
    )
  ).rows;
  expect(history).toContainEqual(
    expect.objectContaining({
      agent_id: agentId,
      created_at: expect.any(Date),
      input: expect.objectContaining({
        bucket: BUCKET,
        environments: TARGETS.join(", "),
        variables: expect.stringContaining(
          "R2_SECRET_ACCESS_KEY (64 characters)",
        ),
      }),
    }),
  );
  noCredentials([approved, result, await app.readRequest(OWNER, id), history]);
  await expect(viaCli()).resolves.toMatchObject({
    ok: false,
    error: { message: expect.stringContaining("Already on Vercel") },
  });
  expect(fake.state.creates).toHaveLength(1);
});

test("a denied request or a connector change after asking cannot mint", async () => {
  await grant();
  const first = await ask();
  await app.deny(OWNER, first.id);
  expect((await app.approve(OWNER, first.id, first.seen)).status).toBe(
    "denied",
  );
  await app.getAnswer(await agent(), { request: first.id });
  await saveCloudflare();
  const second = await ask();
  await app.changeFields(OWNER, "vercel", () => ({
    token: VERCEL_CONNECTOR,
    team: "changed-team",
  }));
  expect((await app.approve(OWNER, second.id, second.seen)).status).toBe(
    "cancelled",
  );
  expect(fake.state.creates).toHaveLength(0);
});

test("missing Cloudflare consent names the grants and existing variables refuse before minting", async () => {
  await grant();
  fake.state.missingTokenGrant = true;
  const refused = await viaCli();
  expect(refused).toMatchObject({
    ok: false,
    error: {
      code: "unauthorized",
      message: expect.stringContaining("Account API Tokens Edit"),
    },
  });
  fake.state.missingTokenGrant = false;
  fake.preexisting();
  const conflict = await viaCli();
  expect(conflict).toMatchObject({
    ok: false,
    error: { message: expect.stringContaining("R2_BUCKET") },
  });
  noCredentials([refused, conflict]);
  expect(fake.state.creates).toHaveLength(0);
});

test("Cloudflare reconnect asks for token creation only when enabled and names a missing grant", async () => {
  const connection = cloudflare.connection;
  if (connection?.kind !== "oauth")
    throw new Error("Cloudflare must use OAuth.");
  const client = {
    app: { clientId: "test" },
    redirectUri: "https://tools.example.com/callback",
    settings: {},
  };
  const ask = { state: "state", challenge: "challenge" };
  const scopesOf = (address: string) =>
    new URL(address).searchParams.get("scope")?.split(" ") ?? [];
  const baseScopes = scopesOf(await connection.signInPage(client, ask));
  const regularScopes = [
    ...Object.keys(TOOL_SCOPES),
    ...Object.keys(OPTIONAL_SCOPES),
  ];
  expect(baseScopes).toEqual([...regularScopes, "offline_access"]);
  expect(baseScopes).toContain("workers-r2.read");
  expect(baseScopes).not.toContain("workers-r2.metadata_read");
  const provisioning = { ...client, settings: { provisionArtifacts: "yes" } };
  const scopes = scopesOf(await connection.signInPage(provisioning, ask));
  expect(scopes).toEqual([
    ...regularScopes,
    ...ARTIFACT_SCOPES,
    "offline_access",
  ]);
  const revoked: string[] = [];
  let omitScope = false;
  const exchange = async (
    input: Parameters<typeof fetch>[0],
    init?: RequestInit,
  ) => {
    const address = new URL(String(input));
    if (address.href === "https://dash.cloudflare.com/oauth2/token")
      return Response.json({
        access_token: CF_CONNECTOR,
        refresh_token: "refresh",
        expires_in: 3600,
        scope: omitScope
          ? undefined
          : scopes
              .filter((scope) => scope !== "account-api-tokens.write")
              .join(" "),
      });
    if (address.href !== "https://dash.cloudflare.com/oauth2/revoke")
      throw new Error("Unexpected OAuth request");
    revoked.push(
      String(new URLSearchParams(init?.body as URLSearchParams).get("token")),
    );
    return Response.json({});
  };
  fetchMock.mockImplementation(
    Object.assign(exchange, { preconnect: globalThis.fetch.preconnect }),
  );
  const answer = {
    code: "fake",
    verifier: "verifier",
    issuer: undefined,
    requestedScope: scopes.join(" "),
  };
  await expect(connection.exchange(client, answer)).rejects.toThrow(
    "Account API Tokens Edit and Workers R2 Storage Bucket Item Edit",
  );
  expect(revoked).toEqual(["refresh", CF_CONNECTOR]);
  revoked.length = 0;
  omitScope = true;
  expect(await connection.exchange(client, answer)).toMatchObject({
    grantedScopes: answer.requestedScope,
  });
  const baseAnswer = { ...answer, requestedScope: baseScopes.join(" ") };
  expect(await connection.exchange(provisioning, baseAnswer)).toMatchObject({
    grantedScopes: baseAnswer.requestedScope,
  });
  expect(revoked).toEqual([]);
});

for (const fault of [
  "wrongScope",
  "wrongGroup",
  "dropDevelopment",
  "readable",
  "failVercel",
  "loseCloudflareAnswer",
] as const) {
  test(`rolls back ${fault} and keeps provider credentials out of agent, approval, audit and server output`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state[fault] = true;
    const decision = await app.approve(OWNER, id, seen);
    expect(decision).toMatchObject({ status: "done", result: { ok: false } });
    expect(fake.state.creates).toHaveLength(1);
    expect(fake.state.revoked).toBe(fault === "loseCloudflareAnswer" ? 0 : 1);
    expect(Boolean(fake.token())).toBe(fault === "loseCloudflareAnswer");
    expect(fake.variables()).toEqual([]);
    if (
      fault === "wrongScope" ||
      fault === "wrongGroup" ||
      fault === "loseCloudflareAnswer"
    )
      expect(fake.state.writes).toEqual([]);
    const answer = await app.getAnswer(await agent(), { request: id });
    const activity = (
      await local.database.query(
        "select input, error_message from activity where approval_id = $1",
        [id],
      )
    ).rows;
    noCredentials([
      decision,
      answer,
      activity,
      await app.readRequest(OWNER, id),
    ]);
  });
}

for (const [initialFailure, listFault] of [
  ["loseCloudflareAnswer", "refused"],
  ["failVercel", "null"],
  ["failVercel", "missing"],
] as const) {
  test(`${initialFailure} keeps the journal on a ${listFault} second token page`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state[initialFailure] = true;
    fake.state.failCleanup = true;
    fake.state.paginateTokens = true;
    fake.state.tokenListFault = listFault;
    const decision = await app.approve(OWNER, id, seen);
    expect(decision).toMatchObject({
      result: {
        ok: false,
        error: { message: expect.stringContaining("Cleanup is pending") },
      },
    });
    const afterDelay = new Date(Date.now() + 10 * 60_000);
    await expect(app.artifactCleanup.run(afterDelay)).rejects.toThrow(
      "cleanup still needs access",
    );
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    expect(fake.token()).toBeDefined();
    expect(fake.state.revoked).toBe(0);
    expect(fake.variables()).toEqual([]);
    noCredentials([
      decision,
      await app.getAnswer(await agent(), { request: id }),
    ]);

    fake.state.tokenListFault = undefined;
    fake.state.failCleanup = false;
    if (initialFailure === "loseCloudflareAnswer") {
      await expect(app.artifactCleanup.run(afterDelay)).rejects.toThrow(
        "couldn't rule out a token from this attempt",
      );
      expect(fake.state.deletes).toEqual([]);
      fake.removeToken();
    }
    await app.artifactCleanup.run(afterDelay);
    expect(fake.state.revoked).toBe(initialFailure === "failVercel" ? 1 : 0);
    expect(fake.token()).toBeUndefined();
    expect(await app.artifactCleanup.due()).toBeNull();
  });
}

test("rollback leaves a same-ID roll made during the failed Vercel write pending", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.failVercel = true;
  fetchMock.mockImplementation(
    Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const response = await fake.fetch(input, init);
        if (
          init?.method === "POST" &&
          new URL(String(input)).pathname === envPath
        )
          fake.rollToken(ROLLED_TOKEN);
        return response;
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  );
  const decision = await app.approve(OWNER, id, seen);
  expect(decision).toMatchObject({
    result: {
      ok: false,
      error: { message: expect.stringContaining("Cleanup is pending") },
    },
  });
  expect(fake.token()?.id).toBe(ACCESS_KEY);
  expect(fake.state.deletes).toEqual([]);
  expect(fake.variables()).toEqual([]);
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  const retryAt = new Date(Date.now() + 10 * 60_000);
  await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
    "still has its original value",
  );
  expect(fake.state.deletes).toEqual([]);
  fake.removeToken();
  await app.artifactCleanup.run(retryAt);
  expect(await app.artifactCleanup.due()).toBeNull();
});

for (const change of ["roll", "replace"] as const) {
  test(`rollback after a lost create reply leaves a concurrent ${change} under the same name pending`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.loseCloudflareAnswer = true;
    fake.state.changeDuringLostCreate = change;
    const decision = await app.approve(OWNER, id, seen);
    expect(decision).toMatchObject({
      result: {
        ok: false,
        error: { message: expect.stringContaining("Cleanup is pending") },
      },
    });
    expect(fake.token()?.id).toBe(
      change === "roll" ? ACCESS_KEY : REPLACEMENT_KEY,
    );
    expect(fake.state.deletes).toEqual([]);
    expect(fake.state.writes).toEqual([]);
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    await expect(
      app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000)),
    ).rejects.toThrow("couldn't rule out a token");
    expect(fake.state.deletes).toEqual([]);
  });
}

test("a failed revocation holds subsequent runs and revokes the original verified value after a rename", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.failVercel = true;
  fake.state.failCleanup = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: {
      ok: false,
      error: { message: expect.stringContaining("Cleanup is pending") },
    },
  });
  expect(fake.token()).toBeDefined();
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  await app.getAnswer(await agent(), { request: id });
  expect(await viaCli()).toMatchObject({
    ok: false,
    error: { message: expect.stringContaining("still being checked") },
  });
  expect(fake.state.creates).toHaveLength(1);
  const journal = await local.database.query(
    "select encrypted_token_receipt from artifact_provisioning where project_id = $1",
    [PROJECT_ID],
  );
  expect(journal.rows).toEqual([
    { encrypted_token_receipt: expect.any(String) },
  ]);
  noCredentials(journal.rows);
  fake.renameToken("Renamed after the first DELETE");
  fake.state.failCleanup = false;
  await app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000));
  expect(fake.state.deletes).toEqual([
    `${tokenPath}/${ACCESS_KEY}`,
    `${tokenPath}/${ACCESS_KEY}`,
  ]);
  expect(fake.token()).toBeUndefined();
  expect(await app.artifactCleanup.due()).toBeNull();
});

test("recovery revokes the encrypted token ID when Cloudflare returned an unexpected name and the first deletion failed", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.wrongName = true;
  fake.state.failCleanup = true;
  const decision = await app.approve(OWNER, id, seen);
  expect(decision).toMatchObject({
    result: {
      ok: false,
      error: { message: expect.stringContaining("Cleanup is pending") },
    },
  });
  expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
  expect(fake.token()).toMatchObject({ name: "Unexpected name" });
  expect(fake.state.writes).toEqual([]);
  const journal = await local.database.query(
    "select encrypted_token_receipt from artifact_provisioning where project_id = $1",
    [PROJECT_ID],
  );
  expect(journal.rows).toEqual([
    { encrypted_token_receipt: expect.any(String) },
  ]);
  noCredentials([journal.rows, decision]);

  fake.state.failCleanup = false;
  await app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000));
  expect(fake.state.deletes).toEqual([
    `${tokenPath}/${ACCESS_KEY}`,
    `${tokenPath}/${ACCESS_KEY}`,
  ]);
  expect(fake.state.revoked).toBe(1);
  expect(fake.token()).toBeUndefined();
  expect(await app.artifactCleanup.due()).toBeNull();
});

for (const coincidentSuffix of [false, true]) {
  test(`a roll that preserves the token ID and name stays pending${coincidentSuffix ? " even with a matching suffix" : ""}`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.failVercel = true;
    fake.state.failCleanup = true;
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: { ok: false },
    });
    const original = fake.token();
    expect(original?.id).toBe(ACCESS_KEY);
    fake.rollToken(
      coincidentSuffix
        ? ROLLED_TOKEN.slice(0, -4) + RAW_TOKEN.slice(-4)
        : ROLLED_TOKEN,
    );
    expect(fake.token()).toMatchObject({
      id: ACCESS_KEY,
      name: original?.name,
    });
    fake.state.failCleanup = false;
    const retryAt = new Date(Date.now() + 10 * 60_000);
    await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
      "still has its original value",
    );
    expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
    expect(fake.state.revoked).toBe(0);
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    fake.removeToken();
    await app.artifactCleanup.run(retryAt);
    expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
    expect(await app.artifactCleanup.due()).toBeNull();
  });
}

test("cleanup leaves the saved token pending when Cloudflare cannot confirm its details", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.failVercel = true;
  fake.state.failCleanup = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  fake.state.failTokenDetails = true;
  fake.state.failCleanup = false;
  const retryAt = new Date(Date.now() + 10 * 60_000);
  await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow();
  expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
  expect(fake.token()).toBeDefined();
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  fake.state.failTokenDetails = false;
  await app.artifactCleanup.run(retryAt);
  expect(fake.state.revoked).toBe(1);
  expect(await app.artifactCleanup.due()).toBeNull();
});

test("a discovered token with no saved value stays pending after a roll with the same suffix and a rename", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.loseCloudflareAnswer = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  fake.rollToken(ROLLED_TOKEN.slice(0, -4) + RAW_TOKEN.slice(-4));
  fake.renameToken("Renamed after discovery");
  await expect(
    app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000)),
  ).rejects.toThrow("couldn't rule out a token from this attempt");
  expect(fake.state.deletes).toEqual([]);
  expect(fake.token()?.id).toBe(ACCESS_KEY);
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  fake.removeToken();
  await app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000));
  expect(await app.artifactCleanup.due()).toBeNull();
});

test("a token returned with an ID but no value stays pending after a roll at the same ID and name", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.omitTokenValue = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  const original = fake.token();
  if (!original) throw new Error("Expected the token to have been created.");
  fake.rollToken(ROLLED_TOKEN.slice(0, -4) + RAW_TOKEN.slice(-4));
  expect(fake.token()).toMatchObject({ id: original.id, name: original.name });
  expect(fake.state.writes).toEqual([]);
  const retryAt = new Date(Date.now() + 10 * 60_000);
  await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(original.name);
  expect(fake.state.deletes).toEqual([]);
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  fake.removeToken();
  await app.artifactCleanup.run(retryAt);
  expect(await app.artifactCleanup.due()).toBeNull();
});

test("a create reply with an ID and no name revokes only that token and leaves existing variables intact", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.omitName = true;
  fake.state.wrongName = true;
  fetchMock.mockImplementation(
    Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const response = await fake.fetch(input, init);
        if (
          init?.method === "POST" &&
          new URL(String(input)).pathname === tokenPath
        )
          fake.preexisting();
        return response;
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  );
  const decision = await app.approve(OWNER, id, seen);
  expect(decision).toMatchObject({
    result: {
      ok: false,
      error: { message: expect.stringContaining("The new token was revoked") },
    },
  });
  expect(fake.state.writes).toEqual([]);
  expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
  expect(fake.token()).toBeUndefined();
  expect(fake.variables()).toMatchObject([
    { id: "env_existing", key: "R2_BUCKET" },
  ]);
  expect(await app.artifactCleanup.due()).toBeNull();
  noCredentials(decision);
});

test("a rediscovered token with no value can be found after a reconnect and removed by the owner", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.loseCloudflareAnswer = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  const attemptName = fake.token()?.name;
  expect(attemptName).toMatch(/^Agent Tools artifacts /);
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  const journal = await local.database.query(
    "select revoked, encrypted_token_receipt from artifact_provisioning where project_id = $1",
    [PROJECT_ID],
  );
  expect(journal.rows).toEqual([
    { revoked: false, encrypted_token_receipt: expect.any(String) },
  ]);
  noCredentials(journal.rows);
  await saveCloudflare(REAUTHORIZED_CF_CONNECTOR);
  fake.state.otherMemberCanManageTokens = true;
  const retryAt = new Date(Date.now() + 10 * 60_000);
  await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
    "couldn't rule out a token",
  );
  fake.removeToken();
  await app.artifactCleanup.run(retryAt);
  expect(fake.state.deletes).toEqual([]);
  expect(await app.artifactCleanup.due()).toBeNull();
});

for (const fault of [
  "first ID write",
  "all journal updates",
  "journal reads and ID writes",
] as const) {
  test(`a nameless token returned by creation is revoked despite failed ${fault}`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.omitName = true;
    fake.state.wrongName = true;
    const { db } = await import("../apps/mcp/db/client");
    const pool = db().$client;
    const original = pool.query.bind(pool);
    const query = spyOn(pool, "query");
    let idWrites = 0;
    query.mockImplementation(((...args: unknown[]) => {
      const [statement] = args as [string | { text: string }];
      const text = typeof statement === "string" ? statement : statement.text;
      if (
        text.startsWith(
          'update "artifact_provisioning" set "encrypted_token_receipt" = $1 where',
        )
      ) {
        idWrites++;
        if (idWrites === 1 || fault !== "first ID write")
          return Promise.reject(new Error(LEAK));
      }
      if (
        fault === "all journal updates" &&
        text.startsWith('update "artifact_provisioning"')
      )
        return Promise.reject(new Error(LEAK));
      if (
        fault === "journal reads and ID writes" &&
        idWrites &&
        text.startsWith("select") &&
        text.includes('from "artifact_provisioning"')
      )
        return Promise.reject(new Error(LEAK));
      return Reflect.apply(original, pool, args);
    }) as typeof pool.query);
    try {
      const decision = await app.approve(OWNER, id, seen);
      expect(decision).toMatchObject({
        result: {
          ok: false,
          error: {
            message: expect.stringContaining(
              fault === "all journal updates"
                ? "Cleanup is pending"
                : "The new token was revoked",
            ),
          },
        },
      });
      noCredentials(decision);
    } finally {
      query.mockRestore();
    }
    expect(idWrites).toBe(2);
    expect(fake.state.writes).toEqual([]);
    expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
    expect(fake.token()).toBeUndefined();
    if (fault === "all journal updates") {
      const journal = await local.database.query(
        "select revoked, encrypted_token_receipt from artifact_provisioning where project_id = $1",
        [PROJECT_ID],
      );
      expect(journal.rows).toEqual([
        { revoked: false, encrypted_token_receipt: null },
      ]);
      expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    } else {
      expect(await app.artifactCleanup.due()).toBeNull();
    }
  });
}

for (const change of ["unchanged", "rolled", "replaced"] as const) {
  test(`reconnecting rediscovers a ${change} token on the second page without deleting it`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.loseCloudflareAnswer = true;
    fake.state.hideTokens = true;
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: { ok: false },
    });
    expect(fake.state.deletes).toEqual([]);
    const original = fake.token();
    if (!original) throw new Error("Expected the token to have been created.");
    if (change === "rolled")
      fake.rollToken(ROLLED_TOKEN.slice(0, -4) + RAW_TOKEN.slice(-4));
    if (change === "replaced") fake.replaceToken(original.name);
    await saveCloudflare(REAUTHORIZED_CF_CONNECTOR);
    fake.state.hideTokens = false;
    fake.state.otherMemberCanManageTokens = true;
    fake.state.paginateTokens = true;
    fake.state.omitTokenPolicies = true;
    const retryAt = new Date(Date.now() + 10 * 60_000);
    await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
      original.name,
    );
    expect(fake.state.deletes).toEqual([]);
    expect(fake.token()?.id).toBe(
      change === "replaced" ? REPLACEMENT_KEY : ACCESS_KEY,
    );
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    fake.removeToken();
    await app.artifactCleanup.run(retryAt);
    expect(await app.artifactCleanup.due()).toBeNull();
  });
}

test("an unexpected-name token with an unsaved ID stays pending after a denied DELETE", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.omitName = true;
  fake.state.wrongName = true;
  fake.state.denyDelete = true;
  fake.state.omitTokenPolicies = true;

  const { db } = await import("../apps/mcp/db/client");
  const pool = db().$client;
  const originalQuery = pool.query.bind(pool);
  const query = spyOn(pool, "query");
  let writes = 0;
  query.mockImplementation(((...args: unknown[]) => {
    const [statement] = args as [string | { text: string }];
    const text = typeof statement === "string" ? statement : statement.text;
    if (
      !text.startsWith(
        'update "artifact_provisioning" set "encrypted_token_receipt" = $1 where',
      )
    )
      return Reflect.apply(originalQuery, pool, args);
    writes++;
    return Promise.reject(new Error(LEAK));
  }) as typeof pool.query);
  try {
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: {
        ok: false,
        error: { message: expect.stringContaining("Cleanup is pending") },
      },
    });
  } finally {
    query.mockRestore();
  }
  expect(writes).toBe(2);
  expect(fake.state.writes).toEqual([]);
  expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
  const journal = await local.database.query(
    "select encrypted_token_receipt, revoked from artifact_provisioning where project_id = $1",
    [PROJECT_ID],
  );
  expect(journal.rows).toEqual([
    { encrypted_token_receipt: null, revoked: false },
  ]);
  const retryAt = new Date(Date.now() + 10 * 60_000);
  await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
    "couldn't rule out a token from this attempt",
  );
  expect(fake.token()?.id).toBe(ACCESS_KEY);
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  await app.getAnswer(await agent(), { request: id });
  expect(await viaCli()).toMatchObject({
    ok: false,
    error: { message: expect.stringContaining("still being checked") },
  });
  expect(fake.state.creates).toHaveLength(1);
  fake.removeToken();
  await app.artifactCleanup.run(retryAt);
  expect(await app.artifactCleanup.due()).toBeNull();
});

test("an unrelated token without listed policies does not block recovery after a lost request that minted nothing", async () => {
  await grant();
  fake.seedAccountToken("com.cloudflare.edge.r2.bucket.*");
  fake.state.omitTokenPolicies = true;
  fake.state.loseAnswerBeforeCreation = true;
  const unrelated = fake.token();
  const { id, seen } = await ask();
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  await app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000));
  expect(await app.artifactCleanup.due()).toBeNull();
  expect(fake.token()).toEqual(unrelated);
  expect(fake.state.deletes).toEqual([]);
  expect(fake.state.writes).toEqual([]);
  await app.getAnswer(await agent(), { request: id });
  await ask();
});

test("preflight detects an existing token targeting the artifact bucket by policy", async () => {
  await grant();
  fake.seedAccountToken(ACTUAL_SCOPE);
  expect(await viaCli()).toMatchObject({
    ok: false,
    error: {
      message: expect.stringContaining("already targets the artifact bucket"),
    },
  });
  expect(fake.state.creates).toEqual([]);
  fake.seedAccountToken("com.cloudflare.edge.r2.bucket.*");
  await ask();
  expect(fake.state.creates).toEqual([]);
});

test("more than one token with the attempt name leaves cleanup pending without a deletion", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.loseCloudflareAnswer = true;
  fake.state.duplicateName = true;
  const decision = await app.approve(OWNER, id, seen);
  expect(decision).toMatchObject({
    result: {
      ok: false,
      error: { message: expect.stringContaining("more than one token") },
    },
  });
  await expect(
    app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000)),
  ).rejects.toThrow("more than one token");
  expect(fake.state.deletes).toEqual([]);
  expect(fake.token()).toBeDefined();
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  noCredentials(decision);
});

for (const fault of [
  "receipt write fails",
  "receipt changes before delete",
  "queued attempt was replaced",
] as const) {
  test(`cleanup cannot delete a token when its ${fault}`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.loseCloudflareAnswer = true;
    fake.state.hideTokens = true;
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: { ok: false },
    });
    fake.state.hideTokens = false;
    const replacement = randomUUID();
    const { db } = await import("../apps/mcp/db/client");
    const pool = db().$client;
    const original = pool.query.bind(pool);
    const query = spyOn(pool, "query");
    let injected = false;
    query.mockImplementation(((...args: unknown[]) => {
      const [statement] = args as [string | { text: string }];
      const text = typeof statement === "string" ? statement : statement.text;
      const matched =
        fault === "queued attempt was replaced"
          ? text.startsWith("select") && text.includes('"check_after" <=')
          : text.startsWith(
              'update "artifact_provisioning" set "encrypted_token_receipt" = $1 where',
            );
      if (!matched || injected) return Reflect.apply(original, pool, args);
      injected = true;
      if (fault === "receipt write fails")
        return Promise.reject(new Error(LEAK));
      return Promise.resolve(Reflect.apply(original, pool, args)).then(
        async (answer) => {
          await local.database.query(
            "update artifact_provisioning set attempt_id = $2, encrypted_token_receipt = null where project_id = $1",
            [PROJECT_ID, replacement],
          );
          fake.replaceToken(`Agent Tools artifacts ${replacement}`);
          return answer;
        },
      );
    }) as typeof pool.query);
    const retryAt = new Date(Date.now() + 10 * 60_000);
    try {
      const running = app.artifactCleanup.run(retryAt);
      if (fault === "queued attempt was replaced") await running;
      else await expect(running).rejects.toThrow("cleanup still needs access");
    } finally {
      query.mockRestore();
    }
    expect(injected).toBe(true);
    expect(fake.state.deletes).toEqual([]);
    expect(fake.token()?.id).toBe(
      fault === "receipt write fails" ? ACCESS_KEY : REPLACEMENT_KEY,
    );
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    if (fault === "receipt write fails") {
      await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
        "couldn't rule out a token from this attempt",
      );
      expect(fake.state.deletes).toEqual([]);
      fake.removeToken();
      await app.artifactCleanup.run(retryAt);
      expect(await app.artifactCleanup.due()).toBeNull();
    }
  });
}

for (const initialFailure of ["failVercel", "loseCloudflareAnswer"] as const) {
  test(`a different Cloudflare sign-in cannot clear ${initialFailure} with an empty token list`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state[initialFailure] = true;
    fake.state.failCleanup = true;
    fake.state.hideTokens = initialFailure === "loseCloudflareAnswer";
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: {
        ok: false,
        error: { message: expect.stringContaining("Cleanup is pending") },
      },
    });
    expect(fake.token()).toBeDefined();
    await saveCloudflare(REAUTHORIZED_CF_CONNECTOR);
    await expect(
      app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000)),
    ).rejects.toThrow(
      initialFailure === "failVercel"
        ? "cleanup still needs access"
        : "didn't confirm the artifact token's absence after reconnecting",
    );
    expect(fake.token()).toBeDefined();
    expect(fake.state.revoked).toBe(0);
    expect(fake.state.deletes).toHaveLength(
      initialFailure === "failVercel" ? 1 : 0,
    );
    expect(fake.state.tokenVerifications).toBe(
      initialFailure === "failVercel" ? 2 : 0,
    );
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    await app.getAnswer(await agent(), { request: id });
    expect(await viaCli()).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("still being checked") },
    });
    expect(fake.state.creates).toHaveLength(1);
  });
}

for (const refusal of [
  undefined,
  403,
  503,
  "malformed",
  "other code",
] as const) {
  test(`after reconnect and manual deletion, cleanup requires Cloudflare to reject the original value (${refusal ?? "401"})`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.failVercel = true;
    fake.state.failCleanup = true;
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: { ok: false },
    });
    await saveCloudflare(REAUTHORIZED_CF_CONNECTOR);
    fake.removeToken();
    fake.state.tokenVerificationFault = refusal;
    const retryAt = new Date(Date.now() + 10 * 60_000);
    if (refusal !== undefined) {
      await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
        "cleanup still needs access",
      );
      expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
      fake.state.tokenVerificationFault = undefined;
    }
    await app.artifactCleanup.run(retryAt);
    expect(fake.state.tokenVerifications).toBeGreaterThan(0);
    expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
    expect(await app.artifactCleanup.due()).toBeNull();
  });
}

for (const initialFailure of [
  "loseCloudflareAnswer",
  "omitTokenValue",
] as const) {
  test(`manual removal before the new sign-in sees ${initialFailure} keeps cleanup pending without the original value`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state[initialFailure] = true;
    fake.state.failCleanup = true;
    fake.state.hideTokens = initialFailure === "loseCloudflareAnswer";
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: { ok: false },
    });
    await saveCloudflare(REAUTHORIZED_CF_CONNECTOR);
    fake.removeToken();
    await expect(
      app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000)),
    ).rejects.toThrow("let cleanup see the original token before removing it");
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    expect(fake.state.tokenVerifications).toBe(0);
    await app.getAnswer(await agent(), { request: id });
    expect(await viaCli()).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("still being checked") },
    });
    expect(fake.state.creates).toHaveLength(1);
  });
}

test("a token with the attempt name cannot substitute for a known ID hidden by a reconnect", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.omitTokenValue = true;
  fake.state.failCleanup = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  const original = fake.token();
  if (!original) throw new Error("Expected the original fake token.");
  await saveCloudflare(REAUTHORIZED_CF_CONNECTOR);
  let showOtherToken = true;
  fetchMock.mockImplementation(
    Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        if (
          showOtherToken &&
          new URL(String(input)).pathname === tokenPath &&
          init?.method !== "POST"
        ) {
          return Response.json({
            success: true,
            result: [{ id: REPLACEMENT_KEY, name: original.name }],
          });
        }
        return fake.fetch(input, init);
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  );
  const retryAt = new Date(Date.now() + 10 * 60_000);
  await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(original.name);
  showOtherToken = false;
  await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
    "didn't confirm the artifact token's absence",
  );
  expect(fake.token()?.id).toBe(ACCESS_KEY);
  expect(fake.state.deletes).toEqual([]);
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  fake.state.otherMemberCanManageTokens = true;
  await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(original.name);
  fake.removeToken();
  await app.artifactCleanup.run(retryAt);
  expect(await app.artifactCleanup.due()).toBeNull();
});

for (const failure of ["503", "403", "ID only"] as const) {
  test(`an empty list cannot clear a live known token after ${failure}`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.failVercel = failure !== "ID only";
    fake.state.failCleanup = failure === "503";
    fake.state.denyDelete = failure !== "503";
    fake.state.omitTokenValue = failure === "ID only";
    fake.state.hideTokens = true;
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: {
        ok: false,
        error: { message: expect.stringContaining("Cleanup is pending") },
      },
    });
    const retryAt = new Date(Date.now() + 10 * 60_000);
    await expect(app.artifactCleanup.run(retryAt)).rejects.toThrow(
      failure === "ID only"
        ? "couldn't rule out a token"
        : "cleanup still needs access",
    );
    expect(fake.token()?.id).toBe(ACCESS_KEY);
    expect(fake.state.deletes).toHaveLength(failure === "ID only" ? 0 : 2);
    const journal = await local.database.query(
      "select revoked, encrypted_token_receipt from artifact_provisioning where project_id = $1",
      [PROJECT_ID],
    );
    expect(journal.rows).toEqual([
      { revoked: false, encrypted_token_receipt: expect.any(String) },
    ]);
    noCredentials(journal.rows);
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    await app.getAnswer(await agent(), { request: id });
    expect(await viaCli()).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("still being checked") },
    });
    expect(fake.state.creates).toHaveLength(1);
    fake.removeToken();
    await app.artifactCleanup.run(retryAt);
    expect(await app.artifactCleanup.due()).toBeNull();
  });
}

test("a reconnect during token listing cannot confirm absence", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.loseCloudflareAnswer = true;
  fake.state.failCleanup = true;
  fake.state.hideTokens = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  const fetchWithReconnect: typeof fetch = Object.assign(
    async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const response = await fake.fetch(input, init);
      if (
        new URL(String(input)).pathname === tokenPath &&
        init?.method !== "DELETE"
      )
        await saveCloudflare(REAUTHORIZED_CF_CONNECTOR);
      return response;
    },
    { preconnect: globalThis.fetch.preconnect },
  );
  fetchMock.mockImplementation(fetchWithReconnect);
  await expect(
    app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000)),
  ).rejects.toThrow("didn't confirm the artifact token's absence");
  expect(fake.token()).toBeDefined();
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
});

for (const vercelRemovalFails of [false, true]) {
  test(`confirmed revocation survives a Cloudflare reconnect when Vercel removal ${vercelRemovalFails ? "failed" : "succeeded"}`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.failVercel = true;
    fake.state.failVercelCleanup = vercelRemovalFails;
    fake.state.loseDeleteReply = vercelRemovalFails;
    expect(await app.approve(OWNER, id, seen)).toMatchObject({
      result: { ok: false },
    });
    expect(fake.token()).toBeUndefined();
    expect(fake.variables()).toHaveLength(vercelRemovalFails ? 2 : 0);
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    const journal = await local.database.query(
      "select revoked, encrypted_token_receipt from artifact_provisioning where project_id = $1",
      [PROJECT_ID],
    );
    expect(journal.rows).toEqual([
      { revoked: true, encrypted_token_receipt: null },
    ]);
    await app.getAnswer(await agent(), { request: id });
    await saveCloudflare(REAUTHORIZED_CF_CONNECTOR);
    fake.state.failVercelCleanup = false;
    await app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000));
    expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
    expect(fake.variables()).toEqual([]);
    expect(await app.artifactCleanup.due()).toBeNull();
    fake.state.failVercel = false;
    const next = await ask();
    expect(await app.approve(OWNER, next.id, next.seen)).toMatchObject({
      result: { ok: true },
    });
    expect(fake.state.creates).toHaveLength(2);
  });
}

test("a replaced receipt after Cloudflare verification prevents a queued DELETE", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.failVercel = true;
  fake.state.failCleanup = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  fake.state.failCleanup = false;
  const replacement = randomUUID();
  fetchMock.mockImplementation(
    Object.assign(
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        const response = await fake.fetch(input, init);
        if (new URL(String(input)).pathname === `${tokenPath}/verify`) {
          await local.database.query(
            "update artifact_provisioning set attempt_id = $2, encrypted_token_receipt = null where project_id = $1",
            [PROJECT_ID, replacement],
          );
          fake.replaceToken(`Agent Tools artifacts ${replacement}`);
        }
        return response;
      },
      { preconnect: globalThis.fetch.preconnect },
    ),
  );
  await expect(
    app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000)),
  ).rejects.toThrow("cleanup still needs access");
  expect(fake.state.deletes).toEqual([`${tokenPath}/${ACCESS_KEY}`]);
  expect(fake.token()?.id).toBe(REPLACEMENT_KEY);
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
});

test("refreshing Cloudflare preserves the creating sign-in's ability to confirm absence", async () => {
  await grant();
  const { id, seen } = await ask();
  fake.state.loseCloudflareAnswer = true;
  fake.state.failCleanup = true;
  expect(await app.approve(OWNER, id, seen)).toMatchObject({
    result: { ok: false },
  });
  expect(fake.token()).toBeDefined();
  fake.removeToken();
  expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
  await app.changeConnection(OWNER, "cloudflare", async (current) => ({
    ...current,
    refreshToken: "fake-cloudflare-refresh-token",
    expiresAt: new Date(0).toISOString(),
  }));
  await app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000));
  expect(await app.artifactCleanup.due()).toBeNull();
  expect((await app.readConnection(OWNER, "cloudflare"))?.accessToken).toBe(
    REFRESHED_CF_CONNECTOR,
  );
});

for (const [fault, committed, verifiedSaved] of [
  ["the journal delete commits and loses its reply", true, true],
  ["the journal delete fails before commit", false, true],
  ["saving verification fails before commit", false, false],
] as const) {
  test(`verified credentials survive initially when ${fault}`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.failCleanup = true;
    const { db } = await import("../apps/mcp/db/client");
    const pool = db().$client;
    const original = pool.query.bind(pool);
    const query = spyOn(pool, "query");
    let failedStatements = 0;
    query.mockImplementation(((...args: unknown[]) => {
      const [statement] = args as [string | { text: string }];
      const text = typeof statement === "string" ? statement : statement.text;
      const matches = verifiedSaved
        ? text.startsWith('delete from "artifact_provisioning"')
        : text.startsWith('update "artifact_provisioning" set ') &&
          text.split(" where ", 1)[0]?.includes('"verified" = ');
      if (!matches) return Reflect.apply(original, pool, args);
      failedStatements++;
      if (!committed) return Promise.reject(new Error(LEAK));
      return Promise.resolve(Reflect.apply(original, pool, args)).then(() => {
        throw new Error(LEAK);
      });
    }) as typeof pool.query);
    try {
      const decision = await app.approve(OWNER, id, seen);
      expect(decision).toMatchObject({ result: { ok: committed } });
      if (!verifiedSaved)
        expect(decision).toMatchObject({
          result: {
            error: {
              message: expect.stringContaining(
                "Cleanup may undo this run. Ask for provisioning again",
              ),
            },
          },
        });
      noCredentials(decision);
    } finally {
      query.mockRestore();
    }
    expect(failedStatements).toBe(1);
    const journal = await local.database.query(
      "select verified from artifact_provisioning where project_id = $1",
      [PROJECT_ID],
    );
    expect(journal.rows).toEqual(
      committed ? [] : [{ verified: verifiedSaved }],
    );
    expect(fake.state.deletes).toEqual([]);
    expect(fake.token()).toBeDefined();
    expect(fake.variables()).toEqual(fake.state.writes[0] ?? []);
    expect(fake.variables()).toHaveLength(4);
    fake.state.failCleanup = false;
    await app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000));
    expect(await app.artifactCleanup.due()).toBeNull();
    expect(fake.state.revoked).toBe(verifiedSaved ? 0 : 1);
    expect(fake.variables()).toHaveLength(verifiedSaved ? 4 : 0);
  });
}

for (const [kind, value] of [
  ["truncated", "only-part-of-a-token"],
  ["oversized", "a".repeat(81)],
  ["masked", "*".repeat(40)],
] as const) {
  test(`keeps cleanup pending for a ${kind} Cloudflare token value without writing variables`, async () => {
    await grant();
    const { id, seen } = await ask();
    fake.state.tokenValue = value;
    const decision = await app.approve(OWNER, id, seen);
    expect(decision).toMatchObject({
      result: {
        ok: false,
        error: {
          message: expect.stringContaining("Cleanup is pending"),
        },
      },
    });
    expect(fake.state.writes).toEqual([]);
    expect(fake.state.deletes).toEqual([]);
    expect(fake.token()?.id).toBe(ACCESS_KEY);
    expect(await app.artifactCleanup.due()).toBeInstanceOf(Date);
    noCredentials([
      decision,
      await app.getAnswer(await agent(), { request: id }),
    ]);
    fake.removeToken();
    await app.artifactCleanup.run(new Date(Date.now() + 10 * 60_000));
    expect(await app.artifactCleanup.due()).toBeNull();
  });
}
