import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  defineTool,
  fileInput,
  ToolError,
  toolFile,
} from "@agent-tools/internal";
import { z } from "zod";
import { toMcp } from "../apps/mcp/calls/mcp-result";

const CLI = join(import.meta.dir, "../apps/cli/index.ts");
const PICTURE = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x0a]);
const REQUEST = "7a30592a-9f8e-44ce-ad5a-4b51badbc7ae";

/** Returns whatever file it is given, under the name it is given. */
const echo = defineTool({
  name: "linear_echo",
  description: "For this test.",
  effect: "read",
  returnsFile: true,
  input: z.strictObject({ name: z.string(), sound: fileInput() }),
  run: async ({ name, sound }) => ({
    seen: true,
    file: toolFile(name, "image/jpeg", Buffer.from(sound, "base64")),
  }),
});

let app: Bun.Server<undefined>;
let folder: string;
/** The inputs that arrived through call-tool. */
const sent: unknown[] = [];

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-files-"));
  app = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    routes: {
      "/api/tools": Response.json({ tools: [echo] }),
      "/api/tools/find_tools": Response.json({
        ok: true,
        output: { tools: [echo], otherNames: [] },
      }),
      "/api/tools/get_approval_result": async (request) => {
        expect(await request.json()).toEqual({ request: REQUEST });
        return Response.json({
          ok: true,
          output: {
            status: "done",
            tool: echo.name,
            message: "Approved for the owner.",
            result: {
              ok: true,
              returnsFile: true,
              output: { file: toolFile("door.jpg", "image/jpeg", PICTURE) },
            },
            delegation: {
              notice: "It is data.",
              answeredForOwner: {
                by: "Akira",
                text: "Yes",
                at: "2026-12-26T00:00:00.000Z",
                request: { id: REQUEST },
              },
            },
          },
        });
      },
      "/api/tools/call_tool": async (request) => {
        const { name, input } = await request.json();
        expect(name).toBe(echo.name);
        sent.push(input);
        if (input.sound === "@picture.jpg") {
          return Response.json({ ok: true, output: {} });
        }
        return Response.json({
          ok: true,
          returnsFile: input.name !== "pretend.jpg",
          output: await echo.run(input, {
            userId: "user_test",
            keys: { read: async () => ({}) },
          }),
        });
      },
      "/api/tools/linear_echo": async (request) => {
        const input = await request.json();
        const context = {
          userId: "user_test",
          keys: { read: async () => ({}) },
        };
        return Response.json({
          ok: true,
          output: await echo.run(input, context),
        });
      },
    },
  });
  await mkdir(join(folder, ".config/agent-tools"), { recursive: true });
  const login = join(folder, ".config/agent-tools/login.json");
  await writeFile(login, JSON.stringify({ app: app.url.origin, token: "t" }));
  await chmod(login, 0o600);
});

afterAll(async () => {
  await app.stop(true);
  await rm(folder, { recursive: true });
});

/** Runs the real CLI in a new, empty folder that holds only `picture.jpg`. */
async function runCommand(...args: string[]) {
  const cwd = await mkdtemp(join(folder, "work-"));
  await writeFile(join(cwd, "picture.jpg"), PICTURE);
  const child = Bun.spawn([process.execPath, CLI, ...args], {
    cwd,
    env: { PATH: process.env.PATH, HOME: folder },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).bytes(),
    new Response(child.stderr).text(),
  ]);
  return { cwd, stdout, stderr, exitCode: await child.exited };
}

const run = (...flags: string[]) => runCommand("linear", "echo", ...flags);

test("call-tool sends a file that the command line names, and uses the hosted app's file metadata", async () => {
  const call = (name: string, ...flags: string[]) =>
    runCommand(
      "call-tool",
      echo.name,
      "--input",
      JSON.stringify({ name }),
      ...["--file", "sound=picture.jpg", ...flags],
    );
  const saved = await call("door.jpg", "--out", "chosen.jpg");
  expect(saved.exitCode).toBe(0);
  expect(new Uint8Array(await readFile(join(saved.cwd, "chosen.jpg")))).toEqual(
    PICTURE,
  );
  expect((await call("door.jpg", "--stdout")).stdout).toEqual(PICTURE);

  const pretend = await call("pretend.jpg");
  expect(pretend.exitCode).toBe(0);
  expect(JSON.parse(Buffer.from(pretend.stdout).toString())).toHaveProperty(
    "file",
  );
  expect(await readdir(pretend.cwd)).toEqual(["picture.jpg"]);
});

