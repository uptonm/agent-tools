import { heartbeat } from "@agent-tools/internal";
import { signedInAt } from "../../../../auth/caller";
import { withDaemonDatabase } from "../../../../db/client";
import { declare } from "../../../../db/daemons";

export async function POST(request: Request) {
  return withDaemonDatabase(async () => {
    const caller = await signedInAt("POST /api/daemons/heartbeat", request);
    if (caller instanceof Response) return caller;
    const parsed = heartbeat.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return new Response(null, { status: 400 });
    const tokens = await declare(caller.userId, caller.machineId, parsed.data);
    return tokens ? Response.json(tokens) : new Response(null, { status: 403 });
  });
}
