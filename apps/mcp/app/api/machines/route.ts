import { newMachineSchema } from "@agent-tools/internal";
import { signedOut, tokenOf } from "../../../auth/caller";
import { answerFor, askForMachine } from "../../../db/machine-requests";
import { isMachineToken } from "../../../db/machines";
import { networkOf } from "../../../server/network-of";

/**
 * A machine asks to be connected, with the hash of the token that it made.
 * Anyone may ask, and gets nothing but a code. Only the owner can connect it,
 * on the page /device.
 */
export async function POST(request: Request): Promise<Response> {
  const body = await request.json().catch(() => undefined);
  const machine = newMachineSchema.safeParse(body);
  const code =
    machine.success && (await askForMachine(machine.data, networkOf(request)));
  return code
    ? Response.json({ code })
    : new Response("Bad request", { status: 400 });
}

/** The machine asks what the owner answered. Only its own token gets that. */
export async function GET(request: Request): Promise<Response> {
  const token = tokenOf(request);
  if (!token || !isMachineToken(token)) return signedOut();
  return Response.json({ answer: await answerFor(token) });
}
