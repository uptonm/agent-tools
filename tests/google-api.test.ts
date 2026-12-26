import { expect, test } from "bun:test";
import { apiTool } from "@agent-tools/api-tools";
import { connectors } from "@agent-tools/catalog";
import type { ToolContext } from "@agent-tools/internal";
import type { ApiCall, ApiRequest } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { accessTo, GOOGLE_CLIENT } from "./fake-google-sign-in";
import { callAs } from "./mcp-caller";

const google = connectors.find(({ service }) => service === "google");
if (!google) throw new Error("Google is missing.");
const generated = await loadApi(google);
if (!generated) throw new Error("Google API tools are missing.");

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

const context: ToolContext = {
  userId: "test",
  keys: {
    async read() {
      return {};
    },
  },
};

const captureRequests = (call: ApiCall) => {
  const sent: ApiRequest[] = [];
  const tool = apiTool(
    {
      ...generated.api,
      async send(request) {
        sent.push(request);
        return { response: Response.json({ ok: true }) };
      },
    },
    "Google",
    call,
  );
  return { tool, sent };
};

test("Sheets clear accepts encoded and literal A1 ranges on its fixed route", async () => {
  const call = callFor(
    "/v4/spreadsheets/{spreadsheetId}/values/{range}:clear",
    "POST",
  );
  const { tool, sent } = captureRequests(call);
  const input = { spreadsheetId: "fixture", confirm: true };
  for (const range of ["A1:B2", "A1%3AB2"])
    await tool.run({ ...input, range }, context);
  for (const range of [
    "A1:append",
    "A1%3Aappend",
    "A1:append:B2",
    "A1%3Aappend%3AB2",
    "A1%253AB2",
  ])
    await expect(tool.run({ ...input, range }, context)).rejects.toMatchObject({
      code: "invalid_input",
    });
  expect(sent.map(({ path }) => path)).toEqual([
    "/v4/spreadsheets/fixture/values/A1%3AB2:clear",
    "/v4/spreadsheets/fixture/values/A1%3AB2:clear",
  ]);
});

test("Calendar ACL rule IDs allow account prefixes and email addresses", async () => {
  const call = callFor("/calendar/v3/calendars/{calendarId}/acl/{ruleId}");
  const { tool, sent } = captureRequests(call);
  await tool.run(
    {
      calendarId: "fixture",
      ruleId: "user:fixture@example.invalid",
    },
    context,
  );
  expect(sent.map(({ path }) => path)).toEqual([
    "/calendar/v3/calendars/fixture/acl/user%3Afixture%40example.invalid",
  ]);
});

test("Gmail warns that vacation replies send mail", () => {
  expect(
    callFor("/gmail/v1/users/{userId}/settings/vacation", "PUT").careful,
  ).toBe("Sends to other people");
});

test("Calendar and Sheets identify clear calls as deletions", () => {
  for (const path of [
    "/calendar/v3/calendars/{calendarId}/clear",
    "/v4/spreadsheets/{spreadsheetId}/values/{range}:clear",
    "/v4/spreadsheets/{spreadsheetId}/values:batchClear",
    "/v4/spreadsheets/{spreadsheetId}/values:batchClearByDataFilter",
  ]) {
    expect(callFor(path, "POST")).toMatchObject({
      effect: "destructive",
      careful: "Deletes",
    });
  }
});

test("Calendar watch sends every validated event type", async () => {
  const call = callFor(
    "/calendar/v3/calendars/{calendarId}/events/watch",
    "POST",
  );
  const { tool, sent } = captureRequests(call);
  const input = { calendarId: "fixture", confirm: true };
  await tool.run(
    { ...input, eventTypes: '["default","outOfOffice"]' },
    context,
  );
  for (const eventTypes of [
    '["default","not-an-event"]',
    '["default",2]',
    '"default"',
  ])
    await expect(
      tool.run({ ...input, eventTypes }, context),
    ).rejects.toMatchObject({ code: "invalid_input" });
  expect(sent.map(({ query }) => query.getAll("eventTypes"))).toEqual([
    ["default", "outOfOffice"],
  ]);
});

