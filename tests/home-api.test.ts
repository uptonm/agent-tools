import { afterAll, expect, mock, test } from "bun:test";
import {
  API_MOST_BYTES,
  checkApiTarget,
  homeBoxPathOf,
  sendApiAtHome,
} from "@agent-tools/internal";
import type { ApiCall } from "@agent-tools/internal/api";
import {
  sendLocalApi,
  setHomeApiTransport,
} from "@agent-tools/internal/home-api-sender";
import { answer } from "../apps/cli/serve/answer";
import { isNetwork } from "../packages/unifi/client";
import { PROTECT_KEY, startFakeProtect } from "./fake-protect";
import { startFakeUnifi, UNIFI_KEY } from "./fake-unifi";

const unifi = startFakeUnifi();
const protect = startFakeProtect();
afterAll(async () => {
  await unifi.stop();
  await protect.stop();
});

const savedUnifi = {
  address: unifi.address,
  apiKey: UNIFI_KEY,
};

test("an API request has a path of its own, so an older serve says it is outdated", () => {
  expect(homeBoxPathOf({ kind: "api" })).toBe("/v1/api");
  expect(homeBoxPathOf({ kind: "call" })).toBe("/v1/ask");
});

test("path and query are refused when they could leave the saved address", () => {
  for (const [path, query] of [
    ["https://evil.example/v1/info", ""],
    ["//evil.example/v1/info", ""],
    ["/v1/../info", ""],
    ["/v1/info", "next=https://evil.example"],
    ["/v1/info", "q=.."],
    ["/v1/info?x=1", ""],
    ["/v1/%252e%252e/info", ""],
    ["/v1/%2finfo", ""],
    ["/v1/%2e/info", ""],
    ["/v1/info#fragment", ""],
  ] as const) {
    expect(() => checkApiTarget(path, query)).toThrow("Invalid API path.");
  }
  expect(() => checkApiTarget("/v1/info", "offset=0")).not.toThrow();
});

test("a changing GET carries the generated effect and a 5xx cannot be retried", async () => {
  const forward = mock(async () => ({
    status: 503,
    contentType: null,
    body: "",
    cut: false,
    bytes: 0,
  }));
  setHomeApiTransport(forward);
  const calls = [
    { method: "GET", path: "/v1/{id}/change", effect: "destructive" },
  ] as ApiCall[];
  await expect(
    sendLocalApi(
      "owner",
      "unifi",
      calls,
      {
        method: "GET",
        path: "/v1/test/change",
        query: new URLSearchParams(),
      },
      savedUnifi,
    ),
  ).rejects.toThrow("Check whether the change happened");
  expect(forward).toHaveBeenCalledTimes(1);
  expect(forward).toHaveBeenCalledWith(
    "owner",
    "unifi",
    expect.objectContaining({ effect: "write" }),
    savedUnifi,
  );
});

test("serve caps the device response and sends the original request body", async () => {
  const device = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if ((await request.text()) !== "one=two")
        return new Response(null, { status: 400 });
      return new Response(new Uint8Array(API_MOST_BYTES * 2));
    },
  });
  try {
    const result = await sendApiAtHome(
      { label: "Fake", address: device.url.origin },
      async () => true,
      {
        method: "POST",
        path: "/v1/test",
        query: "",
        effect: "write",
        media: "application/x-www-form-urlencoded",
        body: "one=two",
      },
      "/v1/test",
      () => ({}),
    );
    expect(result.status).toBe(200);
    expect(result.cut).toBe(true);
    expect(Buffer.from(result.body, "base64").length).toBe(API_MOST_BYTES + 1);
  } finally {
    await device.stop(true);
  }
});

test("only reads retry at home and all attempts share one deadline", async () => {
  let calls = 0;
  const device = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      calls++;
      return new Response(null, { status: 503 });
    },
  });
  const send = (effect: "read" | "write", deadline?: AbortSignal) =>
    sendApiAtHome(
      { label: "Fake", address: device.url.origin },
      async () => true,
      { method: "GET", path: "/v1/test", query: "", effect },
      "/v1/test",
      {},
      deadline,
    );
  try {
    expect((await send("read")).status).toBe(503);
    expect(calls).toBe(3);
    expect((await send("write")).status).toBe(503);
    expect(calls).toBe(4);
    await expect(send("read", AbortSignal.timeout(150))).rejects.toThrow(
      "timed out",
    );
    expect(calls).toBe(5);

    const forward = mock(async () => ({
      status: 503,
      contentType: null,
      body: "",
      cut: false,
      bytes: 0,
    }));
    setHomeApiTransport(forward);
    await expect(
      sendLocalApi(
        "owner",
        "unifi",
        [{ method: "GET", path: "/v1/test", effect: "read" }] as ApiCall[],
        { method: "GET", path: "/v1/test", query: new URLSearchParams() },
        savedUnifi,
      ),
    ).rejects.toThrow("503");
    expect(forward).toHaveBeenCalledTimes(1);
  } finally {
    await device.stop(true);
  }
});

