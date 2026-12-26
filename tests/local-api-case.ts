import { expect } from "bun:test";
import {
  type Connector,
  openRequest,
  sealReply,
  type Values,
} from "@agent-tools/internal";
import type { ApiRoute } from "@agent-tools/internal/api";
import { answer } from "../apps/cli/serve/answer";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { standard } from "../apps/mcp/access/presets";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { callAs } from "./mcp-caller";

/** A real MCP call and Home Connection request, with only the device faked. */
export async function checkLocalApi(
  connector: Connector,
  fields: Values,
  route: ApiRoute,
  input: Record<string, unknown>,
) {
  const loaded = await loadApi(connector);
  const call = loaded?.api.calls.find(
    ({ method, path }) => method === route.method && path === route.path,
  );
  if (!call) throw new Error("Expected a generated API tool.");
  const stack = await startInProcess();
  let token = "";
  let requests = 0;
  const home = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const opened = openRequest(token, await request.text());
      if (!opened) return new Response(null, { status: 401 });
      if (opened.ask.kind === "api") requests++;
      const reply = await answer(opened.ask, async () => [], []);
      return new Response(
        sealReply(token, opened.id, { code: "test", ...reply }),
      );
    },
  });
  try {
    const agents = await import("../apps/mcp/db/agents");
    const { changeFields } = await import("../apps/mcp/db/key-store");
    const { findHomeBox, saveHomeBox } = await import(
      "../apps/mcp/db/home-box"
    );
    const machines = await stack.database.query(
      "insert into machines (user_id, name, system, token_hash) values ($1, 'box', 'linux', 'hash') returning id",
      [OWNER],
    );
    await saveHomeBox(OWNER, {
      machineId: machines.rows[0].id,
      address: home.url.origin,
      accessId: "fixture-id",
      accessSecret: "fixture-secret",
      accessExpiresOn: null,
    });
    token = (await findHomeBox(OWNER))?.token ?? "";
    await changeFields(OWNER, connector.service, () => fields);
    await agents.addAgent(OWNER, {
      clientId: "local-api-test",
      name: "Local API test",
      returnsTo: "https://agent.example",
    });
    const { rows } = await stack.database.query("select id from agents");
    const id = rows[0].id as string;
    await agents.allowAgent(OWNER, id, standard());
    if (connector.service === "google")
      throw new Error("Use a local connector.");
    await agents.changePermissions(
      OWNER,
      id,
      { part: connector.service, column: "reads", setting: "allow" },
      { part: connector.service, column: "writes", setting: "allow" },
    );
    const caller = async () => {
      const agent = await agents.findAgent(OWNER, id);
      if (!agent) throw new Error("Expected an agent.");
      return agent;
    };
    expect((await callAs(await caller(), call.name, input)).isError).toBe(true);
    expect(requests).toBe(0);
    await agents.changePermissions(OWNER, id, {
      group: call.group,
      setting: { reads: "allow", writes: "allow", upTo: call.since },
    });
    const result = await callAs(await caller(), "call_tool", {
      name: call.name,
      input,
    });
    expect(requests).toBe(1);
    return result;
  } finally {
    await home.stop(true);
    await stack.stop();
  }
}