test("Google API tools stay Off, then run and hide secrets", async () => {
  const stack = await startInProcess();
  const token = accessTo();
  const original = globalThis.fetch;
  let sends = 0;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host !== "gmail.googleapis.com") return original(input, init);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        `Bearer ${token}`,
      );
      expect(init?.redirect).toBe("manual");
      sends++;
      return Response.json({
        historyId: "2",
        history: [{ id: "1", note: "An invented change" }],
        privateKey: "fixture-only-private",
        conference: {
          pin: "sample-pin",
          accessCode: "sample-code",
          meetingCode: "sample-meeting",
          passcode: "sample-passcode",
          uri: "https://meet.example.invalid/join?pwd=sample-url-value",
        },
        token,
      });
    },
    original,
  );
  process.env.GOOGLE_CLIENT_ID = GOOGLE_CLIENT.clientId;
  process.env.GOOGLE_CLIENT_SECRET = GOOGLE_CLIENT.clientSecret;
  try {
    const app = await import("../apps/mcp/db/agents");
    const { saveConnection } = await import("../apps/mcp/db/connections");
    await saveConnection(OWNER, "google", { accessToken: token });
    const clientId = "google-api-test";
    await app.addAgent(OWNER, {
      clientId,
      name: "Muse",
      returnsTo: "https://agent.example",
    });
    const id = (
      await stack.database.query("select id from agents where client_id = $1", [
        clientId,
      ])
    ).rows[0].id as string;
    await app.allowAgent(OWNER, id, standard());
    await app.setToolList(OWNER, id, "all");
    const caller = async () => {
      const agent = await app.findAgent(OWNER, id);
      if (!agent) throw new Error("Expected the test agent.");
      return agent;
    };

    const history = callFor("/gmail/v1/users/{userId}/history");
    const input = { userId: "me", startHistoryId: "1" };
    expect((await callAs(await caller(), history.name, input)).isError).toBe(
      true,
    );
    expect(sends).toBe(0);

    const allowed = change(
      standard(),
      ...generated.api.config.groups.map(
        ({ name }) =>
          ({
            group: name,
            setting: {
              reads: "allow",
              writes: "allow",
              upTo: generated.api.update,
            },
          }) as const,
      ),
    );
    await app.resetPermissions(OWNER, id, allowed);

    const success = await callAs(await caller(), history.name, input);
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("An invented change");
    expect(success.text).not.toContain("fixture-only-private");
    expect(success.text).not.toContain(token);
    expect(success.text).not.toContain("meet.example.invalid");
    for (const value of [
      "sample-pin",
      "sample-code",
      "sample-meeting",
      "sample-passcode",
      "sample-url-value",
    ])
      expect(success.text).not.toContain(value);
  } finally {
    globalThis.fetch = original;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    await stack.stop();
  }
}, 60_000);

test("Google labels sharing and outbound data and masks mail credentials in approvals", () => {
  const base = "/gmail/v1/users/{userId}";
  for (const [path, method, careful] of [
    [
      `${base}/settings/delegates`,
      "POST",
      "Lets somebody read and send your mail",
    ],
    [`${base}/settings/sendAs`, "POST", "Changes who your mail comes from"],
    [`${base}/messages/batchDelete`, "POST", "Deletes"],
    [`${base}/watch`, "POST", "Sends changes to another address"],
  ] as const)
    expect(callFor(path, method).careful).toBe(careful);
  for (const [path, method, group] of [
    [
      "/drive/v3/files/{fileId}/accessproposals/{proposalId}:resolve",
      "POST",
      "google/drive/sharing",
    ],
    [
      "/drive/v3/files/{fileId}/revisions/{revisionId}",
      "PATCH",
      "google/drive/sharing",
    ],
    [
      "/calendar/v3/calendars/{calendarId}/transferOwnership",
      "POST",
      "google/calendar/sharing",
    ],
  ] as const) {
    const call = callFor(path, method);
    expect(call.group).toBe(group);
    expect(call.careful).toBe("Changes who gets in");
  }
  for (const [path, body, hidden] of [
    [
      `${base}/settings/sendAs`,
      { smtpMsa: { password: "fixture-mail-value" } },
      "fixture-mail-value",
    ],
    [
      `${base}/settings/sendAs/{sendAsEmail}/smimeInfo`,
      { pkcs12: "fixture-smime-value" },
      "fixture-smime-value",
    ],
    [
      "/calendar/v3/calendars/{calendarId}/events/import",
      {
        conferenceData: {
          entryPoints: [
            {
              pin: "fixture-pin-value",
              uri: "https://example.invalid/fixture-pin-value",
            },
          ],
        },
      },
      "fixture-pin-value",
    ],
    [
      "/drive/v3/files/{fileId}/watch",
      { address: "https://example.invalid/fixture-webhook-address" },
      "fixture-webhook-address",
    ],
  ] as const) {
    const { name } = callFor(path, "POST");
    const masked = generated.byName
      .get(name)
      ?.inputForApproval?.("body", JSON.stringify(body));
    expect(masked).toContain("characters");
    expect(masked).not.toContain(hidden);
  }
});
