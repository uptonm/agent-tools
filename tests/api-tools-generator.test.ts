import { expect, test } from "bun:test";
import { generate } from "@agent-tools/api-tools/generate";
import { config, source } from "./api-tools/fixture";

const date = "2026-12-25";

test("one line per call, with the documented inputs, classifications, rights and secret fields", () => {
  const { calls, omitted, keyReads, readPosts, writeGets, makesKeys } =
    generate("test", config, source, date);
  const withName = (name: string) =>
    calls.find((call) => call.name === `test_api_${name}`);
  expect(omitted).toEqual([
    "POST /files/upload — the body cannot be read",
    "GET /reports/open — required header X-Need",
    "POST /login — sign-in",
    "GET /ours — already made by test_get_ours",
    "GET /items/token — gives out a key",
    "GET /docs/{id}:token — gives out a key",
    "GET /token — gives out a key",
  ]);
  expect(keyReads).toEqual([
    "GET /items/token — gives out a key",
    "GET /docs/{id}:token — gives out a key",
    "GET /token — gives out a key",
  ]);
  expect(generate("test", config, source, date).leftOut).toEqual([
    { method: "GET", path: "/docs/{id}:token" },
    { method: "GET", path: "/items/token" },
    { method: "GET", path: "/ours" },
    { method: "GET", path: "/reports/open" },
    { method: "GET", path: "/token" },
    { method: "POST", path: "/files/upload" },
    { method: "POST", path: "/login" },
  ]);
  expect(
    generate("test", config, source, date).calls.find(
      ({ path }) => path === "/jobs/{job_id}",
    )?.inputs[0],
  ).toMatchObject({ name: "job_id", at: "path", type: "string" });
  expect(
    generate("test", config, source, date).calls.find(
      ({ path }) => path === "/search/run",
    )?.effect,
  ).toBe("read");
  expect(
    generate("test", config, source, date).calls.find(
      ({ path }) => path === "/reports/fixed",
    )?.headers,
  ).toEqual({ "X-Api-Version": "1" });
  expect(
    generate(
      "test",
      config,
      [
        source,
        `openapi: 3.0.3
info: { title: Extra, version: "1" }
paths:
  /extra:
    get:
      operationId: getExtra
      summary: Get extra
      responses:
        "200": { description: Extra }
`,
      ],
      date,
    ).calls.some(({ path }) => path === "/extra"),
  ).toBe(true);
  expect(
    generate(
      "test",
      {
        ...config,
        safe: [{ method: "GET", path: "/token", reason: "a page token" }],
      },
      source,
      date,
    ).calls.some(({ path }) => path === "/token"),
  ).toBe(true);
  expect(readPosts).toEqual(["POST /events/query", "POST /search/run"]);
  expect(writeGets).toEqual(["GET /invoices"]);
  expect(makesKeys).toEqual(["POST /sessions/token"]);
  expect(calls.find(({ old }) => old)?.name.length).toBe(100);
  expect(withName("get_thing")).toMatchObject({
    title: "Get a thing",
    leavesOut: ["anotherValue", "privateValue", "thirdValue"],
  });
  expect(withName("send_draft")?.title).toBe(
    "Send the specified, existing draft to the recipients",
  );
  expect(withName("issue_batch_create")?.title).toBe("Create issue batch");
  expect(withName("change_thing")).toMatchObject({
    effect: "destructive",
    careful: "Changes test data",
    showsNow: true,
    needs: ["change"],
    inputs: [
      { name: "id", at: "path", required: true },
      { name: "values", at: "body", required: true, type: "array" },
      { name: "backupCode", at: "body", required: false, secret: true },
    ],
  });
  expect(() =>
    generate("test", { ...config, group: () => "" }, source, date),
  ).toThrow("No group");
});

test("a rerun is stable and changing a call keeps its name but invalidates old permission", () => {
  const first = generate("test", config, source, date);
  const second = generate("test", config, source, "2026-12-26", {
    previous: first,
  });
  expect(second.calls).toEqual(first.calls);
  expect(second.names).toEqual(first.names);
  expect(second.description).toEqual(first.description);
  const next = source
    .replace("getThing", "renamedThing")
    .replace("Change a thing", "Delete a thing")
    .replace("[change]", "[change, inspect]");
  expect(() =>
    generate("test", config, next, date, { previous: first }),
  ).toThrow("--update");
  const updated = generate("test", config, next, date, {
    previous: first,
    update: true,
  });
  expect(updated.names).toEqual(first.names);
  expect(updated.changed.map(({ name, since }) => [name, since])).toEqual([
    ["test_api_change_thing", 2],
  ]);
  expect(
    updated.calls.find(({ name }) => name === "test_api_get_thing")?.since,
  ).toBe(1);
  const renamed = generate(
    "test",
    {
      ...config,
      ours: [
        { method: "GET", path: "/things/{thing_id}", tools: ["test_get_ours"] },
      ],
    },
    source,
    date,
  );
  expect(renamed.omitted).toContain(
    "GET /things/{id} — already made by test_get_ours",
  );
});
