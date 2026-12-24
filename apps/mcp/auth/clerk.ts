import "./secret-key";

import { auth, clerkClient, clerkMiddleware } from "@clerk/nextjs/server";
import { parsePublishableKey } from "@clerk/shared/keys";
import { redirect } from "next/navigation";
import { ownAddress } from "../own-address";
import { detourFor } from "../renew";
import { settings, signInPage } from "../settings";
import { mcpAddress } from "./mcp-address";

/**
 * The only file that asks Clerk who someone is. A test sees to that: whatever
 * asked for a session elsewhere would leave out the checks in requireOwner.
 */

/** Which instance of Clerk this app uses. */
function clerkInstance() {
  const key = parsePublishableKey(settings().NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  if (!key) throw new Error("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is not valid.");
  return key;
}

/**
 * OWNER_USER_ID, if this user of Clerk's is the owner. The rest of the app only
 * ever gets that ID, because everything is saved and encrypted under it.
 *
 * It's the owner's ID at Clerk's development instance. The production instance
 * has another one for them, CLERK_OWNER_ID. Each counts at its own instance
 * only, so when the keys and the IDs don't belong together, nobody gets in.
 */
function ownerIdFor(clerkUserId: string | null): string | undefined {
  if (!clerkUserId) return undefined;
  const { OWNER_USER_ID, CLERK_OWNER_ID } = settings();
  const [name, owner] =
    clerkInstance().instanceType === "production"
      ? ["CLERK_OWNER_ID", CLERK_OWNER_ID]
      : ["OWNER_USER_ID", OWNER_USER_ID];
  if (clerkUserId === owner) return OWNER_USER_ID;
  console.warn(
    owner
      ? `Refused ${clerkUserId}, who isn't the user in ${name}.`
      : `Refused ${clerkUserId}. ${name} is missing, so nobody can get in.`,
  );
  return undefined;
}

/**
 * For pages and their actions. Sends anyone but the owner away.
 *
 * Only a session that Clerk made for this site counts, and one that doesn't say
 * for which is no better than another site's. Any site next to ours on the same
 * domain can leave a cookie here, and some share our instance of Clerk.
 *
 * Clerk's own setting for this, authorizedParties, would refuse a session
 * before giveSession can get a better one. So this is the only lock.
 *
 * Without an address of our own, this throws and no page opens.
 */
export async function requireOwner(): Promise<string> {
  const ourSite = ownAddress();
  const { userId, sessionClaims } = await auth.protect();
  if (sessionClaims.azp !== ourSite) {
    const { redirectToSignIn } = await auth();
    return redirectToSignIn();
  }
  return ownerIdFor(userId) ?? redirect("/not-allowed");
}

/** Only for telling someone which account they use. It says nothing about what they may do. */
export async function accountInUse(): Promise<string | null> {
  return (await auth()).userId;
}

/** For proxy.ts: gives pages Clerk's session, or leads to a better one first. */
export const giveSession = clerkMiddleware(async (getAuth, request) => {
  const { userId, sessionClaims } = await getAuth();
  if (!userId) return undefined;
  return detourFor(request, sessionClaims.azp);
});

const clerkHost = () => clerkInstance().frontendApi;

export const clerkIssuer = () => `https://${clerkHost()}`;

/** Where the CLI starts Clerk's device flow. */
export function cliSignIn(): { issuer: string; clientId: string } {
  return { issuer: clerkIssuer(), clientId: settings().CLERK_CLI_CLIENT_ID };
}

/** The names that a production instance of Clerk needs in our own domain, for signing in and its mail. */
const CLERK_NAMES = [
  "clerk",
  "accounts",
  "clkmail",
  "clk._domainkey",
  "clk2._domainkey",
  "_dmarc",
];

/** Every host name that signing in depends on. */
export function clerkHosts(): string[] {
  const host = clerkHost();
  const [, domain] = host.match(/^clerk\.(.+)$/) ?? [];
  // Whoever has the sign-in page's name could show the owner a false one.
  const page = signInPage();
  return [
    ...(domain ? CLERK_NAMES.map((name) => `${name}.${domain}`) : [host]),
    ...(page ? [page.hostname] : []),
  ];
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
  const isCli = clientId === settings().CLERK_CLI_CLIENT_ID;
  return isCli ? ownerIdFor(userId) : undefined;
}

/** A token that Clerk issued to an agent, after the owner approved it on Clerk's page. */
export interface AgentToken {
  clientId: string;
  /** Whether it was issued for our MCP server. Without that, it gets the agent nowhere. */
  isForUs: boolean;
  /** The address it was issued for. Null when the agent didn't say. */
  issuedFor: string | null;
}

/** Clerk couldn't say, which is no reason to make an agent throw its sign-in away. */
function checkAnswered(reason: string | null, message: string): void {
  const isDown =
    ["unexpected-error", "jwk-remote-failed-to-load"].includes(reason ?? "") ||
    /^(Error loading Clerk JWKS|fetch failed)/.test(message);
  if (isDown) throw new Error(`Clerk can't check tokens now. ${message}`);
}

/** Clerk's client ID, if the token is valid and the owner gave it to an agent. */
async function agentClientId(
  request: Request,
  audience?: string,
): Promise<string | undefined> {
  const clerk = await clerkClient();
  const state = await clerk.authenticateRequest(request, {
    acceptsToken: "oauth_token",
    audience,
  });
  checkAnswered(state.reason, state.message ?? "");
  const { clientId, userId } = state.toAuth();
  const isAgent = clientId && clientId !== settings().CLERK_CLI_CLIENT_ID;
  return isAgent && ownerIdFor(userId) ? clientId : undefined;
}

/** Only for telling the owner why a token was refused. Clerk decides whether it's valid. */
function audienceOf(token: string): string | null {
  try {
    const [, claims = ""] = token.split(".");
    const { aud } = JSON.parse(Buffer.from(claims, "base64url").toString());
    return aud ? String(aud) : null;
  } catch {
    return null;
  }
}

/** The agent's token in a request. Undefined for one that's invalid, somebody else's, or the CLI's. */
export async function readAgentToken(
  request: Request,
  token: string,
): Promise<AgentToken | undefined> {
  const address = mcpAddress();
  const ours = await agentClientId(request, address);
  if (ours) return { clientId: ours, isForUs: true, issuedFor: address };
  const other = await agentClientId(request);
  return other
    ? { clientId: other, isForUs: false, issuedFor: audienceOf(token) }
    : undefined;
}

export interface AgentIdentity {
  clientId: string;
  /** What it calls itself. Anyone can choose any name. */
  name: string;
  /** Where Clerk sends the browser with the approval. Says more about who it is. */
  returnsTo: string;
}

/** The part of an address that says whose it is. An app on a computer has one of its own, such as `cursor:`. */
function ownerOfAddress(address: string): string {
  const { origin, protocol, host } = new URL(address);
  return origin === "null" ? `${protocol}//${host}` : origin;
}

/** Undefined when Clerk doesn't know the client, or lets it skip the page where the owner approves. */
export async function findAgentIdentity(
  clientId: string,
): Promise<AgentIdentity | undefined> {
  const clerk = await clerkClient();
  const query = {
    nameQuery: clientId,
    // An agent that describes itself in a document has that document's address as its ID.
    clientIdMetadataDocument: URL.canParse(clientId),
  };
  const { data } = await clerk.oauthApplications.list(query);
  const client = data.find((each) => each.clientId === clientId);
  if (!client?.consentScreenEnabled) return undefined;
  return {
    clientId,
    name: client.name,
    returnsTo: [...new Set(client.redirectUris.map(ownerOfAddress))].join(", "),
  };
}
