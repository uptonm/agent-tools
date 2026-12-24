import type { PasswordSignIn } from "@agent-tools/internal";
import { logIn } from "./client";
import { signInFields } from "./connect";

/** Uptime Kuma has no page to approve access on, and its own keys only open its metrics. */
export const connection: PasswordSignIn = {
  kind: "password",
  oldFields: ["username", "password"],
  asks: {
    username: {
      label: "username",
      kind: "setting",
      required: true,
      help: "The one you sign in to Uptime Kuma with.",
    },
    password: {
      label: "password",
      kind: "secret",
      required: true,
      help: "That user's password.",
    },
    code: {
      label: "two-factor code",
      kind: "setting",
      required: false,
      help: "Only if this user has two-factor sign-in: the code from their authenticator app.",
    },
  },
  ends: "It lasts until you change your password in Uptime Kuma.",
  without: { fields: ["statusPage"], what: "its public status page" },
  signIn: (settings, { username = "", password = "", code = "" }) =>
    logIn(signInFields(settings), { username, password, code }),
};
