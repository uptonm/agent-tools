import { ToolError } from "@agent-tools/internal";
import { readLogin, type SavedLogin, signedOut } from "../../saved-login";
import type { Report } from "../report";

/** The user's own sign-in, which every command asks the hosted app with. */
export async function getLogin(): Promise<SavedLogin> {
  const login = await readLogin();
  if (!login) throw new ToolError("signed_out", signedOut());
  return login;
}

/** Whether to go on. Asks only a person: a program says so with --yes. */
export function isAgreed(
  flags: { yes?: boolean | undefined; json?: boolean | undefined },
  report: Report,
): boolean {
  if (flags.yes) return true;
  if (flags.json || !process.stdin.isTTY) {
    throw new ToolError(
      "confirmation_required",
      "Nothing was changed. To do this, run it again with --yes.",
    );
  }
  if (confirm("Go on?")) return true;
  report({
    event: "result",
    result: "nothing-changed",
    text: "Nothing was changed.",
  });
  return false;
}
