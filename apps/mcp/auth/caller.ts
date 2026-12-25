import {
  bearerAuthChallengeResponse,
  OAuthError,
  OAuthErrorCode,
} from "@modelcontextprotocol/server";
import type { Permissions } from "../access/permissions";
import type { ToolList } from "../access/tool-list";
import { addAgent, recordRefusal, seeAgent } from "../db/agents";
import { findMachine, isMachineToken } from "../db/machines";
import { settings } from "../server/settings";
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
  /** While the owner has paused all of their agents. */
  readonly isPaused: boolean;
  readonly permissions: Permissions;
  readonly toolList: ToolList;
}

export type Caller = MachineCaller | AgentCaller;

export function tokenOf(request: Request): string | undefined {
  return request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
}

export const signedOut = () => new Response("Signed out", { status: 401 });

/** Not a 401: the sign-in works, for something else. */
const onlyHomeConnection = () =>
  new Response(
    "This sign-in is only for Home Connection, so it can't use any tool. To use the CLI on this machine, run as your own user: agent-tools login",
    { status: 403 },
  );

/**
 * Which machine is calling, whatever its sign-in is for. Only for what `serve`
 * and its commands need: everything else takes `resolveMachine`. Checked on
 * every call, so revoking is instant.
 */
export async function resolveAnyMachine(
  request: Request,
): Promise<{ userId: string; machineId: string } | undefined> {
  const token = tokenOf(request);
  const machine = token ? await findMachine(token) : undefined;
  return machine && { userId: machine.userId, machineId: machine.id };
}

/** Which machine is calling as its owner, who may do everything. Otherwise, what to answer. */
export async function resolveMachine(
  request: Request,
): Promise<MachineCaller | Response> {
  const token = tokenOf(request);
  const machine = token && (await findMachine(token));
  if (!machine) return signedOut();
  if (machine.isHomeConnection) return onlyHomeConnection();
  return { kind: "machine", userId: machine.userId, machineId: machine.id };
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
  if (!agentToken) return signInFirst("This sign-in isn't valid here.");
  const { OWNER_USER_ID: userId } = settings();
  const { clientId, isForUs, issuedFor } = agentToken;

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

/** Who is calling MCP: a machine with its own token, or an agent that signed in. Otherwise, what to answer. */
export async function resolveMcpCaller(
  request: Request,
): Promise<Caller | Response> {
  const token = tokenOf(request);
  if (!token) return signInFirst("Sign in first.");
  return isMachineToken(token)
    ? resolveMachine(request)
    : resolveAgent(request, token);
}
