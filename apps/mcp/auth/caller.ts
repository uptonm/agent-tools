import {
  bearerAuthChallengeResponse,
  OAuthError,
  OAuthErrorCode,
} from "@modelcontextprotocol/server";
import { addAgent, recordRefusal, seeAgent } from "../db/agents";
import { findMachine, isMachineToken } from "../db/machines";
import type { Levels } from "../may-call";
import { settings } from "../settings";
import type { ToolList } from "../tool-list";
import { findAgentIdentity, readAgentToken } from "./clerk";
import {
  AGENT_SCOPE,
  agentsPage,
  mcpAddress,
  signInGuideAddress,
} from "./mcp-address";

/** Has no limits. */
export interface MachineCaller {
  readonly kind: "machine";
  readonly userId: string;
  readonly machineId: string;
}

/** Read again for every request, so a changed level or a disconnect counts at once. */
export interface AgentCaller {
  readonly kind: "agent";
  readonly userId: string;
  readonly agentId: string;
  /** Until the owner allows it on our own page. What they approve at Clerk only says who it is. */
  readonly isWaiting: boolean;
  readonly levels: Levels;
  readonly toolList: ToolList;
}

export type Caller = MachineCaller | AgentCaller;

export function tokenOf(request: Request): string | undefined {
  return request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
}

export const signedOut = () => new Response("Signed out", { status: 401 });

/** Which machine is calling, or undefined to refuse. Checked on every call, so revoking is instant. */
export async function resolveMachine(
  request: Request,
): Promise<MachineCaller | undefined> {
  const token = tokenOf(request);
  const machine = token && (await findMachine(token));
  return machine
    ? { kind: "machine", userId: machine.userId, machineId: machine.id }
    : undefined;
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

async function resolveAgent(
  request: Request,
  token: string,
): Promise<AgentCaller | Response> {
  const agentToken = await readAgentToken(request, token);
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
    ? ((await resolveMachine(request)) ?? signedOut())
    : resolveAgent(request, token);
}
