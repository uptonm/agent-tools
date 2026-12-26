import { expect, test } from "bun:test";
import { apiTool } from "@agent-tools/api-tools";
import { hideApiAnswer, hideApiText } from "@agent-tools/api-tools/answer";
import { generate } from "@agent-tools/api-tools/generate";
import type { ToolContext } from "@agent-tools/internal";
import type { ApiCall, ApiRequest } from "@agent-tools/internal/api";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ApiDetails } from "../apps/mcp/app/(modules)/approvals/api-details";
import { exactCall } from "../apps/mcp/approvals/exact-call";
import { api as spotify } from "../packages/spotify/api";
import { config, source } from "./api-tools/fixture";

const redactions = { marks: new Set<string>(), values: [] };

test("ordinary Basic and Bearer links survive authentication redaction", () => {
  const ordinary = [
    "https://example.invalid/Basic%20Plan.pdf",
    "https://example.invalid/Bearer%20Bond.pdf",
    "Basic Plan and Bearer Bond",
  ];
  expect(ordinary.map((text) => hideApiText(text, redactions))).toEqual(
    ordinary,
  );

  const basic = Buffer.from("fixture:sample").toString("base64");
  for (const text of [
    `Basic ${basic}`,
    `Authorization: Basic ${basic}`,
    `https://example.invalid/Basic%20${basic}`,
    '"Authorization": "Bearer fixture-opaque"',
    "Authorization: Bearer fixture-opaque",
    "Use Bearer fixture-opaque-0123456789 for it",
    "Bearer eyJfixture.payload.signature",
  ]) {
    const hidden = hideApiText(text, redactions);
    expect(hidden).toContain("[hidden]");
    expect(hidden).not.toContain(basic);
    expect(hidden).not.toContain("fixture-opaque");
    expect(hidden).not.toContain("eyJfixture");
  }
});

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
  for (const piece of [
    "a",
    "9f",
    "a.",
    "a:",
    "http://:",
    '"',
    "%41",
    "%20?key=value",
  ]) {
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
  const page = renderToStaticMarkup(
    createElement(ApiDetails, {
      found: {
        toolbox: {
          service: "messages",
          label: "Fixture",
          about: "Test the request display",
          icon: "message-circle",
          access: "off",
          tools: [],
        },
        tool,
      },
      input: { body, confirm: true },
    }),
  );
  expect(page).toContain("[hidden, 13 characters]");
  expect(page).toContain("kept");
  expect(page).not.toContain("fixture-value");
});

const context: ToolContext = {
  userId: "test",
  keys: {
    async read() {
      return {};
    },
  },
};

const escaped = 'quote-"sample\nslash-\\sample';
for (const [label, type, raw, content, echo, hidden] of [
  [
    "escaped text",
    "string",
    escaped,
    escaped,
    JSON.stringify(escaped),
    ["quote-", "slash-"],
  ],
  [
    "structured data",
    "object",
    '{ "b": "second-sample", "a": "first-sample" }',
    { b: "second-sample", a: "first-sample" },
    JSON.stringify({ a: "first-sample", b: "second-sample" }),
    ["first-sample", "second-sample"],
  ],
] as const) {
  test(`API views mask ${label} before serialization and send the original value`, async () => {
    const { leftOut } = generate("test", config, source, "2026-12-26");
    const call = {
      name: "test_api_update_fixture",
      method: "PATCH" as const,
      path: "/new",
      title: "Update fixture",
      description: "",
      effect: "destructive" as const,
      careful: "Changes test data",
      group: "test/things",
      old: false,
      since: 1,
      showsNow: true,
      leavesOut: [],
      needs: [],
      before: { inputs: [], leavesOut: [], needs: [] },
      inputs: [
        {
          name: "proof",
          wireName: "proof_value",
          type,
          at: "body" as const,
          required: true,
          description: "",
          secret: true,
        },
        {
          name: "note",
          type: "string" as const,
          at: "body" as const,
          required: true,
          description: "",
          secret: false,
        },
      ],
    };
    const sent: ApiRequest[] = [];
    const tool = apiTool(
      {
        config,
        calls: [call],
        leftOut,
        update: 1,
        async send(request) {
          sent.push(request);
          return request.method === "GET"
            ? { response: Response.json({ note: echo }) }
            : { response: new Response(echo, { status: 403 }) };
        },
      },
      "Fixture",
      call,
    );
    const input = { proof: raw, note: "A public note", confirm: true };
    const details = tool.apiDetails?.requestOf(input);
    expect(sent).toEqual([]);
    expect(details).toContain('"proof_value":"[hidden, ');
    expect(details).toContain("A public note");
    const preview = await tool.describe?.(input, context);
    const error: unknown = await tool
      .run(input, context)
      .catch((error: unknown) => error);
    expect(error).toMatchObject({ code: "unauthorized" });
    expect(sent.map(({ method }) => method)).toEqual(["GET", "PATCH"]);
    expect(JSON.parse(sent[1]?.body ?? "null")).toEqual({
      proof_value: content,
      note: input.note,
    });
    const shown = [
      details,
      preview?.preview,
      tool.apiDetails?.previewForApproval?.(
        JSON.stringify({ note: echo }),
        input,
      ),
      error instanceof Error ? error.message : undefined,
    ];
    for (const text of shown) {
      expect(text).toContain("[hidden");
      for (const part of hidden) expect(text).not.toContain(part);
    }
  });
}

