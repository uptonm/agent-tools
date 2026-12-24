import type { PasswordSignIn, Values } from "@agent-tools/internal";
import { signInFields } from "./connect";
import { renew, signIn, signInWithCode } from "./session";

const deviceOf = (settings: Values) => ({
  ...signInFields(settings),
  label: "Beszel",
});

/** A hub has no page to approve access on, and no keys of its own. */
export const connection: PasswordSignIn = {
  kind: "password",
  oldFields: ["email", "password"],
  asks: {
    email: {
      label: "email",
      kind: "setting",
      required: true,
      help: "Of the Beszel user you see your systems and alerts with.",
    },
    password: {
      label: "password",
      kind: "secret",
      required: true,
      help: "That user's password.",
    },
  },
  code: {
    label: "code",
    kind: "setting",
    required: true,
    help: "Beszel just sent it to your email. It only works for a few minutes.",
  },
  ends: "It lasts until you change your password, or until Home Connection was off for some days.",
  signIn(
    settings,
    { email = "", password = "", code, mfaId = "", otpId = "" },
  ) {
    const device = deviceOf(settings);
    return code === undefined
      ? signIn(device, { email, password })
      : signInWithCode(device, { code, mfaId, otpId });
  },
  refresh: ({ settings }, token) => renew(deviceOf(settings), token),
};
