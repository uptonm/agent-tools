import {
  bearerAuthChallengeResponse,
  OAuthError,
  OAuthErrorCode,
} from "@modelcontextprotocol/server";
import type { Permissions } from "../access/permissions";
import type { ToolList } from "../access/tool-list";
import {
  addAgent,
  isCliClient,
  recordRefusal,
  seeAgent,
  seeSignIn,
} from "../db/agents";
import { findPowerSignIn } from "../db/fleet";
import { findMachine, isMachineToken } from "../db/machines";
import { ownAddress } from "../server/own-address";
import { settings } from "../server/settings";
import { OWNERS_ONLY, type OwnersOnly } from "../sign-ins/owners-only";
import { type Address, getsAt, type LetInAt } from "../sign-ins/reach";
import { isAgentToken } from "../sign-ins/token";
import { findAgentIdentity, NoAnswerFromClerk, readAgentToken } from "./clerk";
import {
  AGENT_SCOPE,
  agentsPage,
  mcpAddress,
  signInGuideAddress,
} from "./mcp-address";

/** The owner's own CLI. Has no limits. */
export interface MachineCaller {
  readonly kind: "machine";
  readonly userId: string;
  readonly machineId: string;
}

/** Read again for every request, so a changed setting or a disconnect counts at once. */
export interface AgentCaller {
  readonly kind: "agent";
  readonly userId: string;
  readonly agentId: string;
  /** Until the owner allows it on our own page. What they approve at Clerk only says who it is. */
  readonly isWaiting: boolean;
  /** While this agent or all agents are paused. */
  readonly isPaused: boolean;
  readonly isIndividuallyPaused?: true;
  readonly isSignInPaused?: true;
  readonly isGloballyPaused?: true;
  readonly permissions: Permissions;
  readonly toolList: ToolList;
  /** Only when it signed in with the CLI on a machine, and not at Clerk. It's an agent like any other: this says nothing about what it may do. */
  readonly machine?: AgentsMachine | undefined;
}

/** Where an agent that signed in with the CLI says it is. All of it is a claim. */
export interface AgentsMachine {
  readonly name: string;
  /** The user that it says it runs as there. Null for "Unnamed": nobody looked. */
  readonly runsAs: string | null;
  /** What the agent calls itself there. */
  readonly agentName: string;
  /**
   * Whether the sign-in was the owner's own on that machine, until they said
   * that it no longer counts as them. It's whatever calls without a name
   * there, and an agent like any other.
   */
  readonly isUnnamed: boolean;
}

export type Caller = MachineCaller | AgentCaller;

export function tokenOf(request: Request): string | undefined {
  return request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
}

export const signedOut = () => new Response("Signed out", { status: 401 });

/** An agent that signed in with the CLI, as the table in `sign-ins/reach.ts` names it. */
type AgentState = "waiting" | "paused" | "allowed";

/**
 * Whose sign-in a token of ours is. The owner's machine and an agent are
 * callers, and can be handed on as such. Home Connection isn't one: it has no
 * `kind`, so nothing that takes a caller takes it.
 */
type SignedIn =
  | (MachineCaller & { readonly signIn: "owner" })
  | {
      readonly signIn: "workerPower";
      readonly userId: string;
      readonly environment: string;
      readonly tokenHash: string;
    }
  | {
      readonly signIn: "homeConnection";
      readonly userId: string;
      readonly machineId: string;
    }
  | {
      [State in AgentState]: AgentCaller & { readonly signIn: State };
    }[AgentState];

/** Only the ones that the address lets in, by its row in the table. */
export type SignedInAt<At extends Address> = Extract<
  SignedIn,
  { signIn: LetInAt<At> }
>;

const stateOf = ({ isWaiting, isPaused }: AgentCaller): AgentState =>
  isWaiting ? "waiting" : isPaused ? "paused" : "allowed";

/**
 * A token says which kind it is by how it begins, and is only looked up as
 * that. So an agent's token is never a machine's, whatever is saved. Undefined
 * for a machine that was signed out and an agent that was removed: both are
 * the table's last column.
 *
 * A machine's token that its owner made count as "Unnamed" is an agent's from
 * then on. That's looked up first, so such a token can never be the owner's
 * again, whatever `machines` says about it. A sign-in only ever loses rights.
 */
async function findSignedIn(token: string): Promise<SignedIn | undefined> {
  if (token.startsWith("atp_")) {
    const power = await findPowerSignIn(token);
    return power && { ...power, signIn: "workerPower" };
  }
  const agent = await seeSignIn(
    token,
    isAgentToken(token) ? "agents" : "owners",
  );
  if (agent) return { ...agent, signIn: stateOf(agent) };
  if (isAgentToken(token)) return undefined;
  const machine = await findMachine(token);
  if (!machine) return undefined;
  const { id: machineId, userId } = machine;
  return machine.isHomeConnection
    ? { signIn: "homeConnection", userId, machineId }
    : { signIn: "owner", kind: "machine", userId, machineId };
}

