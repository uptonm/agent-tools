import { ToolError, type ToolErrorCode } from "@agent-tools/internal";
import { z } from "zod";

/**
 * T3 Code said no before it did anything. That's about this one try: when an
 * earlier one got lost, it says nothing about that.
 */
export class Refused extends ToolError {}

/** Something was sent, and nobody knows whether T3 Code did it. */
export class NotSure extends ToolError {
  constructor() {
    super(
      "upstream",
      "T3 Code's answer got lost, so nobody knows whether this was done. Look in T3 Code before you try again.",
    );
  }
}

const NO_CHOICE =
  "T3 Code can't use this agent or model right now. Pick another one, or look at it in T3 Code's settings.";
const TOO_MUCH_ACCESS =
  "This needs more access in T3 Code than was picked for it. Do it in T3 Code itself.";
const NO_THREAD = "T3 Code has no such thread, or not any more.";

/**
 * T3 Code's refusals in our own words. It sends a code with a sentence, and
 * that sentence stays out: what answers at an address that somebody typed in
 * could say anything. `orchestration_error` isn't here, because it can also
 * come after T3 Code has done something.
 * https://github.com/pingdotgg/t3code/blob/main/packages/contracts/src/orchestratorMcp.ts
 */
const REFUSALS: Readonly<Record<string, readonly [ToolErrorCode, string]>> = {
  capability_denied: [
    "not_allowed",
    "T3 Code doesn't allow this with the access that Agent Tools got there.",
  ],
  runtime_mode_escalation_denied: ["not_allowed", TOO_MUCH_ACCESS],
  interaction_mode_escalation_denied: ["not_allowed", TOO_MUCH_ACCESS],
  provider_unavailable: ["upstream", NO_CHOICE],
  model_unavailable: ["invalid_input", NO_CHOICE],
  thread_not_found: ["not_found", NO_THREAD],
  run_not_found: ["not_found", NO_THREAD],
  thread_not_sendable: [
    "not_allowed",
    "This thread can't get a message right now. Open it in T3 Code to see why.",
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
  const known = Object.hasOwn(REFUSALS, code) && REFUSALS[code];
  return known
    ? new Refused(...known)
    : new ToolError("upstream", "T3 Code couldn't do this.");
}

/** For a request that this T3 Code doesn't know, or not in this form. */
export const notUnderstood = () =>
  new Refused(
    "upstream",
    "This T3 Code doesn't know what Agent Tools asked for, so it did nothing. One of the two needs an update.",
  );

/** For a token that T3 Code doesn't take, or no longer. */
export const signInEnded = () =>
  new Refused(
    "unauthorized",
    "The sign-in at T3 Code has ended. Connect it again on the Connectors page.",
  );
