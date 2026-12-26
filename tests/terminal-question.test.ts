import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  setSystemTime,
  test,
} from "bun:test";
import type { ToolResult } from "@agent-tools/internal";
import type { Pool } from "pg";
import type { MachineCaller } from "../apps/mcp/auth/caller";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import "./fake-google";
import { sent, servers } from "./fake-google-servers";
import { accessTo, GOOGLE_CLIENT } from "./fake-google-sign-in";

/** A service's own question, from the call to the answer of whoever runs the CLI. On a real Postgres. */

const SEND = "google_gmail_send_message";
const MAIL = {
  to: "ann@example.com",
  subject: "Tonight",
  body: "My private words",
  confirm: true,
};

let database: Pool;
let stop: () => Promise<void>;
let app: Awaited<ReturnType<typeof loadApp>>;
let machine: MachineCaller;
let otherMachine: MachineCaller;

/** After the settings are in place. */
async function loadApp() {
  const { callTool } = await import("../apps/mcp/calls/call-tool");
  const { saveConnection } = await import("../apps/mcp/db/connections");
  return { callTool, saveConnection };
}

async function addMachine(name: string): Promise<MachineCaller> {
  const { rows } = await database.query(
    "insert into machines (user_id, name, system, token_hash) values ($1, $2, 'linux', $2) returning id",
    [OWNER, name],
  );
  return { kind: "machine", userId: OWNER, machineId: rows[0].id };
}

const connect = () =>
  app.saveConnection(OWNER, "google", { accessToken: accessTo() });

beforeAll(async () => {
  ({ database, stop } = await startInProcess());
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: GOOGLE_CLIENT.clientId,
    GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT.clientSecret,
  });
  app = await loadApp();
  machine = await addMachine("laptop");
  otherMachine = await addMachine("desktop");
}, 60_000);

afterAll(() => stop());

beforeEach(async () => {
  await connect();
  servers.asks.add("send_message");
});

afterEach(() => {
  setSystemTime();
  const faults = [...servers.faults];
  servers.reset();
  // Such as a no that was sent to Google.
  expect(faults).toEqual([]);
});

const call = (
  answered?: { ticket: string; choice: string },
  input: object = MAIL,
  caller = machine,
) => app.callTool(caller, "cli", SEND, input, answered);

const errorOf = (result: ToolResult) => {
  if (result.ok) throw new Error("It worked.");
  return result.error;
};

async function ask() {
  const { question } = errorOf(await call());
  if (!question) throw new Error("No question came back.");
  return question;
}

test("the question comes back, and the owner's yes sends the mail once", async () => {
  const before = sent.length;
  const error = errorOf(await call());
  expect(error).toMatchObject({
    code: "approval_required",
    question: {
      from: "Gmail",
      title: "Allow Agent Tools to do this?",
      message: "Agent Tools wants to use send_message.",
      choices: [
        { value: "ALLOW_ONCE", label: "Allow once", isNo: false },
        {
          value: "ALLOW_TOOL_ALWAYS",
          label: "Always allow this tool",
          isNo: false,
        },
        { value: "DENY_ONCE", label: "Don't allow", isNo: true },
      ],
    },
  });
  expect(sent).toHaveLength(before);
  const ticket = error.question?.ticket ?? "";
  expect(Buffer.from(ticket, "base64").toString("latin1")).not.toContain(
    "ALLOW",
  );
  expect(await call({ ticket, choice: "ALLOW_ONCE" })).toMatchObject({
    ok: true,
  });
  expect(sent).toHaveLength(before + 1);

  const { rows } = await database.query(
    "select error_code, input::text from activity where tool = $1 order by created_at desc limit 2",
    [SEND],
  );
  expect(rows.map(({ error_code }) => error_code).sort()).toEqual([
    "approval_required",
    null,
  ]);
  for (const { input } of rows) expect(input).not.toContain("private words");
});

test("an answer counts for nothing but the call that it's about", async () => {
  const before = sent.length;
  const { ticket } = await ask();
  const yes = { ticket, choice: "ALLOW_ONCE" };
  // Use a different base64 value even when the original starts with "/".
  const changedTicket = (ticket.startsWith("A") ? "B" : "A") + ticket.slice(1);
  const refused = [
    // Something else, or by somebody else.
    await call(yes, { ...MAIL, body: "Send money" }),
    await call(yes, { ...MAIL, to: "eve@example.com" }),
    await call(yes, MAIL, otherMachine),
    await app.callTool(machine, "cli", "google_gmail_reply", MAIL, yes),
    // Not an answer that was offered, or not a ticket.
    await call({ ticket, choice: "DENY_ONCE" }),
    await call({ ticket, choice: "ALLOW_EVERYTHING" }),
    await call({ ...yes, ticket: changedTicket }),
    await call({ ticket: "", choice: "ALLOW_ONCE" }),
  ];
  expect(refused.map((result) => errorOf(result).code)).toEqual(
    refused.map(() => "invalid_input"),
  );
  // Another account could be behind it now.
  await connect();
  expect(errorOf(await call(yes)).message).toContain("the connection changed");
  expect(sent).toHaveLength(before);
});

test("an answer after five minutes comes too late", async () => {
  const before = sent.length;
  const { ticket } = await ask();
  setSystemTime(Date.now() + 5 * 60_000 + 1_000);
  const late = errorOf(await call({ ticket, choice: "ALLOW_ONCE" }));
  expect(late.code).toBe("approval_required");
  expect(late.message).toContain("nothing was changed");
  expect(sent).toHaveLength(before);
});

test("without confirm, nobody is asked anything", async () => {
  const { confirm: _, ...unsure } = MAIL;
  const { code, question } = errorOf(await call(undefined, unsure));
  expect(code).toBe("confirmation_required");
  expect(question).toBeUndefined();
});

test("over MCP there's nobody to ask, so the call stops and nothing can answer", async () => {
  const before = sent.length;
  const { ticket } = await ask();
  const yes = { ticket, choice: "ALLOW_ONCE" };
  for (const answered of [undefined, yes]) {
    const result = await app.callTool(machine, "mcp", SEND, MAIL, answered);
    expect(errorOf(result)).toEqual({
      code: "approval_required",
      message:
        "Gmail wants the owner to confirm this, and nobody could ask them here. Nothing was changed.",
      preview: undefined,
    });
  }
  expect(sent).toHaveLength(before);
});
