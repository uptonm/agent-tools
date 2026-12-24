import type { SignInSteps } from "@agent-tools/internal";
import { logIn } from "./client";
import { signInFields } from "./connect";

/** What the machine at home does of signing in. What the page asks for is in connection.ts. */
export const signIn = {
  logIn: (settings, { username = "", password = "", code = "" }) =>
    logIn(signInFields(settings), { username, password, code }),
} satisfies SignInSteps;
