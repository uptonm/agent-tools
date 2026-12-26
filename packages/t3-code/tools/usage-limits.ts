import { defineTool } from "@agent-tools/internal";
import { z } from "zod";
import { readUsageLimits } from "../operations/read-usage-limits";
import { readUsageAddress } from "../usage-address";

export const usageLimits = defineTool({
  name: "t3_usage_limits",
  effect: "read",
  startsOff: true,
  readsOnHomeConnection: true,
  careful: "Shows remaining quota",
  title: "Read cached usage limits",
  description:
    "Read T3 Code's cached provider usage limits, with remaining percentages, reset times, reset credits where reported, and when each snapshot was checked. Home Connection reads the usage socket on the T3 Code machine.",
  input: z.strictObject({}),
  run: async (_, context) => readUsageLimits(await readUsageAddress(context)),
});
