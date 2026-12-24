import { ownAddress } from "./own-address";

/**
 * For CLIs up to v28, which signed in at Clerk. They show nobody's words but
 * those of the sign-in server that this app names. So the app names itself, and
 * says there what to do. Can go once no machine has such a CLI any more.
 */
const path = "/api/cli/sign-in";

export const oldSignIn = () => ({
  issuer: `${ownAddress()}${path}`,
  clientId: "agent-tools",
});

/** What the CLI reads about it first, as RFC 8414 wants it. */
export function oldSignInServer() {
  const { issuer } = oldSignIn();
  return {
    issuer,
    device_authorization_endpoint: issuer,
    token_endpoint: issuer,
  };
}

/** The CLI puts this in brackets behind "Clerk did not finish the sign-in". */
export const tooOld = () =>
  `this agent-tools is too old. Make an install command at ${ownAddress()}/machines and run it here`;
