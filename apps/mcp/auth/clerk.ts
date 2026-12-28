import "./secret-key";

import { auth, clerkClient, clerkMiddleware } from "@clerk/nextjs/server";
import { parsePublishableKey } from "@clerk/shared/keys";
import { redirect } from "next/navigation";
import { ownAddress } from "../server/own-address";
import { detourFor } from "../server/renew";
import { settings, signInPage } from "../server/settings";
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
 * How Clerk marks what somebody else uses in a user's name: `act` is a person
 * who signed in as them, or an app that got the token from another one, and
 * `agt` is an agent. The user's ID in it is the same.
 *
 * The mark alone counts, whatever is in it. Clerk's own `actor` and `agent`
 * leave out what they can't read, so they'd let that in.
 *
 * https://clerk.com/docs/guides/sessions/session-tokens#actor-claim
 * https://clerk.com/docs/guides/ai/restrict-agent-sessions#check-for-an-agent-session
 */
const MARKS = ["act", "agt"];

const isMarked = (claims: object) => MARKS.some((mark) => mark in claims);

/**
 * For pages and their actions. Sends anyone but the owner away.
 *
 * Clerk can sign others in as the owner. That's for support and for agents, and
 * nothing here is for either. They're told so, and never sent to sign in: Clerk
 * would send them straight back.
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
  if (isMarked(sessionClaims)) {
    console.warn(`Refused a session of ${userId} that isn't their own.`);
    return redirect("/not-allowed");
  }
  if (sessionClaims.azp !== ourSite) {
    const { redirectToSignIn } = await auth();
    return redirectToSignIn();
  }
  return ownerIdFor(userId) ?? redirect("/not-allowed");
}

/** Only for telling someone which account they use. It says nothing about what they may do. */
export async function accountInUse(): Promise<
  { id: string; isTheirOwn: boolean } | undefined
> {
  const { userId, sessionClaims } = await auth();
  if (!userId) return undefined;
  return { id: userId, isTheirOwn: !isMarked(sessionClaims) };
}

/** For proxy.ts: gives pages Clerk's session, or leads to a better one first. */
export const giveSession = clerkMiddleware(async (getAuth, request) => {
  const { userId, sessionClaims } = await getAuth();
  // A fresh one would have the same mark. So the page refuses it at once.
  if (!userId || isMarked(sessionClaims)) return undefined;
  return detourFor(request, sessionClaims.azp);
});

const clerkHost = () => clerkInstance().frontendApi;

export const clerkIssuer = () => `https://${clerkHost()}`;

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

/** A token that Clerk issued to an agent, after the owner approved it on Clerk's page. */
export interface AgentToken {
  clientId: string;
  /** Whether it was issued for our MCP server. Without that, it gets the agent nowhere. */
  isForUs: boolean;
  /** The address it was issued for. Null when the agent didn't say. */
  issuedFor: string | null;
}

/** Clerk couldn't say, which is no reason to make an agent throw its sign-in away. */
export class NoAnswerFromClerk extends Error {}

function checkAnswered(reason: string | null, message: string): void {
  const isDown =
    ["unexpected-error", "jwk-remote-failed-to-load"].includes(reason ?? "") ||
    /^(Error loading Clerk JWKS|fetch failed)/.test(message);
  if (isDown) throw new NoAnswerFromClerk(message);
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
  // CLIs up to v29 signed in with this client. It never was an agent.
  const isAgent = clientId && clientId !== settings().CLERK_CLI_CLIENT_ID;
  return isAgent && ownerIdFor(userId) ? clientId : undefined;
}

/** What a token says itself. Clerk decides whether it's valid. Undefined for an opaque one, which says nothing. */
function claimsOf(token: string): { aud?: unknown } | undefined {
  try {
    const [, claims = ""] = token.split(".");
    return JSON.parse(Buffer.from(claims, "base64url").toString());
  } catch {
    return undefined;
  }
}

/**
 * Whether an agent got this token from another app, and not from the owner.
 * Clerk's package leaves that out of its answer. For an opaque token it only
 * names somebody it can read.
 */
async function isPassedOn(token: string): Promise<boolean> {
  const claims = claimsOf(token);
  if (claims) return isMarked(claims);
  const { idPOAuthAccessToken } = await clerkClient();
  try {
    return Boolean((await idPOAuthAccessToken.verify(token)).act);
  } catch (error) {
    // It was valid a moment ago. If it isn't any more, the next try says so.
    throw new NoAnswerFromClerk("Who uses this token?", { cause: error });
  }
}

/** The agent's token in a request. Undefined for one that's invalid, somebody else's, passed on, or the CLI's. */
export async function readAgentToken(
  request: Request,
  token: string,
): Promise<AgentToken | undefined> {
  const address = mcpAddress();
  const ours = await agentClientId(request, address);
  const clientId = ours ?? (await agentClientId(request));
  if (!clientId || (await isPassedOn(token))) return undefined;
  if (ours) return { clientId, isForUs: true, issuedFor: address };
  // Only for telling the owner why it was refused.
  const { aud } = claimsOf(token) ?? {};
  return { clientId, isForUs: false, issuedFor: aud ? String(aud) : null };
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

/** Only the site's own Clerk instance can tell us which addresses to protect. */
export async function clerkOwner() {
  const { OWNER_USER_ID, CLERK_OWNER_ID } = settings();
  const active =
    clerkInstance().instanceType === "production"
      ? CLERK_OWNER_ID
      : OWNER_USER_ID;
  if (!active) throw new Error("Missing Clerk owner.");
  const clerk = await clerkClient();
  const user = await clerk.users.getUser(active);
  if (user.id !== active) throw new Error("Clerk returned another user.");
  return {
    ids: CLERK_OWNER_ID ? [OWNER_USER_ID, CLERK_OWNER_ID] : [OWNER_USER_ID],
    emails: [
      ...user.emailAddresses,
      ...user.externalAccounts,
      ...user.enterpriseAccounts,
    ]
      .map((account) => account.emailAddress)
      .filter((email): email is string => Boolean(email)),
  };
}
