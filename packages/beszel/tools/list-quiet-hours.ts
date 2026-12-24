import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { listQuietHours } from "../operations/quiet-hours";

export const listQuietHoursTool = defineBeszelTool({
  name: "beszel_list_quiet_hours",
  description:
    "List the quiet hours in Beszel: when it sends no notifications. A null system means every system, and daily ones repeat at the same time in UTC.",
  effect: "read",

  input: z.strictObject({}),

  run: async (_input, client) => ({ quietHours: await listQuietHours(client) }),
});
