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
    "GET /jobs/token — gives out a key",
    "POST /lookup/token — gives out a key",
    "GET /docs/{id}:token — gives out a key",
    "GET /token — gives out a key",
  ]);
  expect(keyReads).toEqual([
    "GET /items/token — gives out a key",
    "GET /jobs/token — gives out a key",
    "GET /docs/{id}:token — gives out a key",
    "GET /token — gives out a key",
  ]);
  expect(generate("test", config, source, date).leftOut).toEqual([
    { method: "GET", path: "/docs/{id}:token" },
    { method: "GET", path: "/items/token" },
    { method: "GET", path: "/jobs/token" },
    { method: "GET", path: "/ours" },
    { method: "GET", path: "/reports/open" },
    { method: "GET", path: "/token" },
    { method: "POST", path: "/files/upload" },
    { method: "POST", path: "/login" },
    { method: "POST", path: "/lookup/token" },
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
  expect(readPosts).toEqual([
    "POST /lookup/{part}",
    "POST /events/query",
    "POST /search/run",
  ]);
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
      { name: "note", at: "body", required: false, secret: false },
    ],
  });
  expect(() =>
    generate("test", { ...config, group: () => "" }, source, date),
  ).toThrow("No group");
  expect(() =>
    generate(
      "test",
      {
        ...config,
        groups: [
          {
            name: "test/things",
            label: "Things",
            careful: "Changes test data",
            mostIs: "ask",
          },
        ],
      },
      source,
      date,
    ),
  ).toThrow("needs a note");
  expect(() =>
    generate(
      "test",
      {
        ...config,
        groups: [{ name: "test/Things", label: "Things" }],
        group: () => "test/Things",
      },
      source,
      date,
    ),
  ).toThrow("[a-z0-9/-]");
  expect(
    generate("test", config, source, date).calls.find(
      ({ title }) => title === "Look",
    )?.effect,
  ).toBe("read");
});

test("an input that stops being a secret raises since", () => {
  const first = generate("test", config, source, date);
  const opened = source.replace(
    "note: { type: string }",
    "note: { type: string, format: password }",
  );
  const secret = generate("test", config, opened, date, {
    previous: first,
    update: true,
  });
  const plain = generate("test", config, source, date, {
    previous: secret,
    update: true,
  });
  expect(
    secret.calls.find(({ name }) => name === "test_api_change_thing")?.since,
  ).toBe(1);
  expect(
    plain.calls.find(({ name }) => name === "test_api_change_thing")?.since,
  ).toBe(3);
});

