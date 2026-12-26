import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { readUsageLimits } from "../operations/read-usage-limits";

export const usageLimits = defineTool({
  name: "t3_usage_limits",
  effect: "read",
  startsOff: true,
  readsOnHomeConnection: true,
  careful: "Shows remaining plan usage",
  title: "Read cached usage limits",
  description:
    "Read T3 Code's cached provider usage limits, with remaining percentages, reset times, reset credits where reported, and when each snapshot was checked. Uses Home Connection on the T3 Code host.",
  input: z.strictObject({}),
  run: () => readUsageLimits(),
});
