import type { HomeBoxStatus } from "@agent-tools/internal";
import { signedInAt, signedOut } from "../../../../auth/caller";
import { findUsableMachine } from "../../../../home-box/setup/plan";
import { homeBoxStatus } from "../../../../home-box/status";

/** Whether Home Connection works. The CLI asks, on the machine at home and on any other of the owner's. */
export async function GET(request: Request): Promise<Response> {
  const caller = await signedInAt("GET /api/home-box/status", request);
  if (caller instanceof Response) return caller;
  const you = await findUsableMachine(caller.userId, caller.machineId);
  if (!you) return signedOut();
  const status = await homeBoxStatus(caller.userId);
  const answer: HomeBoxStatus = {
    you: { id: you.id, name: you.name },
    ...status,
  };
  return Response.json(answer);
}