test("readPosts, colon verbs, headers, duplicates and fixed values stay strict", () => {
  const deleted = generate(
    "test",
    {
      ...config,
      readPosts: [
        {
          method: "DELETE" as "POST",
          path: "/things/{id}",
          reason: "not a post",
        },
      ],
    },
    `
openapi: 3.0.3
info: { title: Delete, version: "1" }
paths:
  /things/{id}:
    parameters:
      - in: path
        name: id
        required: true
        schema: { type: string }
    delete:
      operationId: deleteThing
      summary: Delete a thing
      responses:
        "200": { description: Gone }
`,
    date,
  );
  expect(
    deleted.calls.find(
      ({ method, path }) => method === "DELETE" && path === "/things/{id}",
    )?.effect,
  ).not.toBe("read");
  const colon = `
openapi: 3.0.3
info: { title: Colon, version: "1" }
paths:
  /search/{id}:delete:
    post:
      operationId: searchAndDelete
      summary: Search and delete
      responses:
        "200": { description: Done }
  /keys/{id}:token:
    get:
      operationId: getColonToken
      summary: Get a colon token
      responses:
        "200": { description: A key }
`;
  const colonMade = generate("test", config, colon, date);
  expect(
    colonMade.calls.some(({ path }) => path === "/search/{id}:delete"),
  ).toBe(true);
  expect(
    colonMade.calls.find(({ path }) => path === "/search/{id}:delete")?.effect,
  ).not.toBe("read");
  expect(colonMade.leftOut).toContainEqual({
    method: "GET",
    path: "/keys/{id}:token",
  });
  const listed = generate(
    "test",
    config,
    `
openapi: 3.0.3
info: { title: List, version: "1" }
paths:
  /tokens:list:
    get:
      operationId: listTokens
      summary: List
      responses:
        "200": { description: Tokens }
`,
    date,
  );
  expect(listed.leftOut).toContainEqual({
    method: "GET",
    path: "/tokens:list",
  });
  const mixed = generate(
    "test",
    { ...config, headers: ["X-Api-Version"] },
    `
openapi: 3.0.3
info: { title: Mixed, version: "1" }
paths:
  /reports/mixed:
    get:
      operationId: getMixedReport
      summary: Get a mixed report
      parameters:
        - in: header
          name: X-Api-Version
          required: true
          schema: { enum: [1, "2"] }
      responses:
        "200": { description: A report }
`,
    date,
  );
  expect(mixed.leftOut).toContainEqual({
    method: "GET",
    path: "/reports/mixed",
  });
  const secretAnswer = `
openapi: 3.0.3
info: { title: Secret, version: "1" }
paths:
  /keys/one:
    get:
      operationId: getOne
      summary: Get one
      responses:
        "200":
          description: A key
          content:
            application/json:
              schema: { type: object, properties: { api_key: { type: string } } }
`;
  const plainAnswer = secretAnswer.replace(
    "api_key: { type: string }",
    "name: { type: string }",
  );
  const split = generate("test", config, [secretAnswer, plainAnswer], date);
  expect(split.calls.some(({ path }) => path === "/keys/one")).toBe(false);
  expect(split.leftOut).toContainEqual({ method: "GET", path: "/keys/one" });
  const auth = `
openapi: 3.0.3
info: { title: Auth, version: "1" }
paths:
  /me:
    get:
      operationId: getMe
      summary: Get me
      parameters:
        - in: header
          name: Authorization
          required: true
          schema: { type: string, enum: ["Bearer x"] }
      responses:
        "200": { description: Me }
`;
  expect(
    generate("test", { ...config, headers: ["Authorization"] }, auth, date)
      .leftOut,
  ).toContainEqual({ method: "GET", path: "/me" });
  const twice = generate(
    "test",
    config,
    [source, source.replace("Gets a thing", "Fetch a thing")],
    date,
  );
  expect(
    twice.leftOut.some(
      ({ method, path }) => method === "GET" && path === "/things/{id}",
    ),
  ).toBe(true);
  expect(
    twice.calls.some(
      ({ method, path }) => method === "GET" && path === "/things/{id}",
    ),
  ).toBe(false);
  const first = generate("test", config, source, date);
  const headed = source.replace('enum: ["1"]', 'enum: ["2"]');
  const next = generate("test", config, headed, date, {
    previous: first,
    update: true,
  });
  expect(next.calls.find(({ path }) => path === "/reports/fixed")?.since).toBe(
    2,
  );
  const defaults = `
openapi: 3.0.3
info: { title: Default, version: "1" }
paths:
  /reports/default:
    get:
      operationId: getDefaultReport
      summary: Get a default report
      parameters:
        - in: header
          name: X-Api-Version
          required: true
          schema: { type: string, default: "1" }
      responses:
        "200": { description: A report }
  /empty:
    post:
      operationId: sendEmpty
      summary: Send empty
      requestBody:
        required: true
      responses:
        "200": { description: Done }
`;
  const unsure = generate("test", config, defaults, date);
  expect(unsure.leftOut).toContainEqual({
    method: "GET",
    path: "/reports/default",
  });
  expect(unsure.leftOut).toContainEqual({ method: "POST", path: "/empty" });
});

test("a preview uses only a GET that became a call", async () => {
  const yaml = `
openapi: 3.0.3
info: { title: Preview, version: "1" }
paths:
  /vault/{id}:
    parameters:
      - in: path
        name: id
        required: true
        schema: { type: string }
    get:
      operationId: getVaultToken
      summary: Get a vault token
      responses:
        "200": { description: A key }
    patch:
      operationId: changeVault
      summary: Change a vault
      responses:
        "200": { description: Done }
`;
  const made = generate("test", config, yaml, date);
  const call = made.calls.find(({ method }) => method === "PATCH");
  if (!call) throw new Error("Missing vault write.");
  expect(call.before).toBeUndefined();
  expect(made.leftOut).toContainEqual({
    method: "GET",
    path: "/vault/{id}",
  });
  let sent = false;
  const { apiTool } = await import("@agent-tools/api-tools");
  const tool = apiTool(
    {
      ...made,
      config,
      update: 1,
      async send() {
        sent = true;
        return { response: Response.json({ ok: true }) };
      },
    },
    "Test",
    call,
  );
  if (!tool.describe) throw new Error("Missing describe.");
  await tool.describe(
    { id: "one", confirm: true },
    {
      userId: "test",
      keys: {
        async read() {
          return {};
        },
      },
    },
  );
  expect(sent).toBe(false);
});

