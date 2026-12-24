import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { readBoard } from "../operations/board";
import { listIncidents } from "../operations/page";

export const listIncidentsTool = defineKumaTool({
  name: "uptime-kuma_list_incidents",
  description: "List the incidents published on the Uptime Kuma status page.",
  effect: "read",
  input: z.strictObject({}),
  run: async (_input, { pageSettings }) =>
    listIncidents(await readBoard(pageSettings())),
});
