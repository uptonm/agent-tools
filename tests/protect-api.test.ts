import { expect, test } from "bun:test";
import { openRequest, sealReply } from "@agent-tools/internal";
import type { ApiMethod } from "@agent-tools/internal/api";
import { answer } from "../apps/cli/serve/answer";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { protect } from "../packages/protect";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { PROTECT_KEY, PROTECT_LOGIN, startFakeProtect } from "./fake-protect";
import { HIDE_ME } from "./hide-me";
import { callAs } from "./mcp-caller";

const generated = await loadApi(protect);
if (!generated) throw new Error("Protect API tools are missing.");

function callFor(method: ApiMethod, path: string) {
  const call = generated?.api.calls.find(
    (call) => call.method === method && call.path === path,
  );
  if (!call) throw new Error(`No Protect tool for ${method} ${path}.`);
  return call;
}

test("Protect masks nonstandard PIN and address names inside an approval", () => {
  const { name } = callFor("PATCH", "/v1/arm-profiles/{id}");
  const tool = generated.byName.get(name);
  if (!tool) throw new Error("Expected the generated Protect tool.");
  const input = {
    id: "example",
    schedules: JSON.stringify([
      {
        start: "0 9 * * *",
        pin_code: HIDE_ME,
        nested: { webhookUrl: HIDE_ME, streamUri: HIDE_ME },
      },
    ]),
    confirm: true,
  };
  for (const shown of [
    tool.apiDetails?.requestOf(input),
    tool.inputForApproval?.("schedules", input.schedules, input),
  ]) {
    expect(shown).toContain("0 9 * * *");
    expect(shown).toContain("[hidden,");
    expect(shown).not.toContain(HIDE_ME);
  }
});

test("Protect leaves stream-key reads and WebSocket subscriptions out", () => {
  const stream = "/v1/cameras/{id}/rtsps-stream";
  expect(generated.api.config.never({ method: "GET", path: stream })).toContain(
    "private camera stream URLs",
  );
  expect(
    generated.api.config.never({
      method: "GET",
      path: "/v1/cameras/cam1/rtsps-stream",
    }),
  ).toBeDefined();
  expect(generated.api.leftOut).toContainEqual({ method: "GET", path: stream });
  expect(
    generated.api.calls.some(({ path }) => path.startsWith("/v1/subscribe/")),
  ).toBe(false);
  expect(callFor("POST", stream).careful).toBe("Makes a key");
  expect(callFor("GET", "/v1/cameras/{id}").name).toBe(
    "protect_api_get_v1_cameras_id",
  );
});

test("Protect omits PIN changes and alarm trigger credentials, and identifies presence reads", () => {
  for (const [method, path, resolved] of [
    ["POST", "/v1/external/arm-profiles", "/v1/external/arm-profiles"],
    [
      "PATCH",
      "/v1/external/arm-profiles/{id}",
      "/v1/external/arm-profiles/profile",
    ],
    [
      "POST",
      "/v1/alarm-manager/webhook/{id}",
      "/v1/alarm-manager/webhook/trigger",
    ],
    [
      "POST",
      "/v1/cameras/{id}/disable-mic-permanently",
      "/v1/cameras/camera/disable-mic-permanently",
    ],
  ] as const) {
    expect(generated.api.leftOut).toContainEqual({ method, path });
    expect(
      generated.api.config.never({ method, path: resolved }),
    ).toBeDefined();
  }
  const fob = callFor("GET", "/v1/fobs/{id}");
  expect(
    generated.api.config.groups.find(({ name }) => name === fob.group)?.note,
  ).toContain("presence");
  const alarm = callFor("PATCH", "/v1/arm-profiles/{id}");
  expect(generated.byName.get(alarm.name)?.fromApi?.mostIs).toBe("ask");
});

