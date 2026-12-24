import { afterAll, beforeEach, expect, test } from "bun:test";
import { postJson } from "@agent-tools/internal";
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
  postJson({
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
