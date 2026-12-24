import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { windowFrom } from "../operations/history";
import { getMetrics } from "../operations/metrics";
import { history, interval, system } from "./inputs";

export const getMetricsTool = defineBeszelTool({
  name: "beszel_get_metrics",
  description:
    "Get the history of a machine Beszel watches, oldest sample first. `truncated` says when older samples were left out.",
  effect: "read",
  input: z.strictObject({ system, ...history, interval }),
  run: ({ system, interval, ...window }, client) =>
    getMetrics(client, system, windowFrom(window, interval)),
});
