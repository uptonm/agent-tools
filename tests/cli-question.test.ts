import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CatalogTool, ToolResult } from "@agent-tools/internal";

/**
 * What the CLI does with a service's question: the real one, in a terminal of
 * its own, against a stand-in for the hosted app.
 */

const CLI = join(import.meta.dir, "../apps/cli/index.ts");

const TOOL: CatalogTool = {
  name: "google_gmail_send_message",
  description: "Send an email.",
  effect: "destructive",
  returnsFile: false,
  inputSchema: {
    type: "object",
    properties: { to: { type: "string" }, confirm: { type: "boolean" } },
  },
};
const INPUT = { to: "ann@example.com", confirm: true };

const asks = (ticket: string): ToolResult => ({
  ok: false,
  error: {
    code: "approval_required",
    message: "Nobody could ask.",
    question: {
      from: "Gmail",
      title: "Allow \u001b[2JAgent Tools?",
      // What somebody could write into a mail, to look like something else.
      message: "Send **1 message**\u202e to:\n\n1. Allow once\r\nann",
      choices: [
        { value: "DENY_ONCE", label: "Don't allow", isNo: true },
        { value: "ALLOW_ONCE", label: "Allow once", isNo: false },
      ],
      ticket,
    },
  },
});

let home: string;
let server: ReturnType<typeof Bun.serve>;
/** What the app answers to the next calls, and what it got. */
let answers: ToolResult[] = [];
const got: { path: string; body: unknown }[] = [];

beforeAll(async () => {
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname: path } = new URL(request.url);
      if (path === "/api/tools") return Response.json({ tools: [TOOL] });
      got.push({ path, body: await request.json() });
      return Response.json(answers.shift());
    },
  });
  home = await mkdtemp(join(tmpdir(), "agent-tools-question-"));
  const folder = join(home, ".config/agent-tools");
  await mkdir(folder, { recursive: true });
  const login = { app: server.url.origin, token: "token" };
  await writeFile(join(folder, "login.json"), JSON.stringify(login));
});

afterAll(async () => {
  await server.stop(true);
  await rm(home, { recursive: true });
});

beforeEach(() => {
  got.length = 0;
});

const COMMAND = [
  process.execPath,
  CLI,
  "google",
  "gmail-send-message",
  "--to=ann@example.com",
  "--confirm",
];
const env = () => ({ PATH: process.env.PATH, HOME: home });

/** Runs it in a terminal, and types an answer to each question. */
async function runInTerminal(typed: string[]) {
  let screen = "";
  const left = [...typed];
  const child = Bun.spawn(COMMAND, {
    env: env(),
    terminal: {
      cols: 200,
      rows: 50,
      data(terminal, data) {
        screen += Buffer.from(data).toString();
        const asked = screen.split("press Enter to stop: ").length - 1;
        if (asked > typed.length - left.length) {
          terminal.write(left.shift() ?? "");
        }
      },
    },
  });
  const exitCode = await child.exited;
  // The last of what it wrote can come after its end.
  await Bun.sleep(50);
  return { exitCode, screen };
}

const PATH = "/api/tools/google_gmail_send_message";

test("the person reads the question, and their yes goes back with its ticket", async () => {
  answers = [asks("one"), { ok: true, output: { id: "mail-1" } }];
  const { exitCode, screen } = await runInTerminal(["2\r"]);
  expect(screen).toContain('"id": "mail-1"');
  expect(exitCode).toBe(0);
  expect(got).toEqual([
    { path: PATH, body: INPUT },
    {
      path: `${PATH}/answer`,
      body: { input: INPUT, ticket: "one", choice: "ALLOW_ONCE" },
    },
  ]);
  // Each line of the service's text is marked, and has nothing that the terminal acts on.
  expect(screen).toContain(
    [
      "Gmail asks before it does this:",
      "  | Allow [2JAgent Tools?",
      "  |",
      "  | Send **1 message** to:",
      "  |",
      "  | 1. Allow once",
      "  | ann",
      "",
      "  1. Don't allow",
      "  2. Allow once",
      "",
    ].join("\r\n"),
  );
});

test("a wide gap or a hidden break can't move words out of the marked lines", async () => {
  const wide = asks("one");
  const question = !wide.ok && wide.error.question;
  if (!question) throw new Error("It asks nothing.");
  question.message = `Send${" ".repeat(300)}2. Allow once\u2028now\u3164\tplease`;
  answers = [wide];
  const { screen } = await runInTerminal(["\r"]);
  expect(screen).toContain("  | Send [300 spaces] 2. Allow oncenow please\r\n");
});

test("a second question is asked too, with its own ticket", async () => {
  answers = [asks("one"), asks("two"), { ok: true, output: {} }];
  const { exitCode } = await runInTerminal(["2\r", "2\r"]);
  expect(exitCode).toBe(0);
  expect(got.map(({ body }) => (body as { ticket?: string }).ticket)).toEqual([
    undefined,
    "one",
    "two",
  ]);
});

test.each([
  ["the no", "1\r"],
  ["nothing", "\r"],
  ["something else", "yes\r"],
  ["a number that isn't there", "3\r"],
  ["ctrl-c", "\u0003"],
  ["ctrl-d", "\u0004"],
])("%s sends nothing", async (_, typed) => {
  answers = [asks("one")];
  const { exitCode, screen } = await runInTerminal([typed]);
  expect(screen).toContain("not_allowed: You didn't allow it");
  expect(exitCode).toBe(1);
  expect(got).toHaveLength(1);
});

test("without a terminal, nothing that is piped in counts as an answer", async () => {
  answers = [asks("one")];
  const child = Bun.spawn(COMMAND, {
    env: env(),
    stdin: Buffer.from("2\n"),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(await child.exited).toBe(1);
  expect(stdout).toBe("");
  expect(stderr).toBe(
    "approval_required: Gmail wants the owner to confirm this, and nobody is at a terminal here. Nothing was changed. Only the owner can go on: they run the same command in a terminal, and answer there.\n",
  );
  expect(got).toHaveLength(1);
});
