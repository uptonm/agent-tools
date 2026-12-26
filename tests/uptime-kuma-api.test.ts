import { expect, test } from "bun:test";
import { uptimeKuma } from "../packages/uptime-kuma";
import { KUMA_SLUG, startFakeKuma } from "./fake-kuma";
import { checkLocalApi } from "./local-api-case";

test("Kuma's public API works at home with just the saved status page settings", async () => {
  const fake = await startFakeKuma();
  try {
    const result = await checkLocalApi(
      uptimeKuma,
      { address: fake.address, statusPage: KUMA_SLUG },
      { method: "GET", path: "/api/entry-page" },
      {},
    );
    expect(result.isError).not.toBe(true);
    expect(result.text).toContain(`/status/${KUMA_SLUG}`);
  } finally {
    await fake.stop();
  }
}, 60_000);
