import { z } from "zod";
import { defineKumaTool } from "../kuma-tool";
import { readBoard } from "../operations/board";
import { getMonitor } from "../operations/monitors";
import { monitor } from "./inputs";

export const getMonitorTool = defineKumaTool({
  name: "uptime-kuma_get_monitor",
  description:
    "Get one Uptime Kuma monitor: its state, uptime, certificate, and how its response time has been.",
  effect: "read",
  input: z.strictObject({ monitor }),
  run: async ({ monitor }, { settings }) => {
    const { freshness, ...found } = getMonitor(
      await readBoard(settings),
      monitor,
    );
    return { monitor: found, freshness };
  },
});
