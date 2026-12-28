import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { ownerChange } from "../calls/owner-change";
import { findAgentWithName, setAgentPaused } from "../db/agents";

function changePause(paused: boolean) {
  const verb = paused ? "pause" : "resume";
  return ownerChange({
    name: paused ? "agents_pause" : "agents_resume",
    description: `Ask the owner to ${verb} another agent's individual sign-in. Only for an MCP proxy. Global pauses and permissions stay unchanged.`,
    effect: "destructive",
    careful: paused ? "Stops agent calls" : "Restores agent calls",
    input: z.strictObject({
      id: z.uuid().describe("Exact agent ID from agents_list."),
    }),
    action: ({ id }) => `${verb} agent ${id}`,
    async plan({ id }, { userId, agentId }) {
      if (agentId.toLowerCase() === id.toLowerCase())
        throw new ToolError(
          "not_allowed",
          "An agent cannot change its own pause.",
        );
      const target = await findAgentWithName(userId, id);
      if (!target || target.isWaiting)
        throw new ToolError("not_found", "No approved agent with that ID.");
      return {
        description: `Individual pause for ${JSON.stringify(target.name)} (${id}) changes from ${target.isIndividuallyPaused ? "on" : "off"} to ${paused ? "on" : "off"}. Other pauses and permissions stay unchanged.`,
        async apply() {
          await setAgentPaused(userId, id, paused);
          return { id, paused };
        },
      };
    },
  });
}

export const pauseTools = [changePause(true), changePause(false)];
