import { mayCall } from "../access/may-call";
import { findAgent } from "../db/agents";

type Asked = Parameters<typeof mayCall>;

/**
 * Whether an agent may call a tool right now: for what it asked for earlier,
 * when that's only done now. `gone` once the owner has disconnected it. A pause
 * isn't in this, see `isStopped`. It throws when it can't tell, and then
 * nothing may be done.
 *
 * It doesn't look the tool up, because the list of all tools loads whoever
 * calls this.
 */
export async function mayCallNow(
  { userId, agentId }: { readonly userId: string; readonly agentId: string },
  toolbox: Asked[1],
  tool: Asked[2],
): Promise<ReturnType<typeof mayCall> | "gone"> {
  const agent = await findAgent(userId, agentId);
  return agent ? mayCall(agent, toolbox, tool) : "gone";
}
