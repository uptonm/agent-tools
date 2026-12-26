import { expect, test } from "bun:test";
import { beszel } from "../packages/beszel";
import { BESZEL_EMAIL, BESZEL_PASSWORD, startFakeBeszel } from "./fake-beszel";
import { HIDE_ME } from "./hide-me";
import { checkLocalApi } from "./local-api-case";

test("Beszel signs in at home and filters the hub details", async () => {
  const fake = startFakeBeszel();
  try {
    const result = await checkLocalApi(
      beszel,
      { address: fake.address, email: BESZEL_EMAIL, password: BESZEL_PASSWORD },
      { method: "GET", path: "/api/beszel/info" },
      {},
    );
    expect(result.isError).not.toBe(true);
    expect(result.text).toContain("0.21.2");
    expect(result.text).not.toContain(HIDE_ME);
    expect(result.text).not.toContain(BESZEL_PASSWORD);
    expect(fake.state.signIns).toBe(1);
  } finally {
    await fake.stop();
  }
}, 60_000);