test("Protect API tools are off by default, and only the Protect key travels with a permitted call", async () => {
  const stack = await startInProcess();
  const fake = startFakeProtect();
  let sent = 0;
  let token = "";
  let oldServe = false;
  const receivedFields: string[][] = [];
  const tunnel = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (oldServe && new URL(request.url).pathname === "/v1/api") {
        return Response.json({ refused: "version" }, { status: 404 });
      }
      const opened = openRequest(token, await request.text());
      if (!opened) return new Response(null, { status: 401 });
      if (opened.ask.kind === "api") {
        sent++;
        receivedFields.push(Object.keys(opened.ask.saved).sort());
      }
      const reply = await answer(opened.ask, async () => [], []);
      return new Response(
        sealReply(token, opened.id, { code: "test", ...reply }),
      );
    },
  });
  try {
    const app = await import("../apps/mcp/db/agents");
    const { changeFields } = await import("../apps/mcp/db/key-store");
    const { findHomeBox, saveHomeBox } = await import(
      "../apps/mcp/db/home-box"
    );
    const { addAgent, allowAgent, findAgent, resetPermissions, setToolList } =
      app;
    const { rows: machines } = await stack.database.query(
      "insert into machines (user_id, name, system, token_hash) values ($1, 'box', 'linux', 'hash') returning id",
      [OWNER],
    );
    await saveHomeBox(OWNER, {
      machineId: machines[0].id,
      address: tunnel.url.origin,
      accessId: "id",
      accessSecret: "secret",
      accessExpiresOn: null,
    });
    token = (await findHomeBox(OWNER))?.token ?? "";
    await changeFields(OWNER, "protect", () => ({
      address: fake.address,
      apiKey: PROTECT_KEY,
      ...PROTECT_LOGIN,
    }));
    await addAgent(OWNER, {
      clientId: "protect-api-test",
      name: "Muse",
      returnsTo: "https://agent.example",
    });
    const { rows } = await stack.database.query(
      "select id from agents where client_id = 'protect-api-test'",
    );
    const id = rows[0].id as string;
    await allowAgent(OWNER, id, standard());
    await setToolList(OWNER, id, "all");
    const caller = async () => {
      const agent = await findAgent(OWNER, id);
      if (!agent) throw new Error("Expected the Protect test agent.");
      return agent;
    };

    const camera = callFor("GET", "/v1/cameras/{id}");
    const stream = callFor("POST", "/v1/cameras/{id}/rtsps-stream");
    expect(
      (await callAs(await caller(), camera.name, { id: "cam1" })).isError,
    ).toBe(true);
    expect(sent).toBe(0);
    const permissions = change(
      standard(),
      { part: "protect", column: "reads", setting: "allow" },
      ...["protect/cameras", "protect/streams"].map(
        (group) =>
          ({
            group,
            setting: {
              reads: "allow",
              writes: "allow",
              upTo: generated.api.update,
            },
          }) as const,
      ),
    );
    await resetPermissions(OWNER, id, permissions);
    const videoUrl = `rtsps://stream.example/${HIDE_ME}`;
    const webhook = `https://protect.example/proxy/protect/integration/v1/alarm-manager/webhook/${HIDE_ME}`;
    fake.state.apiAnswer = (method, path) => {
      if (method === "GET" && path === "cameras/cam1") {
        return Response.json({
          name: "Front Door",
          streamUrl: HIDE_ME,
          note: videoUrl,
          details: [{ pin_codes: [HIDE_ME], notification: webhook }],
          credential: PROTECT_KEY,
        });
      }
      if (method === "POST" && path === "cameras/cam1/rtsps-stream") {
        return Response.json({ high: videoUrl });
      }
    };
    const success = await callAs(await caller(), camera.name, { id: "cam1" });
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("Front Door");
    expect(success.text).not.toContain(HIDE_ME);
    expect(success.text).not.toContain(PROTECT_KEY);
    const input = { id: "cam1", qualities: '["high"]', confirm: true };
    const created = await callAs(await caller(), stream.name, input);
    expect(created.isError).not.toBe(true);
    expect(created.text).not.toContain(HIDE_ME);
    expect(fake.changes).toMatchObject([
      { method: "POST", path: "integration/v1/cameras/cam1/rtsps-stream" },
    ]);

    fake.state.apiAnswer = () =>
      Response.json(
        { message: `${videoUrl} ${webhook}`, credential: PROTECT_KEY },
        { status: 403 },
      );
    const refused = await callAs(await caller(), camera.name, { id: "cam1" });
    expect(refused.isError).toBe(true);
    expect(refused.text).not.toContain(HIDE_ME);
    expect(refused.text).not.toContain(PROTECT_KEY);
    fake.state.apiAnswer = () =>
      Response.json({ message: videoUrl }, { status: 503 });
    const uncertain = await callAs(await caller(), stream.name, input);
    expect(uncertain.isError).toBe(true);
    expect(uncertain.text).not.toContain(HIDE_ME);
    expect(fake.changes).toHaveLength(2);
    expect(receivedFields).toEqual(
      Array.from({ length: 4 }, () => ["address", "apiKey"]),
    );
    expect(fake.state.signIns).toBe(0);

    oldServe = true;
    const old = await callAs(await caller(), camera.name, { id: "cam1" });
    expect(old.isError).toBe(true);
    expect(old.text).toContain("agent-tools upgrade");
    expect(sent).toBe(4);
  } finally {
    await tunnel.stop(true);
    await fake.stop();
    await stack.stop();
  }
}, 60_000);
