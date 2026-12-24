import { createInterface } from "node:readline";
import { type TerminalQuestion, ToolError } from "@agent-tools/internal";

/**
 * Without what a terminal would act on, or what nobody sees. A wide gap is
 * marked, because it could push words onto a line without our mark.
 */
const plain = (text: string) =>
  text
    .replace(
      /[[\p{C}\p{Default_Ignorable_Code_Point}\p{Zl}\p{Zp}\u2800]--[\n\t]]/gv,
      "",
    )
    .replace(/[\p{Zs}\t]{20,}/gu, ({ length }) => ` [${length} spaces] `)
    .replaceAll("\t", " ");
const oneLine = (text: string) => plain(text).replaceAll("\n", " ");

/** Marks each line, so that quoted text can't pass for ours. */
const quoted = (text: string) =>
  plain(text)
    .split("\n")
    .map((line) => `  | ${line}`.trimEnd())
    .join("\n");

/** What somebody types. Empty when they leave. */
function readLine(prompt: string): Promise<string> {
  const terminal = createInterface({
    input: process.stdin,
    output: process.stderr,
  });
  return new Promise((resolve) => {
    terminal.once("close", () => resolve(""));
    terminal.question(prompt, (line) => {
      resolve(line);
      terminal.close();
    });
  });
}

/**
 * Asks the person at the terminal what a service wants to know from the owner,
 * and returns the value of their yes. Throws when they don't give one, and when
 * nobody is there. A program with a terminal of its own could still answer, and nothing here can tell.
 */
export async function askPerson({
  from,
  title,
  message,
  choices,
}: Omit<TerminalQuestion, "ticket">): Promise<string> {
  const service = oneLine(from);
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new ToolError(
      "approval_required",
      `${service} wants the owner to confirm this, and nobody is at a terminal here. Nothing was changed. Only the owner can go on: they run the same command in a terminal, and answer there.`,
    );
  }
  console.error(
    [
      `${service} asks before it does this:`,
      quoted([title, message].filter(Boolean).join("\n\n")),
      "",
      ...choices.map(({ label }, index) => `  ${index + 1}. ${oneLine(label)}`),
      "",
    ].join("\n"),
  );
  const typed = await readLine("Type a number, or press Enter to stop: ");
  const choice = choices.find((_, index) => typed.trim() === `${index + 1}`);
  if (choice && !choice.isNo) return choice.value;
  throw new ToolError(
    "not_allowed",
    "You didn't allow it, so nothing was changed.",
  );
}
