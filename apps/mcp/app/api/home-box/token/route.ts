import { resolveMachine, signedOut } from "../../../../auth/caller";
import { homeBoxTokensFor } from "../../../../db/home-box";

/** Gives `agent-tools serve` its tokens, if the owner chose the machine it runs on. */
export async function POST(request: Request): Promise<Response> {
  const caller = await resolveMachine(request);
  if (!caller) return signedOut();
  const tokens = await homeBoxTokensFor(caller.userId, caller.machineId);
  return Response.json(tokens ?? { token: null });
}
