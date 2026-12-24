import type { SignInSteps, Values } from "@agent-tools/internal";
import { signInFields } from "./connect";
import { renew, signIn as signInAt, signInWithCode } from "./session";

const deviceOf = (settings: Values) => ({
  ...signInFields(settings),
  label: "Beszel",
});

/** What the machine at home does of signing in. What the page asks for is in connection.ts. */
export const signIn = {
  logIn(settings, { email = "", password = "", code, mfaId = "", otpId = "" }) {
    const device = deviceOf(settings);
    return code === undefined
      ? signInAt(device, { email, password })
      : signInWithCode(device, { code, mfaId, otpId });
  },
  refresh: ({ settings }, token) => renew(deviceOf(settings), token),
} satisfies SignInSteps;
