import { expect, test } from "bun:test";
import { apiTool } from "@agent-tools/api-tools";
import { hideApiAnswer, hideApiText } from "@agent-tools/api-tools/answer";
import { generate } from "@agent-tools/api-tools/generate";
import { config, source } from "./api-tools/fixture";

const redactions = { marks: new Set<string>(), values: [] };

test("the filter keeps a page token and hides secrets by name, address and shape", () => {
  expect(
    hideApiAnswer(
      {
        nextPageToken: "page-2",
        accesstoken: "hide-me",
        password2: "hide-me",
        key: "plain",
        value: "plain",
      },
      redactions,
    ),
  ).toEqual({
    nextPageToken: "page-2",
    accesstoken: "[hidden]",
    password2: "[hidden]",
    key: "plain",
    value: "plain",
  });
  const text = hideApiText(
    [
      "https://example.invalid/x?sig=abc&signature=def&X-Amz-Signature=ghi",
      "https://user:secret@example.invalid/x",
      "ftp://user:secret@files.invalid/x",
      "https://discord.com/api/webhooks/123/abc-def",
      "https://discord.com/api/v10/webhooks/123/versioned-fixture",
      "/api/v10/webhooks/123/relative-fixture",
      "lin_api_abcdefghijklmnopqrstuvwxyz",
      "ya29.a0AfH6SMBexample",
      "AIzaSyA-exampleGoogleApiKey12",
    ].join(" "),
    redactions,
  );
  expect(text).not.toContain("abc");
  expect(text).not.toContain("secret");
  expect(text).not.toContain("abc-def");
  expect(text).not.toContain("versioned-fixture");
  expect(text).not.toContain("relative-fixture");
  expect(text).not.toContain("lin_api_");
  expect(text).not.toContain("ya29.");
  expect(text).not.toContain("AIza");
});

test("the filter finishes a megabyte of one long word, and still hides a quoted token", () => {
  for (const piece of ["a", "9f", "a.", "a:", "http://:", '"']) {
    const text = piece
      .repeat(Math.ceil(1_000_000 / piece.length))
      .slice(0, 1_000_000);
    const started = performance.now();
    hideApiText(text, redactions);
    expect(performance.now() - started).toBeLessThan(1000);
  }
  expect(hideApiText('x"token":"v"', redactions)).toBe('x"token":[hidden]');
});

test("approval inputs and request details show the lengths of deep body secrets", () => {
  const { calls, leftOut } = generate("test", config, source, "2026-12-26");
  const write = calls.find(({ effect }) => effect !== "read");
  if (!write) throw new Error("Expected the fixture's write.");
  const call = {
    ...write,
    method: "POST" as const,
    path: "/new",
    inputs: [
      {
        name: "body",
        type: "object" as const,
        at: "body" as const,
        whole: true as const,
        required: true,
        description: "",
        secret: false,
      },
    ],
  };
  const tool = apiTool(
    {
      config,
      calls: [call],
      leftOut,
      update: 1,
      async send() {
        throw new Error("Preview must not send.");
      },
    },
    "Fixture",
    call,
  );
  const body = JSON.stringify({
    servers: [{ password: "fixture-value", label: "kept" }],
    echo: "fixture-value",
  });
  const approval = tool.inputForApproval?.("body", body);
  const detail = tool.apiDetails?.requestOf({ body, confirm: true });
  for (const text of [approval, detail]) {
    expect(text).toContain("[hidden, 13 characters]");
    expect(text).toContain("kept");
    expect(text).not.toContain("fixture-value");
  }
});
