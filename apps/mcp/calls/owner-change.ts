import {
  definePlannedTool,
  type PlannedTool,
  ToolError,
} from "@agent-tools/internal";
import type { z } from "zod";

interface Proxy {
  userId: string;
  agentId: string;
  approvedConnection: string | undefined;
}

/** Only the owner's own approval can run the plan. A worker or shared machine can't even request it. */
export function ownerChange<Input extends z.ZodObject>({
  plan,
  ...definition
}: PlannedTool<Input, Proxy>) {
  return definePlannedTool<Input, Proxy>(
    {
      ...definition,
      startsOff: true,
      mostIs: "ask",
      async plan(input, context) {
        const change = await plan(input, context);
        return {
          description: change.description,
          async apply() {
            if (!context.approvedConnection)
              throw new ToolError(
                "not_allowed",
                "The owner must approve this change in Approvals.",
              );
            return change.apply();
          },
        };
      },
    },
    async ({ userId, calledBy, approvedConnection }) => {
      if (!calledBy || !("agentId" in calledBy) || calledBy.onMachine)
        throw new ToolError(
          "not_allowed",
          "Use a separately granted MCP agent.",
        );
      return {
        userId,
        agentId: calledBy.agentId,
        approvedConnection,
      };
    },
  );
}
