import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { readBoard } from "../operations/board";
import { summarize } from "../operations/monitors";

export const getSummaryTool = defineKumaTool({
  name: "uptime-kuma_get_summary",
  description:
    "See how everything Uptime Kuma watches is doing: how many monitors are up or down, the worst state, and the average response time.",
  effect: "read",
  input: z.strictObject({}),
  run: async (_input, { settings }) => summarize(await readBoard(settings)),
});
