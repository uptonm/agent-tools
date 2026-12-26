import { t3Code, usageLimits } from "@agent-tools/t3-code";
import { t3CodeWorkers } from "@agent-tools/t3-code/workers";
import { z } from "zod";
import { toolContext } from "../calls/tool-context";
import { callOnHomeBox } from "../home-box/call";
import type { Workers } from "./workers";

export { MOST_LETTERS as MAX_WORKER_MESSAGE } from "@agent-tools/t3-code/workers";

const limits = z.object({
  providers: z.array(
    z.object({
      provider: z.string(),
      windows: z.array(
        z.object({
          remainingPercent: z.number().min(0).max(100),
          resetsAt: z.iso.datetime({ offset: true }).optional(),
        }),
      ),
    }),
  ),
});

/** What runs this user's workers. Another one would go in here, and nowhere else. */
export const workersOf = (userId: string): Workers => ({
  ...t3CodeWorkers(toolContext(userId, t3Code)),
  async usage() {
    const report = limits.safeParse(
      await callOnHomeBox(userId, t3Code, usageLimits, {}),
    );
    return report.success ? report.data.providers : [];
  },
});
