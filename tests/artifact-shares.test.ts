import { afterAll, beforeAll, expect, mock, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { startInProcess } from "./app-in-process";
import { addAgent, requestIn } from "./discord-agent";
import { OWNER } from "./fake-clerk";

const NAME = "report.html";
const PREFIX = `artifacts/${OWNER}/`;
const LIST = "artifacts_list";
const GET_ARTIFACT = "artifacts_get";
const SHARE = "artifacts_share";
const REVOKE = "artifacts_revoke_share";
const ORIGINAL = "<script>synthetic test</script>";
let text = ORIGINAL;
let stop: (() => Promise<void>) | undefined;
let app: Awaited<ReturnType<typeof loadApp>>;
let database: Awaited<ReturnType<typeof startInProcess>>["database"];

async function loadApp() {
  const sdk = Bun.resolveSync(
    "@aws-sdk/client-s3",
    join(import.meta.dir, "../apps/mcp"),
  );
  await mock.module(sdk, () => {
    class GetObjectCommand {
      constructor(readonly input: { Bucket: string; Key: string }) {}
    }
    class ListObjectsV2Command {
      constructor(readonly input: { Bucket: string; Prefix: string }) {}
    }
    return {
      GetObjectCommand,
      ListObjectsV2Command,
      S3Client: class {
        destroy() {}
        async send(command: GetObjectCommand | ListObjectsV2Command) {
          expect(command.input.Bucket).toBe("agent-tools-artifacts");
          if (command instanceof ListObjectsV2Command) {
            expect(command.input.Prefix).toBe(PREFIX);
            return {
              Contents: [{ Key: PREFIX + NAME }, { Key: "outside/other.md" }],
            };
          }
          if (command.input.Key !== PREFIX + NAME)
            throw Object.assign(new Error("Secret upstream detail"), {
              $metadata: { httpStatusCode: 404 },
            });
          const bytes = Buffer.from(text);
          return {
            ContentLength: bytes.length,
            Body: { transformToByteArray: async () => bytes },
          };
        }
      },
    };
  });
  return {
    ...(await import("../apps/mcp/db/agents")),
    ...(await import("../apps/mcp/db/approvals")),
    ...(await import("../apps/mcp/calls/call-tool")),
    ...(await import("../apps/mcp/approvals/decide")),
    ...(await import("../apps/mcp/app/api/artifacts/share/[id]/[token]/route")),
  };
}

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  Object.assign(process.env, {
    R2_ACCOUNT_ID: "a".repeat(32),
    R2_ACCESS_KEY_ID: "fake-access",
    R2_SECRET_ACCESS_KEY: "fake-secret",
    R2_BUCKET: "agent-tools-artifacts",
  });
  app = await loadApp();
}, 60_000);
afterAll(async () => stop?.());

async function agent(name: string, reads: "ask" | "allow") {
  const id = await addAgent(database, name);
  await app.setToolList(OWNER, id, "all");
  await app.changePermissions(
    OWNER,
    id,
    { part: "artifacts", column: "reads", setting: reads },
    { tool: LIST, setting: reads },
    { tool: GET_ARTIFACT, setting: reads },
    { part: "artifacts", column: "writes", setting: "allow" },
  );
  return {
    id,
    async call(tool: string, input: object) {
      const caller = await app.findAgent(OWNER, id);
      if (!caller) throw new Error("No test agent.");
      return app.callTool(caller, "mcp", tool, input);
    },
  };
}

async function approval(id: string) {
  const request = await app.readRequest(OWNER, id);
  if (!request) throw new Error("No approval request.");
  const described = await app.describeRequest(request);
  if (!described) throw new Error("No approval description.");
  return described;
}

const download = (id: string, token: string) =>
  app.GET(new Request("https://tools.example.com"), {
    params: Promise.resolve({ id, token }),
  });

test("artifact reads on Ask disclose nothing until the owner sees the answer", async () => {
  const reader = await agent("Artifact reader", "ask");
  const result = await reader.call(GET_ARTIFACT, { name: NAME });
  expect(JSON.stringify(result)).not.toContain(ORIGINAL);
  const id = requestIn(result);
  const { seen, preview } = await approval(id);
  expect(preview).toContain(ORIGINAL);
  text = "Bytes changed after the owner opened the request.";
  expect(await app.approve(OWNER, id, seen)).toEqual({ status: "changed" });
  const updated = await approval(id);
  expect(await app.approve(OWNER, id, updated.seen)).toMatchObject({
    status: "done",
    result: { ok: true, output: { name: NAME, text } },
  });
  text = ORIGINAL;
});