/**
 * What a call without a name reads on a machine whose own sign-in counts as
 * "Unnamed", when it asks for something that's only for the owner's own. It
 * names what it can't do and where that is instead. Whoever calls there reads
 * it, and that may be an agent: so it doesn't say how a sign-in counts as the
 * owner. The page where they guard a machine says that, and `login`.
 */
const refusedAsUnnamed = (address: OwnersOnly, machine: string) =>
  [
    `The sign-in on ${machine} counts as Unnamed, not as you.`,
    OWNERS_ONLY[address].refusal(ownAddress()),
  ].join("\n");

/** Not a 401: the sign-in works, for something else. */
function refuse(address: Address, found: SignedIn): Response {
  const { signIn } = found;
  if (signIn === "workerPower") return signedOut();
  const isOwnersOnly = (at: Address): at is OwnersOnly =>
    getsAt(at, "allowed") === "no";
  const why =
    signIn === "homeConnection"
      ? "This sign-in is only for Home Connection, so it can't use any tool. To use the CLI on this machine, run as your own user: agent-tools login"
      : signIn === "waiting" && !isOwnersOnly(address)
        ? `The owner hasn't allowed this agent yet. They can do that at ${agentsPage()}.`
        : found.kind === "agent" &&
            found.machine?.isUnnamed &&
            isOwnersOnly(address)
          ? refusedAsUnnamed(address, found.machine.name)
          : "This is an agent's sign-in, and this is only for its owner's own.";
  return new Response(why, { status: 403 });
}

/**
 * Who is calling this address with a token of ours, or what to answer instead.
 * The table in `sign-ins/reach.ts` says who gets in, and nothing here knows an
 * address. Looked up on every call, so signing out, removing and pausing count
 * from the next one.
 */
export async function signedInAt<At extends Address>(
  address: At,
  request: Request,
): Promise<SignedInAt<At> | Response> {
  const token = tokenOf(request);
  const found = token ? await findSignedIn(token) : undefined;
  if (!found) return signedOut();
  const gets = getsAt(address, found.signIn);
  if (gets === "out") return signedOut();
  if (gets === "no") return refuse(address, found);
  return found as SignedInAt<At>;
}

/** Tells an agent to sign in, and where it can read how. */
const signInFirst = (why: string) =>
  bearerAuthChallengeResponse(
    new OAuthError(OAuthErrorCode.InvalidToken, why),
    {
      requiredScopes: [AGENT_SCOPE],
      resourceMetadataUrl: signInGuideAddress(),
    },
  );

const NOT_VALID = "This sign-in isn't valid here.";

/** Not a 401, which would send the agent to sign in again. */
function tryAgain(error: unknown): Response {
  if (!(error instanceof NoAnswerFromClerk)) throw error;
  console.error("Clerk couldn't check an agent's sign-in.", error);
  return new Response(
    "Your sign-in can't be checked right now. It may be fine, so don't sign in again. Nothing was done. Try again in a minute.",
    { status: 503, headers: { "retry-after": "60" } },
  );
}

async function resolveAgent(
  request: Request,
  token: string,
): Promise<AgentCaller | Response> {
  const agentToken = await readAgentToken(request, token).catch(tryAgain);
  if (agentToken instanceof Response) return agentToken;
  if (!agentToken) return signInFirst(NOT_VALID);
  const { OWNER_USER_ID: userId } = settings();
  const { clientId, isForUs, issuedFor } = agentToken;
  // Such an agent has a sign-in of ours, and nothing of Clerk's can be one.
  if (isCliClient(clientId)) return signInFirst(NOT_VALID);

  if (!isForUs) {
    const identity = await findAgentIdentity(clientId);
    if (identity) await recordRefusal(userId, identity, issuedFor);
    return signInFirst(
      `This sign-in is for ${issuedFor ?? "no server in particular"}. Sign in again, and send resource=${mcpAddress()} with it.`,
    );
  }

  let agent = await seeAgent(userId, clientId);
  if (!agent) {
    const identity = await findAgentIdentity(clientId);
    if (!identity) return signInFirst("Clerk doesn't know this agent.");
    await addAgent(userId, identity);
    agent = await seeAgent(userId, clientId);
  }
  if (!agent || agent === "disconnected") {
    // Not a 401: signing in again wouldn't help.
    return new Response(
      `The owner disconnected this agent. Only they can let it back in, at ${agentsPage()}.`,
      { status: 403 },
    );
  }
  return agent;
}

/** Who is calling MCP: with a token of ours, whoever the table lets in, and otherwise an agent that signed in at Clerk. Or what to answer. */
export async function resolveMcpCaller(
  address: "GET /api/mcp" | "POST /api/mcp",
  request: Request,
): Promise<Caller | Response> {
  const token = tokenOf(request);
  if (!token) return signInFirst("Sign in first.");
  if (token.startsWith("atp_")) return signedOut();
  return isMachineToken(token) || isAgentToken(token)
    ? signedInAt(address, request)
    : resolveAgent(request, token);
}