test("a GET that changes something is a write, and oddReads lists the rest", () => {
  const yaml = `
openapi: 3.0.3
info: { title: Odd, version: "1" }
paths:
  /browser/close/{id}:
    parameters:
      - in: path
        name: id
        required: true
        schema: { type: string }
    get:
      operationId: closeTarget
      summary: Close a browser target
      responses:
        "200": { description: Closed }
  /pagerduty/connect/{id}:
    parameters:
      - in: path
        name: id
        required: true
        schema: { type: string }
    get:
      operationId: connectPager
      summary: Connect PagerDuty
      responses:
        "200": { description: Connected }
  /sbom/generate-report:
    get:
      operationId: generateSbom
      summary: Generates a report
      responses:
        "200": { description: Started }
  /old:
    get:
      operationId: deleteOld
      summary: "Deprecated: Delete old"
      responses:
        "200": { description: Gone }
  /notes:
    get:
      operationId: releaseNotes
      summary: Release notes
      responses:
        "200": { description: Notes }
  /look:
    get:
      operationId: lookAround
      summary: Look around
      responses:
        "200": { description: Seen }
  /keep:
    get:
      operationId: keepThing
      summary: Keep a thing
      responses:
        "200": { description: Kept }
`;
  const made = generate("test", config, yaml, date);
  expect(
    made.calls.find(({ path }) => path === "/browser/close/{id}")?.effect,
  ).not.toBe("read");
  expect(
    made.calls.find(({ path }) => path === "/pagerduty/connect/{id}")?.effect,
  ).not.toBe("read");
  expect(
    made.calls.find(({ path }) => path === "/sbom/generate-report")?.effect,
  ).not.toBe("read");
  expect(made.calls.find(({ path }) => path === "/old")?.effect).not.toBe(
    "read",
  );
  expect(made.calls.find(({ path }) => path === "/notes")?.effect).not.toBe(
    "read",
  );
  expect(made.oddReads).toEqual(["GET /keep", "GET /look"]);
  const named = generate(
    "test",
    {
      ...config,
      writeGets: [
        { method: "GET", path: "/keep", reason: "it stores the thing" },
      ],
    },
    yaml,
    date,
  );
  expect(named.calls.find(({ path }) => path === "/keep")?.effect).not.toBe(
    "read",
  );
  expect(() =>
    generate(
      "test",
      {
        ...config,
        writeGets: [{ method: "GET", path: "/missing", reason: "gone" }],
      },
      yaml,
      date,
    ),
  ).toThrow("No call");
});

test("a preview does not take the write's fixed header", async () => {
  const yaml = `
openapi: 3.0.3
info: { title: Header, version: "1" }
paths:
  /reports/{id}:
    parameters:
      - in: path
        name: id
        required: true
        schema: { type: string }
    get:
      operationId: getReport
      summary: Get a report
      responses:
        "200": { description: A report }
    patch:
      operationId: changeReport
      summary: Change a report
      parameters:
        - in: header
          name: X-Api-Version
          required: true
          schema: { type: string, enum: ["1"] }
      responses:
        "200": { description: Done }
`;
  const made = generate("test", config, yaml, date);
  const call = made.calls.find(({ method }) => method === "PATCH");
  if (!call) throw new Error("Missing report write.");
  expect(call.headers).toEqual({ "X-Api-Version": "1" });
  expect(call.before?.headers).toBeUndefined();
  let sent: { headers?: Readonly<Record<string, string>> } | undefined;
  const { apiTool } = await import("@agent-tools/api-tools");
  const tool = apiTool(
    {
      ...made,
      config,
      update: 1,
      async send(request) {
        sent = request;
        return { response: Response.json({ ok: true }) };
      },
    },
    "Test",
    call,
  );
  if (!tool.describe) throw new Error("Missing describe.");
  await tool.describe(
    { id: "one", confirm: true },
    {
      userId: "test",
      keys: {
        async read() {
          return {};
        },
      },
    },
  );
  expect(sent?.headers).toBeUndefined();
});

