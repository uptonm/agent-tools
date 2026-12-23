import { newMachineSchema } from "@agent-tools/internal";
import { signedOut } from "../../../auth/caller";
import { ownerFromCliToken } from "../../../auth/clerk";
import { addMachine } from "../../../db/machines";

/** Swaps the Clerk token from the CLI's sign-in for a token of the machine's own. */
export async function POST(request: Request): Promise<Response> {
  const userId = await ownerFromCliToken(request);
  if (!userId) return signedOut();

  const body = await request.json().catch(() => undefined);
  const machine = newMachineSchema.safeParse(body);
  if (!machine.success) return new Response("Bad request", { status: 400 });
  return Response.json({ token: await addMachine(userId, machine.data) });
}
