import { daemonCapabilities } from "@agent-tools/internal";
import { z } from "zod";
import { signedInAt } from "../../../auth/caller";
import { tunnelSchema } from "../../../db/daemon-tunnel";
import {
  enroll,
  registry,
  restoreLegacy,
  revokeDaemon,
} from "../../../db/daemons";
import { checkTunnel } from "../../../home-box/check";

const change = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("enroll"),
    id: z.uuid(),
    allowed: daemonCapabilities,
    peer: z
      .strictObject({
        environment: z.string().trim().min(1).max(256),
        tunnel: tunnelSchema,
      })
      .optional(),
  }),
  z.strictObject({ action: z.literal("restore-legacy"), id: z.uuid() }),
  z.strictObject({ action: z.literal("revoke"), id: z.uuid() }),
]);

export async function POST(request: Request) {
  const owner = await signedInAt("POST /api/daemons", request);
  if (owner instanceof Response) return owner;
  const parsed = change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response(null, { status: 400 });
  const input = parsed.data;
  if (input.action === "list")
    return Response.json(await registry(owner.userId));
  if (input.action === "enroll" && input.peer) {
    if (
      input.allowed.some(
        (c) => c !== "queue-worker" && c !== "host-operations",
      ) ||
      (await checkTunnel(input.peer.tunnel))
    )
      return new Response(null, { status: 400 });
  }
  const changed =
    input.action === "enroll"
      ? await enroll(owner.userId, input.id, input.allowed, input.peer)
      : input.action === "restore-legacy"
        ? await restoreLegacy(owner.userId, input.id)
        : await revokeDaemon(owner.userId, input.id);
  return new Response(null, { status: changed ? 204 : 409 });
}