test("an unsuffixed path encodes value colons and rejects alternate verbs", async () => {
  const yaml = `
openapi: 3.0.3
info: { title: Emoji, version: "1" }
paths:
  /reactions/{name}:
    parameters:
      - in: path
        name: name
        required: true
        schema: { type: string }
    get:
      operationId: getReaction
      summary: Get a reaction
      responses:
        "200": { description: A reaction }
  /reactions/{name}:token:
    get:
      operationId: getReactionToken
      summary: Get a reaction token
      parameters:
        - in: path
          name: name
          required: true
          schema: { type: string }
      responses:
        "200": { description: A token }
`;
  const made = {
    ...generate("test", config, yaml, date),
    config,
    update: 1,
    async send(request: { path: string }) {
      return { response: Response.json({ path: request.path }) };
    },
  };
  const call = made.calls[0];
  if (!call) throw new Error("Missing reaction call.");
  const { apiTool } = await import("@agent-tools/api-tools");
  const tool = apiTool(made, "Test", call);
  const context = {
    userId: "test",
    keys: {
      async read() {
        return {};
      },
    },
  };
  for (const name of ["wave:12", "wave%3A12"])
    expect(await tool.run({ name }, context)).toEqual({
      path: "/reactions/wave%3A12",
    });
  for (const name of ["wave:token", "wave%3Atoken"])
    await expect(tool.run({ name }, context)).rejects.toMatchObject({
      code: "invalid_input",
    });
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

test("a POST that can run free text is a Write unless readPosts names a safe one", () => {
  const yaml = `
openapi: 3.0.3
info: { title: Query, version: "1" }
paths:
  /d1/database/{id}/query:
    parameters:
      - in: path
        name: id
        required: true
        schema: { type: string }
    post:
      operationId: queryDatabase
      summary: Query a database
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                sql: { type: string }
              required: [sql]
      responses:
        "200": { description: Rows }
  /metrics/search:
    post:
      operationId: searchMetrics
      summary: Search metrics
      responses:
        "200": { description: Found }
  /sql/validate:
    post:
      operationId: validateSql
      summary: Validate SQL
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                sql: { type: string }
              required: [sql]
      responses:
        "200": { description: Fine }
  /docs/link:
    get:
      operationId: getLinkedDoc
      summary: Get a linked doc
      description: "See [Spotify ID](/documentation/ids) and<br/>_range_start_ for <token>."
      responses:
        "200": { description: A doc }
`;
  const made = generate("test", config, yaml, date);
  expect(
    made.calls.find(({ path }) => path === "/d1/database/{id}/query")?.effect,
  ).not.toBe("read");
  expect(
    made.calls.find(({ path }) => path === "/sql/validate")?.effect,
  ).not.toBe("read");
  expect(
    made.calls.find(({ path }) => path === "/docs/link")?.description,
  ).toBe("See Spotify ID and range_start for <token>.");
  expect(
    made.calls.find(({ path }) => path === "/metrics/search")?.effect,
  ).toBe("read");
  expect(() =>
    generate(
      "test",
      {
        ...config,
        readPosts: [
          {
            method: "POST",
            path: "/d1/database/{id}/query",
            reason: "only looks",
          },
        ],
      },
      yaml,
      date,
    ),
  ).toThrow("runs free text");
});

test("a preview can use a GET that a tool of ours already makes", () => {
  const yaml = `
openapi: 3.0.3
info: { title: Preview, version: "1" }
paths:
  /ours:
    get:
      operationId: getOurs
      summary: Get ours
      responses:
        "200": { description: Ours }
    patch:
      operationId: changeOurs
      summary: Change ours
      responses:
        "200": { description: Done }
  /login:
    get:
      operationId: getLogin
      summary: Get login
      responses:
        "200": { description: Login }
    patch:
      operationId: changeLogin
      summary: Change login
      responses:
        "200": { description: Done }
  /token:
    get:
      operationId: getToken
      summary: Get a token
      responses:
        "200":
          description: A key
          content:
            application/json:
              schema: { type: object, properties: { result: { type: string } } }
    patch:
      operationId: changeToken
      summary: Change a token
      responses:
        "200": { description: Done }
`;
  const made = generate(
    "test",
    {
      ...config,
      never: (route) =>
        route.method === "GET" && route.path === "/login"
          ? "sign-in"
          : config.never(route),
    },
    yaml,
    date,
  );
  expect(
    made.calls.find(
      ({ method, path }) => method === "PATCH" && path === "/ours",
    )?.before,
  ).toBeDefined();
  expect(
    made.calls.find(
      ({ method, path }) => method === "PATCH" && path === "/login",
    )?.before,
  ).toBeUndefined();
  expect(
    made.calls.find(
      ({ method, path }) => method === "PATCH" && path === "/token",
    )?.before,
  ).toBeUndefined();
});
