import { afterAll, beforeEach, expect, test } from "bun:test";
import { requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

/** Answers with these statuses in turn, then with 200. */
let statuses: number[] = [];
let requests = 0;
const service = Bun.serve({
  port: 0,
  fetch() {
    requests++;
    return Response.json({ why: "because" }, { status: statuses.shift() });
  },
});

beforeEach(() => {
  requests = 0;
});
afterAll(() => service.stop(true));

const post = (effect: "read" | "write") =>
  requestJson({
    url: service.url.href,
    headers: {},
    body: {},
    effect,
    response: z.object({ why: z.string() }),
  });

test("a read is tried again when the service is down", async () => {
  statuses = [503, 502];
  expect(await post("read")).toEqual({ why: "because" });
  expect(requests).toBe(3);
});

test("a write is sent once, and the error says it may have worked", async () => {
  statuses = [503];
  await expect(post("write")).rejects.toThrow("may have been saved");
  expect(requests).toBe(1);
});

test("being told to slow down is not tried again", async () => {
  statuses = [429];
  await expect(post("read")).rejects.toMatchObject({ code: "rate_limited" });
  expect(requests).toBe(1);
});

test("a request without a body is a GET, unless it says otherwise, and a form is sent as one", async () => {
  const seen: (string | null)[][] = [];
  const echo = Bun.serve({
    port: 0,
    async fetch(request) {
      const type = request.headers.get("content-type");
      seen.push([request.method, type, await request.text()]);
      return Response.json({});
    },
  });
  const send = (body?: unknown) =>
    requestJson({
      url: echo.url.href,
      headers: {},
      body,
      effect: "read",
      response: z.object({}),
    });
  await send();
  await send(new URLSearchParams({ a: "1 2" }));
  await requestJson({
    url: echo.url.href,
    headers: {},
    effect: "write",
    method: "DELETE",
    response: z.object({}),
  });
  await echo.stop(true);
  expect(seen).toEqual([
    ["GET", "application/json", ""],
    ["POST", "application/x-www-form-urlencoded;charset=UTF-8", "a=1+2"],
    ["DELETE", "application/json", ""],
  ]);
});

test("a service can explain a refusal before it's blamed on the key", async () => {
  const refused = (explain?: (body: unknown, status: number) => ToolError) =>
    requestJson({
      url: service.url.href,
      headers: {},
      effect: "read",
      response: z.object({}),
      explain,
    });
  statuses = [403, 403];
  await expect(refused()).rejects.toMatchObject({ code: "unauthorized" });
  await expect(
    refused((_body, status) => new ToolError("not_found", `Got ${status}.`)),
  ).rejects.toThrow("Got 403.");
});
