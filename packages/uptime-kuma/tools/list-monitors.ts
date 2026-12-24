import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { MONITOR_STATUSES } from "../operations/beats";
import { readBoard } from "../operations/board";
import { listMonitors } from "../operations/monitors";

export const listMonitorsTool = defineKumaTool({
  name: "uptime-kuma_list_monitors",
  description:
    "List what Uptime Kuma watches, with each one's state, response time, uptime and certificate. Without a sign-in, only what's on the public status page, up to five minutes old.",
  effect: "read",
  input: z.strictObject({
    status: z.enum(MONITOR_STATUSES).optional().describe("Only this state."),
  }),
  run: async ({ status }, { settings }) =>
    listMonitors(await readBoard(settings), status),
});
