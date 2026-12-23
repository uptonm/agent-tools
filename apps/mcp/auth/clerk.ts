import { auth, clerkClient } from "@clerk/nextjs/server";
import { parsePublishableKey } from "@clerk/shared/keys";
import { redirect } from "next/navigation";
import { settings } from "../settings";

/** The only file that asks Clerk who someone is. */

/** For pages and their actions. Sends anyone but the owner away. */
export async function requireOwner(): Promise<string> {
  const { userId } = await auth.protect();
  if (userId !== settings().OWNER_USER_ID) redirect("/not-allowed");
  return userId;
}

/** Where the CLI starts Clerk's device flow. */
export function cliSignIn(): { issuer: string; clientId: string } {
  const key = parsePublishableKey(settings().NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  if (!key) throw new Error("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is not valid.");
  return {
    issuer: `https://${key.frontendApi}`,
    clientId: settings().CLERK_CLI_CLIENT_ID,
  };
}

/**
 * The owner, if the request carries a Clerk token from the CLI's sign-in.
 * Tokens issued to other apps are refused, so an agent can't swap its limited
 * grant for a machine, which has no limits.
 */
export async function ownerFromCliToken(
  request: Request,
): Promise<string | undefined> {
  const clerk = await clerkClient();
  const state = await clerk.authenticateRequest(request, {
    acceptsToken: "oauth_token",
  });
  const { clientId, userId } = state.toAuth();
  const { CLERK_CLI_CLIENT_ID, OWNER_USER_ID } = settings();
  return clientId === CLERK_CLI_CLIENT_ID && userId === OWNER_USER_ID
    ? OWNER_USER_ID
    : undefined;
}