test("serve sends a finished UniFi API request only to the saved console", async () => {
  const reply = await answer(
    {
      kind: "api",
      userId: "owner",
      service: "unifi",
      saved: savedUnifi,
      method: "GET",
      path: "/v1/info",
      query: "",
      effect: "read",
    },
    async () => [],
    [],
  );
  expect(reply.known).toBe(true);
  expect(reply.result.ok).toBe(true);
  if (!reply.result.ok) throw new Error("Expected an answer.");
  const output = reply.result.output as {
    status: number;
    body: string;
  };
  expect(output.status).toBe(200);
  expect(JSON.parse(Buffer.from(output.body, "base64").toString())).toEqual({
    applicationVersion: "10.4.57",
  });
});

test("serve sends a finished Protect API request only to the saved console", async () => {
  const reply = await answer(
    {
      kind: "api",
      userId: "owner",
      service: "protect",
      saved: { address: protect.address, apiKey: PROTECT_KEY },
      method: "GET",
      path: "/v1/meta/info",
      query: "",
      effect: "read",
    },
    async () => [],
    [],
  );
  expect(reply.known).toBe(true);
  expect(reply.result.ok).toBe(true);
  if (!reply.result.ok) throw new Error("Expected an answer.");
  const output = reply.result.output as { status: number; body: string };
  expect(output.status).toBe(200);
  expect(JSON.parse(Buffer.from(output.body, "base64").toString())).toEqual({
    applicationVersion: "7.4.119",
  });
});

test("serve still says it can't do that for a connector it doesn't know", async () => {
  const reply = await answer(
    {
      kind: "api",
      userId: "owner",
      service: "linear",
      saved: {},
      method: "GET",
      path: "/v1/info",
      query: "",
      effect: "read",
    },
    async () => [],
    [],
  );
  expect(reply).toEqual({
    known: false,
    result: {
      ok: false,
      error: {
        code: "home_box_outdated",
        message: "The machine at home can't do that.",
      },
    },
  });
});

test("a bad path never reaches the console", async () => {
  const reply = await answer(
    {
      kind: "api",
      userId: "owner",
      service: "unifi",
      saved: savedUnifi,
      method: "GET",
      path: "/v1/../../api/system",
      query: "",
      effect: "read",
    },
    async () => [],
    [],
  );
  expect(reply.result.ok).toBe(false);
});

test("the key is not sent until the saved address is UniFi", async () => {
  let sent = 0;
  const signIn = mock(async () => ({ "x-api-key": UNIFI_KEY }));
  const other = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      sent++;
      return new Response("no", { status: 404 });
    },
  });
  try {
    await expect(
      sendApiAtHome(
        { label: "UniFi", address: other.url.origin },
        isNetwork,
        {
          method: "GET",
          path: "/v1/info",
          query: "",
          effect: "read",
        },
        "/proxy/network/integration/v1/info",
        signIn,
      ),
    ).rejects.toThrow("Nothing was sent");
    expect(sent).toBeGreaterThan(0);
    expect(signIn).not.toHaveBeenCalled();
  } finally {
    await other.stop(true);
  }
});

test("a redirect is not followed", async () => {
  const redirect = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/api/system") {
        return Response.json({ hardware: { shortname: "UDMPRO" } });
      }
      if (pathname === "/proxy/network/api") {
        return new Response(null, { status: 401 });
      }
      return new Response(null, {
        status: 302,
        headers: { location: "https://evil.example/steal" },
      });
    },
  });
  try {
    const answer = await sendApiAtHome(
      { label: "UniFi", address: redirect.url.origin },
      isNetwork,
      { method: "GET", path: "/v1/info", query: "", effect: "read" },
      "/proxy/network/integration/v1/info",
      async () => ({ "x-api-key": UNIFI_KEY }),
    );
    expect(answer.status).toBe(302);
  } finally {
    await redirect.stop(true);
  }
});
