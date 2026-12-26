import {
  isUnnamedName,
  newAgentSchema,
  UNNAMED_AGENT,
} from "@agent-tools/internal";
import { signedOut, tokenOf } from "../../../auth/caller";
import { agentAnswerFor, askForAgent } from "../../../db/machine-requests";
import { networkOf } from "../../../server/network-of";
import { isAgentToken } from "../../../sign-ins/token";

/**
 * An agent on a machine asks its owner to let it in, with the hash of the token
 * that it made. Anyone may ask, and gets nothing but a code. Only the owner can
 * allow it, on the page that the code leads to.
 *
 * It isn't /api/machines, where a machine asks: a version from before this
 * would take an agent for a machine, and a machine is its owner.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await request.json().catch(() => undefined);
  const named =
    body && typeof body === "object" && "name" in body ? body.name : undefined;
  if (typeof named === "string" && isUnnamedName(named)) {
    return new Response(UNNAMED_AGENT, { status: 400 });
  }
  const agent = newAgentSchema.safeParse(body);
  const code =
    agent.success && (await askForAgent(agent.data, networkOf(request)));
  return code
    ? Response.json({ code })
    : new Response("Bad request", { status: 400 });
}

/** The agent asks what the owner answered. Only its own token gets that. */
export async function GET(request: Request): Promise<Response> {
  const token = tokenOf(request);
  if (!token || !isAgentToken(token)) return signedOut();
  return Response.json({ answer: await agentAnswerFor(token) });
}
