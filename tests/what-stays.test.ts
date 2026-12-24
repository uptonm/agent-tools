import { expect, test } from "bun:test";
import { ToolError, withWhatStays } from "@agent-tools/internal";

const refused = () =>
  Promise.reject(new ToolError("not_allowed", "Refused.", { preview: "Why" }));

test("a later step that fails says what the ones before it did", async () => {
  await expect(withWhatStays("A is gone.", refused)).rejects.toMatchObject({
    code: "not_allowed",
    message: "Refused. A is gone.",
    preview: "Why",
  });
  expect(await withWhatStays("A is gone.", async () => 1)).toBe(1);
});

test("a first step, and a mistake of our own, stay as they are", async () => {
  await expect(withWhatStays(undefined, refused)).rejects.toMatchObject({
    message: "Refused.",
  });
  const bug = new TypeError("x is undefined");
  const step = () => Promise.reject(bug);
  await expect(withWhatStays("A is gone.", step)).rejects.toBe(bug);
});
