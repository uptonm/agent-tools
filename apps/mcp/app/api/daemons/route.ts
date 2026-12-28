import { daemonCapabilities } from "@agent-tools/internal";
import { z } from "zod";
import { signedInAt } from "../../../auth/caller";
import {
  enroll,
  registry,
  restoreLegacy,
  revokeDaemon,
} from "../../../db/daemons";

const change = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("enroll"),
    id: z.uuid(),
    allowed: daemonCapabilities,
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
  const changed =
    input.action === "enroll"
      ? await enroll(owner.userId, input.id, input.allowed)
      : input.action === "restore-legacy"
        ? await restoreLegacy(owner.userId, input.id)
        : await revokeDaemon(owner.userId, input.id);
  return new Response(null, { status: changed ? 204 : 409 });
}
