import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { listSystems, SYSTEM_STATUSES } from "../operations/systems";

export const listSystemsTool = defineBeszelTool({
  name: "beszel_list_systems",
  description:
    "List the machines Beszel watches, with their status, load, memory and disk use.",
  effect: "read",
  input: z.strictObject({
    status: z.enum(SYSTEM_STATUSES).optional().describe("Only this status."),
  }),
  run: async ({ status }, client) => ({
    systems: await listSystems(client, status),
  }),
});
