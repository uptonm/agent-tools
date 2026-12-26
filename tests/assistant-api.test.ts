import { expect, test } from "bun:test";
import { assistant } from "../packages/assistant";
import { api } from "../packages/assistant/api";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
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
