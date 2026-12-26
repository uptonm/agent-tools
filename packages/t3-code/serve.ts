import type { ServedConnector } from "@agent-tools/internal";
import { usageLimits } from "./tools/usage-limits";

export const served: ServedConnector = {
  service: "t3-code",
  tools: [usageLimits],
  async status(context) {
    await usageLimits.run({}, context);
    return { usage: "Cached limits available" };
  },
};