test("OpenAPI marks a nested credential in approval views and echoed errors", async () => {
  const description = JSON.stringify({
    openapi: "3.0.0",
    info: { version: "1" },
    paths: {
      "/change": {
        post: {
          operationId: "change",
          requestBody: {
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    options: {
                      type: "object",
                      properties: {
                        proof: { type: "string", writeOnly: true },
                        entries: {
                          type: "array",
                          items: {
                            type: "object",
                            properties: {
                              detail: { type: "string", format: "password" },
                              opaque: { type: "string", "x-sensitive": true },
                            },
                          },
                        },
                        note: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: { "200": { description: "OK" } },
        },
      },
    },
  });
  const { calls, leftOut } = generate(
    "test",
    config,
    description,
    "2026-12-26",
  );
  const [call] = calls;
  if (!call) throw new Error("Expected the generated fixture.");
  expect(call.inputs[0]?.secretPaths).toEqual([
    ["proof"],
    ["entries", null, "detail"],
    ["entries", null, "opaque"],
  ]);
  const options = {
    proof: "fake-proof",
    entries: [{ detail: "fixture-detail", opaque: "fixture-opaque" }],
    note: "visible note",
  };
  const tool = apiTool(
    {
      config,
      calls,
      leftOut,
      update: 1,
      async send(request) {
        expect(JSON.parse(request.body ?? "null")).toEqual({ options });
        return {
          response: Response.json({ echo: options.proof }, { status: 403 }),
        };
      },
    },
    "Fixture",
    call,
  );
  const input = { options: JSON.stringify(options), confirm: true };
  const owner = tool.apiDetails?.requestOf(input);
  const agent = JSON.stringify(
    exactCall({ service: "spotify", input, question: undefined }, tool),
  );
  for (const view of [owner, agent]) {
    expect(view).toContain("visible note");
    expect(view).toContain("[hidden,");
    for (const secret of ["fake-proof", "fixture-detail", "fixture-opaque"])
      expect(view).not.toContain(secret);
  }
  await expect(tool.run(input, context)).rejects.toMatchObject({
    code: "unauthorized",
    message: expect.not.stringContaining("fake-proof"),
  });
});

test("decoded path and structured query credentials stay out of ordinary error fields", async () => {
  const call: ApiCall = {
    name: "test_api_update_fixture",
    method: "PATCH",
    path: "/fixture/{proof}",
    title: "Update fixture",
    description: "",
    effect: "destructive",
    careful: "Changes test data",
    group: "test/things",
    old: false,
    since: 1,
    showsNow: false,
    leavesOut: [],
    needs: [],
    inputs: [
      {
        name: "proof",
        type: "string",
        at: "path",
        required: true,
        description: "",
        secret: true,
      },
      {
        name: "options",
        type: "object",
        at: "query",
        required: true,
        description: "",
        secret: false,
      },
    ],
  };
  const options = JSON.stringify({
    password: "fake-query",
    label: "visible label",
  });
  const tool = apiTool(
    {
      config,
      calls: [call],
      leftOut: [],
      update: 1,
      async send(request) {
        expect(request.path).toBe("/fixture/fake-path");
        expect(request.query.get("options")).toBe(options);
        return {
          response: Response.json(
            { first: "fake-path", second: "fake-query" },
            { status: 403 },
          ),
        };
      },
    },
    "Fixture",
    call,
  );
  const input = { proof: "fake%2Dpath", options, confirm: true };
  expect(tool.inputForApproval?.("options", options, input)).not.toContain(
    "fake-query",
  );
  const error = await tool.run(input, context).catch((error: unknown) => error);
  expect(error).toMatchObject({ code: "unauthorized" });
  expect(String(error)).not.toContain("fake-path");
  expect(String(error)).not.toContain("fake-query");
});

test("Spotify views and error echoes hide credentials in encoded addresses", async () => {
  const call = spotify.calls.find(
    ({ name }) => name === "spotify_api_reorder_or_replace_playlists_items",
  );
  if (!call) throw new Error("Expected the Spotify playlist tool.");
  const uris = "https://example.invalid/items?token=fake-credential";
  const input = { playlist_id: "ghp%5Ffakecredential", uris, confirm: true };
  const tool = apiTool(
    {
      ...spotify,
      async send(request) {
        expect(request.path).toBe("/playlists/ghp_fakecredential/items");
        expect(request.query.get("uris")).toBe(uris);
        return {
          response: Response.json(
            { echo: `${request.path}?${request.query}` },
            { status: 403 },
          ),
        };
      },
    },
    "Spotify",
    call,
  );
  const error = await tool.run(input, context).catch((error: unknown) => error);
  expect(error).toMatchObject({ code: "unauthorized" });
  const agent = JSON.stringify(
    exactCall({ service: "spotify", input, question: undefined }, tool),
  );
  for (const shown of [
    tool.apiDetails?.requestOf(input),
    agent,
    String(error),
  ]) {
    expect(shown).toContain("[hidden");
    expect(shown).not.toContain("fakecredential");
    expect(shown).not.toContain("fake-credential");
  }
});
