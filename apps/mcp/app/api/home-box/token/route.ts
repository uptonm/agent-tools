import { resolveMachine, signedOut } from "../../../../auth/caller";
import { homeBoxTokenFor } from "../../../../db/home-box";

/** Gives `agent-tools serve` its token, if the owner chose the machine it runs on. */
export async function POST(request: Request): Promise<Response> {
  const caller = await resolveMachine(request);
  if (!caller) return signedOut();
  const token = await homeBoxTokenFor(caller.userId, caller.machineId);
  return Response.json({ token: token ?? null });
}
