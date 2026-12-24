import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { readBoard } from "../operations/board";
import { listMaintenances } from "../operations/page";

export const listMaintenancesTool = defineKumaTool({
  name: "uptime-kuma_list_maintenances",
  description: "List the maintenance planned or under way in Uptime Kuma.",
  effect: "read",
  input: z.strictObject({}),
  run: async (_input, { settings }) =>
    listMaintenances(await readBoard(settings)),
});
