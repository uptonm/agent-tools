import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { getContainerLogs } from "../operations/containers";
import { container, system } from "./inputs";

export const getContainerLogsTool = defineBeszelTool({
  name: "beszel_get_container_logs",
  description:
    "Read the newest log lines of a container on a machine that Beszel watches.",
  effect: "read",
  input: z.strictObject({
    system,
    container,
    lines: z
      .int()
      .min(1)
      .max(200)
      .default(100)
      .describe("How many lines at most. The newest win."),
  }),
  run: (input, client) => getContainerLogs(client, input),
});
