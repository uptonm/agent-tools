import { heartbeat } from "@agent-tools/internal";
import { signedInAt } from "../../../../auth/caller";
import { declare } from "../../../../db/daemons";
import { homeBoxTokensFor } from "../../../../db/home-box";

export async function POST(request: Request) {
  const caller = await signedInAt("POST /api/daemons/heartbeat", request);
  if (caller instanceof Response) return caller;
  const parsed = heartbeat.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  if (!(await declare(caller.userId, caller.machineId, parsed.data)))
    return new Response(null, { status: 403 });
  const tokens = await homeBoxTokensFor(caller.userId, caller.machineId);
  return tokens ? Response.json(tokens) : new Response(null, { status: 403 });
}
