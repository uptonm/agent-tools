import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { getContainerMetrics } from "../operations/container-metrics";
import { windowFrom } from "../operations/history";
import { container, history, system } from "./inputs";

export const getContainerMetricsTool = defineBeszelTool({
  name: "beszel_get_container_metrics",
  description:
    "Get the history of one container, oldest sample first. Times when it wasn't running have no sample.",
  effect: "read",
  input: z.strictObject({ system, container, ...history }),
  run: ({ system, container, ...window }, client) =>
    getContainerMetrics(client, system, container, windowFrom(window)),
});
