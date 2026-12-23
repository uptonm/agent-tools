import { ToolError } from "@agent-tools/internal";
import * as oauth from "openid-client";

/**
 * Signs in through Clerk's device flow and returns the access token. Clerk
 * hosts the approval page. `show` gets the link and the code to put in front
 * of the user.
 */
export async function signInWithClerk(
  { issuer, clientId }: { issuer: string; clientId: string },
  show: (link: string, code: string) => void,
): Promise<string> {
  try {
    const clerk = await oauth.discovery(
      new URL(issuer),
      clientId,
      undefined,
      oauth.None(),
      { algorithm: "oauth2" },
    );
    const device = await oauth.initiateDeviceAuthorization(clerk, {
      scope: "profile",
    });
    show(
      device.verification_uri_complete ?? device.verification_uri,
      device.user_code,
    );
    const grant = await oauth.pollDeviceAuthorizationGrant(clerk, device);
    return grant.access_token;
  } catch (cause) {
    throw new ToolError("signed_out", reasonFor(cause), { cause });
  }
}

function reasonFor(error: unknown): string {
  const code =
    error instanceof oauth.ResponseBodyError ? error.error : "no answer";
  switch (code) {
    case "access_denied":
      return "Sign-in was denied.";
    case "expired_token":
      return "The code expired. Run: agent-tools login";
    default:
      return `Clerk did not finish the sign-in (${code}).`;
  }
}
