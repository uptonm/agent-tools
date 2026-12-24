import { expect, test } from "bun:test";
import {
  attempt,
  defineTool,
  describeError,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";

const context: ToolContext = {
  userId: "user_owner",
  keys: { read: async () => ({}) },
};

const asked: string[] = [];
let isDown = false;

const tool = defineTool({
  name: "linear_replace_note",
  description: "",
  effect: "destructive",
  alwaysAsks: false,
  input: z.strictObject({ note: z.string().min(1) }),
  action: ({ note }) => `replace note ${note}`,
  async preview({ note }) {
    asked.push(note);
    if (isDown) throw new ToolError("not_found", "There is no such note.");
    return "Now: private words.";
  },
  run: async ({ note }) => ({ replaced: note }),
});

const run = (input: unknown) => attempt(() => tool.run(input, context), String);

test("the refusal shows the preview next to the message, which is what gets logged", async () => {
  const refused = await run({ note: "a" });
  if (refused.ok) throw new Error("It ran.");
  expect(refused.error).toEqual({
    code: "confirmation_required",
    message:
      "Refusing to replace note a without confirmation. Nothing was changed. Send confirm: true, or --confirm in the CLI.",
    preview: "Now: private words.",
  });
  expect(describeError(refused.error)).toEndWith(
    "--confirm in the CLI.\nNow: private words.",
  );
});

test("a preview only sees good input, and isn't asked for once confirmed", async () => {
  asked.length = 0;
  expect(await run({ note: "" })).toMatchObject({
    error: { code: "invalid_input" },
  });
  expect(await run({ note: "a", confirm: true })).toEqual({
    ok: true,
    output: { replaced: "a" },
  });
  expect(asked).toEqual([]);
});

test("when the preview fails, nothing is changed either", async () => {
  isDown = true;
  expect(await run({ note: "a" })).toEqual({
    ok: false,
    error: { code: "not_found", message: "There is no such note." },
  });
});

test("the check before a call goes to the home box refuses without a preview", () => {
  asked.length = 0;
  expect(() => tool.check({ note: "a" })).toThrow("Refusing to replace note a");
  expect(asked).toEqual([]);
});
