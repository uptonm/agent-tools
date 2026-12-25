import { ToolError, type ToolErrorCode } from "@agent-tools/internal";
import { z } from "zod";

/**
 * T3 Code's refusals in our own words. It sends a code with a sentence, and
 * that sentence stays out: what answers at an address that somebody typed in
 * could say anything.
 * https://github.com/pingdotgg/t3code/blob/main/packages/contracts/src/orchestratorMcp.ts
 */
const REFUSALS: Readonly<Record<string, readonly [ToolErrorCode, string]>> = {
  capability_denied: [
    "not_allowed",
    "T3 Code doesn't allow this with the access that Agent Tools got there.",
  ],
  thread_not_found: [
    "not_found",
    "T3 Code has no such thread, or not any more.",
  ],
  invalid_request: ["invalid_input", "T3 Code didn't accept this request."],
};

const failureSchema = z.object({ code: z.string() });

/** The first text of an answer that says it's an error. It's JSON with the code in it. */
export function refusalFrom(text: string): ToolError {
  let code = "";
  try {
    code = failureSchema.parse(JSON.parse(text)).code;
  } catch {
    // An error of T3 Code's own comes as a plain sentence.
  }
  const [ours, message] = (Object.hasOwn(REFUSALS, code) && REFUSALS[code]) || [
    "upstream",
    "T3 Code couldn't do this.",
  ];
  return new ToolError(ours, message);
}

/** For a token that T3 Code doesn't take, or no longer. */
export const signInEnded = () =>
  new ToolError(
    "unauthorized",
    "The sign-in at T3 Code has ended. Connect it again on the Connectors page.",
  );