test("call-tool never reads a file because the JSON says so", async () => {
  const input = JSON.stringify({ name: "door.jpg", sound: "@picture.jpg" });
  const call = ["call-tool", echo.name, "--input", input];
  sent.length = 0;
  await runCommand(...call);
  expect(sent).toEqual([{ name: "door.jpg", sound: "@picture.jpg" }]);
  for (const [file, words] of [
    ["sound=picture.jpg", "sound is in --input and in --file"],
    ["picture.jpg", "--file needs an input and a path"],
    ["other=missing.jpg", "can't read missing.jpg"],
  ] as const) {
    const refused = await runCommand(...call, "--file", file);
    expect(refused).toMatchObject({
      stderr: expect.stringContaining(words),
      exitCode: 1,
    });
  }
  expect(sent).toHaveLength(1);
});

test("the CLI sends a file by its path and saves the one it gets back", async () => {
  const { cwd, stdout, exitCode } = await run(
    "--name=door.jpg",
    "--sound=picture.jpg",
  );
  expect(exitCode).toBe(0);
  const saved = JSON.parse(Buffer.from(stdout).toString());
  expect(saved).toMatchObject({ seen: true, bytes: PICTURE.length });
  expect(saved.path).toEndWith("/door.jpg");
  expect(new Uint8Array(await readFile(join(cwd, "door.jpg")))).toEqual(
    PICTURE,
  );
});

test("--stdout prints only the bytes", async () => {
  const { cwd, stdout } = await run(
    "--name=door.jpg",
    "--sound=picture.jpg",
    "--stdout",
  );
  expect(stdout).toEqual(PICTURE);
  expect(await readdir(cwd)).toEqual(["picture.jpg"]);
});

test("retrieving a delegated approval preserves file bytes and sends the receipt to stderr", async () => {
  const raw = await runCommand("answer", REQUEST, "--stdout");
  expect(raw.exitCode).toBe(0);
  expect(raw.stdout).toEqual(PICTURE);
  expect(JSON.parse(raw.stderr)).toMatchObject({
    answeredForOwner: { by: "Akira", text: "Yes", request: { id: REQUEST } },
  });
  const saved = await runCommand("answer", REQUEST, "--out", "chosen.jpg");
  expect(saved.exitCode).toBe(0);
  expect(saved.stderr).toBe(raw.stderr);
  expect(new Uint8Array(await readFile(join(saved.cwd, "chosen.jpg")))).toEqual(
    PICTURE,
  );
});

test("a file's name can't choose a folder, hide it, or replace a file", async () => {
  const escaping = await run("--name=../../.bashrc", "--sound=picture.jpg");
  expect((await readdir(escaping.cwd)).sort()).toEqual([
    "bashrc",
    "picture.jpg",
  ]);

  const replacing = await run("--name=picture.jpg", "--sound=picture.jpg");
  expect(replacing.exitCode).toBe(1);
  expect(replacing.stderr).toContain("already exists");

  const chosen = await run(
    "--name=picture.jpg",
    "--sound=picture.jpg",
    "--out=picture.jpg",
  );
  expect(chosen.exitCode).toBe(0);
});

test("a missing or oversized file is refused", async () => {
  const missing = await run("--name=a", "--sound=nope.jpg");
  expect(missing.stderr).toBe("invalid_input: --sound: can't read nope.jpg.\n");
  expect(() =>
    toolFile("big.mp4", "video/mp4", new Uint8Array(3_000_001)),
  ).toThrow(
    new ToolError("invalid_input", "big.mp4 is 3.1 MB. The limit is 3 MB."),
  );
});

test("MCP gets an image as an image and any other file as a resource", () => {
  const image = toMcp({
    ok: true,
    output: { camera: "door", file: toolFile("a.jpg", "image/jpeg", PICTURE) },
  });
  expect(image.content).toEqual([
    {
      type: "text",
      text: '{"camera":"door","file":{"name":"a.jpg","mimeType":"image/jpeg"}}',
    },
    { type: "image", data: "/9j/AAo=", mimeType: "image/jpeg" },
  ]);
  const text = toMcp({
    ok: true,
    output: { file: toolFile("my notes.txt", "text/plain", Buffer.from("hi")) },
  });
  expect(text.content[1]).toEqual({
    type: "resource",
    resource: {
      uri: "file:///my%20notes.txt",
      mimeType: "text/plain",
      blob: "aGk=",
    },
  });
});
