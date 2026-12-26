import { expect, test } from "bun:test";
import { assistant } from "../packages/assistant";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";
import { checkLocalApi } from "./local-api-case";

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
