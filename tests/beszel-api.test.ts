import { expect, test } from "bun:test";
import { setHomeApiTransport } from "@agent-tools/internal/home-api-sender";
import { beszel } from "../packages/beszel";
import { api } from "../packages/beszel/api";
import { BESZEL_EMAIL, BESZEL_PASSWORD, startFakeBeszel } from "./fake-beszel";
import { HIDE_ME } from "./hide-me";
import { checkLocalApi } from "./local-api-case";

test("Beszel's free-text service journal has no generated tool", () => {
  const path = "/api/beszel/systemd/logs";
  expect(api.calls.some((call) => call.path === path)).toBe(false);
  expect(api.leftOut).toContainEqual({ method: "GET", path });
  expect(api.config.never({ method: "GET", path })).toContain(
    "private webhook addresses",
  );
});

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

test("an outbound test can fail without returning its destination", async () => {
  const body = Buffer.from(JSON.stringify({ err: HIDE_ME }));
  setHomeApiTransport(async () => ({
    status: 200,
    body: body.toString("base64"),
    bytes: body.length,
    contentType: "application/json",
    cut: false,
  }));
  const { response } = await api.send(
    {
      method: "POST",
      path: "/api/beszel/test-heartbeat",
      query: new URLSearchParams(),
    },
    {
      userId: "owner",
      keys: {
        read: async () => ({
          address: "http://127.0.0.1",
          accessToken: "fixture",
        }),
      },
    },
  );
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ sent: false });
});

test("Beszel hides notification settings and single monitor destinations", () => {
  expect(
    api.config.bodySecret?.(
      { method: "PATCH", path: "/api/collections/user_settings/records/{id}" },
      "webhooks",
    ),
  ).toBe(true);
  for (const [collection, name] of [
    ["user_settings", "settings"],
    ["network_monitors", "target"],
  ] as const) {
    const path = `/api/collections/${collection}/records/{id}`;
    const patch = api.calls.find(
      (call) => call.method === "PATCH" && call.path === path,
    );
    expect(patch?.inputs.find((input) => input.name === name)?.secret).toBe(
      true,
    );
    expect(api.secretField?.(path, name)).toBe(true);
  }
});