test("only approved exact versions can be downloaded, and revoked or expired links fail closed", async () => {
  const writer = await agent("Artifact sharer", "allow");
  expect(await writer.call(LIST, {})).toMatchObject({
    ok: true,
    output: { artifacts: [{ name: NAME }] },
  });
  expect((await writer.call(GET_ARTIFACT, { name: "../report.html" })).ok).toBe(
    false,
  );
  const got = await writer.call(GET_ARTIFACT, { name: NAME });
  if (!got.ok) throw new Error(got.error.message);
  const { version } = got.output as { version: string };
  const input = { name: NAME, version, minutes: 30, confirm: true };
  expect((await writer.call(SHARE, input)).ok).toBe(false);
  await app.changePermissions(OWNER, writer.id, {
    tool: SHARE,
    setting: "allow",
  });
  const id = requestIn(await writer.call(SHARE, input));
  expect(
    await download(randomUUID(), "x".repeat(43)).then(({ status }) => status),
  ).toBe(404);
  expect(
    await database
      .query("select id from artifact_shares")
      .then(({ rowCount }) => rowCount),
  ).toBe(0);

  const { seen, preview } = await approval(id);
  expect(preview).toContain(ORIGINAL);
  text = "A changed artifact.";
  await expect(app.approve(OWNER, id, seen)).rejects.toThrow(
    "artifact changed",
  );
  text = ORIGINAL;
  const approved = await app.approve(OWNER, id, seen);
  if (!("result" in approved) || !approved.result?.ok)
    throw new Error("No approved share.");
  const { shareId, url } = approved.result.output as {
    shareId: string;
    url: string;
  };
  expect(shareId).toBe(id);
  const token = new URL(url).pathname.split("/").at(-1) ?? "";
  const response = await download(shareId, token);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("content-disposition")).toBe(
    `attachment; filename="${NAME}"`,
  );
  expect(await response.text()).toBe(ORIGINAL);
  expect((await download(shareId, "x".repeat(43))).status).toBe(404);
  text = "Replacement content.";
  expect((await download(shareId, token)).status).toBe(404);
  text = ORIGINAL;

  const other = await agent("Other sharer", "allow");
  for (const each of [writer, other]) {
    await app.changePermissions(OWNER, each.id, {
      tool: REVOKE,
      setting: "allow",
    });
  }
  expect((await other.call(REVOKE, { shareId, confirm: true })).ok).toBe(false);
  expect((await download(shareId, token)).status).toBe(200);
  expect(await writer.call(REVOKE, { shareId, confirm: true })).toMatchObject({
    ok: true,
  });
  expect((await download(shareId, token)).status).toBe(404);

  const expiring = requestIn(
    await writer.call(SHARE, { ...input, minutes: 1 }),
  );
  const next = await app.approve(
    OWNER,
    expiring,
    (await approval(expiring)).seen,
  );
  if (!("result" in next) || !next.result?.ok)
    throw new Error("No approved second share.");
  const second = next.result.output as { shareId: string; url: string };
  await database.query(
    "update artifact_shares set expires_at = now() where id = $1",
    [second.shareId],
  );
  expect(
    (
      await download(
        second.shareId,
        new URL(second.url).pathname.split("/").at(-1) ?? "",
      )
    ).status,
  ).toBe(404);

  const { rows } = await database.query(
    "select tool, agent_id, approval_id, input from activity where tool in ($1, $2)",
    [SHARE, REVOKE],
  );
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        tool: SHARE,
        agent_id: writer.id,
        approval_id: id,
      }),
      expect.objectContaining({
        tool: REVOKE,
        agent_id: writer.id,
        input: expect.objectContaining({ shareId }),
      }),
    ]),
  );
  expect(JSON.stringify(rows)).not.toContain(token);

  const { rows: machines } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, 'test owner machine', 'linux', $2) returning id",
    [OWNER, randomUUID()],
  );
  expect(
    await app.callTool(
      { kind: "machine", userId: OWNER, machineId: String(machines[0]?.id) },
      "cli",
      REVOKE,
      { shareId: second.shareId, confirm: true },
    ),
  ).toMatchObject({ ok: true });
});
