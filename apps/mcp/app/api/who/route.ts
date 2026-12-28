import type { Who } from "@agent-tools/internal";
import { signedInAt, signedOut } from "../../../auth/caller";
import { agentPage } from "../../../auth/mcp-address";
import { agentIdentity } from "../../../db/agent-profiles";
import { findUsableMachine } from "../../../home-box/setup/plan";

/** Whose the sign-in is that came with the call. The token alone says it, never a name that the caller gives. */
export async function GET(request: Request): Promise<Response> {
  const caller = await signedInAt("GET /api/who", request);
  if (caller instanceof Response) return caller;
  if (caller.signIn === "owner" || caller.signIn === "homeConnection") {
    const machine = await findUsableMachine(caller.userId, caller.machineId);
    if (!machine) return signedOut();
    const is = caller.signIn === "owner" ? "owner" : "home-connection";
    return Response.json({ is, machine: machine.name } satisfies Who);
  }
  // Only an agent that signed in with the CLI gets here, and that one has a machine.
  if (!caller.machine) return signedOut();
  const { name: machine, runsAs, agentName: name, isUnnamed } = caller.machine;
  const state = caller.signIn;
  return Response.json({
    is: "agent",
    name: (await agentIdentity(caller.userId, caller.agentId))?.name ?? name,
    machine,
    // An older CLI expects text here.
    runsAs: runsAs ?? "",
    state,
    // Only for the sign-in that was the owner's own: they sit there, and it's their page.
    ...(isUnnamed && { unnamed: true, page: agentPage(caller.agentId) }),
  } satisfies Who);
}
