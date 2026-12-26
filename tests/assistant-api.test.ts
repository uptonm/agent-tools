import { expect, test } from "bun:test";
import { apiTool } from "@agent-tools/api-tools";
import { setHomeApiTransport } from "@agent-tools/internal/home-api-sender";
import { answer } from "../apps/cli/serve/answer";
import { assistant } from "../packages/assistant";
import { api } from "../packages/assistant/api";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { HIDE_ME } from "./hide-me";
import { checkLocalApi } from "./local-api-case";

test("free-form dispatch routes stay out of Home Assistant's generated tools", () => {
  for (const path of [
    "/api/events/{event_type}",
    "/api/services/{domain}/{service}",
    "/api/template",
    "/api/intent/handle",
    "/api/conversation/process",
  ]) {
    expect(api.config.never({ method: "POST", path })).toBeTruthy();
    expect(api.leftOut).toContainEqual({ method: "POST", path });
  }
  expect(api.secretField?.("/api/config/core/check_config", "errors")).toBe(
    true,
  );
});

test("Home Assistant API tools stay off, then use the saved sign-in at home", async () => {
  const fake = startFakeHomeAssistant();
  try {
    const result = await checkLocalApi(
      assistant,
      { address: fake.address, token: ASSISTANT_TOKEN },
      { method: "GET", path: "/api" },
      {},
    );
    expect(result.isError).not.toBe(true);
    expect(result.text).toContain("API running.");
    expect(result.text).not.toContain(ASSISTANT_TOKEN);
    expect(fake.calls).toEqual([
      { method: "GET", path: "/api/", body: undefined },
    ]);
  } finally {
    await fake.stop();
  }
}, 60_000);

test("generated history, logbook and the delete preview redact password states at home", async () => {
  const fake = startFakeHomeAssistant();
  const saved = { address: fake.address, token: ASSISTANT_TOKEN };
  const context = { userId: "owner", keys: { read: async () => saved } };
  function tool(path: string) {
    const call = api.calls.find((each) => each.path === path);
    if (!call) throw new Error("Expected Home Assistant API tool.");
    return apiTool(api, assistant.label, call);
  }
  setHomeApiTransport(async (userId, service, request, fields) => {
    const reply = await answer(
      {
        kind: "api",
        userId,
        service,
        saved: fields,
        ...request,
        method: request.method as "GET",
      },
      async () => [],
      [],
    );
    if (!reply.result.ok) throw new Error(reply.result.error.message);
    return reply.result.output as Awaited<
      ReturnType<Parameters<typeof setHomeApiTransport>[0]>
    >;
  });
  try {
    const end_time = new Date().toISOString();
    const history = tool("/api/history/period");
    const logbook = tool("/api/logbook");
    for (const entity of [
      "input_text.pin",
      "input_text.gone",
      "input_text.note",
    ]) {
      const records = JSON.stringify(
        await history.run({ filter_entity_id: entity, end_time }, context),
      );
      expect(records).toContain("[hidden]");
      expect(records).not.toContain(HIDE_ME);
    }
    expect(
      JSON.stringify(
        await history.run(
          { filter_entity_id: "sensor.outside", end_time },
          context,
        ),
      ),
    ).toContain("21.5");
    const log = JSON.stringify(await logbook.run({ end_time }, context));
    expect(log).toContain("was locked");
    expect(log).toContain('"context_message":"[hidden]"');
    expect(log).not.toContain(HIDE_ME);
    const preview = await tool("/api/states/{entity_id}").describe?.(
      { entity_id: "input_text.pin", confirm: true },
      context,
    );
    expect(preview?.preview).toContain("[hidden]");
    expect(preview?.preview).not.toContain(HIDE_ME);

    setHomeApiTransport(async () => ({
      status: 200,
      contentType: "application/json",
      body: Buffer.from(HIDE_ME).toString("base64"),
      cut: false,
      bytes: HIDE_ME.length,
    }));
    await expect(
      history.run({ filter_entity_id: "input_text.pin", end_time }, context),
    ).rejects.toThrow("Update agent-tools");
  } finally {
    await fake.stop();
  }
});
