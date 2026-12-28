import { signedInAt } from "../../../../auth/caller";
import { registry } from "../../../../db/daemons";
import { homeBoxTokensFor } from "../../../../db/home-box";
import { limitToHomeConnection } from "../../../../db/machines";

/**
 * Gives `agent-tools serve` its tokens, if the owner chose the machine it runs
 * on. Nothing else asks for them, so whichever sign-in does is only good for
 * Home Connection from then on, also before it's set up.
 */
export async function POST(request: Request): Promise<Response> {
  const caller = await signedInAt("POST /api/home-box/token", request);
  if (caller instanceof Response) return caller;
  await limitToHomeConnection(caller.machineId);
  if (
    (await registry(caller.userId)).some(
      (d) => d.id === caller.machineId && !d.legacy,
    )
  )
    return Response.json({ token: null });
  const tokens = await homeBoxTokensFor(caller.userId, caller.machineId);
  return Response.json(tokens ?? { token: null });
}
